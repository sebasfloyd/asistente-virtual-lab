// Servidor HTTP de la prueba gratis: MCP (Streamable HTTP, sin sesiones) + OAuth 2.1 con registro dinámico y PKCE.
// Cada persona entra con SU WhatsApp: le llega UN código de 6 dígitos por la línea de prueba y el token queda atado a su cuenta.
// Ese mismo código verifica un alta pendiente; un número sin alta la hace ahí mismo después del código.
import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { crearProveedor, cabecerasPagina, esc } from '../mcp-oauth.js'
import { anexarJsonl } from '../panel.js'
import { registrarHerramientasPrueba, INSTRUCCIONES } from './herramientas.js'
import { paginaConexion, paginaNumero, paginaCodigo, paginaAlta, paginaAviso, paginaAgenda, paginaVueltaAgenda, CSP_CONEXION, CSP_INGRESO, CSP_AGENDA } from './pagina-conexion.js'
import { ErrorPrueba, normalizarTelefono } from './telefono.js'

const MIN = 60_000
const hash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex')

// Callbacks aceptados además de ChatGPT (chatgpt.com/connector/oauth/<id>) y loopback, que ya acepta mcp-oauth.js.
// Claude y Grok. Grok no publica su callback y cambió con el tiempo: van los que reportaron otros servidores (dic 2026).
// Si Grok manda otro, el rechazo queda auditado como registro_rechazado con la URI exacta.
export const REDIRECTS_PRUEBA = [
  'https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback',
  'https://grok.com/connectors/oauth/callback', 'https://grok.com/connectors-oauth-exchange-code/',
  'https://www.cursor.com/agents/mcp/oauth/callback',
]

export async function iniciarServidorPrueba({ motor, linea = null, puerto, urlPublica, dirDatos, host = '127.0.0.1', redirectsPermitidos = REDIRECTS_PRUEBA, claveAdmin = '', claveAlta = '', permitirSimular = false, log = console }) {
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
    cabecerasAutorizar: { 'Content-Security-Policy': CSP_INGRESO },
    scopePorDefecto: 'asistente',
    redirectsPermitidos,
    auditar: (r) => auditar({ herramienta: 'oauth', ...r }),
  })

  // ---------- ingreso con UN código por WhatsApp ----------
  // El mismo código autoriza la IA y, si hace falta, verifica el alta (pendiente) o habilita el alta ahí mismo (número nuevo).
  const codigos = new Map() // pedido -> { tipo, cuenta, numero, hash, exp, intentos }
  const verificados = new Map() // pedido -> { numero, exp }: número nuevo que ya pasó el código y falta el alta
  const enviosCodigo = new Map() // número -> [ts]
  const enviosIp = new Map() // ip -> [ts]
  let enviosNuevos = [] // códigos a números sin alta (toda la línea): protege a la línea de que la usen para escribirle a cualquiera
  const fallasIp = new Map() // ip -> [ts]
  setInterval(() => {
    const t = Date.now()
    for (const [k, v] of codigos) if (v.exp < t) codigos.delete(k)
    for (const [k, v] of verificados) if (v.exp < t) verificados.delete(k)
    for (const mapa of [enviosCodigo, enviosIp]) for (const [k, v] of mapa) if (!v.some((x) => t - x < 60 * MIN)) mapa.delete(k)
    for (const [k, v] of fallasIp) if (!v.some((x) => t - x < 15 * MIN)) fallasIp.delete(k)
    enviosNuevos = enviosNuevos.filter((x) => t - x < 60 * MIN)
  }, 5 * MIN).unref()
  const TOPE_NUEVOS_HORA = 30
  const VENCIDO = 'Pasó mucho tiempo y el pedido de conexión venció.'
  const VOLVER = 'Volvé a ChatGPT, Claude o Grok y tocá Conectar otra vez.'
  const vencido = (res) => res.status(400).send(paginaAviso(VENCIDO, { titulo: 'Empecemos de nuevo', ayuda: VOLVER }))

  const app = express()
  app.set('trust proxy', 'loopback')
  app.disable('x-powered-by')
  app.get('/salud', (_req, res) => res.json({ ok: true }))
  app.use(router.mcpAuthRouter({ provider: proveedor, issuerUrl: base, resourceServerUrl: recurso, scopesSupported: ['asistente', 'offline_access'], resourceName: 'Asistente de prueba' }))
  app.get('/.well-known/oauth-protected-resource', (_req, res) => res.json({ resource: recurso.href, authorization_servers: [base.href], scopes_supported: ['asistente', 'offline_access'], resource_name: 'Asistente de prueba' }))

  const cabecerasIngreso = { ...cabecerasPagina(), 'Content-Security-Policy': CSP_INGRESO }
  const form = express.urlencoded({ extended: false, limit: '4kb' })
  app.post('/ingreso/codigo', form, async (req, res) => {
    res.set(cabecerasIngreso)
    const { pedido: id, whatsapp } = req.body || {}
    const p = pedido(id)
    if (!p) return vencido(res)
    try { normalizarTelefono(whatsapp) } catch {
      return res.status(400).send(paginaNumero({ id, cliente: p.nombre, whatsapp: String(whatsapp || '').slice(0, 40), error: 'Ese número no parece completo. Escribilo con la característica, por ejemplo 11 2345-6789.' }))
    }
    const t = Date.now()
    const ip = req.ip || 'sin-ip'
    const op = motor.opcionIngreso(whatsapp)
    const porIp = (enviosIp.get(ip) || []).filter((x) => t - x < 60 * MIN)
    if (op && porIp.length < 10) {
      const previos = (enviosCodigo.get(op.numero) || []).filter((x) => t - x < 60 * MIN)
      const nuevoSinCupo = op.tipo === 'nueva' && enviosNuevos.filter((x) => t - x < 60 * MIN).length >= TOPE_NUEVOS_HORA
      if (previos.length < 4 && !nuevoSinCupo) {
        const codigo = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
        codigos.set(String(id), { tipo: op.tipo, cuenta: op.cuenta || null, numero: op.numero, hash: hash(codigo), exp: t + 10 * MIN, intentos: 0 })
        verificados.delete(String(id))
        enviosCodigo.set(op.numero, [...previos, t])
        enviosIp.set(ip, [...porIp, t])
        if (op.tipo === 'nueva') enviosNuevos.push(t)
        await motor.mandarCodigoIngreso(op, codigo)
        auditar({ herramienta: 'oauth', evento: 'codigo_enviado', tipo: op.tipo, cuenta: op.cuenta || undefined })
      } else {
        auditar({ herramienta: 'oauth', evento: 'codigo_tope', tipo: op.tipo, cuenta: op.cuenta || undefined })
      }
    } else {
      auditar({ herramienta: 'oauth', evento: op ? 'codigo_tope_ip' : 'codigo_sin_opcion' })
    }
    // Misma respuesta en todos los casos: no se puede averiguar qué números tienen prueba.
    res.status(200).send(paginaCodigo({ id }))
  })

  app.post('/ingreso/otro', form, (req, res) => {
    res.set(cabecerasIngreso)
    const p = pedido(req.body?.pedido)
    if (!p) return vencido(res)
    res.send(paginaNumero({ id: req.body.pedido, cliente: p.nombre }))
  })

  app.post('/ingreso/confirmar', form, (req, res) => {
    res.set(cabecerasIngreso)
    const ip = req.ip || 'sin-ip'
    const t = Date.now()
    const { pedido: id, codigo } = req.body || {}
    const p = pedido(id)
    if (!p) return vencido(res)
    const fallas = (fallasIp.get(ip) || []).filter((x) => t - x < 15 * MIN)
    if (fallas.length >= 10) return res.status(429).send(paginaAviso('Hubo demasiados intentos con códigos que no coinciden.', { titulo: 'Esperá un rato', ayuda: 'Probá de nuevo en 15 minutos.' }))
    const c = codigos.get(String(id))
    const ok = c && c.exp >= t && c.intentos < 5 && crypto.timingSafeEqual(Buffer.from(c.hash), Buffer.from(hash(String(codigo || '').replace(/\D/g, ''))))
    if (!ok) {
      if (c) c.intentos += 1
      if (c && c.intentos >= 5) codigos.delete(String(id))
      fallasIp.set(ip, [...fallas, t])
      auditar({ herramienta: 'oauth', evento: 'codigo_fallido', ip })
      return res.status(401).send(paginaCodigo({ id, error: c && c.intentos < 5 ? 'Ese código no coincide o ya venció. Fijate el último que te llegó.' : 'El código venció o tuvo demasiados intentos. Pedí uno nuevo con otro intento.' }))
    }
    codigos.delete(String(id))
    if (c.tipo === 'nueva') {
      verificados.set(String(id), { numero: c.numero, exp: t + 15 * MIN })
      auditar({ herramienta: 'oauth', evento: 'numero_verificado_sin_alta' })
      return res.send(paginaAlta({ id, cliente: p.nombre }))
    }
    let cuenta = c.cuenta
    if (c.tipo === 'pendiente') {
      try { cuenta = motor.activarPorIngreso(c.cuenta) } catch (error) {
        return res.status(400).send(paginaAviso(error.message, { titulo: 'No pudimos activar tu asistente', ayuda: VOLVER }))
      }
      auditar({ herramienta: 'oauth', evento: 'alta_verificada', cuenta })
    }
    if (c.tipo === 'pendiente') motor.mandarGuia(cuenta).catch((error) => log.error?.('guia', error.message))
    conceder(id, { id: cuenta, org_id: 'prueba' }, res, { ip })
  })

  app.post('/ingreso/alta', form, (req, res) => {
    res.set(cabecerasIngreso)
    const { pedido: id, nombre, asistente } = req.body || {}
    const p = pedido(id)
    const v = verificados.get(String(id || ''))
    if (!p || !v || v.exp < Date.now()) return vencido(res)
    let cuenta
    try {
      cuenta = motor.altaDesdeIA({ nombre, asistente, whatsapp: v.numero })
    } catch (error) {
      const msj = error instanceof ErrorPrueba ? error.message : 'No pudimos crear tu asistente. Probá de nuevo.'
      auditar({ herramienta: 'oauth', evento: 'alta_ia_rechazada' })
      return res.status(400).send(paginaAlta({ id, cliente: p.nombre, error: msj, nombre: String(nombre || '').slice(0, 60), asistente: String(asistente || '').slice(0, 30) }))
    }
    verificados.delete(String(id))
    auditar({ herramienta: 'oauth', evento: 'alta_ia', cuenta })
    motor.mandarGuia(cuenta).catch((error) => log.error?.('guia', error.message))
    conceder(id, { id: cuenta, org_id: 'prueba' }, res, { ip: req.ip || 'sin-ip' })
  })

  // ---------- página de conexión guiada (link que llega por WhatsApp en el alta) ----------
  app.use('/publico', express.static(fileURLToPath(new URL('./publico/', import.meta.url)), { maxAge: '1h', index: false }))
  app.get('/conectar/:token', (req, res) => {
    res.set({ ...cabecerasPagina(), 'Content-Security-Policy': CSP_CONEXION })
    const vista = motor.vistaConexion(req.params.token)
    if (!vista) return res.status(404).send(paginaAviso('Este link no es válido o tu prueba ya no está activa.', { titulo: 'Link no disponible', ayuda: 'Si te trabaste, escribile a tu asistente por WhatsApp y lo vemos.' }))
    res.type('html').send(paginaConexion({ vista, token: req.params.token, urlMcp: recurso.href }))
  })
  app.get('/conectar/:token/estado', (req, res) => {
    res.set('Cache-Control', 'no-store')
    const vista = motor.vistaConexion(req.params.token)
    if (!vista) return res.status(404).json({ error: 'no encontrado' })
    res.json({ conectado: vista.conectado, ia: vista.ia, pedidos: vista.pedidos })
  })

  // ---------- agenda: permiso de Google Calendar (solo si está configurada) ----------
  if (motor.agenda) {
    const cabecerasAgenda = { ...cabecerasPagina(), 'Content-Security-Policy': CSP_AGENDA }
    const GALLETA = '__Host-agenda' // con este prefijo el navegador exige Secure, Path=/ y sin Domain
    const galletaDe = (req) => String(req.get('cookie') || '').split(/;\s*/).find((x) => x.startsWith(`${GALLETA}=`))?.slice(GALLETA.length + 1) || ''
    const opciones = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' }
    const sinLink = (res) => res.status(404).send(paginaAviso('Este link no es válido o tu prueba ya no está activa.', { titulo: 'Link no disponible', ayuda: 'Pedile a tu asistente por WhatsApp que te mande uno nuevo.' }))
    app.get('/agenda/google/vuelta', async (req, res) => {
      res.set(cabecerasAgenda).clearCookie(GALLETA, opciones)
      const uno = (x) => (typeof x === 'string' ? x.slice(0, 2048) : '')
      const r = await motor.agenda.volver({ estado: uno(req.query.state), codigo: uno(req.query.code), error: uno(req.query.error), galleta: galletaDe(req) })
      auditar({ herramienta: 'agenda', evento: r.ok ? 'conectada' : `vuelta_${r.motivo}` })
      res.status(r.ok || r.motivo === 'cancelado' ? 200 : 400).send(paginaVueltaAgenda(r))
    })
    app.get('/agenda/:token', (req, res) => {
      res.set(cabecerasAgenda)
      const vista = motor.agenda.vista(req.params.token)
      if (!vista) return sinLink(res)
      res.send(paginaAgenda({ vista, token: req.params.token }))
    })
    // El permiso arranca con el botón (POST): la vista previa del link en WhatsApp no arranca nada.
    app.post('/agenda/:token/permiso', (req, res) => {
      res.set(cabecerasAgenda)
      const vista = motor.agenda.vista(req.params.token)
      if (!vista) return sinLink(res)
      const r = motor.agenda.iniciar(req.params.token)
      if (!r) return res.redirect(303, `/agenda/${encodeURIComponent(req.params.token)}`)
      res.cookie(GALLETA, r.galleta, { ...opciones, maxAge: 15 * MIN }).redirect(303, r.url)
    })
  }

  // ---------- admin (solo en loopback; la página pública de alta es de una fase siguiente) ----------
  const claveIgual = (enviada, clave) => clave.length >= 16 && enviada.length === clave.length && crypto.timingSafeEqual(Buffer.from(enviada), Buffer.from(clave))
  const bearer_ = (req) => String(req.get('authorization') || '').replace(/^Bearer\s+/i, '')
  const esAdmin = (req) => claveIgual(bearer_(req), claveAdmin)
  // /admin/qr se abre desde el navegador: usuario cualquiera, contraseña = clave de admin (Basic).
  const esAdminBasic = (req) => {
    const m = String(req.get('authorization') || '').match(/^Basic\s+(.+)$/i)
    if (!m) return false
    const dec = Buffer.from(m[1], 'base64').toString('utf8')
    return claveIgual(dec.slice(dec.indexOf(':') + 1), claveAdmin)
  }
  const estadoLinea = () => ({ ...(linea?.estado?.() || { conectado: false }), cola_invitaciones: motor.colaInvitaciones() })

  // Alta desde el formulario de ruptiveai.com/asistente (servidor a servidor, con clave compartida).
  app.post('/api/alta', express.json({ limit: '8kb' }), async (req, res) => {
    if (!claveIgual(bearer_(req), claveAlta)) return res.status(401).json({ error: 'no autorizado' })
    const b = req.body || {}
    try {
      const r = await motor.altaWeb({ nombre: b.nombre, whatsapp: b.whatsapp, asistente: b.asistente, que_hace: b.que_hace ?? b.negocio, precios: b.precios, como_hablo: b.como_hablo })
      auditar({ herramienta: 'alta_web', ok: true, cuenta: r.cuenta, invitacion: r.invitacion })
      res.json({ ok: true, invitacion: r.invitacion, asistente: r.asistente })
    } catch (error) {
      auditar({ herramienta: 'alta_web', ok: false, error: error.message.slice(0, 160) })
      res.status(/ya (tiene|usó)|otra prueba/.test(error.message) ? 409 : 400).json({ ok: false, error: error.message })
    }
  })

  app.get('/admin/qr', async (req, res) => {
    res.set({ ...cabecerasPagina(), 'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'" })
    if (!esAdminBasic(req)) return res.status(401).set('WWW-Authenticate', 'Basic realm="asistente-prueba", charset="UTF-8"').send('no autorizado')
    const e = estadoLinea()
    let img = ''
    if (!e.conectado && e.qr) {
      try { img = await (await import('qrcode')).default.toDataURL(e.qr, { width: 360, margin: 2 }) } catch {}
    }
    const fila = (k, v) => `<p><span>${esc(k)}</span><b>${esc(v)}</b></p>`
    res.type('html').send(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="10"><title>Línea de prueba</title>
<style>body{font-family:system-ui;background:#fff;color:#0b0b0c;max-width:460px;margin:0 auto;padding:24px}h1{font-size:22px}p{display:flex;justify-content:space-between;border-bottom:1px solid #e9e9ee;margin:0;padding:10px 0}span{color:#5b5b66}img{display:block;margin:18px auto;width:320px;height:320px}.ok{color:#12a150}.no{color:#f56300}</style></head><body>
<h1>Línea de prueba</h1>
${fila('Estado', e.conectado ? 'Conectada' : (e.sesionCerrada ? 'Sesión cerrada: borrar la sesión y volver a vincular' : (e.qr ? 'Esperando que escanees el QR' : (e.error || 'Conectando…'))))}
${fila('Número', e.numero || '-')}
${fila('Envío', e.envioReal ? 'REAL' : 'SECO (no sale nada; queda en logs/salida-seca.jsonl)')}
${fila('Invitaciones en cola', String(e.cola_invitaciones))}
${img ? `<img src="${img}" alt="QR"><p style="display:block;text-align:center;border:0">WhatsApp del chip → Dispositivos vinculados → Vincular un dispositivo. Se actualiza cada 10 s.</p>` : ''}
</body></html>`)
  })
  app.get('/admin/estado', (req, res) => {
    if (!esAdmin(req)) return res.status(401).json({ error: 'no autorizado' })
    const { qr, ...resto } = estadoLinea()
    res.set('Cache-Control', 'no-store').json({ ...resto, hay_qr: Boolean(qr) })
  })
  // Para probar sin chip: simula que alguien le escribe a la línea. Solo con PRUEBA_PERMITIR_SIMULAR=true.
  app.post('/admin/simular', express.json({ limit: '8kb' }), async (req, res) => {
    if (!permitirSimular || !esAdmin(req)) return res.status(404).json({ error: 'no disponible' })
    res.json(await motor.recibir({ numero: req.body?.numero, texto: req.body?.texto }))
  })
  // Mensaje del equipo a una persona de la prueba, por su asistente. Queda en su charla, con estado de entrega.
  app.post('/admin/mensaje', express.json({ limit: '8kb' }), async (req, res) => {
    if (!esAdmin(req)) return res.status(404).json({ error: 'no existe' })
    const { cuenta, partes } = req.body || {}
    if (!Array.isArray(partes) || !partes.length || partes.length > 5 || partes.some((p) => typeof p !== 'string' || !p.trim() || p.length > 300)) return res.status(400).json({ error: 'partes: de 1 a 5 textos de hasta 300 caracteres' })
    try { return res.json({ ok: await motor.contestar(String(cuenta || ''), partes) }) } catch (e) { return res.status(400).json({ error: e.message }) }
  })
  app.post('/admin/baja', express.json({ limit: '8kb' }), (req, res) => {
    if (!esAdmin(req)) return res.status(401).json({ error: 'no autorizado' })
    try { res.json({ borradas: motor.bajaPorNumero(req.body?.whatsapp) }) } catch (error) { res.status(400).json({ error: error.message }) }
  })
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
