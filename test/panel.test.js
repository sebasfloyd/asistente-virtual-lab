import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { crearAplicacion } from '../src/app.js'
import { cortarEn, partesFinales } from '../src/envio.js'
import { crearGuardia, crearPanel } from '../src/panel.js'

const DUENIO = '5491112345678'
const CLIENTE = '5491187654321'
const OTRO = '5491100000000'

function canalSimulado() {
  const enviados = []
  return {
    enviados,
    nombre: 'whatsapp',
    estado: () => ({ conectado: true, numero: '5491199990000', qr: '' }),
    async enviar(destino, texto) { enviados.push({ destino, texto }) },
    async indicarEscribiendo() {},
  }
}

async function armarPanel(env = {}) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'panel-prueba-'))
  fs.writeFileSync(path.join(raiz, 'reglas.md'), '# Manual\n## Siempre preguntale al dueño\n- precios\n## Temas seguros para modo auto\n- horario\n')
  const entorno = {
    CEREBRO: 'simulacion',
    MODO: 'aprobar',
    OWNER_WHATSAPP: DUENIO,
    CODIGO_DUENIO: 'codigo-largo-de-prueba',
    WHATSAPP: 'true',
    MAX_POR_MENSAJE: '300',
    PAUSA_ENTRE_MENSAJES_MS: '0',
    WA_PERMITIDOS: CLIENTE,
    ...env,
  }
  const app = await crearAplicacion({ canalesActivos: ['whatsapp'], env: entorno, raiz })
  const crudo = canalSimulado()
  let reloj = Date.parse('2026-12-04T15:00:00Z')
  const ahora = () => reloj
  const canal = crearGuardia({
    canal: crudo,
    config: app.config,
    rutaSalida: path.join(app.dirs.base, 'logs', 'salida.jsonl'),
    rutaCupo: path.join(app.dirs.base, 'panel-cupo.json'),
    ahora,
  })
  const canales = { whatsapp: canal }
  const { enviarConEstilo } = await import('../src/envio.js')
  const entregar = async (respuestas) => {
    for (const r of respuestas) {
      await enviarConEstilo({ canal: canales[r.canal], destino: r.destino, texto: r.texto, config: app.config, dormir: async () => {} })
    }
  }
  const panel = crearPanel({
    app,
    canal,
    entregar,
    config: app.config,
    rutaAuditoria: path.join(app.dirs.base, 'logs', 'panel-auditoria.jsonl'),
    rutaRecientes: path.join(app.dirs.base, 'panel-recientes.json'),
    ahora,
    dormir: async () => {},
  })
  const salida = () => {
    const ruta = path.join(app.dirs.base, 'logs', 'salida.jsonl')
    return fs.existsSync(ruta) ? fs.readFileSync(ruta, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []
  }
  const auditoria = () => fs.readFileSync(path.join(app.dirs.base, 'logs', 'panel-auditoria.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  return { app, panel, crudo, salida, auditoria, avanzar: (ms) => { reloj += ms }, raiz }
}

const codigoDe = (r) => r.texto.match(/confirmacion="([A-F0-9]+)"/)[1]

test('cortarEn: ningún mensaje pasa de 300 y no se pierde texto', () => {
  const largo = 'Hola, esto es una oración larga. '.repeat(40)
  const partes = cortarEn(largo, 300)
  assert.ok(partes.length > 1)
  assert.ok(partes.every((p) => p.length <= 300))
  assert.equal(partes.join(' ').replace(/\s+/g, ' ').trim(), largo.replace(/\s+/g, ' ').trim())
  const doc = partesFinales('# Título\n\n' + 'Párrafo bastante largo con datos. '.repeat(50), { maxPorMensaje: 300 })
  assert.ok(doc.every((p) => p.length <= 300))
})

test('enviar_whatsapp: vista previa no envía; con el código envía (modo seco: no sale, queda en el log)', async () => {
  const { panel, crudo, salida, auditoria, app } = await armarPanel()
  const texto = 'Hola! Te escribo por el turno de mañana.\n\nTe confirmo que es a las 10.'
  const previa = await panel.enviarWhatsapp({ numero: `+54 9 11 8765-4321`, texto })
  assert.match(previa.texto, /NO SE ENVIÓ/)
  assert.match(previa.texto, /Modo seco/)
  assert.equal(crudo.enviados.length, 0)
  assert.equal(salida().length, 0)
  const r = await panel.enviarWhatsapp({ numero: CLIENTE, texto, confirmacion: codigoDe(previa) })
  assert.match(r.texto, /Modo seco: no salió/)
  assert.equal(crudo.enviados.length, 0, 'en modo seco el canal real no se toca')
  const log = salida()
  assert.ok(log.length >= 1 && log.every((l) => /seco/.test(l.resultado) && l.numero === CLIENTE))
  assert.ok(log.every((l) => l.texto.length <= 300))
  const aud = auditoria()
  assert.deepEqual(aud.map((a) => a.resultado), ['vista_previa', 'seco'])
  assert.ok(aud.every((a) => a.hash && !('texto' in a)), 'la auditoría guarda hash, no el texto')
  const charla = app.verEstado().historial[`whatsapp:${CLIENTE}@s.whatsapp.net`]
  assert.equal(charla.at(-1).rol, 'asistente')
})

test('enviar_whatsapp: con WA_ENVIO_REAL=true sale por el canal, partido igual que la vista previa', async () => {
  const { panel, crudo } = await armarPanel({ WA_ENVIO_REAL: 'true' })
  const texto = 'Primera idea del mensaje. ' + 'Segunda parte con más detalle sobre el pedido. '.repeat(8)
  const previa = await panel.enviarWhatsapp({ numero: CLIENTE, texto })
  const lineas = previa.texto.split('\n').filter((l) => /^\d+\. /.test(l)).map((l) => l.replace(/^\d+\. /, ''))
  await panel.enviarWhatsapp({ numero: CLIENTE, texto, confirmacion: codigoDe(previa) })
  assert.deepEqual(crudo.enviados.map((e) => e.texto), lineas)
  assert.ok(crudo.enviados.every((e) => e.destino === `${CLIENTE}@s.whatsapp.net` && e.texto.length <= 300))
})

test('enviar_whatsapp: código vencido, de un solo uso y atado al texto', async () => {
  const { panel, avanzar } = await armarPanel()
  const previa = await panel.enviarWhatsapp({ numero: CLIENTE, texto: 'Hola' })
  avanzar(5 * 60_000 + 1)
  await assert.rejects(panel.enviarWhatsapp({ numero: CLIENTE, texto: 'Hola', confirmacion: codigoDe(previa) }), /venció/)
  const otra = await panel.enviarWhatsapp({ numero: CLIENTE, texto: 'Hola' })
  await assert.rejects(panel.enviarWhatsapp({ numero: CLIENTE, texto: 'Hola cambiado', confirmacion: codigoDe(otra) }), /no coinciden/)
  await assert.rejects(panel.enviarWhatsapp({ numero: CLIENTE, texto: 'Hola cambiado', confirmacion: codigoDe(otra) }), /inválido o ya usado/)
  const tercera = await panel.enviarWhatsapp({ numero: CLIENTE, texto: 'Hola' })
  await panel.enviarWhatsapp({ numero: CLIENTE, texto: 'Hola', confirmacion: codigoDe(tercera) })
  await assert.rejects(panel.enviarWhatsapp({ numero: CLIENTE, texto: 'Hola', confirmacion: codigoDe(tercera) }), /inválido o ya usado|10 minutos/)
})

test('enviar_whatsapp: anti-duplicado de 10 minutos', async () => {
  const { panel, avanzar } = await armarPanel()
  const previa = await panel.enviarWhatsapp({ numero: CLIENTE, texto: 'Recordatorio del turno' })
  await panel.enviarWhatsapp({ numero: CLIENTE, texto: 'Recordatorio del turno', confirmacion: codigoDe(previa) })
  await assert.rejects(panel.enviarWhatsapp({ numero: CLIENTE, texto: 'Recordatorio del turno' }), /10 minutos/)
  avanzar(10 * 60_000 + 1)
  const otra = await panel.enviarWhatsapp({ numero: CLIENTE, texto: 'Recordatorio del turno' })
  assert.match(otra.texto, /NO SE ENVIÓ/)
})

test('enviar_whatsapp: número fuera de WA_PERMITIDOS, y lista vacía = a nadie', async () => {
  const { panel, auditoria } = await armarPanel()
  await assert.rejects(panel.enviarWhatsapp({ numero: OTRO, texto: 'Hola' }), /WA_PERMITIDOS/)
  assert.match(auditoria().at(-1).resultado, /error/)
  const vacio = await armarPanel({ WA_PERMITIDOS: '' })
  await assert.rejects(vacio.panel.enviarWhatsapp({ numero: CLIENTE, texto: 'Hola' }), /WA_PERMITIDOS/)
})

test('tope diario: no deja pasar y se reinicia al día siguiente', async () => {
  const { panel, avanzar } = await armarPanel({ WA_TOPE_DIARIO: '2' })
  for (const texto of ['Uno', 'Dos']) {
    const previa = await panel.enviarWhatsapp({ numero: CLIENTE, texto })
    await panel.enviarWhatsapp({ numero: CLIENTE, texto, confirmacion: codigoDe(previa) })
  }
  await assert.rejects(panel.enviarWhatsapp({ numero: CLIENTE, texto: 'Tres' }), /tope diario/)
  avanzar(24 * 60 * 60_000)
  const previa = await panel.enviarWhatsapp({ numero: CLIENTE, texto: 'Tres' })
  assert.match(previa.texto, /NO SE ENVIÓ/)
})

test('guardia: con envío real, a un número no permitido no sale ni en modo auto', async () => {
  const { app, crudo } = await armarPanel({ WA_ENVIO_REAL: 'true' })
  const guardia = crearGuardia({
    canal: crudo,
    config: app.config,
    rutaSalida: path.join(app.dirs.base, 'logs', 's2.jsonl'),
    rutaCupo: path.join(app.dirs.base, 'c2.json'),
  })
  await assert.rejects(guardia.enviar(`${OTRO}@s.whatsapp.net`, 'hola'), /WA_PERMITIDOS/)
  await guardia.enviar(`${DUENIO}@s.whatsapp.net`, 'aviso al dueño')
  assert.deepEqual(crudo.enviados.map((e) => e.texto), ['aviso al dueño'])
})

test('pendientes: el cerebro arma el borrador, el panel lo lista y aprobar pasa por el mismo envío que /aprobar', async () => {
  const { app, panel, salida } = await armarPanel()
  await app.manejar({ canal: 'whatsapp', senderId: `${CLIENTE}@s.whatsapp.net`, responderId: `${CLIENTE}@s.whatsapp.net`, texto: 'Hola, a qué hora abren?' })
  const lista = await panel.pendientes()
  assert.match(lista.texto, /#1 · whatsapp 5491187654321/)
  assert.match(lista.texto, /simulación/)
  const chats = panel.chats()
  assert.match(chats.texto, /5491187654321/)
  assert.match(panel.leerChat({ numero: CLIENTE }).texto, /a qué hora abren/)
  const antes = salida().length
  const r = await panel.aprobar({ id: 1 })
  assert.match(r.texto, /mandé el #1/)
  assert.equal(app.verEstado().pendientes.length, 0)
  const nuevos = salida().slice(antes)
  assert.ok(nuevos.length >= 1 && nuevos.every((l) => l.numero === CLIENTE))
  await assert.rejects(panel.aprobar({ id: 1 }), /No encuentro/)
})

test('editar y rechazar desde el panel; editar guarda el ejemplo en memoria', async () => {
  const { app, panel, salida, raiz } = await armarPanel()
  const de = { canal: 'whatsapp', senderId: `${CLIENTE}@s.whatsapp.net`, responderId: `${CLIENTE}@s.whatsapp.net` }
  await app.manejar({ ...de, texto: 'Hola, consulta uno' })
  await app.manejar({ ...de, texto: 'Hola, consulta dos' })
  const ids = app.verEstado().pendientes.map((p) => p.id)
  await panel.editar({ id: ids[0], texto: 'Abrimos de 9 a 18.' })
  assert.ok(salida().some((l) => l.texto === 'Abrimos de 9 a 18.'))
  assert.match(fs.readFileSync(path.join(raiz, 'memoria.md'), 'utf8'), /Abrimos de 9 a 18/)
  await panel.rechazar({ id: ids[1] })
  assert.ok(salida().some((l) => /no te puedo confirmar/.test(l.texto)))
  assert.equal(app.verEstado().pendientes.length, 0)
})

test('aprobar un borrador de un número no permitido no lo consume', async () => {
  const { app, panel } = await armarPanel({ WA_PERMITIDOS: '' })
  await app.manejar({ canal: 'whatsapp', senderId: `${CLIENTE}@s.whatsapp.net`, responderId: `${CLIENTE}@s.whatsapp.net`, texto: 'Hola' })
  await assert.rejects(panel.aprobar({ id: 1 }), /WA_PERMITIDOS/)
  assert.equal(app.verEstado().pendientes.length, 1)
})

test('cambiar_modo y estado', async () => {
  const { app, panel } = await armarPanel()
  const r = await panel.cambiarModo({ modo: 'auto' })
  assert.match(r.texto, /Modo auto/)
  assert.equal(app.verEstado().modo, 'auto')
  const e = await panel.estadoWhatsapp()
  assert.match(e.texto, /conectado con el 5491199990000/)
  assert.match(e.texto, /Modo: auto/)
  assert.match(e.texto, /seco/)
})
