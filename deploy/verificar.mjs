// Verificación del despliegue (correr EN el servidor, como root, sin chip): alta por API, activación simulada,
// OAuth completo con el cliente del SDK, herramientas, indicador de la página de conexión y limpieza.
// Requiere PRUEBA_PERMITIR_SIMULAR=true mientras corre (después volver a false).
//   node deploy/verificar.mjs                       → contra PRUEBA_URL_PUBLICA (HTTPS real)
//   node deploy/verificar.mjs --via http://127.0.0.1:8830   → mismo flujo, sin DNS ni TLS
// Los códigos de ingreso salen por la línea en modo seco: se leen de datos/logs/salida-seca.jsonl.
import fs from 'node:fs'
import { parseArgs } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js'

const { values } = parseArgs({ options: { via: { type: 'string' }, env: { type: 'string', default: '/opt/asistente-prueba/.env' } } })
const env = Object.fromEntries(fs.readFileSync(values.env, 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]))
const PUBLICA = env.PRUEBA_URL_PUBLICA.replace(/\/$/, '')
const SECO = `${env.PRUEBA_DIR}/logs/salida-seca.jsonl`
const NUMERO = '5491100000001'
const NUMERO_WEB = '5491100000002'
const REDIRECT = 'http://127.0.0.1:53682/callback'

// Con --via, todo pedido a la URL pública va a la instancia local (mismo Host).
const fetchVia = values.via
  ? (url, opts = {}) => {
    const u = String(url instanceof URL ? url.href : url.url || url)
    if (!u.startsWith(PUBLICA)) return fetch(url, opts)
    return fetch(values.via + u.slice(PUBLICA.length), { ...opts, headers: { ...Object.fromEntries(new Headers(opts.headers || {})), 'X-Forwarded-Proto': 'https' } })
  }
  : fetch
const f = (ruta, opts = {}) => fetchVia(PUBLICA + ruta, { redirect: 'manual', ...opts })
const ok = (cond, msg) => { if (!cond) throw new Error(`FALLÓ: ${msg}`); console.log(`ok · ${msg}`) }
const admin = { 'Content-Type': 'application/json', Authorization: `Bearer ${env.PRUEBA_CLAVE_ADMIN}` }
const ultimoA = (numero, re) => fs.existsSync(SECO) ? fs.readFileSync(SECO, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((x) => x.numero === numero && re.test(x.texto)).at(-1)?.texto : undefined

try {
  ok((await (await f('/salud')).json()).ok, 'salud')
  // alta desde la web (sin línea queda en cola) y alta de admin (devuelve el código)
  let r = await f('/api/alta', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.PRUEBA_ALTA_CLAVE}` }, body: JSON.stringify({ nombre: 'Verificación Web', whatsapp: NUMERO_WEB, negocio: 'Prueba de despliegue' }) })
  const web = await r.json()
  ok(r.status === 200 && web.ok, `API de alta (invitación: ${web.invitacion})`)
  r = await f('/admin/alta', { method: 'POST', headers: admin, body: JSON.stringify({ nombre: 'Verificación Despliegue', asistente: 'Max', whatsapp: NUMERO }) })
  const alta = await r.json()
  ok(alta.codigo, 'alta de admin')
  r = await f('/admin/simular', { method: 'POST', headers: admin, body: JSON.stringify({ numero: NUMERO, texto: `hola ${alta.codigo}` }) })
  ok((await r.json()).tipo === 'alta', 'activación simulada con "hola CÓDIGO" (requiere PRUEBA_PERMITIR_SIMULAR=true)')
  const link = ultimoA(NUMERO, /conectar\//)?.match(/(https?:\/\/\S+\/conectar\/\S+)$/)?.[1]
  ok(link?.startsWith(`${PUBLICA}/conectar/`), 'bienvenida con link a la página de conexión')
  const token = link.split('/').at(-1)
  ok((await (await f(`/conectar/${token}`)).text()).includes('Esperando que conectes a Max'), 'página de conexión')
  ok((await (await f(`/conectar/${token}/estado`)).json()).conectado === false, 'indicador en espera')

  // OAuth como ChatGPT: registro dinámico, PKCE, ingreso con código por WhatsApp
  const prov = {
    info: undefined, toks: undefined, verif: undefined, url: undefined,
    get redirectUrl() { return REDIRECT },
    get clientMetadata() { return { client_name: 'verificacion-despliegue', redirect_uris: [REDIRECT], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' } },
    clientInformation() { return this.info }, saveClientInformation(i) { this.info = i },
    tokens() { return this.toks }, saveTokens(t) { this.toks = t },
    redirectToAuthorization(u) { this.url = u }, saveCodeVerifier(v) { this.verif = v }, codeVerifier() { return this.verif },
  }
  const urlMcp = new URL(`${PUBLICA}/mcp`)
  const transporte = () => new StreamableHTTPClientTransport(urlMcp, { authProvider: prov, fetch: fetchVia })
  try { await new Client({ name: 'verificacion', version: '1' }).connect(transporte()); throw new Error('debía pedir OAuth') } catch (e) { if (!(e instanceof UnauthorizedError)) throw e }
  ok(prov.info?.client_id && prov.url, 'registro dinámico + pedido de autorización (PKCE)')
  const autorizar = new URL(prov.url)
  const pedido = (await (await f(autorizar.pathname + autorizar.search)).text()).match(/name="pedido" value="([^"]+)"/)[1]
  const form = (ruta, datos) => f(ruta, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(datos) })
  await form('/ingreso/codigo', { pedido, whatsapp: NUMERO })
  const codigo = ultimoA(NUMERO, /código para conectar/)?.match(/(\d{6})/)?.[1]
  ok(codigo, 'código de ingreso por WhatsApp (modo seco)')
  r = await form('/ingreso/confirmar', { pedido, codigo })
  ok(r.status === 302, 'ingreso con el código')
  await transporte().finishAuth(new URL(r.headers.get('location')).searchParams.get('code'))
  ok(prov.toks?.access_token, 'token emitido')
  const cliente = new Client({ name: 'openai-mcp', version: '1' })
  await cliente.connect(transporte())
  const nombres = (await cliente.listTools()).tools.map((t) => t.name).sort()
  ok(nombres.join(',') === 'enviar_mensaje,estado,mi_negocio,preparar_mensaje,quitar_contacto,sumar_contacto,ver_respuestas', 'herramientas')
  const estado = await cliente.callTool({ name: 'estado', arguments: {} })
  ok(/Asistente: Max · de Verificación Despliegue/.test(estado.content[0].text), 'estado de la cuenta')
  const neg = await cliente.callTool({ name: 'mi_negocio', arguments: { precios: 'Prueba $1' } })
  ok(/Guardado/.test(neg.content[0].text), 'mi_negocio guarda')
  const v = await (await f(`/conectar/${token}/estado`)).json()
  ok(v.conectado && v.ia === 'ChatGPT' && v.pedidos.length === 3, 'indicador verde con ChatGPT y 3 pedidos')
  await cliente.close()
} finally {
  for (const n of [NUMERO, NUMERO_WEB]) await f('/admin/baja', { method: 'POST', headers: admin, body: JSON.stringify({ whatsapp: n }) }).catch(() => {})
  console.log('limpieza: cuentas de verificación borradas')
}
