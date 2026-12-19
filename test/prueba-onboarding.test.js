// Bienvenida paso a paso por WhatsApp (19/12): un mensaje corto por paso, cada uno espera la respuesta; primero un uso
// real (un WhatsApp a un contacto suyo) y recién después conectar herramientas; sin PDF ni link de entrada.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { crearAlmacen } from '../src/prueba/almacen.js'
import { crearMotor } from '../src/prueba/motor.js'
import { crearLineaSimulada } from '../src/prueba/linea.js'
import { nombreDe, contactoDe } from '../src/prueba/onboarding.js'

const LUCAS = '5491122223333'
const AGUS = '5491166667777'
const MIN = 60_000

function armar({ guion = [], config = {}, desde = '2026-12-07T12:00:00-03:00', charla } = {}) {
  let t = Date.parse(desde)
  const vistas = []
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prueba-onb-'))
  const guiaPdf = path.join(dir, 'guia.pdf')
  fs.writeFileSync(guiaPdf, '%PDF-1.4 guía')
  const l = crearLineaSimulada()
  const motor = crearMotor({
    almacen: crearAlmacen(), linea: l, config: { pausaMs: [0, 0], onboarding: true, guiaPdf, ...config }, ahora: () => t, dormir: async () => {},
    charla: charla !== undefined ? charla : async (x) => { vistas.push(x); const f = guion.shift(); return f ? f(x) : 'ok' },
  })
  l.alRecibir((m) => motor.recibir(m))
  return { motor, linea: l, vistas, avanzar: (ms) => { t += ms }, ahora: () => t }
}
async function activar(h, numero = LUCAS, nombre = 'Lucas Pérez') {
  const r = await h.motor.altaWeb({ nombre, whatsapp: numero })
  await h.linea.entrar(numero, 'hola')
  return r.cuenta
}
const preparar = (texto, contacto = 'Agus') => async ({ ejecutar }) => { await ejecutar('preparar_mensaje', { contacto, texto }); return '' }
const mandar = async ({ ejecutar }) => { await ejecutar('enviar_borradores', {}); return '' }
// Lo que le llega a la persona después de su último mensaje.
const nuevos = (h, desde) => h.linea.para(LUCAS).slice(desde)
async function decir(h, texto) {
  const n = h.linea.para(LUCAS).length
  await h.linea.entrar(LUCAS, texto)
  return nuevos(h, n)
}

test('el primer hola manda un solo mensaje corto: sin link, sin PDF, sin signos de apertura', async () => {
  const h = armar()
  await activar(h)
  const salida = h.linea.para(LUCAS)
  assert.equal(salida.length, 2, 'la invitación y una sola respuesta al hola')
  const hola = salida.at(-1)
  assert.match(hola, /^Hola Lucas 👋 Soy Max, tu asistente\./)
  assert.ok(hola.length <= 300)
  assert.doesNotMatch(hola, /https?:\/\/|conectar|ChatGPT/)
  assert.doesNotMatch(hola, /[¿¡]/)
  assert.equal(h.linea.documentos.length, 0, 'sin PDF de entrada')
  // ni el cron lo manda después
  h.avanzar(10 * MIN)
  await h.motor.tareasPeriodicas()
  h.avanzar(2 * 60 * MIN)
  await h.motor.tareasPeriodicas()
  assert.equal(h.linea.documentos.length, 0)
  assert.equal(h.linea.para(LUCAS).length, 2, 'y no le manda nada más mientras no conteste')
})

test('de punta a punta: cada paso pide una cosa y espera; primero un uso real, después las herramientas', async () => {
  const h = armar({ guion: [preparar('Lucas te pregunta si estás libre el viernes'), mandar] })
  const a = await activar(h)
  assert.deepEqual(await decir(h, 'dale'), ['Genial 🙌 Pensá en alguien que te conteste rápido: un amigo, alguien de tu equipo. Cómo se llama?'])
  assert.deepEqual(await decir(h, 'Agus'), ['Perfecto. Pasame el número de Agus, con característica. Por ejemplo: 11 2345 6789 📱'])
  assert.deepEqual(await decir(h, '11 6666-7777'), ['Listo, Agus quedó en tus contactos ✅ Qué querés que le diga? Escribilo como te salga: lo acomodo y te lo muestro antes de mandarlo.'])
  assert.equal(h.vistas.length, 0, 'hasta acá ningún paso pasó por la IA')
  // El mensaje dictado va por la charla de siempre: borrador, "sí" y recién ahí sale.
  const borrador = await decir(h, 'preguntale si está libre el viernes')
  assert.match(h.vistas[0].sistema, /Bienvenida paso a paso: le preguntaste qué querés que le diga a Agus/)
  assert.deepEqual(borrador, ['Así le va a llegar a Agus:', 'Hola, soy Max, el asistente de Lucas. Lucas te pregunta si estás libre el viernes', '¿Lo mando? Contestame "sí" o decime qué cambio.'])
  assert.equal(h.linea.para(AGUS).length, 0)
  assert.deepEqual(await decir(h, 'sí'), ['Listo, le escribí a Agus. Cuando conteste, te aviso acá.'])
  assert.deepEqual(h.linea.para(AGUS), ['Hola, soy Max, el asistente de Lucas. Lucas te pregunta si estás libre el viernes'])
  // Mientras espera la respuesta no se le habla de herramientas.
  h.avanzar(5 * MIN)
  await h.motor.tareasPeriodicas()
  assert.doesNotMatch(h.linea.para(LUCAS).at(-1), /ChatGPT/)
  await h.linea.entrar(AGUS, 'sí, el viernes puedo!')
  assert.deepEqual(h.linea.para(LUCAS).slice(-2), ['Agus te contestó: sí, el viernes puedo!', 'Si querés contestarle, decime acá qué le digo.'])
  const n = h.linea.para(LUCAS).length
  h.avanzar(1 * MIN)
  await h.motor.tareasPeriodicas()
  assert.equal(h.linea.para(LUCAS).length, n, 'deja que mire la respuesta')
  h.avanzar(3 * MIN)
  await h.motor.tareasPeriodicas()
  assert.deepEqual(nuevos(h, n), ['Te muestro una cosa más? 🔌 También me podés pedir cosas desde tu IA. Cuál usás: ChatGPT, Claude o Grok? Si ninguna, decime "ninguna".'])
  // Paso a paso para ChatGPT; la dirección recién en el paso que la usa.
  const p1 = await decir(h, 'uso chatgpt')
  assert.equal(p1.length, 1)
  assert.match(p1[0], /^Dale 🙌 Son 4 pasos/)
  assert.doesNotMatch(p1[0], /https?:/)
  assert.match((await decir(h, 'listo'))[0], /Modo desarrollador/)
  const p3 = await decir(h, 'listo')
  assert.match(p3[0], /En Nombre poné Max y en URL pegá esta dirección: http:\/\/localhost:8820\/mcp$/)
  assert.match((await decir(h, 'ya'))[0], /^Último paso 🔐/)
  assert.match((await decir(h, 'listo'))[0], /Todavía no me veo conectado/)
  const m = h.linea.para(LUCAS).length
  h.motor.registrarActividad(a, 'openai-mcp')
  await new Promise((r) => setTimeout(r, 0))
  await new Promise((r) => setTimeout(r, 0))
  assert.match(nuevos(h, m)[0], /^Listo, ya estoy conectado a tu ChatGPT 🎉/)
  h.avanzar(4 * MIN)
  await h.motor.tareasPeriodicas()
  assert.match(h.linea.para(LUCAS).at(-1), /^Listo Lucas, ya tenés lo básico ✅/)
  assert.equal(h.vistas.length, 2, 'la IA solo se usó para el mensaje dictado y el sí')
  for (const x of h.linea.para(LUCAS).slice(1)) assert.ok(x.length <= 300, x)
  // El embudo sigue contando todo.
  const e = h.motor.metricas().embudo
  assert.deepEqual([e.verificaron, e.conectaron_ia, e.primer_envio, e.primera_respuesta], [1, 1, 1, 1])
  assert.equal(h.linea.documentos.length, 0)
})

test('si escribe otra cosa a mitad de camino, la IA contesta y se retoma el paso', async () => {
  const h = armar({ guion: [async () => 'Soy Max, tu asistente de prueba. Le escribo a tus contactos por WhatsApp.', async () => 'Lo que quieras: un amigo sirve.?'] })
  await activar(h)
  await decir(h, 'dale')
  assert.deepEqual(await decir(h, 'pará, vos quién sos'), ['Soy Max, tu asistente de prueba. Le escribo a tus contactos por WhatsApp.', 'Volviendo a la prueba: cómo se llama la persona a la que le escribo? 🙂'])
  assert.match(h.vistas[0].sistema, /le pediste el nombre de alguien a quien escribirle/)
  // Si la IA quedó preguntando algo, no se le suma el retome.
  assert.deepEqual(await decir(h, 'qué tipo de persona?'), ['Lo que quieras: un amigo sirve.?'])
  // Y retoma donde estaba.
  assert.match((await decir(h, 'Agus Kot'))[0], /número de Agus Kot/)
})

test('no insiste: el retome sale como mucho dos veces por paso', async () => {
  const h = armar()
  await activar(h)
  for (let i = 0; i < 2; i++) assert.deepEqual(await decir(h, `pregunta ${i}`), ['ok', 'Cuando quieras lo probamos: contestame "dale" 🙂'])
  assert.deepEqual(await decir(h, 'otra'), ['ok'])
})

test('pausa: "después" lo deja tranquilo y "probar" lo retoma', async () => {
  const h = armar()
  await activar(h)
  assert.deepEqual(await decir(h, 'ahora no, después'), ['Dale, sin apuro 👍 Cuando quieras, escribime "probar" y arrancamos.'])
  assert.deepEqual(await decir(h, 'qué onda'), ['ok'], 'en pausa no retoma')
  assert.match((await decir(h, 'quiero probar'))[0], /Cómo se llama\?/)
})

test('nombre y número juntos, o la tarjeta de contacto, saltean un paso; número mal o propio se repregunta', async () => {
  const h = armar()
  const a = await activar(h)
  assert.match((await decir(h, 'Agus 11 6666 7777'))[0], /^Listo, Agus quedó en tus contactos/)
  assert.match(h.motor.estado(a).texto, /Agus/)
  const k = armar()
  await activar(k)
  await decir(k, 'dale')
  await decir(k, 'Martina')
  assert.deepEqual(await decir(k, '123456789'), ['Ese número no me cierra 🤔 Pasámelo con característica, por ejemplo 11 2345 6789 o +54 9 351 123 4567.'])
  assert.deepEqual(await decir(k, '11 2222 3333'), ['Ese es tu número 😅 Pasame el de la otra persona.'])
  assert.match((await decir(k, '[contacto: Martina Ruiz, +54 9 11 6666 7777]'))[0], /^Listo, Martina Ruiz quedó en tus contactos/)
})

test('la guía en PDF solo sale si la pide', async () => {
  const h = armar()
  await activar(h)
  assert.equal(h.linea.documentos.length, 0)
  const salida = await decir(h, 'me mandás la guía?')
  assert.deepEqual(salida, [])
  assert.equal(h.linea.documentos.length, 1)
  assert.equal(h.linea.documentos[0].numero, LUCAS)
})

test('si la IA arma el mensaje antes de tiempo, el paso se adelanta solo', async () => {
  const h = armar({ guion: [async ({ ejecutar }) => { await ejecutar('sumar_contacto', { nombre: 'Agus', numero: '11 6666 7777' }); await ejecutar('preparar_mensaje', { contacto: 'Agus', texto: 'Lucas te manda saludos' }); return '' }, mandar] })
  await activar(h)
  const r = await decir(h, 'mandale saludos a agus, 11 6666 7777, de parte mía')
  // Un pedido largo con número no se toma como contacto suelto: lo resuelve la IA y el paso salta a confirmar.
  assert.deepEqual(r, ['Así le va a llegar a Agus:', 'Hola, soy Max, el asistente de Lucas. Lucas te manda saludos', '¿Lo mando? Contestame "sí" o decime qué cambio.'])
  assert.deepEqual(await decir(h, 'dale'), ['Listo, le escribí a Agus. Cuando conteste, te aviso acá.'])
})

test('los frenos y la presentación de siempre siguen: un contacto que pide no recibir más no vuelve a recibir', async () => {
  const h = armar({ guion: [preparar('hola de parte de Lucas'), mandar] })
  await activar(h)
  await decir(h, 'Agus 11 6666 7777')
  await decir(h, 'mandale un hola')
  await decir(h, 'si')
  await h.linea.entrar(AGUS, 'no me escribas más por favor')
  assert.match(h.linea.para(LUCAS).at(-1), /no le escribo más a Agus/)
  assert.doesNotMatch(h.linea.para(LUCAS).join(' '), /Si querés contestarle/)
})

test('nombreDe y contactoDe', () => {
  assert.equal(nombreDe('se llama Juan'), 'Juan')
  assert.equal(nombreDe('mi amiga Sofi'), 'Sofi')
  assert.equal(nombreDe('dale'), '')
  assert.equal(nombreDe('qué es esto'), '')
  assert.equal(nombreDe('no sé, cualquiera de mi trabajo que conteste rápido'), '')
  assert.deepEqual(contactoDe('Juan Pérez 11 2345-6789'), { nombre: 'Juan Pérez', numero: '11 2345-6789', largo: 2 })
  assert.deepEqual(contactoDe('+54 9 351 123 4567 es mi hermano Tomi'), { nombre: 'Tomi', numero: '+54 9 351 123 4567', largo: 1 })
  assert.equal(contactoDe('hola'), null)
})
