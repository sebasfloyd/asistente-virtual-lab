// Prueba gratis de punta a punta: servidor HTTP real + cliente MCP del SDK oficial con OAuth (registro dinámico, PKCE,
// ingreso con código por WhatsApp simulado) para dos personas en paralelo. Un token de A no ve nada de B.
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

const LUCAS = '5491122223333'
const ANA = '5491144445555'
const MARTIN = '5491166667777'
const SOFI = '5493511234567'
const REDIRECT = 'http://127.0.0.1:53682/callback'
const CLAVE_ADMIN = 'clave-admin-de-prueba-1234567890'

// Proveedor OAuth del lado cliente, en memoria (lo que hace ChatGPT o Claude por su cuenta).
function proveedorCliente() {
  return {
    info: undefined, toks: undefined, verif: undefined, urlAutorizar: undefined,
    get redirectUrl() { return REDIRECT },
    get clientMetadata() { return { client_name: 'cliente-e2e', redirect_uris: [REDIRECT], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' } },
    clientInformation() { return this.info },
    saveClientInformation(i) { this.info = i },
    tokens() { return this.toks },
    saveTokens(t) { this.toks = t },
    redirectToAuthorization(u) { this.urlAutorizar = u },
    saveCodeVerifier(v) { this.verif = v },
    codeVerifier() { return this.verif },
  }
}

test('prueba gratis: flujo MCP completo para dos personas con el SDK cliente', { skip: !dep && 'faltan dependencias del MCP' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prueba-e2e-'))
  const t0 = Date.parse('2026-12-07T12:00:00-03:00')
  const linea = crearLineaSimulada()
  const motor = crearMotor({ almacen: crearAlmacen(path.join(dir, 'prueba.json')), linea, config: { pausaMs: [0, 0] }, ahora: () => t0, dormir: async () => {} })
  linea.alRecibir((m) => motor.recibir(m))
  const srv = await iniciarServidorPrueba({ motor, puerto: 18000 + Math.floor(Math.random() * 1000), dirDatos: dir, claveAdmin: CLAVE_ADMIN, log: { error() {} } })
  const BASE = `http://localhost:${srv.puerto}`
  const f = (ruta, opts = {}) => fetch(BASE + ruta, { redirect: 'manual', ...opts })
  const urlMcp = new URL(`${BASE}/mcp`)

  async function darAlta(nombre, asistente, whatsapp) {
    const r = await f('/admin/alta', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CLAVE_ADMIN}` }, body: JSON.stringify({ nombre, asistente, whatsapp }) })
    assert.equal(r.status, 200)
    const alta = await r.json()
    assert.equal((await linea.entrar(alta.numero, alta.mensaje_de_alta)).tipo, 'alta')
    return alta
  }

  // Conecta como lo haría ChatGPT: 401 → registro dinámico → /authorize → número → código por WhatsApp → token.
  async function conectar(numero, nombreCliente = 'e2e') {
    const prov = proveedorCliente()
    const cliente1 = new dep.Client({ name: 'e2e', version: '1' })
    await assert.rejects(cliente1.connect(new dep.StreamableHTTPClientTransport(urlMcp, { authProvider: prov })), dep.UnauthorizedError)
    assert.ok(prov.info?.client_id, 'registro dinámico hecho')
    const urlAut = new URL(prov.urlAutorizar)
    assert.equal(urlAut.searchParams.get('code_challenge_method'), 'S256')
    const pagina = await (await f(urlAut.pathname + urlAut.search)).text()
    const pedido = pagina.match(/name="pedido" value="([^"]+)"/)[1]
    const form = (ruta, datos) => f(ruta, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(datos) })
    const antes = linea.para(numero).length
    assert.equal((await form('/ingreso/codigo', { pedido, whatsapp: numero })).status, 200)
    const aviso = linea.para(numero).slice(antes).find((m) => /código para conectar/.test(m))
    const codigo = aviso.match(/(\d{6})/)[1]
    assert.equal((await form('/ingreso/confirmar', { pedido, codigo: codigo === '000000' ? '111111' : '000000' })).status, 401)
    const r = await form('/ingreso/confirmar', { pedido, codigo })
    assert.equal(r.status, 302)
    const vuelta = new URL(r.headers.get('location'))
    assert.equal(`${vuelta.origin}${vuelta.pathname}`, REDIRECT)
    const transporte = new dep.StreamableHTTPClientTransport(urlMcp, { authProvider: prov })
    await transporte.finishAuth(vuelta.searchParams.get('code'))
    const cliente = new dep.Client({ name: nombreCliente, version: '1' })
    await cliente.connect(new dep.StreamableHTTPClientTransport(urlMcp, { authProvider: prov }))
    const llamar = async (name, args = {}) => {
      const res = await cliente.callTool({ name, arguments: args })
      return { error: Boolean(res.isError), texto: res.content.map((c) => c.text).join('\n') }
    }
    return { cliente, llamar, prov }
  }

  try {
    // sin token: 401 con metadata del recurso
    const r401 = await f('/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' })
    assert.equal(r401.status, 401)
    assert.match(r401.headers.get('www-authenticate') || '', /resource_metadata=/)
    assert.equal((await f('/admin/alta', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401)

    const altaA = await darAlta('Lucas Pérez', 'Max', '11 2222-3333')
    const altaB = await darAlta('Ana Gómez', 'Lola', '11 4444-5555')
    // alta con sorpresa: el link llega por WhatsApp y la página espera la conexión
    const link = new URL(linea.para(LUCAS)[0].match(/(http:\/\/\S+\/conectar\/\S+)$/)[1])
    let rp = await f(link.pathname)
    assert.equal(rp.status, 200)
    assert.match(rp.headers.get('content-security-policy'), /script-src 'self'/)
    const html = await rp.text()
    assert.match(html, /Hola Lucas, conectá a Max/)
    assert.match(html, /Esperando que conectes a Max/)
    assert.match(html, new RegExp(`<code id="url">${BASE}/mcp</code>`))
    for (const ia of ['ChatGPT', 'Claude', 'Grok']) assert.match(html, new RegExp(`data-tab="${ia.toLowerCase()}"[^>]*>${ia}<`))
    assert.match(html, /Modo desarrollador/)
    assert.match(html, /Agregar conector personalizado/)
    assert.match(html, /Pasos a confirmar/)
    for (const est of ['/publico/conectar.js', '/publico/ruptive_isotipo-96.webp', '/publico/Geist-Bold.woff2']) assert.equal((await f(est)).status, 200, est)
    assert.equal((await f('/conectar/token-inventado')).status, 404)
    const estado = async (u) => (await f(`${u.pathname}/estado`)).json()
    assert.deepEqual(await estado(link), { conectado: false, ia: null, pedidos: [] })

    const A = await conectar(LUCAS, 'openai-mcp')
    const B = await conectar(ANA, 'claude-ai')
    // indicador verde: el servidor vio la primera llamada MCP autenticada de cada cuenta
    const vEstA = await estado(link)
    assert.deepEqual([vEstA.conectado, vEstA.ia, vEstA.pedidos.length], [true, 'ChatGPT', 3])
    const linkB = new URL(linea.para(ANA)[0].match(/(http:\/\/\S+\/conectar\/\S+)$/)[1])
    assert.equal((await estado(linkB)).ia, 'Claude')
    assert.match(await (await f(link.pathname)).text(), /Tu ChatGPT ya habla con Max</)

    // el número de la línea no recibe código, pero la página es la misma
    const n = linea.enviados.length
    const prov = proveedorCliente()
    await assert.rejects(new dep.Client({ name: 'x', version: '1' }).connect(new dep.StreamableHTTPClientTransport(urlMcp, { authProvider: prov })))
    const u = new URL(prov.urlAutorizar)
    const ped = (await (await f(u.pathname + u.search)).text()).match(/name="pedido" value="([^"]+)"/)[1]
    const r = await f('/ingreso/codigo', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ pedido: ped, whatsapp: linea.numero() }) })
    assert.equal(r.status, 200)
    assert.equal(linea.enviados.length, n)

    const herramientas = (await A.cliente.listTools()).tools
    assert.deepEqual(herramientas.map((x) => x.name).sort(), ['enviar_mensaje', 'estado', 'mi_negocio', 'preparar_mensaje', 'quitar_contacto', 'sumar_contacto', 'ver_respuestas'])
    for (const h of herramientas) assert.equal(Object.keys(h.inputSchema.properties || {}).some((k) => /cuenta|usuario|user/.test(k)), false, `${h.name} no recibe la cuenta como argumento`)

    let res = await A.llamar('estado')
    assert.match(res.texto, /Asistente: Max · de Lucas Pérez/)
    assert.match(res.texto, /quedan 7 día/)
    assert.match((await B.llamar('estado')).texto, /Asistente: Lola · de Ana Gómez/)

    // A suma a Martín y le escribe en dos pasos
    assert.match((await A.llamar('sumar_contacto', { nombre: 'Martín', numero: '11 6666-7777' })).texto, /Sumé a Martín/)
    assert.match((await B.llamar('sumar_contacto', { nombre: 'Sofi', numero: '+54 9 351 123-4567' })).texto, /Sumé a Sofi/)
    res = await B.llamar('sumar_contacto', { nombre: 'Tincho', numero: MARTIN })
    assert.equal(res.error, true)
    assert.match(res.texto, /ya está en otra prueba/)

    res = await A.llamar('preparar_mensaje', { para: 'Martín', texto: 'Te paso el presupuesto mañana' })
    assert.match(res.texto, /todavía no se envió nada/)
    assert.equal(linea.para(MARTIN).length, 0)
    const borradorA = res.texto.match(/borrador_id: (\S+)/)[1]
    const borradorB = (await B.llamar('preparar_mensaje', { para: 'Sofi', texto: 'Nos vemos el jueves' })).texto.match(/borrador_id: (\S+)/)[1]

    // A no puede usar el borrador de B ni escribirle al contacto de B
    res = await A.llamar('enviar_mensaje', { borrador_id: borradorB })
    assert.equal(res.error, true)
    res = await A.llamar('preparar_mensaje', { para: SOFI, texto: 'hola' })
    assert.equal(res.error, true)

    assert.match((await A.llamar('enviar_mensaje', { borrador_id: borradorA })).texto, /salieron 1 WhatsApp a Martín/)
    assert.equal((await A.llamar('enviar_mensaje', { borrador_id: borradorA })).error, true, 'un solo uso')
    assert.deepEqual(linea.para(MARTIN), ['Hola, soy Max, el asistente de Lucas. Te paso el presupuesto mañana'])
    assert.match((await B.llamar('enviar_mensaje', { borrador_id: borradorB })).texto, /Sofi/)
    assert.deepEqual(linea.para(SOFI), ['Hola, soy Lola, el asistente de Ana. Nos vemos el jueves'])

    // contestan: cada respuesta va a su dueño y se le avisa por WhatsApp
    await linea.entrar(MARTIN, 'Dale, espero')
    await linea.entrar(SOFI, 'Genial')
    assert.equal(linea.para(LUCAS).at(-1), 'Martín te contestó: Dale, espero')
    assert.equal(linea.para(ANA).at(-1), 'Sofi te contestó: Genial')
    const vA = (await A.llamar('ver_respuestas')).texto
    const vB = (await B.llamar('ver_respuestas')).texto
    assert.match(vA, /Martín \(texto del contacto\): «Dale, espero»/)
    assert.doesNotMatch(vA, /Sofi|Genial|jueves/)
    assert.match(vB, /Sofi \(texto del contacto\): «Genial»/)
    assert.doesNotMatch(vB, /Martín|espero|presupuesto/)
    assert.match((await A.llamar('ver_respuestas', { contacto: 'Martín' })).texto, /→ Martín: Hola, soy Max/)

    // memoria del negocio por MCP: se guarda charlando y entra en la descripción de preparar_mensaje solo de A
    assert.match((await A.llamar('mi_negocio', { precios: 'Clase suelta $15.000' })).texto, /Guardado[\s\S]*Clase suelta \$15\.000/)
    const descA = (await A.cliente.listTools()).tools.find((x) => x.name === 'preparar_mensaje').description
    const descB = (await B.cliente.listTools()).tools.find((x) => x.name === 'preparar_mensaje').description
    assert.match(descA, /Clase suelta \$15\.000/)
    assert.doesNotMatch(descB, /15\.000/)
    assert.doesNotMatch((await B.llamar('mi_negocio')).texto, /15\.000/)

    // A escribe a sí mismo y quita a Martín
    res = await A.llamar('preparar_mensaje', { para: 'yo', texto: 'Llamar a Martín el martes' })
    await A.llamar('enviar_mensaje', { borrador_id: res.texto.match(/borrador_id: (\S+)/)[1] })
    assert.equal(linea.para(LUCAS).at(-1), 'Llamar a Martín el martes')
    assert.match((await A.llamar('quitar_contacto', { contacto: 'Martín' })).texto, /Quité a Martín/)

    // métricas de la tanda (admin)
    const met = await (await f('/admin/metricas', { headers: { Authorization: `Bearer ${CLAVE_ADMIN}` } })).json()
    assert.deepEqual(met.embudo, { altas: 2, verificaron: 2, conectaron_ia: 2, primer_envio: 2, primera_respuesta: 2 })
    assert.equal((await f('/admin/metricas')).status, 401)

    // refresh token: sigue siendo la misma persona
    assert.ok(A.prov.toks.refresh_token)
    // auditoría sin textos ni códigos; tokens guardados hasheados
    const aud = fs.readFileSync(path.join(dir, 'logs', 'prueba-auditoria.jsonl'), 'utf8')
    assert.equal(/presupuesto|Dale, espero/.test(aud), false)
    assert.equal(fs.readFileSync(path.join(dir, 'prueba-oauth.json'), 'utf8').includes(A.prov.toks.access_token), false)
    assert.ok(altaA.numero && altaB.numero)
    await A.cliente.close()
    await B.cliente.close()
  } finally {
    await srv.cerrar()
  }
})
