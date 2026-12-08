// Un solo código: el que llega en la pantalla de conexión de la IA autoriza la IA y, si hace falta, verifica el alta
// pendiente o habilita el alta ahí mismo. El camino viejo ("hola CÓDIGO" por WhatsApp) sigue andando.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { crearAlmacen } from '../src/prueba/almacen.js'
import { crearMotor } from '../src/prueba/motor.js'
import { crearLineaSimulada } from '../src/prueba/linea.js'
import { iniciarServidorPrueba } from '../src/prueba/servidor.js'

let dep = null
try {
  dep = {
    ...(await import('@modelcontextprotocol/sdk/client/index.js')),
    ...(await import('@modelcontextprotocol/sdk/client/streamableHttp.js')),
    ...(await import('@modelcontextprotocol/sdk/client/auth.js')),
  }
  await import('express')
} catch { dep = null }

const LINEA = '5491100000000'
const LUCAS = '5491122223333'
const ANA = '5491144445555'
const SOFI = '5493511234567'
const MARTIN = '5491166667777'
const REDIRECT = 'http://127.0.0.1:53682/callback'
const DIA = 86_400_000
const tieneCodigo = (m) => /\b\d{6}\b|hola [A-Z0-9]{6}/.test(m)

function proveedorCliente() {
  return {
    info: undefined, toks: undefined, verif: undefined, urlAutorizar: undefined,
    get redirectUrl() { return REDIRECT },
    get clientMetadata() { return { client_name: 'ChatGPT', redirect_uris: [REDIRECT], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' } },
    clientInformation() { return this.info },
    saveClientInformation(i) { this.info = i },
    tokens() { return this.toks },
    saveTokens(t) { this.toks = t },
    redirectToAuthorization(u) { this.urlAutorizar = u },
    saveCodeVerifier(v) { this.verif = v },
    codeVerifier() { return this.verif },
  }
}

async function armar() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prueba-codigo-'))
  let t = Date.parse('2026-12-08T12:00:00-03:00')
  const linea = crearLineaSimulada({ numero: LINEA })
  const motor = crearMotor({ almacen: crearAlmacen(path.join(dir, 'prueba.json')), linea, config: { pausaMs: [0, 0] }, ahora: () => t, dormir: async () => {} })
  linea.alRecibir((m) => motor.recibir(m))
  const srv = await iniciarServidorPrueba({ motor, puerto: 19000 + Math.floor(Math.random() * 1000), dirDatos: dir, claveAdmin: 'clave-admin-de-prueba-1234567890', log: { error() {} } })
  const BASE = `http://localhost:${srv.puerto}`
  const urlMcp = new URL(`${BASE}/mcp`)
  const f = (ruta, opts = {}) => fetch(BASE + ruta, { redirect: 'manual', ...opts })
  const form = (ruta, datos) => f(ruta, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(datos) })

  // Hasta la pantalla del número, como ChatGPT: 401 → registro dinámico → /authorize.
  async function abrir() {
    const prov = proveedorCliente()
    await assert.rejects(new dep.Client({ name: 'x', version: '1' }).connect(new dep.StreamableHTTPClientTransport(urlMcp, { authProvider: prov })), dep.UnauthorizedError)
    const u = new URL(prov.urlAutorizar)
    const r = await f(u.pathname + u.search)
    const html = await r.text()
    return { prov, pedido: html.match(/name="pedido" value="([^"]+)"/)[1], html, csp: r.headers.get('content-security-policy') }
  }
  async function pedirCodigo(pedido, numero, destino = numero) {
    const antes = linea.para(destino).length
    const r = await form('/ingreso/codigo', { pedido, whatsapp: numero })
    const nuevos = linea.para(destino).slice(antes)
    return { r, html: await r.text(), nuevos, codigo: nuevos.join(' ').match(/\b(\d{6})\b/)?.[1] }
  }
  async function terminar(prov, r) {
    assert.equal(r.status, 302)
    const vuelta = new URL(r.headers.get('location'))
    await new dep.StreamableHTTPClientTransport(urlMcp, { authProvider: prov }).finishAuth(vuelta.searchParams.get('code'))
    const cliente = new dep.Client({ name: 'openai-mcp', version: '1' })
    await cliente.connect(new dep.StreamableHTTPClientTransport(urlMcp, { authProvider: prov }))
    return async (name, args = {}) => (await cliente.callTool({ name, arguments: args })).content.map((c) => c.text).join('\n')
  }
  return { motor, linea, srv, f, form, abrir, pedirCodigo, terminar, avanzar: (ms) => { t += ms }, cerrar: () => srv.cerrar() }
}

const opciones = { skip: !dep && 'faltan dependencias del MCP' }

test('código único: alta web pendiente se activa y conecta con el código de la pantalla de la IA', opciones, async () => {
  const h = await armar()
  try {
    const r = await h.motor.altaWeb({ nombre: 'Lucas Pérez', whatsapp: '11 2222-3333' })
    // la invitación ya no pide un código
    assert.deepEqual(h.linea.para(LUCAS), ['¡Hola Lucas! Para activar a Max contestame: hola'])
    const { prov, pedido } = await h.abrir()
    const c = await h.pedirCodigo(pedido, '11 2222-3333', LUCAS)
    assert.equal(c.r.status, 200)
    assert.match(c.html, /Revisá tu WhatsApp/)
    assert.deepEqual(c.nuevos, [`Tu código para conectar a Max: ${c.codigo}. Vence en 10 minutos. Si no lo pediste, ignoralo.`])
    const llamar = await h.terminar(prov, await h.form('/ingreso/confirmar', { pedido, codigo: c.codigo }))
    assert.match(await llamar('estado'), /Asistente: Max · de Lucas Pérez[\s\S]*quedan 7 día/)
    // en total le llegó un solo código y ninguna bienvenida con link (ya está conectando su IA)
    assert.equal(h.linea.para(LUCAS).filter(tieneCodigo).length, 1)
    assert.equal(h.linea.para(LUCAS).some((m) => /\/conectar\//.test(m)), false)
    const met = h.motor.metricas()
    assert.deepEqual([met.embudo.verificaron, met.embudo.conectaron_ia], [1, 1])
    assert.equal(r.invitacion, 'enviada')
    // el "hola" que conteste después ya no reactiva nada: va a la bandeja como mensaje del usuario
    assert.equal((await h.linea.entrar(LUCAS, 'hola')).tipo, 'usuario')
  } finally { await h.cerrar() }
})

test('código único: número sin alta crea su asistente ahí mismo y queda conectado', opciones, async () => {
  const h = await armar()
  try {
    const { prov, pedido, html, csp } = await h.abrir()
    assert.match(html, /Conectá tu asistente a ChatGPT/)
    assert.match(csp, /font-src 'self'/)
    // sin el código no hay alta
    assert.equal((await h.form('/ingreso/alta', { pedido, nombre: 'Sofía', asistente: 'Max' })).status, 400)
    const c = await h.pedirCodigo(pedido, '+54 9 351 123-4567', SOFI)
    assert.deepEqual(c.nuevos, [`Tu código para conectar tu asistente: ${c.codigo}. Vence en 10 minutos. Si no lo pediste, ignoralo.`])
    const pAlta = await h.form('/ingreso/confirmar', { pedido, codigo: c.codigo })
    assert.equal(pAlta.status, 200)
    const htmlAlta = await pAlta.text()
    assert.match(htmlAlta, /Creá tu asistente/)
    assert.match(htmlAlta, /name="asistente"[^>]*value="Max"/)
    // las reglas de alta() valen: nombre de asistente inválido vuelve al formulario con el error
    const mal = await h.form('/ingreso/alta', { pedido, nombre: 'Sofía Ruiz', asistente: '<script>' })
    assert.equal(mal.status, 400)
    assert.match(await mal.text(), /El nombre del asistente tiene que ser corto/)
    // vacío = Max
    const llamar = await h.terminar(prov, await h.form('/ingreso/alta', { pedido, nombre: 'Sofía Ruiz', asistente: '' }))
    assert.match(await llamar('estado'), /Asistente: Max · de Sofía Ruiz[\s\S]*quedan 7 día/)
    assert.equal(h.linea.para(SOFI).filter(tieneCodigo).length, 1)
    // el mismo número ya no puede repetir la prueba: la próxima vez entra a su cuenta
    assert.equal(h.motor.opcionIngreso(SOFI).tipo, 'cuenta')
    assert.throws(() => h.motor.alta({ nombre: 'Sofía', asistente: 'Max', whatsapp: SOFI }), /ya tiene una prueba activa/)
  } finally { await h.cerrar() }
})

test('código único: quién no recibe código, y la pantalla es la misma', opciones, async () => {
  const h = await armar()
  try {
    // Lucas activo con Martín de contacto
    const r = h.motor.alta({ nombre: 'Lucas', asistente: 'Max', whatsapp: LUCAS })
    await h.linea.entrar(LUCAS, `hola ${r.codigo}`)
    h.motor.sumarContacto(r.cuenta, { nombre: 'Martín', numero: MARTIN })
    const { pedido } = await h.abrir()
    const base = (await h.pedirCodigo(pedido, LUCAS)).html.replace(/value="[^"]+"/g, '')
    for (const numero of [LINEA, MARTIN]) {
      const c = await h.pedirCodigo(pedido, numero)
      assert.equal(c.nuevos.length, 0, numero)
      assert.equal(c.html.replace(/value="[^"]+"/g, ''), base, 'misma respuesta')
    }
    // número mal escrito: se avisa en la misma pantalla
    const mal = await h.form('/ingreso/codigo', { pedido, whatsapp: '123' })
    assert.equal(mal.status, 400)
    assert.match(await mal.text(), /no parece completo/)
    // "usar otro número" vuelve al paso 1
    assert.match(await (await h.form('/ingreso/otro', { pedido })).text(), /Paso 1 · Tu WhatsApp/)
    // pedido vencido o inventado: aviso amable
    assert.match(await (await h.form('/ingreso/codigo', { pedido: 'inventado', whatsapp: ANA })).text(), /Empecemos de nuevo/)
  } finally { await h.cerrar() }
})

test('código único: el camino viejo sigue (hola CÓDIGO) y "hola" a secas desde el número del alta también activa', opciones, async () => {
  const h = await armar()
  try {
    const a = await h.motor.altaWeb({ nombre: 'Ana Gómez', whatsapp: ANA })
    assert.equal((await h.linea.entrar(ANA, `hola ${a.codigo}`)).tipo, 'alta')
    assert.match(h.linea.para(ANA).at(-1), /Soy Max, tu asistente[\s\S]*\/conectar\//)
    const l = await h.motor.altaWeb({ nombre: 'Lucas', whatsapp: LUCAS })
    assert.equal(l.invitacion, 'enviada')
    // otro número diciendo hola no activa a nadie
    assert.equal((await h.linea.entrar(MARTIN, 'Hola!')).tipo, 'desconocido')
    assert.equal((await h.linea.entrar(LUCAS, '¡Hola!')).tipo, 'alta')
    assert.match(h.linea.para(LUCAS).at(-1), /\/conectar\//)
    // y después conecta la IA con un único código numérico
    const { prov, pedido } = await h.abrir()
    const c = await h.pedirCodigo(pedido, LUCAS)
    await h.terminar(prov, await h.form('/ingreso/confirmar', { pedido, codigo: c.codigo }))
    assert.equal(h.linea.para(LUCAS).filter(tieneCodigo).length, 1)
    // un alta pendiente vencida se trata como número nuevo
    const v = await h.motor.altaWeb({ nombre: 'Sofi', whatsapp: SOFI })
    assert.equal(h.motor.opcionIngreso(SOFI).tipo, 'pendiente')
    h.avanzar(3 * DIA)
    assert.equal(h.motor.opcionIngreso(SOFI).tipo, 'nueva')
    assert.ok(v.cuenta)
  } finally { await h.cerrar() }
})

test('páginas públicas: marca de Ruptive, fondo claro y sin palabras prohibidas', opciones, async () => {
  const h = await armar()
  try {
    const { pedido, html: numero } = await h.abrir()
    const codigo = (await h.pedirCodigo(pedido, SOFI)).html
    const c = h.linea.para(SOFI).at(-1).match(/(\d{6})/)[1]
    const alta = await (await h.form('/ingreso/confirmar', { pedido, codigo: c })).text()
    const aviso = await (await h.f('/conectar/token-inventado')).text()
    const r = h.motor.alta({ nombre: 'Lucas', asistente: 'Max', whatsapp: LUCAS })
    await h.linea.entrar(LUCAS, `hola ${r.codigo}`)
    const link = new URL(h.linea.para(LUCAS).at(-1).match(/(http:\/\/\S+\/conectar\/\S+)$/)[1])
    const conexion = await (await h.f(link.pathname)).text()
    for (const [nombre, pag] of Object.entries({ numero, codigo, alta, aviso, conexion })) {
      assert.match(pag, /<img src="\/publico\/ruptive_isotipo-96\.webp"[^>]*>Ruptive</, `${nombre}: logo`)
      assert.match(pag, /font-family:Geist/, `${nombre}: Geist`)
      assert.match(pag, /--o:#f56300/, `${nombre}: naranja`)
      const texto = pag.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ')
      assert.doesNotMatch(texto, /MCP|Julieta|—/, `${nombre}: palabras prohibidas`)
    }
    assert.equal((await h.f('/publico/ingreso.js')).status, 200)
  } finally { await h.cerrar() }
})
