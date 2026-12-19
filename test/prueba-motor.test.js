// Motor de la prueba gratis con WhatsApp simulado y reloj fijo (hora AR).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { crearAlmacen } from '../src/prueba/almacen.js'
import { crearMotor, ErrorPrueba } from '../src/prueba/motor.js'
import { crearLineaSimulada } from '../src/prueba/linea.js'

const LINEA = '5491100000000'
const LUCAS = '5491122223333'
const ANA = '5491144445555'
const MARTIN = '5491166667777'
const SOFI = '5493511234567'
const DIA = 86_400_000
const MEDIODIA = '2026-12-07T12:00:00-03:00'

function armar({ config = {}, archivo = null, desde = MEDIODIA } = {}) {
  let t = Date.parse(desde)
  const reloj = { ahora: () => t, avanzar: (ms) => { t += ms }, fijar: (iso) => { t = Date.parse(iso) } }
  const linea = crearLineaSimulada({ numero: LINEA })
  const motor = crearMotor({ almacen: crearAlmacen(archivo), linea, config: { pausaMs: [0, 0], ...config }, ahora: reloj.ahora, dormir: async () => {} })
  linea.alRecibir((m) => motor.recibir(m))
  return { motor, linea, reloj }
}

async function activar(h, nombre, asistente, numero) {
  const r = h.motor.alta({ nombre, asistente, whatsapp: numero })
  const res = await h.linea.entrar(r.numero, `Hola ${r.codigo}`)
  assert.equal(res.tipo, 'alta')
  return r.cuenta
}

async function mandar(h, cuenta, para, texto) {
  const b = h.motor.preparar(cuenta, { para, texto })
  return h.motor.enviar(cuenta, { borrador_id: b.borrador_id })
}

const rechaza = (fn, re) => assert.throws(fn, (e) => e instanceof ErrorPrueba && re.test(e.message))
const rechazaAsync = (p, re) => assert.rejects(p, (e) => e instanceof ErrorPrueba && re.test(e.message))

test('alta y verificación por mensaje con el código', async () => {
  const h = armar()
  const r = h.motor.alta({ nombre: 'Lucas Pérez', asistente: 'Max', whatsapp: '11 2222-3333' })
  assert.equal(r.numero, LUCAS)
  assert.match(r.mensaje_de_alta, /^hola [A-Z0-9]{6}$/)
  assert.match(h.motor.estado(r.cuenta).texto, /sin activar/)
  rechaza(() => h.motor.sumarContacto(r.cuenta, { nombre: 'Martín', numero: MARTIN }), /todavía no está activa/)

  // el código desde otro número no activa
  assert.equal((await h.linea.entrar(ANA, `hola ${r.codigo}`)).tipo, 'alta_rechazada')
  assert.match(h.linea.para(ANA)[0], /otro número/)
  assert.match(h.motor.estado(r.cuenta).texto, /sin activar/)

  // desde el número correcto (con 54 sin 9, como puede llegar de WhatsApp) y en minúscula
  const res = await h.linea.entrar('541122223333', `buenas! hola ${r.codigo.toLowerCase()}`)
  assert.equal(res.tipo, 'alta')
  assert.match(h.motor.estado(r.cuenta).texto, /Prueba activa: quedan 7 día/)
  assert.match(h.linea.para(LUCAS).at(-1), /^¡Hola Lucas! Soy Max, tu asistente\. En 2 minutos me conectás a tu ChatGPT y empiezo a trabajar: http:\/\/localhost:8820\/conectar\/[\w-]{20,}$/)
  // el código ya no sirve y el número no puede tener otra prueba
  assert.equal((await h.linea.entrar(LUCAS, `hola ${r.codigo}`)).tipo, 'usuario')
  rechaza(() => h.motor.alta({ nombre: 'Lucas', asistente: 'Otro', whatsapp: LUCAS }), /ya tiene una prueba activa/)
  rechaza(() => h.motor.alta({ nombre: 'Equis', asistente: 'Max', whatsapp: LINEA }), /línea de prueba/)
  rechaza(() => h.motor.alta({ nombre: 'Lucas', asistente: '', whatsapp: ANA }), /asistente/)
})

test('dos usuarios en paralelo no mezclan datos', async () => {
  const h = armar()
  const a = await activar(h, 'Lucas', 'Max', LUCAS)
  const b = await activar(h, 'Ana', 'Lola', ANA)
  h.motor.sumarContacto(a, { nombre: 'Martín', numero: MARTIN })
  h.motor.sumarContacto(b, { nombre: 'Sofi', numero: SOFI })
  await Promise.all([mandar(h, a, 'Martín', 'Te paso el presupuesto mañana'), mandar(h, b, 'Sofi', 'Nos vemos el jueves')])
  await h.linea.entrar(MARTIN, 'Dale, gracias')
  await h.linea.entrar(SOFI, 'Perfecto')

  const estA = h.motor.estado(a).texto
  const resA = h.motor.verRespuestas(a).texto
  assert.match(estA, /Martín/)
  assert.equal(/Sofi|Lola|Ana/.test(estA + resA), false)
  assert.match(resA, /Martín \(texto del contacto\): «Dale, gracias»/)
  const resB = h.motor.verRespuestas(b).texto
  assert.match(resB, /Sofi \(texto del contacto\): «Perfecto/)
  assert.equal(/Martín|presupuesto/.test(resB), false)

  // A no puede escribirle al contacto de B ni usar un borrador de B
  rechaza(() => h.motor.preparar(a, { para: 'Sofi', texto: 'hola' }), /no está entre tus contactos/)
  rechaza(() => h.motor.preparar(a, { para: SOFI, texto: 'hola' }), /no está entre tus contactos/)
  const borradorB = h.motor.preparar(b, { para: 'Sofi', texto: 'Otra cosa' })
  await rechazaAsync(h.motor.enviar(a, { borrador_id: borradorB.borrador_id }), /inexistente/)
  // ...y el borrador de B sigue sirviendo para B
  await h.motor.enviar(b, { borrador_id: borradorB.borrador_id })
})

test('ruteo de entrantes: usuario, contacto (con aviso) y desconocido', async () => {
  const h = armar()
  const a = await activar(h, 'Lucas', 'Max', LUCAS)
  h.motor.sumarContacto(a, { nombre: 'Martín', numero: '+54 9 11 6666-7777' })
  const antes = h.linea.enviados.length

  assert.equal((await h.linea.entrar(LUCAS, 'Max, recordame lo de Martín')).tipo, 'usuario')
  assert.equal(h.linea.enviados.length, antes + 1, 'al usuario se le contesta siempre, aun sin IA')
  assert.match(h.linea.para(LUCAS).at(-1), /Ahora no puedo tomar tu pedido por acá/)
  assert.match(h.motor.verRespuestas(a, { contacto: 'yo' }).texto, /← vos: Max, recordame/)

  const r = await h.linea.entrar(MARTIN, 'Hola! Sí, el martes me queda bien')
  assert.deepEqual([r.tipo, r.cuenta, r.avisado], ['contacto', a, true])
  assert.equal(h.linea.para(LUCAS).at(-1), 'Martín te contestó: Hola! Sí, el martes me queda bien')
  assert.match(h.motor.estado(a).texto, /Respuestas sin ver: 1/)
  assert.match(h.motor.verRespuestas(a, { contacto: 'martin' }).texto, /← Martín \(texto del contacto\): «Hola! Sí, el martes/)
  assert.match(h.motor.estado(a).texto, /Respuestas sin ver: 0/)

  const n = h.linea.enviados.length
  assert.equal((await h.linea.entrar('5491199998888', 'quién sos?')).tipo, 'desconocido')
  assert.equal(h.linea.enviados.length, n, 'a un desconocido no se le contesta')
  assert.doesNotMatch(h.motor.verRespuestas(a).texto, /quién sos/)
})

test('un contacto de otra prueba activa no se puede sumar', async () => {
  const h = armar()
  const a = await activar(h, 'Lucas', 'Max', LUCAS)
  const b = await activar(h, 'Ana', 'Lola', ANA)
  h.motor.sumarContacto(a, { nombre: 'Martín', numero: MARTIN })
  rechaza(() => h.motor.sumarContacto(b, { nombre: 'Tincho', numero: '11 6666-7777' }), /ya está en otra prueba; lo vas a poder usar cuando conectes tu propia línea/)
  rechaza(() => h.motor.sumarContacto(b, { nombre: 'Lucas', numero: LUCAS }), /ya está en otra prueba/)
  rechaza(() => h.motor.sumarContacto(a, { nombre: 'Yo', numero: LUCAS }), /tu propio número/)
  rechaza(() => h.motor.alta({ nombre: 'Martín', asistente: 'Bot', whatsapp: MARTIN }), /contacto en otra prueba/)
  // al vencer la prueba de A, el contacto queda libre
  h.reloj.avanzar(7 * DIA + 1000)
  const c = await activar(h, 'Sofi', 'Tina', SOFI)
  h.motor.sumarContacto(c, { nombre: 'Martín', numero: MARTIN })
  // y sus respuestas van a la prueba activa
  assert.equal((await h.linea.entrar(MARTIN, 'hola')).cuenta, c)
})

test('tope de 3 contactos y de altas por prueba', async () => {
  const h = armar({ config: { sumasMax: 4 } })
  const a = await activar(h, 'Lucas', 'Max', LUCAS)
  h.motor.sumarContacto(a, { nombre: 'Uno', numero: '1130000001' })
  h.motor.sumarContacto(a, { nombre: 'Dos', numero: '1130000002' })
  h.motor.sumarContacto(a, { nombre: 'Tres', numero: '1130000003' })
  rechaza(() => h.motor.sumarContacto(a, { nombre: 'Cuatro', numero: '1130000004' }), /hasta 3 contactos/)
  h.motor.quitarContacto(a, { contacto: 'Dos' })
  h.motor.sumarContacto(a, { nombre: 'Cuatro', numero: '1130000004' })
  h.motor.quitarContacto(a, { contacto: '11 3000-0004' })
  rechaza(() => h.motor.sumarContacto(a, { nombre: 'Cinco', numero: '1130000005' }), /máximo/)
  // un contacto quitado ya no rutea
  assert.equal((await h.linea.entrar('5491130000002', 'hola')).tipo, 'desconocido')
})

test('tope de 20 mensajes por día por usuario y tope global de la línea', async () => {
  const h = armar()
  const a = await activar(h, 'Lucas', 'Max', LUCAS)
  h.motor.sumarContacto(a, { nombre: 'Martín', numero: MARTIN })
  for (let i = 0; i < 4; i++) await mandar(h, a, 'Martín', `a${i}\nb${i}\nc${i}\nd${i}\ne${i}`) // 20
  rechaza(() => h.motor.preparar(a, { para: 'yo', texto: 'uno más' }), /Tope del día.*20/)
  h.reloj.avanzar(DIA)
  await mandar(h, a, 'yo', 'nuevo día')

  const g = armar({ config: { topeLineaDia: 6 } })
  const x = await activar(g, 'Lucas', 'Max', LUCAS)
  const y = await activar(g, 'Ana', 'Lola', ANA)
  await mandar(g, x, 'yo', '1\n2\n3\n4')
  await mandar(g, y, 'yo', '1\n2')
  rechaza(() => g.motor.preparar(y, { para: 'yo', texto: 'otro' }), /línea de prueba llegó a su tope/)
  assert.match(g.motor.estado(x).texto, /Línea de prueba hoy: 6 de 6/)
})

test('fuera de 9 a 21 h AR un mensaje a un contacto queda programado; al propio usuario siempre', async () => {
  const h = armar()
  const a = await activar(h, 'Lucas', 'Max', LUCAS)
  h.motor.sumarContacto(a, { nombre: 'Martín', numero: MARTIN })
  h.reloj.fijar('2026-12-07T21:00:00-03:00')
  const n = h.motor.preparar(a, { para: 'Martín', texto: 'de noche' })
  assert.match(n.texto, /queda programado para mañana a las 9/)
  assert.match((await h.motor.enviar(a, { borrador_id: n.borrador_id })).texto, /Todavía no se envió/)
  assert.equal(h.linea.para(MARTIN).length, 0)
  await mandar(h, a, 'yo', 'acordate de llamar a Martín')
  h.reloj.fijar('2026-12-08T08:59:00-03:00')
  await h.motor.tareasPeriodicas()
  assert.equal(h.linea.para(MARTIN).length, 0, 'un minuto antes no sale')
  h.reloj.fijar('2026-12-08T09:00:00-03:00')
  await h.motor.tareasPeriodicas(); await h.motor.tareasPeriodicas()
  assert.equal(h.linea.para(MARTIN).length, 1, 'sale una sola vez')
  // borrador armado en horario y aprobado fuera de horario: también queda programado
  h.reloj.fijar('2026-12-08T20:55:00-03:00')
  const b = h.motor.preparar(a, { para: 'Martín', texto: 'hola' })
  h.reloj.fijar('2026-12-08T21:01:00-03:00')
  await h.motor.enviar(a, { borrador_id: b.borrador_id })
  assert.equal(h.linea.para(MARTIN).length, 1)
  h.reloj.fijar('2026-12-09T09:00:00-03:00')
  await mandar(h, a, 'Martín', 'buen día')
})

test('prefijo de identificación en el primer mensaje a cada contacto', async () => {
  const h = armar()
  const a = await activar(h, 'Lucas Pérez', 'Max', LUCAS)
  h.motor.sumarContacto(a, { nombre: 'Martín', numero: MARTIN })
  await mandar(h, a, 'Martín', 'Te paso el presupuesto mañana\nCualquier cosa avisá')
  assert.deepEqual(h.linea.para(MARTIN), ['Hola, soy Max, el asistente de Lucas. Te paso el presupuesto mañana', 'Cualquier cosa avisá'])
  // si no entra en el primer renglón, va como mensaje aparte
  const largo = 'x'.repeat(290)
  await mandar(h, a, 'Martín', 'Ya te lo mandé')
  assert.deepEqual(h.linea.para(MARTIN).slice(2), ['Ya te lo mandé'])
  h.motor.sumarContacto(a, { nombre: 'Paula', numero: '5491155554444' })
  await mandar(h, a, 'Paula', largo)
  assert.deepEqual(h.linea.para('5491155554444'), ['Hola, soy Max, el asistente de Lucas.', largo])
  // al propio usuario, sin presentación
  await mandar(h, a, 'yo', 'Recordatorio: presupuesto')
  assert.equal(h.linea.para(LUCAS).at(-1), 'Recordatorio: presupuesto')
  rechaza(() => h.motor.preparar(a, { para: 'yo', texto: 'y'.repeat(301) }), /máximo 300/)
})

test('el borrador es de un solo uso y vence a los 10 minutos', async () => {
  const h = armar()
  const a = await activar(h, 'Lucas', 'Max', LUCAS)
  const b = h.motor.preparar(a, { para: 'yo', texto: 'hola' })
  assert.match(b.texto, /todavía no se envió nada/)
  const antes = h.linea.enviados.length
  await h.motor.enviar(a, { borrador_id: b.borrador_id })
  assert.equal(h.linea.enviados.length, antes + 1)
  await rechazaAsync(h.motor.enviar(a, { borrador_id: b.borrador_id }), /ya usado/)
  const c = h.motor.preparar(a, { para: 'yo', texto: 'otra cosa' })
  h.reloj.avanzar(10 * 60_000 + 1)
  await rechazaAsync(h.motor.enviar(a, { borrador_id: c.borrador_id }), /venció/)
  await rechazaAsync(h.motor.enviar(a, { borrador_id: c.borrador_id }), /ya usado/)
  assert.equal(h.linea.enviados.length, antes + 1)
  // mismo texto al mismo número en menos de 10 min: no se repite
  await mandar(h, a, 'yo', 'repetido')
  rechaza(() => h.motor.preparar(a, { para: 'yo', texto: 'repetido' }), /ya salió/)
})

test('vencimiento a los 7 días: no manda, sí lee, y los datos quedan', async () => {
  const h = armar()
  const a = await activar(h, 'Lucas', 'Max', LUCAS)
  h.motor.sumarContacto(a, { nombre: 'Martín', numero: MARTIN })
  await mandar(h, a, 'Martín', 'hola')
  const pendiente = h.motor.preparar(a, { para: 'yo', texto: 'quedó colgado' })
  h.reloj.avanzar(7 * DIA - 60_000)
  assert.match(h.motor.estado(a).texto, /quedan 1 día/)
  h.reloj.avanzar(60_000)
  for (const fn of [
    () => h.motor.preparar(a, { para: 'yo', texto: 'hola' }),
    () => h.motor.sumarContacto(a, { nombre: 'Ana', numero: ANA }),
  ]) rechaza(fn, /prueba gratis de 7 días terminó.*propia línea.*USD 39\/mes/)
  await rechazaAsync(h.motor.enviar(a, { borrador_id: pendiente.borrador_id }), /terminó/)
  assert.match(h.motor.estado(a).texto, /VENCIDA/)
  // una respuesta tardía se guarda pero no se avisa (no se puede mandar)
  const n = h.linea.enviados.length
  const r = await h.linea.entrar(MARTIN, 'perdón la demora')
  assert.deepEqual([r.tipo, r.avisado], ['contacto', false])
  assert.equal(h.linea.enviados.length, n)
  assert.match(h.motor.verRespuestas(a).texto, /perdón la demora/)
  rechaza(() => h.motor.alta({ nombre: 'Lucas', asistente: 'Max', whatsapp: LUCAS }), /ya usó su prueba/)
})

test('falla de la línea a mitad de un envío: no cuenta lo que no salió', async () => {
  let t = Date.parse(MEDIODIA)
  const linea = crearLineaSimulada({ numero: LINEA, falla: (_d, texto) => texto === 'dos' })
  const motor = crearMotor({ almacen: crearAlmacen(), linea, config: { pausaMs: [0, 0] }, ahora: () => t, dormir: async () => {} })
  linea.alRecibir((m) => motor.recibir(m))
  const r = motor.alta({ nombre: 'Lucas', asistente: 'Max', whatsapp: LUCAS })
  await linea.entrar(LUCAS, `hola ${r.codigo}`)
  const b = motor.preparar(r.cuenta, { para: 'yo', texto: 'uno\ndos\ntres' })
  await assert.rejects(motor.enviar(r.cuenta, { borrador_id: b.borrador_id }), /Salieron 1 de 3/)
  assert.match(motor.estado(r.cuenta).texto, /Mensajes hoy: 1 de 20/)
})

test('los datos persisten en disco (escritura atómica)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prueba-almacen-'))
  const archivo = path.join(dir, 'prueba.json')
  const h = armar({ archivo })
  const a = await activar(h, 'Lucas', 'Max', LUCAS)
  h.motor.sumarContacto(a, { nombre: 'Martín', numero: MARTIN })
  await h.linea.entrar(MARTIN, 'hola')
  const otra = armar({ archivo })
  assert.match(otra.motor.estado(a).texto, /Martín/)
  assert.match(otra.motor.verRespuestas(a).texto, /Martín \(texto del contacto\): «hola»/)
  assert.equal(fs.existsSync(`${archivo}.tmp`), false)
  assert.equal((fs.statSync(archivo).mode & 0o777).toString(8), '600')
})
