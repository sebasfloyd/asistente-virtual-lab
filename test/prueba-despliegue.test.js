// Fase 3 de la prueba gratis: alta desde la web con invitación por WhatsApp (en cola si no hay línea),
// API de alta con clave compartida, página /admin/qr y simulación con candado.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { crearAlmacen } from '../src/prueba/almacen.js'
import { crearMotor } from '../src/prueba/motor.js'
import { crearLineaSimulada } from '../src/prueba/linea.js'
import { iniciarServidorPrueba } from '../src/prueba/servidor.js'

let hayExpress = true
try { await import('express'); await import('@modelcontextprotocol/sdk/server/mcp.js') } catch { hayExpress = false }

const LUCAS = '5491122223333'
const DIA = 86_400_000

function armar({ lista = true, desde = '2026-12-07T12:00:00-03:00' } = {}) {
  let t = Date.parse(desde)
  const reloj = { ahora: () => t, avanzar: (ms) => { t += ms } }
  const linea = crearLineaSimulada()
  const estadoLinea = { lista }
  linea.puedeEnviar = () => estadoLinea.lista
  linea.estado = () => ({ conectado: estadoLinea.lista, numero: '5491100000000', qr: estadoLinea.lista ? '' : '2@qr-de-prueba,abc', envioReal: true })
  const motor = crearMotor({ almacen: crearAlmacen(), linea, config: { pausaMs: [0, 0] }, ahora: reloj.ahora, dormir: async () => {} })
  linea.alRecibir((m) => motor.recibir(m))
  return { motor, linea, reloj, estadoLinea }
}

test('alta web: invita al toque si la línea está lista, con el texto aprobado', async () => {
  const h = armar()
  const r = await h.motor.altaWeb({ nombre: 'Lucas Pérez', whatsapp: '11 2222-3333', negocio: 'x', que_hace: 'Clases de guitarra' })
  assert.deepEqual([r.invitacion, r.asistente], ['enviada', 'Max'])
  assert.deepEqual(h.linea.para(LUCAS), [`¡Hola Lucas! Para activar a Max mandame: hola ${r.codigo}`])
  assert.equal((await h.linea.entrar(LUCAS, `hola ${r.codigo}`)).tipo, 'alta')
  assert.match(h.motor.negocio(r.cuenta).texto, /Clases de guitarra/)
  // nombre de asistente propio, y uno inválido cae en Max
  assert.equal((await h.motor.altaWeb({ nombre: 'Ana', whatsapp: '1144445555', asistente: 'Lola' })).asistente, 'Lola')
  assert.equal((await h.motor.altaWeb({ nombre: 'Sofi', whatsapp: '1155556666', asistente: '<script>' })).asistente, 'Max')
})

test('alta web sin línea: queda en cola, no vence a las 48 h y sale sola cuando la línea se conecta', async () => {
  const h = armar({ lista: false })
  const r = await h.motor.altaWeb({ nombre: 'Lucas', whatsapp: LUCAS })
  assert.equal(r.invitacion, 'en_cola')
  assert.equal(h.linea.enviados.length, 0)
  assert.equal(h.motor.colaInvitaciones(), 1)
  h.reloj.avanzar(3 * DIA)
  assert.deepEqual(await h.motor.tareasPeriodicas(), [])
  h.estadoLinea.lista = true
  assert.deepEqual(await h.motor.tareasPeriodicas(), [{ tipo: 'invitacion', cuenta: r.cuenta }])
  assert.equal(h.linea.para(LUCAS).length, 1)
  assert.equal(h.motor.colaInvitaciones(), 0)
  assert.deepEqual(await h.motor.tareasPeriodicas(), [], 'una sola invitación')
  // desde la invitación corren las 48 h para activar
  h.reloj.avanzar(47 * 3_600_000)
  assert.equal((await h.linea.entrar(LUCAS, `hola ${r.codigo}`)).tipo, 'alta')
})

test('servidor: API de alta con clave, /admin/qr con contraseña y /admin/simular con candado', { skip: !hayExpress && 'faltan dependencias' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prueba-desp-'))
  const h = armar({ lista: false })
  const ADMIN = 'clave-admin-de-prueba-1234567890'
  const ALTA = 'clave-alta-de-prueba-1234567890'
  const puerto = 19000 + Math.floor(Math.random() * 900)
  const srv = await iniciarServidorPrueba({ motor: h.motor, linea: h.linea, puerto, dirDatos: dir, claveAdmin: ADMIN, claveAlta: ALTA, log: { error() {} } })
  const BASE = `http://localhost:${puerto}`
  const json = (ruta, cuerpo, clave) => fetch(BASE + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(clave ? { Authorization: `Bearer ${clave}` } : {}) }, body: JSON.stringify(cuerpo) })
  try {
    assert.equal((await json('/api/alta', { nombre: 'Lucas', whatsapp: LUCAS })).status, 401)
    assert.equal((await json('/api/alta', { nombre: 'Lucas', whatsapp: LUCAS }, ADMIN)).status, 401, 'la de admin no sirve para alta')
    let r = await json('/api/alta', { nombre: 'Lucas Pérez', whatsapp: '11 2222-3333', negocio: 'Clases de guitarra' }, ALTA)
    assert.equal(r.status, 200)
    assert.deepEqual(await r.json(), { ok: true, invitacion: 'en_cola', asistente: 'Max' })
    r = await json('/api/alta', { nombre: 'Lucas', whatsapp: 'abc' }, ALTA)
    assert.equal(r.status, 400)

    // admin QR: pide contraseña (Basic) y muestra el QR como imagen mientras no está conectada
    assert.equal((await fetch(`${BASE}/admin/qr`)).status, 401)
    const basic = (clave) => ({ Authorization: `Basic ${Buffer.from(`admin:${clave}`).toString('base64')}` })
    assert.equal((await fetch(`${BASE}/admin/qr`, { headers: basic('mala-clave-1234567890123456') })).status, 401)
    let html = await (await fetch(`${BASE}/admin/qr`, { headers: basic(ADMIN) })).text()
    assert.match(html, /Esperando que escanees el QR/)
    assert.match(html, /<img src="data:image\/png;base64,/)
    assert.match(html, /Invitaciones en cola<\/span><b>1/)
    const est = await (await fetch(`${BASE}/admin/estado`, { headers: { Authorization: `Bearer ${ADMIN}` } })).json()
    assert.deepEqual([est.conectado, est.hay_qr, est.cola_invitaciones, 'qr' in est], [false, true, 1, false])

    h.estadoLinea.lista = true
    await h.motor.tareasPeriodicas()
    html = await (await fetch(`${BASE}/admin/qr`, { headers: basic(ADMIN) })).text()
    assert.match(html, /Conectada/)
    assert.doesNotMatch(html, /<img/)

    // simular entrantes: apagado por defecto
    assert.equal((await json('/admin/simular', { numero: LUCAS, texto: 'hola' }, ADMIN)).status, 404)
    // baja por número
    assert.deepEqual(await (await json('/admin/baja', { whatsapp: LUCAS }, ADMIN)).json(), { borradas: 1 })
  } finally {
    await srv.cerrar()
  }
  const srv2 = await iniciarServidorPrueba({ motor: h.motor, linea: h.linea, puerto: puerto + 1, dirDatos: dir, claveAdmin: ADMIN, permitirSimular: true, log: { error() {} } })
  try {
    const r = await fetch(`http://localhost:${puerto + 1}/admin/simular`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ADMIN}` }, body: JSON.stringify({ numero: '5491199998888', texto: 'hola' }) })
    assert.deepEqual(await r.json(), { tipo: 'desconocido' })
    assert.equal((await fetch(`http://localhost:${puerto + 1}/api/alta`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' }, body: '{}' })).status, 401, 'sin clave de alta configurada, la API queda cerrada')
  } finally {
    await srv2.cerrar()
  }
})
