// Primeros 10 minutos de la prueba gratis: tres misiones por WhatsApp hasta el "momento mágico" (un contacto responde
// y el asistente le avisa al dueño). Rubro por palabras, una sola vez, horario, sin pisarse con toques ni bienvenida,
// y la misión actual en la herramienta estado.
import test from 'node:test'
import assert from 'node:assert/strict'
import { crearAlmacen } from '../src/prueba/almacen.js'
import { crearMotor, detectarRubro } from '../src/prueba/motor.js'
import { crearLineaSimulada } from '../src/prueba/linea.js'
import { RUBROS, RUBRO_GENERICO, MISION_1, MISION_2_SALIO, MISION_2_CIERRE, MISION_3 } from '../src/prueba/textos.js'

const LUCAS = '5491122223333'
const MARTIN = '5491166667777'
const MIN = 60_000
const HORA = 60 * MIN

function armar({ config = {}, desde = '2026-12-07T12:00:00-03:00', almacen = crearAlmacen() } = {}) {
  let t = Date.parse(desde)
  const reloj = { ahora: () => t, avanzar: (ms) => { t += ms }, fijar: (iso) => { t = Date.parse(iso) } }
  const linea = crearLineaSimulada()
  const motor = crearMotor({ almacen, linea, config: { pausaMs: [0, 0], urlBase: 'https://prueba.ejemplo.com', misiones: true, ...config }, ahora: reloj.ahora, dormir: async () => {} })
  linea.alRecibir((m) => motor.recibir(m))
  return { motor, linea, reloj, almacen }
}
async function activar(h, extra = {}) {
  const r = h.motor.alta({ nombre: 'Lucas Pérez', asistente: 'Max', whatsapp: LUCAS, ...extra })
  await h.linea.entrar(r.numero, `hola ${r.codigo}`)
  return r.cuenta
}
async function mandar(h, cuenta, para, texto) {
  const b = h.motor.preparar(cuenta, { para, texto })
  return h.motor.enviar(cuenta, { borrador_id: b.borrador_id })
}
const correr = async (h) => (await h.motor.tareasPeriodicas()).map((x) => x.tipo)

test('rubro por palabras en "qué hace", con el genérico si no coincide', () => {
  const casos = {
    'Masajes descontracturantes y drenaje': 'salud',
    'Centro de estética y uñas': 'salud',
    'Consultora de RRHH': 'consultoria',
    'Estudio contable': 'consultoria',
    'Tienda de ropa online': 'comercio',
    'Vendo accesorios para celulares': 'comercio',
    'Restaurante de pastas': 'gastronomia',
    'Venta de tortas y pastelería': 'gastronomia',
    'Clases de inglés': 'educacion',
    'Cursos online de fotografía': 'educacion',
    'Inmobiliaria en Palermo': 'inmobiliaria',
    'Venta y alquiler de propiedades': 'inmobiliaria',
    'Hago de todo un poco': 'generico',
    '': 'generico',
  }
  for (const [queHace, id] of Object.entries(casos)) assert.equal(detectarRubro(queHace).id, id, queHace)
  assert.equal(detectarRubro(undefined), RUBRO_GENERICO)
  assert.deepEqual(RUBROS.map((r) => r.id).sort(), ['comercio', 'consultoria', 'educacion', 'gastronomia', 'inmobiliaria', 'salud'])
})

test('textos de las misiones: 1 o 2 WhatsApp, máx. 300 caracteres, sin guion largo, sin MCP ni Julieta', () => {
  const cu = { nombre: 'Maximiliano Alejandro', asistente: 'Bartolomeo', ia: 'ChatGPT' }
  const link = `https://prueba.ruptiveai.com/conectar/${'x'.repeat(24)}`
  const textos = []
  for (const r of [...RUBROS, RUBRO_GENERICO]) {
    textos.push(MISION_1(cu, { frase: r.frase, link, conectado: true }), MISION_1(cu, { frase: r.frase, link, conectado: false }))
    textos.push(MISION_3(cu, { ejemplo: r.ejemplo, hubo_respuesta: true }), MISION_3(cu, { ejemplo: r.ejemplo, hubo_respuesta: false }))
    assert.match(r.ejemplo, /^guardá en mi negocio que /, r.id)
  }
  textos.push(MISION_2_SALIO(cu, { contacto: 'Maximiliano' }), [`Maximiliano te contestó: ${'x'.repeat(240)}`, MISION_2_CIERRE(cu, { contacto: 'Maximiliano' })])
  for (const partes of textos) {
    assert.ok(partes.length >= 1 && partes.length <= 2)
    for (const p of partes) {
      assert.ok(p.length <= 300, `${p.length}: ${p}`)
      assert.doesNotMatch(p, /[—–]|\bMCP\b|Julieta/i, p)
    }
  }
})

test('camino feliz: misión 1 en lugar de la ayuda, "Listo, salió", aviso con cierre y misión 3 del rubro', async () => {
  const h = armar()
  const a = await activar(h, { que_hace: 'Masajes y estética' })
  assert.equal(h.linea.para(LUCAS).length, 1, 'solo la bienvenida')
  h.reloj.avanzar(2 * MIN + 59_000)
  assert.deepEqual(await correr(h), [])
  h.reloj.avanzar(1000)
  assert.deepEqual(await correr(h), ['mision1'], 'en lugar de ayuda_conexion')
  let lucas = h.linea.para(LUCAS)
  assert.equal(lucas.length, 3, 'bienvenida + misión 1 (2 renglones porque todavía no conectó)')
  assert.equal(lucas[1], 'Lucas, tu primer encargo: cuando me conectes, copiale esto a tu IA: "Escribile a mi último cliente y ofrecele un turno esta semana". Elegí a alguien que conteste enseguida.')
  assert.equal(lucas[2], `Si te trabaste conectándome, abrí de nuevo este link: ${h.motor.linkConexion(a)}`)
  assert.equal(lucas.some((x) => /vi que todavía no me conectaste/.test(x)), false, 'la ayuda de los 3 min no sale')

  h.motor.registrarActividad(a, 'openai-mcp')
  h.reloj.avanzar(3 * MIN)
  h.motor.sumarContacto(a, { nombre: 'Martín', numero: MARTIN })
  const r = await mandar(h, a, 'Martín', 'Hola Martín, ¿te reservo un turno para el jueves?')
  assert.match(r.texto, /^Listo: salieron 1 WhatsApp a Martín/)
  assert.equal(h.linea.para(LUCAS).at(-1), 'Listo, salió. Cuando Martín conteste, te aviso acá.')

  h.reloj.avanzar(1 * MIN)
  await h.linea.entrar(MARTIN, 'Dale, el jueves a las 18 me va')
  lucas = h.linea.para(LUCAS)
  assert.deepEqual(lucas.slice(-2), ['Martín te contestó: Dale, el jueves a las 18 me va', 'Preguntale a ChatGPT "¿qué me respondió Martín?" o pedile que le conteste.'])
  await h.linea.entrar(MARTIN, 'Gracias!')
  assert.equal(h.linea.para(LUCAS).at(-1), 'Martín te contestó: Gracias!', 'el cierre va solo en la primera respuesta')

  h.reloj.avanzar(9 * MIN)
  assert.deepEqual(await correr(h), [], 'la misión 3 espera 10 min después de la respuesta')
  h.reloj.avanzar(1 * MIN)
  assert.deepEqual(await correr(h), ['mision3'])
  assert.equal(h.linea.para(LUCAS).at(-1), 'Lucas, un paso más: decile a ChatGPT "guardá en mi negocio que la sesión de una hora sale [tu precio] y que a mis clientes los trato de vos". Así escribo con tu voz y sin inventar precios.')
  h.reloj.avanzar(2 * HORA)
  const n = h.linea.para(LUCAS).length
  assert.deepEqual(await correr(h), [], 'cada misión una sola vez')
  assert.equal(h.linea.para(LUCAS).length, n)
})

test('misión 1 ya conectado: una sola línea con la IA por su nombre; si escribió antes, se saltea', async () => {
  const h = armar()
  const a = await activar(h, { que_hace: 'Inmobiliaria' })
  h.motor.registrarActividad(a, 'Claude')
  h.reloj.avanzar(3 * MIN)
  assert.deepEqual(await correr(h), ['mision1'])
  assert.deepEqual(h.linea.para(LUCAS).slice(1), ['Lucas, tu primer encargo: copiale esto a Claude: "Escribile a alguien que me consultó por una propiedad y preguntale si quiere coordinar una visita esta semana". Elegí a alguien que conteste enseguida.'])

  const h2 = armar()
  const b = await activar(h2)
  h2.motor.registrarActividad(b, 'ChatGPT')
  h2.motor.sumarContacto(b, { nombre: 'Martín', numero: MARTIN })
  h2.reloj.avanzar(2 * MIN)
  await mandar(h2, b, 'Martín', 'hola')
  assert.equal(h2.linea.para(LUCAS).at(-1), 'Listo, salió. Cuando Martín conteste, te aviso acá.')
  h2.reloj.avanzar(5 * MIN)
  assert.deepEqual(await correr(h2), [], 'ya mandó su primer WhatsApp: la misión 1 no sale')
})

test('horario: la misión 1 de una alta nocturna espera a las 9 y sale 2 min después de la guía', async () => {
  const h = armar({ desde: '2026-12-07T23:00:00-03:00' })
  await activar(h, { que_hace: 'Clases de guitarra' })
  h.reloj.avanzar(5 * MIN)
  assert.deepEqual(await correr(h), [])
  h.reloj.fijar('2026-12-08T08:59:00-03:00')
  assert.deepEqual(await correr(h), [])
  h.reloj.fijar('2026-12-08T09:00:00-03:00')
  assert.deepEqual(await correr(h), [], 'a las 9 sale primero la guía en PDF')
  assert.equal(h.linea.documentos.at(-1).nombre, 'Guía de tu asistente.pdf')
  h.reloj.fijar('2026-12-08T09:02:00-03:00')
  assert.deepEqual(await correr(h), ['mision1'])
  assert.match(h.linea.para(LUCAS).at(-2), /"Escribile a un alumno y preguntale qué día le queda bien la próxima clase"/)
})

test('sin respuesta: la misión 3 sale a las 24 h del primer envío (en horario) y con otro arranque', async () => {
  const h = armar()
  const a = await activar(h)
  h.motor.registrarActividad(a, 'ChatGPT')
  h.reloj.avanzar(3 * MIN)
  await correr(h)
  h.reloj.avanzar(5 * MIN)
  h.motor.sumarContacto(a, { nombre: 'Martín', numero: MARTIN })
  await mandar(h, a, 'Martín', 'hola, ¿estás libre el viernes?')
  h.reloj.avanzar(23 * HORA)
  assert.deepEqual(await correr(h), [])
  h.reloj.avanzar(1 * HORA)
  assert.deepEqual(await correr(h), ['mision3'])
  assert.equal(h.linea.para(LUCAS).at(-1), 'Lucas, mientras esperás la respuesta: decile a ChatGPT "guardá en mi negocio que hago [qué hacés], que mis precios son [tus precios] y que hablo de vos". Así escribo con tu voz y sin inventar precios.')
})

test('si ya guardó su negocio, la misión 3 no sale', async () => {
  const h = armar()
  const a = await activar(h)
  h.motor.registrarActividad(a, 'ChatGPT')
  h.motor.sumarContacto(a, { nombre: 'Martín', numero: MARTIN })
  h.reloj.avanzar(3 * MIN)
  await mandar(h, a, 'Martín', 'hola')
  await h.linea.entrar(MARTIN, 'hola!')
  h.motor.negocio(a, { precios: 'Sesión $20.000' })
  h.reloj.avanzar(30 * MIN)
  const n = h.linea.para(LUCAS).length
  assert.deepEqual(await correr(h), [])
  assert.equal(h.linea.para(LUCAS).length, n)
})

test('no se pisan: 2 min de aire entre mensajes del sistema, el "Listo, salió" espera y el día 1 se saltea', async () => {
  const h = armar()
  const a = await activar(h)
  h.motor.registrarActividad(a, 'ChatGPT')
  h.motor.sumarContacto(a, { nombre: 'Martín', numero: MARTIN })
  h.reloj.avanzar(3 * MIN)
  assert.deepEqual(await correr(h), ['mision1'])
  h.reloj.avanzar(1 * MIN)
  await mandar(h, a, 'Martín', 'hola') // a 1 min de la misión 1: el "Listo, salió" no sale todavía
  assert.match(h.linea.para(LUCAS).at(-1), /^Lucas, tu primer encargo/)
  h.reloj.avanzar(59_000)
  assert.deepEqual(await correr(h), [])
  h.reloj.avanzar(1000)
  assert.deepEqual(await correr(h), ['mision2'])
  assert.equal(h.linea.para(LUCAS).at(-1), 'Listo, salió. Cuando Martín conteste, te aviso acá.')

  // Día 1 a la misma hora que la misión 3 sin respuesta (24 h): una por ciclo; el día 1 se saltea porque ya escribió.
  h.reloj.fijar('2026-12-08T12:30:00-03:00')
  const tipos = [...await correr(h)]
  h.reloj.avanzar(30_000)
  tipos.push(...await correr(h))
  h.reloj.avanzar(2 * MIN)
  tipos.push(...await correr(h))
  assert.deepEqual(tipos, ['mision3'])
  const lucas = h.linea.para(LUCAS)
  assert.equal(lucas.some((x) => /una idea para hoy/.test(x)), false, 'el toque del día 1 no salió')

  // Sin misiones cumplidas, el día 1 sale igual, pero no en el mismo minuto que otro mensaje del sistema.
  const h2 = armar({ desde: '2026-12-07T20:59:00-03:00' })
  await activar(h2)
  h2.reloj.fijar('2026-12-08T09:00:00-03:00')
  assert.deepEqual(await correr(h2), ['mision1'])
  h2.reloj.fijar('2026-12-08T21:01:00-03:00')
  assert.deepEqual(await correr(h2), [], 'día 1 fuera de horario')
  h2.reloj.fijar('2026-12-09T09:00:00-03:00')
  assert.deepEqual(await correr(h2), ['dia1'])
})

test('bienvenida y guía primero; la misión 1 no sale en el mismo ciclo que otro mensaje del sistema', async () => {
  const h = armar()
  const a = await activar(h)
  h.reloj.avanzar(3 * MIN)
  await h.motor.mandarSistema(a, 'mensaje del sistema cualquiera')
  assert.deepEqual(await correr(h), [], 'acaba de salir otro mensaje: espera 2 min')
  h.reloj.avanzar(2 * MIN)
  assert.deepEqual(await correr(h), ['mision1'])
})

test('estado devuelve la misión actual y la frase sugerida en cada paso', async () => {
  const h = armar()
  const a = await activar(h, { que_hace: 'Tienda de ropa' })
  let e = h.motor.estado(a)
  assert.equal(e.mision.numero, 1)
  assert.match(e.texto, /Misión 1 de 3: mandarle el primer WhatsApp a un contacto real\./)
  assert.match(e.texto, /proponele este pedido tal cual: "Escribile a un cliente que me compró hace poco y preguntale si le llegó todo bien"\. Sugerile elegir a alguien que conteste enseguida\./)

  h.motor.sumarContacto(a, { nombre: 'Martín', numero: MARTIN })
  await mandar(h, a, 'Martín', 'hola')
  e = h.motor.estado(a)
  assert.deepEqual([e.mision.numero, e.mision.frase], [2, '¿Ya me respondió Martín?'])

  await h.linea.entrar(MARTIN, 'Sí, todo perfecto')
  e = h.motor.estado(a)
  assert.deepEqual([e.mision.numero, e.mision.frase], [2, '¿Qué me respondió Martín?'])

  h.motor.verRespuestas(a)
  e = h.motor.estado(a)
  assert.deepEqual([e.mision.numero, e.mision.frase], [3, 'guardá en mi negocio que hago envíos a todo el país y que el envío sale [tu precio]'])

  h.motor.negocio(a, { precios: 'Remeras $15.000' })
  e = h.motor.estado(a)
  assert.equal(e.mision, null)
  assert.doesNotMatch(e.texto, /Misión/)
})

test('con la bandera apagada todo queda como antes: ayuda de los 3 min, aviso simple y estado sin misión', async () => {
  const h = armar({ config: { misiones: false } })
  const a = await activar(h, { que_hace: 'Masajes' })
  h.reloj.avanzar(3 * MIN)
  assert.deepEqual(await correr(h), ['ayuda_conexion'])
  h.motor.sumarContacto(a, { nombre: 'Martín', numero: MARTIN })
  await mandar(h, a, 'Martín', 'hola')
  assert.doesNotMatch(h.linea.para(LUCAS).at(-1), /Listo, salió/)
  await h.linea.entrar(MARTIN, 'hola!')
  assert.equal(h.linea.para(LUCAS).at(-1), 'Martín te contestó: hola!')
  assert.equal(h.motor.estado(a).mision, null)
})

test('al prender la bandera, las cuentas ya activas no reciben misiones', async () => {
  const almacen = crearAlmacen()
  const viejo = armar({ config: { misiones: false }, almacen })
  const a = await activar(viejo)
  viejo.reloj.avanzar(HORA)
  const h = armar({ almacen, desde: '2026-12-07T13:00:00-03:00' })
  h.reloj.avanzar(10 * MIN)
  assert.deepEqual(await correr(h), ['ayuda_conexion'], 'siguen con el flujo de antes')
  assert.equal(h.motor.estado(a).mision, null)
})
