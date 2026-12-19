// Charla por WhatsApp con la persona, entregas y ruteo (caso real del primer tester, 17 y 18/12/2026).
import test from 'node:test'
import assert from 'node:assert/strict'
import { crearAlmacen } from '../src/prueba/almacen.js'
import { crearMotor, pideFrenar, pideSeguir } from '../src/prueba/motor.js'
import { crearLineaSimulada } from '../src/prueba/linea.js'
import { textoDeWhatsapp } from '../src/canales/whatsapp-texto.js'

const LUCAS = '5491122223333'
const AGUS = '5491166667777'
const MIN = 60_000
const DIA = 1440 * MIN

// guion: por cada mensaje de la persona, una función ({ejecutar, historial, sistema}) => texto
function armar({ guion = [], config = {}, linea = {}, desde = '2026-12-07T12:00:00-03:00', charla, transcribir } = {}) {
  let t = Date.parse(desde)
  const vistas = []
  const l = crearLineaSimulada(linea)
  const motor = crearMotor({
    almacen: crearAlmacen(), linea: l, config: { pausaMs: [0, 0], ...config }, ahora: () => t, dormir: async () => {}, transcribir,
    charla: charla !== undefined ? charla : async (x) => { vistas.push(x); const f = guion.shift(); return f ? f(x) : 'ok' },
  })
  l.alRecibir((m) => motor.recibir(m))
  return { motor, linea: l, vistas, avanzar: (ms) => { t += ms } }
}
async function activar(h, numero = LUCAS, nombre = 'Lucas') {
  const r = h.motor.alta({ nombre, asistente: 'Max', whatsapp: numero })
  await h.linea.entrar(numero, `hola ${r.codigo}`)
  return r.cuenta
}
const preparar = (texto, contacto = 'Agus') => async ({ ejecutar }) => { await ejecutar('preparar_mensaje', { contacto, texto }); return '' }
const mandar = async ({ ejecutar }) => { await ejecutar('enviar_borradores', {}); return '' }

test('pide por WhatsApp, ve el borrador, dice sí y recién ahí sale', async () => {
  const h = armar({ guion: [preparar('te quiere mucho'), mandar] })
  const a = await activar(h)
  h.motor.sumarContacto(a, { nombre: 'Agus Kot', numero: AGUS })
  const n = h.linea.para(LUCAS).length
  await h.linea.entrar(LUCAS, 'escribile a agus que te quiere mucho')
  assert.deepEqual(h.linea.para(LUCAS).slice(n), ['Así le va a llegar a Agus Kot:', 'Hola, soy Max, el asistente de Lucas. te quiere mucho', '¿Lo mando? Contestame "sí" o decime qué cambio.'])
  assert.equal(h.linea.para(AGUS).length, 0)
  await h.linea.entrar(LUCAS, 'si dale')
  assert.deepEqual(h.linea.para(AGUS), ['Hola, soy Max, el asistente de Lucas. te quiere mucho'])
  assert.equal(h.linea.para(LUCAS).at(-1), 'Listo, le escribí a Agus Kot. Cuando conteste, te aviso acá.')
  await h.linea.entrar(AGUS, 'jaja dale')
  assert.equal(h.linea.para(LUCAS).at(-1), 'Agus Kot te contestó: jaja dale')
})

test('la IA no puede mandar en el mismo turno en que arma, ni después de un "no"', async () => {
  const h = armar({ guion: [async (x) => { await preparar('hola')(x); await mandar(x); return '' }, mandar] })
  const a = await activar(h)
  h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
  await h.linea.entrar(LUCAS, 'mandale hola a agus')
  assert.equal(h.linea.para(AGUS).length, 0)
  await h.linea.entrar(LUCAS, 'no, esperá')
  assert.equal(h.linea.para(AGUS).length, 0)
})

test('siempre contesta: sin IA, con la IA caída, audio, tope del día y prueba vencida', async () => {
  for (const charla of [null, async () => { throw new Error('IA 500') }]) {
    const h = armar({ charla })
    await activar(h)
    await h.linea.entrar(LUCAS, 'holaaa')
    assert.match(h.linea.para(LUCAS).at(-1), /Ahora no puedo tomar tu pedido/)
  }
  const h = armar({ config: { charlaDia: 2 } })
  await activar(h)
  await h.linea.entrar(LUCAS, '[audio]')
  assert.match(h.linea.para(LUCAS).at(-1), /No pude escuchar ese audio/)
  await h.linea.entrar(LUCAS, 'hola')
  assert.equal(h.linea.para(LUCAS).at(-1), 'ok')
  await h.linea.entrar(LUCAS, 'otro')
  assert.match(h.linea.para(LUCAS).at(-1), /máximo de mensajes/)
  const n = h.linea.para(LUCAS).length
  await h.linea.entrar(LUCAS, 'otro más')
  assert.equal(h.linea.para(LUCAS).length, n, 'pasado el tope avisa una sola vez (no hay bucles con otro bot)')
  h.avanzar(8 * DIA)
  await h.linea.entrar(LUCAS, 'hola?')
  assert.match(h.linea.para(LUCAS).slice(n).join(' '), /prueba gratis de 7 días terminó/)
})

test('quien ya usó su prueba y hoy es contacto de otra persona: su respuesta le llega a esa persona', async () => {
  const h = armar()
  await activar(h, AGUS, 'Agus')
  h.avanzar(8 * DIA)
  const a = await activar(h)
  h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
  const r = await h.linea.entrar(AGUS, 'me llegó!')
  assert.deepEqual([r.tipo, r.cuenta], ['contacto', a])
  assert.equal(h.linea.para(LUCAS).at(-1), 'Agus te contestó: me llegó!')
})

test('entregas: se ven en la charla y, si no llega en 30 min, avisa una vez', async () => {
  const h = armar({ linea: { acusar: false }, guion: [preparar('hola'), mandar] })
  const a = await activar(h)
  h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
  await h.linea.entrar(LUCAS, 'mandale hola a agus')
  await h.linea.entrar(LUCAS, 'sí')
  assert.match(h.motor.verRespuestas(a, { contacto: 'Agus' }).texto, /sin confirmación de entrega/)
  h.avanzar(31 * MIN)
  const tipos = async () => (await h.motor.tareasPeriodicas()).map((x) => x.tipo)
  assert.ok((await tipos()).includes('sin_entregar'))
  assert.match(h.linea.para(LUCAS).at(-1), /todavía no le llegó/)
  h.avanzar(31 * MIN)
  assert.equal((await tipos()).includes('sin_entregar'), false)
  h.linea.entregar(h.linea.enviados.find((e) => e.numero === AGUS).id, 'leido')
  assert.match(h.motor.verRespuestas(a, { contacto: 'Agus' }).texto, /\[entregado y leído\]/)
  await h.linea.entrar(LUCAS, 'le llegó a agus?')
  assert.match(h.vistas.at(-1).sistema, /Agus \(5491166667777\): .*entregado y leído/)
})

test('un número sin WhatsApp no figura como enviado', async () => {
  const h = armar({ guion: [preparar('hola'), mandar] })
  h.linea.existe = async () => false
  const a = await activar(h)
  h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
  await h.linea.entrar(LUCAS, 'mandale hola a agus')
  await h.linea.entrar(LUCAS, 'sí')
  assert.equal(h.linea.para(AGUS).length, 0)
  assert.match(h.linea.para(LUCAS).at(-1), /no tiene WhatsApp/)
})

test('dos mensajes seguidos se contestan en orden y el historial termina en el que se contesta', async () => {
  const h = armar({ guion: [async () => { await new Promise((r) => setTimeout(r, 20)); return 'uno' }, () => 'dos'] })
  await activar(h)
  await Promise.all([h.linea.entrar(LUCAS, 'primero'), h.linea.entrar(LUCAS, 'segundo')])
  assert.deepEqual(h.linea.para(LUCAS).slice(-2), ['uno', 'dos'])
  for (const v of h.vistas) assert.equal(v.historial.at(-1).role, 'user')
})

test('la tarjeta de un contacto llega con nombre y número', () => {
  const r = textoDeWhatsapp({ key: { remoteJid: `${LUCAS}@s.whatsapp.net` }, message: { contactMessage: { displayName: 'Agus Kot', vcard: 'BEGIN:VCARD\nTEL;type=CELL;waid=5491166667777:+54 9 11 6666-7777\nEND:VCARD' } } }, { adjuntos: true })
  assert.equal(r.texto, '[contacto: Agus Kot, +5491166667777]')
})

test('cambiar el borrador reemplaza al anterior y un borrador que quedó atrás se vuelve a mostrar antes de salir', async () => {
  const h = armar({ guion: [preparar('uno'), preparar('dos'), () => 'hola!', mandar, mandar] })
  const a = await activar(h)
  h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
  for (const m of ['mandale uno a agus', 'mejor dos', 'holaaa', 'dale']) await h.linea.entrar(LUCAS, m)
  assert.equal(h.linea.para(AGUS).length, 0, 'entre el borrador y el sí hubo otra cosa')
  assert.match(h.linea.para(LUCAS).slice(-2).join(' '), /dos ¿Lo mando\?/)
  await h.linea.entrar(LUCAS, 'sí')
  assert.deepEqual(h.linea.para(AGUS), ['Hola, soy Max, el asistente de Lucas. dos'])
})

test('si la IA inventa un borrador sin la herramienta, se la corrige y no sale el viejo', async () => {
  const { crearCharla } = await import('../src/prueba/charla.js')
  const tool = (name, args) => ({ content: null, tool_calls: [{ id: 'x', type: 'function', function: { name, arguments: JSON.stringify(args) } }] })
  const cola = [tool('preparar_mensaje', { contacto: 'Agus', texto: 'uno' }), { content: '' },
    { content: 'Así le va a llegar a Agus: dos. ¿Lo mando?' }, tool('preparar_mensaje', { contacto: 'Agus', texto: 'dos' }), { content: '' }, tool('enviar_borradores', {})]
  const h = armar({ charla: crearCharla({ url: 'http://x', clave: 'k', pedir: async () => ({ ok: true, json: async () => ({ choices: [{ message: cola.shift() }] }) }) }) })
  const a = await activar(h)
  h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
  for (const m of ['mandale uno a agus', 'mejor dos', 'dale']) await h.linea.entrar(LUCAS, m)
  assert.deepEqual(h.linea.para(AGUS), ['Hola, soy Max, el asistente de Lucas. dos'])
})

test('un corte de red con la IA se reintenta; una clave mala no', async () => {
  const { crearCharla } = await import('../src/prueba/charla.js')
  let n = 0
  const ok = { ok: true, json: async () => ({ choices: [{ message: { content: 'hola' } }] }) }
  const pedir = async () => { if (++n < 3) throw new TypeError('fetch failed'); return ok }
  const x = { sistema: '', historial: [], ejecutar: async () => ({}) }
  assert.equal(await crearCharla({ url: 'http://x', clave: 'k', pedir, reintentoMs: 1 })(x), 'hola')
  n = 0
  await assert.rejects(crearCharla({ url: 'http://x', clave: 'k', pedir: async () => { n++; return { ok: false, status: 401 } }, reintentoMs: 1 })(x), /401/)
  assert.equal(n, 1)
})

test('la presentación no sale dos veces aunque la IA la escriba', async () => {
  const h = armar()
  const a = await activar(h)
  h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
  const r = h.motor.preparar(a, { para: 'Agus', texto: 'Hola, soy Max, el asistente de Lucas. Nos vemos' })
  assert.deepEqual(r.partes, ['Hola, soy Max, el asistente de Lucas. Nos vemos'])
})

const NOCHE = '2026-12-07T22:55:00-03:00'
test('de noche: borrador, sí, queda programado y sale solo a las 9 una vez', async () => {
  const h = armar({ desde: NOCHE, config: { misiones: true }, guion: [preparar('hola'), mandar] })
  const a = await activar(h)
  h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
  await h.linea.entrar(LUCAS, 'mandale hola a agus')
  assert.match(h.linea.para(LUCAS).at(-1), /¿Lo mando mañana a las 9\?/)
  await h.linea.entrar(LUCAS, 'sí')
  assert.equal(h.linea.para(LUCAS).at(-1), 'Listo, le escribo a Agus mañana a las 9. Si cambiás de idea, decime y no lo mando.')
  await h.motor.tareasPeriodicas()
  assert.equal(h.linea.para(AGUS).length, 0)
  h.avanzar(10 * 60 * MIN + 6 * MIN)
  await Promise.all([h.motor.tareasPeriodicas(), h.motor.tareasPeriodicas()])
  await h.motor.tareasPeriodicas()
  assert.deepEqual(h.linea.para(AGUS), ['Hola, soy Max, el asistente de Lucas. hola'])
  assert.equal(h.linea.para(LUCAS).filter((x) => /Ya le mandé a Agus|Listo, salió/.test(x)).length, 1, 'un solo aviso')
})

test('un programado se cancela por el chat o al quitar el contacto, y no sale', async () => {
  for (const cancelar of [async (h) => h.linea.entrar(LUCAS, 'no le mandes nada a agus'), async (h, a) => h.motor.quitarContacto(a, { contacto: 'Agus' })]) {
    const h = armar({ desde: NOCHE, guion: [preparar('hola'), mandar, async ({ ejecutar }) => (await ejecutar('cancelar_programados', { contacto: 'Agus' })).texto] })
    const a = await activar(h)
    h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
    for (const m of ['mandale hola a agus', 'sí']) await h.linea.entrar(LUCAS, m)
    await cancelar(h, a)
    h.avanzar(10 * 60 * MIN + 6 * MIN)
    await h.motor.tareasPeriodicas()
    assert.equal(h.linea.para(AGUS).length, 0)
  }
})

test('si el programado falla a la mañana, se le avisa a la persona y no se reintenta solo', async () => {
  const h = armar({ desde: NOCHE, guion: [preparar('hola'), mandar] })
  const a = await activar(h)
  h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
  for (const m of ['mandale hola a agus', 'sí']) await h.linea.entrar(LUCAS, m)
  h.linea.existe = async (n) => n !== AGUS
  h.avanzar(10 * 60 * MIN + 6 * MIN)
  await h.motor.tareasPeriodicas(); await h.motor.tareasPeriodicas()
  assert.equal(h.linea.para(AGUS).length, 0)
  assert.match(h.linea.para(LUCAS).join(' '), /programado para Agus no salió bien\. El número de Agus .* no tiene WhatsApp/)
})

test('con charla, la bienvenida arranca por WhatsApp y conectar la IA es opcional; sin charla sigue la anterior', async () => {
  const h = armar(); await activar(h)
  const b = h.linea.para(LUCAS).join(' | ')
  assert.match(b, /pasame el nombre y el número/); assert.match(b, /Si preferís, también me podés usar desde ChatGPT/)
  assert.ok(h.linea.para(LUCAS).every((x) => x.length <= 300))
  const s = armar({ charla: null }); await activar(s)
  assert.match(s.linea.para(LUCAS).join(' '), /me conectás a tu ChatGPT/)
})

const prepararA = (texto, cuando) => async ({ ejecutar }) => (await ejecutar('preparar_mensaje', { contacto: 'Agus', texto, cuando })).texto
test('a una hora pedida: se muestra la hora, sale a esa hora una vez y no antes', async () => {
  const h = armar({ guion: [prepararA('hola', '2026-12-07 15:30'), mandar] }) // son las 12
  const a = await activar(h)
  h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
  await h.linea.entrar(LUCAS, 'mandale hola a agus a las 15:30')
  assert.deepEqual(h.linea.para(LUCAS).slice(-3), ['Así le va a llegar a Agus, hoy a las 15:30:', 'Hola, soy Max, el asistente de Lucas. hola', '¿Lo dejo programado? Contestame "sí" o decime qué cambio.'])
  await h.linea.entrar(LUCAS, 'sí')
  assert.match(h.linea.para(LUCAS).at(-1), /Listo, le escribo a Agus hoy a las 15:30\./)
  h.avanzar(200 * MIN); await h.motor.tareasPeriodicas()
  assert.equal(h.linea.para(AGUS).length, 0)
  h.avanzar(11 * MIN); await h.motor.tareasPeriodicas(); await h.motor.tareasPeriodicas()
  assert.equal(h.linea.para(AGUS).length, 1)
})

test('hora pasada, fuera de horario, mal escrita o después del vencimiento: no arma nada y dice por qué', async () => {
  for (const [cuando, re] of [['2026-12-07 11:00', /ya pasó/], ['2026-12-07 22:00', /de 9 a 21/], ['a la tarde', /No entendí/], ['2026-12-20 10:00', /ya venció/]]) {
    const h = armar({ guion: [prepararA('hola', cuando)] })
    const a = await activar(h)
    h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
    await h.linea.entrar(LUCAS, 'x')
    assert.match(h.linea.para(LUCAS).slice(3).join(' '), re)
    assert.doesNotMatch(h.linea.para(LUCAS).join(' '), /Así le va a llegar/)
  }
})

test('si la línea estuvo caída y pasó mucho de la hora, no sale tarde: avisa', async () => {
  const h = armar({ guion: [prepararA('en camino', '2026-12-07 13:00'), mandar] })
  const a = await activar(h)
  h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
  for (const m of ['x', 'sí']) await h.linea.entrar(LUCAS, m)
  h.avanzar(5 * 60 * MIN); await h.motor.tareasPeriodicas()
  assert.equal(h.linea.para(AGUS).length, 0)
  assert.match(h.linea.para(LUCAS).join(' '), /no salió bien\. No pude mandarlo a su hora/)
})

const audio = (segundos = 5) => ({ segundos, bytes: 1000, tipo: 'audio/ogg; codecs=opus', bajar: async () => Buffer.from('x') })
test('audios: el de la persona se atiende, el del contacto le llega en texto, un "no" en audio no manda nada', async () => {
  const dichos = ['Mandale hola a Agus.', 'No, dejá.', 'Dale, voy']
  const h = armar({ transcribir: async () => dichos.shift(), guion: [preparar('hola'), mandar, preparar('hola')] })
  const a = await activar(h)
  h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
  await h.linea.entrar(LUCAS, '[audio]', audio())
  assert.match(h.vistas[0].historial.at(-1).content, /\[audio\] Mandale hola a Agus\.$/)
  assert.match(h.linea.para(LUCAS).at(-1), /¿Lo mando\?/)
  await h.linea.entrar(LUCAS, '[audio]', audio())
  assert.equal(h.linea.para(AGUS).length, 0)
  await h.linea.entrar(AGUS, '[audio]', audio())
  assert.ok(h.linea.para(LUCAS).includes('Agus te mandó un audio: "Dale, voy"'))
})

test('audios: largos, de desconocidos, sobre el tope o con falla no se transcriben y no queda en silencio', async () => {
  let n = 0
  const h = armar({ config: { audiosDia: 1 }, transcribir: async () => { n++; throw new Error('caída') } })
  await activar(h)
  await h.linea.entrar(LUCAS, '[audio]', audio(600)); assert.equal(n, 0)
  await h.linea.entrar('5491177778888', '[audio]', audio()); assert.equal(n, 0)
  await h.linea.entrar(LUCAS, '[audio]', audio()); assert.equal(n, 1)
  await h.linea.entrar(LUCAS, '[audio]', audio()); assert.equal(n, 1)
  assert.equal(h.linea.para(LUCAS).filter((x) => /No pude escuchar ese audio/.test(x)).length, 3)
})

test('un texto mandado justo después de un audio espera a que el audio se atienda', async () => {
  let soltar; const espera = new Promise((r) => { soltar = r })
  const h = armar({ transcribir: async () => { await espera; return 'primero' } })
  await activar(h)
  const p = [h.linea.entrar(LUCAS, '[audio]', audio()), h.linea.entrar(LUCAS, 'segundo')]
  soltar(); await Promise.all(p)
  assert.match(h.vistas[0].historial.at(-1).content, /primero$/)
  assert.match(h.vistas[1].historial.at(-1).content, /segundo$/)
})

test('"sí, y mandale también a…": sale el que vio y el nuevo se muestra antes de salir', async () => {
  const OTRO = '5491177778888'
  const h = armar({ guion: [preparar('primero'), async (x) => { await preparar('segundo', 'Beto')(x); await mandar(x); return '' }, mandar] })
  const a = await activar(h)
  h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
  h.motor.sumarContacto(a, { nombre: 'Beto', numero: OTRO })
  await h.linea.entrar(LUCAS, 'escribile a agus')
  const n = h.linea.para(LUCAS).length
  await h.linea.entrar(LUCAS, 'sí, y mandale también a beto')
  assert.equal(h.linea.para(AGUS).length, 1)
  assert.equal(h.linea.para(OTRO).length, 0)
  assert.deepEqual(h.linea.para(LUCAS).slice(n), ['Listo, le escribí a Agus. Cuando conteste, te aviso acá.', 'Así le va a llegar a Beto:', 'Hola, soy Max, el asistente de Lucas. segundo', '¿Lo mando? Contestame "sí" o decime qué cambio.'])
  await h.linea.entrar(LUCAS, 'sí')
  assert.equal(h.linea.para(OTRO).length, 1)
  assert.equal(h.linea.para(AGUS).length, 1)
})

test('si el borrador no le llegó a la persona, un sí lo muestra de nuevo y no manda', async () => {
  const h = armar({ guion: [preparar('hola'), mandar, mandar] })
  const a = await activar(h)
  h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
  const original = h.linea.enviar
  h.linea.enviar = async () => { throw new Error('sin conexión') }
  await h.linea.entrar(LUCAS, 'escribile a agus')
  h.linea.enviar = original
  await h.linea.entrar(LUCAS, 'sí')
  assert.equal(h.linea.para(AGUS).length, 0)
  assert.equal(h.linea.para(LUCAS).at(-1), '¿Lo mando? Contestame "sí" o decime qué cambio.')
  await h.linea.entrar(LUCAS, 'sí')
  assert.equal(h.linea.para(AGUS).length, 1)
})

test('se presenta la primera vez con cada contacto, y de nuevo solo si otra persona le escribió en el medio', async () => {
  const ANA = '5491144445555'
  const PRES = 'Hola, soy Max, el asistente de Lucas.'
  const h = armar({ guion: [preparar('uno'), mandar, preparar(`${PRES} dos`), mandar, preparar('de ana'), mandar, preparar('tres'), mandar] })
  const a = await activar(h)
  const b = await activar(h, ANA, 'Ana')
  const pasar = (de, para) => { if (de) h.motor.quitarContacto(de, { contacto: 'Agus' }); h.motor.sumarContacto(para, { nombre: 'Agus', numero: AGUS }) }
  pasar(null, a)
  const pedir = async (quien) => { await h.linea.entrar(quien, 'escribile a agus'); h.avanzar(MIN); await h.linea.entrar(quien, 'sí'); h.avanzar(MIN) }
  await pedir(LUCAS)
  await pedir(LUCAS)
  assert.deepEqual(h.linea.para(AGUS), [`${PRES} uno`, 'dos'])
  assert.ok(h.linea.para(LUCAS).includes('dos'), 'el borrador que ve es igual a lo que sale')
  pasar(a, b)
  await pedir(ANA)
  pasar(b, a)
  await pedir(LUCAS)
  assert.deepEqual(h.linea.para(AGUS).slice(2), ['Hola, soy Max, el asistente de Ana. de ana', `${PRES} tres`])
})

test('pedidos de freno: reconoce los claros y no se confunde con frases comunes', () => {
  for (const x of ['basta', 'Basta!!', 'me das miedo', 'no me escribas más', 'Hola, no me escribas', 'dejá de escribirme', 'no me mandes más mensajes', 'borrá mi número', '[audio] basta, por favor', 'te voy a denunciar']) assert.ok(pideFrenar(x), x)
  for (const x of ['basta con que vengas a las 5', 'no me mandes el viernes, mejor el jueves', 'pará que miro la agenda', 'no, gracias', 'no puedo', 'que', 'no me escribas el lunes, escribime el martes']) assert.ok(!pideFrenar(x), x)
  assert.ok(pideSeguir('dale, podés escribirme'))
  assert.ok(!pideSeguir('no podés escribirme'))
})

test('si un contacto dice basta, no sale nada más hasta que lo habilite (caso real 19/12/2026)', async () => {
  const h = armar({ guion: [preparar('hola'), mandar, async ({ ejecutar }) => { await ejecutar('preparar_mensaje', { contacto: 'Agus', texto: 'nos vemos', cuando: '2026-12-07 15:00' }); return '' }, mandar, preparar('no voy a parar'), preparar('otra vez'), preparar('gracias')] })
  const a = await activar(h)
  h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
  await h.linea.entrar(LUCAS, 'mandale hola a agus')
  await h.linea.entrar(LUCAS, 'si')
  await h.linea.entrar(LUCAS, 'mandale nos vemos a las 15')
  await h.linea.entrar(LUCAS, 'si')
  const n = h.linea.para(AGUS).length
  await h.linea.entrar(AGUS, 'basta')
  assert.match(h.linea.para(LUCAS).at(-1), /no le escribo más a Agus/)
  await h.linea.entrar(AGUS, 'me das miedo')
  h.avanzar(4 * 60 * MIN)
  await h.motor.tareasPeriodicas()
  await h.linea.entrar(LUCAS, 'mandale no voy a parar')
  await h.linea.entrar(LUCAS, 'si')
  h.motor.quitarContacto(a, { contacto: 'Agus' })
  h.motor.sumarContacto(a, { nombre: 'Agus', numero: AGUS })
  assert.throws(() => h.motor.preparar(a, { para: 'Agus', texto: 'hola de nuevo' }), /pidió no recibir más/)
  assert.equal(h.linea.para(AGUS).length, n)
  await h.linea.entrar(AGUS, 'bueno, podés escribirme')
  assert.ok(h.motor.preparar(a, { para: 'Agus', texto: 'gracias' }))
})
