// Prueba de punta a punta del panel MCP por HTTP: OAuth (registro, PKCE, ingreso, token, refresh) y herramientas.
// Canal simulado, CEREBRO=simulacion y envío seco: no sale nada ni se llama a ningún modelo.
// Se saltea si no están instaladas las dependencias del panel (ver docs/chatgpt.md).
import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { crearAplicacion } from '../src/app.js'
import { enviarConEstilo } from '../src/envio.js'
import { iniciarPanelMcp } from '../src/mcp.js'
import { crearGuardia, crearPanel } from '../src/panel.js'

let hayDependencias = true
try { await import('@modelcontextprotocol/sdk/server/mcp.js'); await import('express') } catch { hayDependencias = false }

const CLAVE = 'clave-de-prueba-larga-123456'
const CLIENTE = '5491187654321'
const b64 = (buf) => Buffer.from(buf).toString('base64url')

test('panel MCP por HTTP: OAuth + herramientas', { skip: !hayDependencias && 'faltan dependencias del panel' }, async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'panel-e2e-'))
  fs.writeFileSync(path.join(raiz, 'reglas.md'), '# Manual\n## Temas seguros para modo auto\n- horario\n')
  const puerto = 18000 + Math.floor(Math.random() * 1000)
  const env = {
    CEREBRO: 'simulacion', MODO: 'aprobar', OWNER_WHATSAPP: '5491112345678', WHATSAPP: 'true',
    MAX_POR_MENSAJE: '300', PAUSA_ENTRE_MENSAJES_MS: '0', WA_PERMITIDOS: CLIENTE, MCP_CLAVE: CLAVE, MCP_PUERTO: String(puerto),
  }
  const app = await crearAplicacion({ canalesActivos: ['whatsapp'], env, raiz })
  const situacion = { conectado: false, numero: '', qr: '2@qr-de-prueba,abc,def', qrDesde: Date.now() }
  const crudo = { nombre: 'whatsapp', enviados: [], estado: () => ({ ...situacion }), async enviar(d, t) { this.enviados.push({ d, t }) } }
  const canal = crearGuardia({ canal: crudo, config: app.config, rutaSalida: path.join(app.dirs.base, 'logs', 'salida.jsonl'), rutaCupo: path.join(app.dirs.base, 'panel-cupo.json') })
  const entregar = async (rs) => { for (const r of rs) await enviarConEstilo({ canal, destino: r.destino, texto: r.texto, config: app.config, dormir: async () => {} }) }
  const servidor = await iniciarPanelMcp({
    config: app.config,
    dirs: app.dirs,
    log: app.log,
    panelDe: ({ qrPng }) => crearPanel({ app, canal, entregar, config: app.config, rutaAuditoria: path.join(app.dirs.base, 'logs', 'panel-auditoria.jsonl'), rutaRecientes: path.join(app.dirs.base, 'panel-recientes.json'), qrPng, dormir: async () => {} }),
  })
  const BASE = `http://localhost:${puerto}`
  const f = (ruta, opts = {}) => fetch(BASE + ruta, { redirect: 'manual', ...opts })
  try {
    // sin token
    let r = await f('/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' })
    assert.equal(r.status, 401)
    assert.match(r.headers.get('www-authenticate') || '', /resource_metadata=/)
    const prm = await (await f('/.well-known/oauth-protected-resource/mcp')).json()
    assert.equal(prm.resource, `${BASE}/mcp`)
    const asm = await (await f('/.well-known/oauth-authorization-server')).json()
    assert.ok(asm.code_challenge_methods_supported.includes('S256') && asm.registration_endpoint)

    // registro: ajeno rechazado, ChatGPT aceptado, loopback para la prueba
    r = await f('/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'x', redirect_uris: ['https://evil.example.com/cb'], token_endpoint_auth_method: 'none' }) })
    assert.equal(r.status, 400)
    r = await f('/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'ChatGPT', redirect_uris: ['https://chatgpt.com/connector/oauth/abc123'], token_endpoint_auth_method: 'client_secret_post' }) })
    assert.equal(r.status, 201)
    const REDIRECT = 'http://127.0.0.1:53682/callback'
    const cliente = await (await f('/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'prueba', redirect_uris: [REDIRECT], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }) })).json()

    // authorize + ingreso con la clave
    const verifier = b64(crypto.randomBytes(32))
    const challenge = b64(crypto.createHash('sha256').update(verifier).digest())
    const q = new URLSearchParams({ response_type: 'code', client_id: cliente.client_id, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: 'S256', state: 'st', scope: 'panel offline_access', resource: prm.resource })
    r = await f(`/authorize?${q}`)
    const pedido = (await r.text()).match(/name="pedido" value="([^"]+)"/)?.[1]
    assert.ok(pedido)
    const ingresar = (clave) => f('/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ pedido, usuario: 'duenio', clave }) })
    assert.equal((await ingresar('clave-equivocada-0000000')).status, 401)
    r = await ingresar(CLAVE)
    assert.equal(r.status, 302)
    const loc = new URL(r.headers.get('location'))
    assert.equal(loc.searchParams.get('state'), 'st')
    const tok = (p) => f('/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(p) })
    r = await tok({ grant_type: 'authorization_code', code: loc.searchParams.get('code'), code_verifier: verifier, client_id: cliente.client_id, redirect_uri: REDIRECT, resource: prm.resource })
    let tokens = await r.json()
    assert.equal(r.status, 200)
    assert.ok(tokens.access_token && tokens.refresh_token)
    r = await tok({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: cliente.client_id, resource: prm.resource })
    tokens = await r.json()
    assert.equal(r.status, 200)

    // MCP
    let id = 0
    const rpc = async (method, params) => {
      const res = await f('/mcp', { method: 'POST', headers: { Authorization: `Bearer ${tokens.access_token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })
      return res.json()
    }
    const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'prueba', version: '1' } })
    assert.equal(init.result.serverInfo.name, 'asistente-whatsapp')
    const herramientas = (await rpc('tools/list', {})).result.tools
    const porNombre = Object.fromEntries(herramientas.map((t) => [t.name, t]))
    assert.deepEqual(Object.keys(porNombre).sort(), ['aprobar_pendiente', 'cambiar_modo', 'chats_recientes', 'editar_pendiente', 'enviar_whatsapp', 'leer_chat', 'pendientes', 'rechazar_pendiente', 'whatsapp_estado'])
    for (const n of ['whatsapp_estado', 'chats_recientes', 'leer_chat', 'pendientes']) assert.equal(porNombre[n].annotations.readOnlyHint, true, n)
    for (const n of ['aprobar_pendiente', 'rechazar_pendiente', 'editar_pendiente', 'enviar_whatsapp', 'cambiar_modo']) assert.equal(porNombre[n].annotations.readOnlyHint, false, n)
    assert.equal(porNombre.rechazar_pendiente.annotations.destructiveHint, true)
    const llamar = async (name, args = {}) => (await rpc('tools/call', { name, arguments: args })).result

    // estado con QR: imagen PNG + link de un solo uso
    let res = await llamar('whatsapp_estado')
    assert.match(res.content[0].text, /no está vinculado/)
    const imagen = res.content.find((c) => c.type === 'image')
    assert.equal(imagen?.mimeType, 'image/png')
    assert.equal(Buffer.from(imagen.data, 'base64').subarray(1, 4).toString(), 'PNG')
    const link = new URL(res.content[0].text.match(/(http:\/\/\S+\/qr\?t=\S+)/)[1])
    r = await f(link.pathname + link.search)
    assert.equal(r.status, 200)
    const cookie = (r.headers.get('set-cookie') || '').split(';')[0]
    r = await f('/qr/imagen.png', { headers: { Cookie: cookie } })
    assert.equal(r.status, 200)
    assert.equal(r.headers.get('content-type'), 'image/png')
    assert.equal((await f(link.pathname + link.search)).status, 403, 'el link sirve una sola vez')
    assert.equal((await f('/qr/imagen.png')).status, 403, 'sin la cookie no hay QR')

    // un cliente escribe; el cerebro (simulación) arma borrador
    situacion.conectado = true
    situacion.numero = '5491199990000'
    await app.manejar({ canal: 'whatsapp', senderId: `${CLIENTE}@s.whatsapp.net`, responderId: `${CLIENTE}@s.whatsapp.net`, texto: 'Hola, tienen turno?' })
    res = await llamar('pendientes')
    assert.match(res.content[0].text, /#1 · whatsapp 5491187654321/)
    res = await llamar('chats_recientes')
    assert.match(res.content[0].text, /5491187654321/)
    res = await llamar('leer_chat', { numero: CLIENTE })
    assert.match(res.content[0].text, /tienen turno/)
    res = await llamar('aprobar_pendiente', { id: 1 })
    assert.match(res.content[0].text, /mandé el #1.*modo seco/s)
    res = await llamar('cambiar_modo', { modo: 'auto' })
    assert.match(res.content[0].text, /Modo auto/)

    // enviar en dos pasos
    res = await llamar('enviar_whatsapp', { numero: CLIENTE, texto: 'Te confirmo el turno del lunes a las 10.' })
    assert.match(res.content[0].text, /NO SE ENVIÓ/)
    const codigo = res.content[0].text.match(/confirmacion="([A-F0-9]+)"/)[1]
    res = await llamar('enviar_whatsapp', { numero: CLIENTE, texto: 'Te confirmo el turno del lunes a las 10.', confirmacion: codigo })
    assert.match(res.content[0].text, /Modo seco/)
    res = await llamar('enviar_whatsapp', { numero: '5491100000000', texto: 'hola' })
    assert.equal(res.isError, true)
    assert.match(res.content[0].text, /WA_PERMITIDOS/)
    assert.equal(crudo.enviados.length, 0, 'en modo seco no sale nada')

    const aud = fs.readFileSync(path.join(app.dirs.base, 'logs', 'panel-auditoria.jsonl'), 'utf8')
    assert.equal(aud.includes('Te confirmo el turno'), false, 'la auditoría no guarda textos')
    assert.equal(aud.includes(CLAVE), false)
    assert.equal(fs.readFileSync(path.join(app.dirs.base, 'mcp-oauth.json'), 'utf8').includes(tokens.access_token), false, 'los tokens se guardan hasheados')
  } finally {
    servidor.cerrar()
  }
})
