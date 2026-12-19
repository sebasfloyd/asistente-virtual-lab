// Simulador de WhatsApp (src/prueba/simulador.js + simulador-web.js): el flujo completo de la bienvenida con el motor de
// producción, y que todo quede aparte: sin archivos, sin la línea real, sin WhatsApp que salga, con clave y con tope.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { crearSimulador, relojEnHorario, NUMERO_PERSONA } from '../src/prueba/simulador.js'
import { iniciarSimuladorWeb } from '../src/prueba/simulador-web.js'

const LUNES_11 = Date.parse('2026-12-21T11:00:00-03:00')
const CLAVE = 'clave-de-prueba-larga-123'
const deMax = (v, chat = 'persona') => v.mensajes.filter((m) => m.chat === chat && m.de === 'max').map((m) => m.texto)

async function flujoCompleto(sim) {
  let v = await sim.empezar({ nombre: 'Ana Gómez' })
  assert.match(deMax(v)[0], /Hola Ana.*hola/, 'la invitación de la web')
  for (const t of ['hola', 'dale', 'Agus', '11 0000-0002', 'preguntale si le queda bien el viernes']) v = await sim.escribir({ texto: t })
  assert.equal(v.paso, 'confirmar')
  v = await sim.escribir({ texto: 'sí' })
  const agus = v.contactos.find((c) => c.nombre === 'Agus')
  assert.ok(agus, 'el contacto aparece en su propio chat')
  assert.equal(agus.numero, '5491100000002')
  assert.match(deMax(sim.vista(), agus.numero)[0], /Max, el asistente de Ana/)
  v = await sim.escribir({ quien: agus.numero, texto: 'Hola! sí, el viernes me viene bárbaro' })
  assert.ok(deMax(v).some((x) => /Agus te contestó/.test(x)), 'el aviso de la respuesta le llega a la persona')
  v = await sim.adelantar(20)
  assert.ok(deMax(v).some((x) => /ChatGPT o Claude/.test(x)), 'la oferta de conectar la IA sale al adelantar el reloj')
  assert.equal(v.paso, 'herramienta')
  v = await sim.escribir({ texto: 'claude' })
  v = await sim.escribir({ texto: 'listo' })
  sim.conectarIA('Claude')
  v = await sim.adelantar(5)
  assert.ok(deMax(v).some((x) => /conectado a tu Claude/.test(x)))
  v = await sim.escribir({ texto: 'me pasás la guía?' })
  assert.ok(v.mensajes.some((m) => m.documento?.nombre.endsWith('.pdf')), 'la guía sale como documento')
  return v
}

test('simulador: de cero a la guía, con el motor de producción y el reloj adelantado', async () => {
  const sim = crearSimulador({ ahoraReal: () => LUNES_11 })
  const v = await flujoCompleto(sim)
  assert.equal(v.linea, 'simulada')
  assert.equal(v.numero, NUMERO_PERSONA)
  assert.equal(v.ia, false)
})

test('simulador: no escribe archivos, no usa la línea real y no hay WhatsApp que salga', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'simulador-'))
  const previo = { dir: process.env.PRUEBA_DIR, linea: process.env.PRUEBA_LINEA, real: process.env.PRUEBA_ENVIO_REAL }
  Object.assign(process.env, { PRUEBA_DIR: dir, PRUEBA_LINEA: 'baileys', PRUEBA_ENVIO_REAL: 'true' })
  try {
    const sim = crearSimulador({ ahoraReal: () => LUNES_11 })
    await flujoCompleto(sim)
    assert.deepEqual(fs.readdirSync(dir), [], 'nada en la carpeta de datos de la prueba')
    assert.equal(sim.sesion.linea.nombre, 'simulada')
    assert.equal(sim.sesion.motor.config.adminWhatsapp, '', 'sin avisos al WhatsApp del admin')
    // Todo lo que "salió" quedó en la línea simulada, y solo a números falsos (+54 9 11 0000-00xx).
    assert.ok(sim.sesion.linea.enviados.length > 10)
    assert.ok(sim.sesion.linea.enviados.every((e) => /^54911000000\d\d$/.test(e.numero)))
  } finally {
    for (const [k, v] of Object.entries({ PRUEBA_DIR: previo.dir, PRUEBA_LINEA: previo.linea, PRUEBA_ENVIO_REAL: previo.real })) if (v === undefined) delete process.env[k]; else process.env[k] = v
  }
  // Ni el núcleo ni la web importan Baileys, el canal de WhatsApp, el servidor de producción o un almacén con archivo.
  for (const f of ['simulador.js', 'simulador-web.js', 'simulador-pagina.js']) {
    // Solo el código: los comentarios pueden nombrar lo que no se usa.
    const fuente = fs.readFileSync(new URL(`../src/prueba/${f}`, import.meta.url), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).map((l) => l.replace(/\s\/\/\s.*$/, '')).join('\n')
    const imports = [...fuente.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1])
    assert.ok(imports.every((x) => ['node:crypto', 'node:fs', 'node:http', 'node:url', './almacen.js', './motor.js', './linea.js', './telefono.js', './simulador.js', './charla.js', './simulador-pagina.js'].includes(x)), `${f}: ${imports}`)
    assert.doesNotMatch(fuente, /crearLineaBaileys|baileys|canales\/whatsapp|servidor\.js|metricas\.js|PRUEBA_DIR|PRUEBA_LINEA|PRUEBA_ENVIO_REAL|crearAlmacen\([^)]/i, f)
  }
})

test('simulador: tope de mensajes por día y empezar de cero borra todo', async () => {
  let t = LUNES_11
  const sim = crearSimulador({ ahoraReal: () => t, topeDia: 2 })
  await assert.rejects(sim.escribir({ texto: 'hola' }), /Empezar de cero/)
  await sim.empezar({ nombre: 'Ana' })
  await sim.escribir({ texto: 'hola' })
  await sim.escribir({ texto: 'dale' })
  await assert.rejects(sim.escribir({ texto: 'Agus' }), /tope del simulador/)
  t += 24 * 3600_000
  await sim.escribir({ texto: 'Agus' })
  const v = await sim.empezar({ nombre: 'Bruno Díaz' })
  assert.equal(v.nombre, 'Bruno Díaz')
  assert.equal(v.mensajes.filter((m) => m.de === 'persona').length, 0)
  assert.equal(v.contactos.length, 0)
  await assert.rejects(sim.adelantar(0), /Se adelanta/)
})

test('simulador: el reloj arranca en horario (10 h) si el real cae de noche', () => {
  const hora = (t) => new Date(t).toLocaleTimeString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit', hour12: false })
  assert.equal(relojEnHorario(LUNES_11), LUNES_11)
  assert.equal(hora(relojEnHorario(Date.parse('2026-12-21T23:30:00-03:00'))), '10:00')
  assert.equal(relojEnHorario(Date.parse('2026-12-21T23:30:00-03:00')), Date.parse('2026-12-22T10:00:00-03:00'))
  assert.equal(relojEnHorario(Date.parse('2026-12-21T06:00:00-03:00')), Date.parse('2026-12-21T10:00:00-03:00'))
})

test('simulador web: pide la clave, frena a los que prueban claves y anda de punta a punta', async (t) => {
  await assert.rejects(iniciarSimuladorWeb({ simulador: crearSimulador(), clave: 'corta', puerto: 0 }), /PRUEBA_CLAVE_ADMIN/)
  const web = await iniciarSimuladorWeb({ simulador: crearSimulador({ ahoraReal: () => LUNES_11 }), clave: CLAVE, puerto: 0, log: { error() {} } })
  t.after(() => web.cerrar())
  const raiz = `http://127.0.0.1:${web.puerto}/simulador`
  const entrar = (clave, ip = '10.0.0.1') => fetch(`${raiz}/entrar`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-real-ip': ip }, body: `clave=${encodeURIComponent(clave)}` })

  const login = await fetch(`${raiz}/`)
  assert.equal(login.status, 200)
  assert.match(await login.text(), /name="clave"/)
  assert.match(login.headers.get('content-security-policy'), /script-src 'self'/)
  assert.equal((await fetch(`${raiz}/api/estado`)).status, 401)
  assert.equal((await fetch(`${raiz}/app.js`)).status, 401)
  assert.equal((await fetch(`${raiz}/api/empezar`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401)
  assert.equal((await entrar('otra-clave-que-no-es-123')).status, 401)

  const ok = await entrar(CLAVE)
  assert.equal(ok.status, 303)
  const galleta = ok.headers.get('set-cookie').split(';')[0]
  assert.match(ok.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/)
  const api = async (ruta, cuerpo) => {
    const r = await fetch(`${raiz}${ruta}`, cuerpo === undefined ? { headers: { cookie: galleta } } : { method: 'POST', headers: { cookie: galleta, 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) })
    return { status: r.status, json: r.headers.get('content-type')?.includes('json') ? await r.json() : null, r }
  }
  assert.match(await (await fetch(`${raiz}/`, { headers: { cookie: galleta } })).text(), /id="chat"/)
  assert.equal((await api('/app.js')).status, 200)
  assert.equal((await api('/app.css')).status, 200)
  assert.equal((await api('/api/estado')).json.empezado, false)

  let v = (await api('/api/empezar', { nombre: 'Ana Gómez' })).json
  assert.match(deMax(v)[0], /Hola Ana/)
  for (const texto of ['hola', 'dale', 'Agus', '11 0000-0002', 'preguntale si le queda bien el viernes', 'sí']) v = (await api('/api/escribir', { texto })).json
  const agus = v.contactos[0].numero
  v = (await api('/api/escribir', { quien: agus, texto: 'sí, de una' })).json
  v = (await api('/api/adelantar', { minutos: 20 })).json
  assert.ok(deMax(v).some((x) => /ChatGPT o Claude/.test(x)))
  v = (await api('/api/conectar-ia', { ia: 'ChatGPT' })).json
  v = (await api('/api/escribir', { texto: 'me pasás la guía?' })).json
  const doc = v.mensajes.find((m) => m.documento)
  const pdf = await api(`/doc/${doc.documento.n}`)
  assert.equal(pdf.status, 200)
  assert.equal(pdf.r.headers.get('content-type'), 'application/pdf')
  assert.equal((await api('/doc/99')).status, 404)
  // Solo los mensajes nuevos con ?desde=
  const todo = (await api('/api/estado')).json
  assert.deepEqual((await api(`/api/estado?desde=${todo.ultimo}`)).json.mensajes, [])
  assert.equal((await api('/conectar/abc123')).status, 200)
  assert.equal((await api('/api/escribir', { texto: '' })).status, 400)
  assert.equal((await api('/api/adelantar', { minutos: 99999 })).status, 400)
  assert.equal((await fetch(`${raiz}/api/escribir`, { method: 'POST', headers: { cookie: galleta, 'content-type': 'text/plain' }, body: 'x' })).status, 415)
  assert.equal((await fetch(`http://127.0.0.1:${web.puerto}/mcp`)).status, 404, 'fuera de /simulador no hay nada')

  // Cinco claves mal desde la misma IP: la sexta se frena aunque sea la buena.
  for (let i = 0; i < 5; i++) assert.equal((await entrar(`mal-${i}-xxxxxxxxxxxxxxx`, '10.0.0.9')).status, 401)
  assert.equal((await entrar(CLAVE, '10.0.0.9')).status, 429)
  assert.equal((await entrar(CLAVE, '10.0.0.2')).status, 303)
})
