// Servidor HTTP de la prueba gratis: MCP (Streamable HTTP, sin sesiones) + OAuth 2.1 con registro dinámico y PKCE.
// Cada persona entra con SU WhatsApp: le llega un código de 6 dígitos por la línea de prueba y el token queda atado a su cuenta.
import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { crearProveedor, cabecerasPagina, paginaMensaje, ESTILO, esc } from '../mcp-oauth.js'
import { anexarJsonl } from '../panel.js'
import { registrarHerramientasPrueba, INSTRUCCIONES } from './herramientas.js'
import { paginaConexion, CSP_CONEXION } from './pagina-conexion.js'

const MIN = 60_000
const hash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex')

// Callbacks aceptados además de ChatGPT (chatgpt.com/connector/oauth/<id>) y loopback, que ya acepta mcp-oauth.js.
export const REDIRECTS_PRUEBA = ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback']

export async function iniciarServidorPrueba({ motor, puerto, urlPublica, dirDatos, host = '127.0.0.1', redirectsPermitidos = REDIRECTS_PRUEBA, claveAdmin = '', log = console }) {
  const [{ default: express }, { McpServer }, { StreamableHTTPServerTransport }, router, bearer, errores, { z }] = await Promise.all([
    import('express'),
    import('@modelcontextprotocol/sdk/server/mcp.js'),
    import('@modelcontextprotocol/sdk/server/streamableHttp.js'),
    import('@modelcontextprotocol/sdk/server/auth/router.js'),
    import('@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js'),
    import('@modelcontextprotocol/sdk/server/auth/errors.js'),
    import('zod'),
  ])
  const base = new URL(urlPublica || `http://localhost:${puerto}`)
  const recurso = new URL('/mcp', base)
  const rutaAuditoria = path.join(dirDatos, 'logs', 'prueba-auditoria.jsonl')
  const auditar = (r) => anexarJsonl(rutaAuditoria, { t: new Date().toISOString(), ...r })

  const { proveedor, pedido, conceder } = crearProveedor({
    errores,
    archivoEstado: path.join(dirDatos, 'prueba-oauth.json'),
    recurso,
    existeUsuario: (id) => motor.existeCuenta(id),
    paginaAutorizar: ({ id, cliente }) => paginaNumero({ id, cliente }),
    scopePorDefecto: 'asistente',
    redirectsPermitidos,
    auditar: (r) => auditar({ herramienta: 'oauth', ...r }),
  })

  // ---------- ingreso con código por WhatsApp ----------
  const codigos = new Map() // pedido -> { cuenta, hash, exp, intentos }
  const enviosCodigo = new Map() // cuenta -> [ts]
  const fallasIp = new Map() // ip -> [ts]
  setInterval(() => {
    const t = Date.now()
    for (const [k, v] of codigos) if (v.exp < t) codigos.delete(k)
    for (const [k, v] of enviosCodigo) if (!v.some((x) => t - x < 60 * MIN)) enviosCodigo.delete(k)
    for (const [k, v] of fallasIp) if (!v.some((x) => t - x < 15 * MIN)) fallasIp.delete(k)
  }, 5 * MIN).unref()

  const app = express()
  app.set('trust proxy', 'loopback')
  app.disable('x-powered-by')
  app.get('/salud', (_req, res) => res.json({ ok: true }))
  app.use(router.mcpAuthRouter({ provider: proveedor, issuerUrl: base, resourceServerUrl: recurso, scopesSupported: ['asistente', 'offline_access'], resourceName: 'Asistente de prueba' }))
  app.get('/.well-known/oauth-protected-resource', (_req, res) => res.json({ resource: recurso.href, authorization_servers: [base.href], scopes_supported: ['asistente', 'offline_access'], resource_name: 'Asistente de prueba' }))

  const form = express.urlencoded({ extended: false, limit: '4kb' })
  app.post('/ingreso/codigo', form, async (req, res) => {
    res.set(cabecerasPagina())
    const { pedido: id, whatsapp } = req.body || {}
    const p = pedido(id)
    if (!p) return res.status(400).send(paginaMensaje('El pedido de ingreso venció. Volvé a conectar desde tu ChatGPT, Claude o Grok.'))
    const t = Date.now()
    const cuenta = motor.cuentaParaIngreso(whatsapp)
    if (cuenta) {
      const previos = (enviosCodigo.get(cuenta.id) || []).filter((x) => t - x < 60 * MIN)
      if (previos.length < 4) {
        const codigo = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
        codigos.set(String(id), { cuenta: cuenta.id, hash: hash(codigo), exp: t + 10 * MIN, intentos: 0 })
        enviosCodigo.set(cuenta.id, [...previos, t])
        await motor.mandarSistema(cuenta.id, `Tu código para conectar a ${cuenta.asistente}: ${codigo}. Vence en 10 minutos. Si no lo pediste, ignoralo.`)
        auditar({ herramienta: 'oauth', evento: 'codigo_enviado', cuenta: cuenta.id })
      } else {
        auditar({ herramienta: 'oauth', evento: 'codigo_tope', cuenta: cuenta.id })
      }
    } else {
      auditar({ herramienta: 'oauth', evento: 'codigo_sin_cuenta' })
    }
    // Misma respuesta exista o no la cuenta: no se puede averiguar qué números tienen prueba.
    res.status(200).send(paginaCodigo({ id, cliente: p.nombre }))
  })

  app.post('/ingreso/confirmar', form, (req, res) => {
    res.set(cabecerasPagina())
    const ip = req.ip || 'sin-ip'
    const t = Date.now()
    const { pedido: id, codigo } = req.body || {}
    const p = pedido(id)
    if (!p) return res.status(400).send(paginaMensaje('El pedido de ingreso venció. Volvé a conectar desde tu ChatGPT, Claude o Grok.'))
    const fallas = (fallasIp.get(ip) || []).filter((x) => t - x < 15 * MIN)
    if (fallas.length >= 10) return res.status(429).send(paginaMensaje('Demasiados intentos. Esperá 15 minutos.'))
    const c = codigos.get(String(id))
    const ok = c && c.exp >= t && c.intentos < 5 && crypto.timingSafeEqual(Buffer.from(c.hash), Buffer.from(hash(String(codigo || '').replace(/\D/g, ''))))
    if (!ok) {
      if (c) c.intentos += 1
      if (c && c.intentos >= 5) codigos.delete(String(id))
      fallasIp.set(ip, [...fallas, t])
      auditar({ herramienta: 'oauth', evento: 'codigo_fallido', ip })
      return res.status(401).send(paginaCodigo({ id, cliente: p.nombre, error: c && c.intentos < 5 ? 'Código incorrecto o vencido.' : 'Código vencido o con demasiados intentos. Volvé a empezar.' }))
    }
    codigos.delete(String(id))
    conceder(id, { id: c.cuenta, org_id: 'prueba' }, res, { ip })
  })

  // ---------- página de conexión guiada (link que llega por WhatsApp en el alta) ----------
  app.use('/publico', express.static(fileURLToPath(new URL('./publico/', import.meta.url)), { maxAge: '1h', index: false }))
  app.get('/conectar/:token', (req, res) => {
    res.set({ ...cabecerasPagina(), 'Content-Security-Policy': CSP_CONEXION })
    const vista = motor.vistaConexion(req.params.token)
    if (!vista) return res.status(404).send(paginaMensaje('Este link no es válido o la prueba ya no está activa.'))
    res.type('html').send(paginaConexion({ vista, token: req.params.token, urlMcp: recurso.href }))
  })
  app.get('/conectar/:token/estado', (req, res) => {
    res.set('Cache-Control', 'no-store')
    const vista = motor.vistaConexion(req.params.token)
    if (!vista) return res.status(404).json({ error: 'no encontrado' })
    res.json({ conectado: vista.conectado, ia: vista.ia, pedidos: vista.pedidos })
  })

  // ---------- admin (solo en loopback; la página pública de alta es de una fase siguiente) ----------
  const esAdmin = (req) => {
    const enviada = String(req.get('authorization') || '').replace(/^Bearer\s+/i, '')
    return claveAdmin.length >= 16 && enviada.length === claveAdmin.length && crypto.timingSafeEqual(Buffer.from(enviada), Buffer.from(claveAdmin))
  }
  app.get('/admin/metricas', (req, res) => {
    if (!esAdmin(req)) return res.status(401).json({ error: 'no autorizado' })
    res.set('Cache-Control', 'no-store').json(motor.metricas())
  })
  app.post('/admin/alta', express.json({ limit: '8kb' }), (req, res) => {
    if (!esAdmin(req)) return res.status(401).json({ error: 'no autorizado' })
    try {
      res.json(motor.alta(req.body || {}))
    } catch (error) {
      res.status(400).json({ error: error.message })
    }
  })

  // ---------- MCP ----------
  const auth = bearer.requireBearerAuth({ verifier: proveedor, resourceMetadataUrl: router.getOAuthProtectedResourceMetadataUrl(recurso) })
  app.post('/mcp', auth, express.json({ limit: '256kb' }), async (req, res) => {
    const cuenta = req.auth?.extra?.user_id
    // La primera llamada autenticada prende el indicador verde de la página de conexión.
    try { motor.registrarActividad(cuenta, (req.body?.method === 'initialize' && req.body.params?.clientInfo?.name) || req.auth?.extra?.client) } catch (error) { log.error?.('actividad', error.message) }
    const servidor = new McpServer({ name: 'asistente-prueba', title: 'Asistente de WhatsApp (prueba)', version: '0.2.0' }, { instructions: INSTRUCCIONES })
    registrarHerramientasPrueba(servidor, { motor, z, auditar, cuenta })
    const transporte = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    res.on('close', () => { transporte.close(); servidor.close() })
    try {
      await servidor.connect(transporte)
      await transporte.handleRequest(req, res, req.body)
    } catch (error) {
      log.error?.('mcp', error.message)
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Error interno' }, id: null })
    }
  })
  const noPermitido = (_req, res) => res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Método no permitido' }, id: null })
  app.get('/mcp', auth, noPermitido)
  app.delete('/mcp', auth, noPermitido)

  return new Promise((resolve, reject) => {
    // Express 5 llama al callback también con error (ej. puerto ocupado).
    const server = app.listen(puerto, host, (error) => {
      if (error) return reject(error)
      resolve({ server, url: recurso.href, puerto: server.address().port, cerrar: () => new Promise((r) => { server.close(r); server.closeAllConnections?.() }) })
    })
    server.on('error', reject)
  })
}

function pagina(titulo, cuerpo) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Asistente de prueba · ${esc(titulo)}</title><style>${ESTILO}</style></head><body><main>${cuerpo}</main></body></html>`
}

function paginaNumero({ id, cliente, error }) {
  return pagina('Conectar', `<h1>Conectar tu asistente</h1>
<p><b>${esc(cliente)}</b> quiere manejar tu asistente de WhatsApp de prueba: ver tus contactos y respuestas y mandar mensajes con tu confirmación.</p>
${error ? `<p class="err">${esc(error)}</p>` : ''}
<form method="post" action="/ingreso/codigo">
<input type="hidden" name="pedido" value="${esc(id)}">
<label for="w">Tu WhatsApp (el que usaste en el alta)</label><input id="w" name="whatsapp" inputmode="tel" autocomplete="tel" placeholder="11 2345-6789" required>
<button type="submit">Mandame el código</button></form>`)
}

function paginaCodigo({ id, cliente, error }) {
  return pagina('Código', `<h1>Revisá tu WhatsApp</h1>
<p>Si ese número tiene una prueba activa, te llegó un código de 6 dígitos desde la línea de prueba. Si no llega, fijate de haber mandado antes el mensaje de alta.</p>
<p>Conectando: <b>${esc(cliente)}</b></p>
${error ? `<p class="err">${esc(error)}</p>` : ''}
<form method="post" action="/ingreso/confirmar">
<input type="hidden" name="pedido" value="${esc(id)}">
<label for="c">Código</label><input id="c" name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required>
<button type="submit">Conectar</button></form>`)
}
