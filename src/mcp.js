// Servidor MCP del panel del dueño (para conectarlo como conector personalizado de ChatGPT).
// Streamable HTTP sin sesiones + OAuth 2.1 de un solo usuario (la clave es MCP_CLAVE del .env).
// Corre en el mismo proceso que WhatsApp: lo arranca src/index.js con --chatgpt (npm run chatgpt).
import crypto from 'node:crypto'
import path from 'node:path'
import { crearProveedor } from './mcp-oauth.js'
import { ErrorPanel } from './panel.js'

export const TEXTO_INSTALAR_MCP = 'npm install --no-save @modelcontextprotocol/sdk@^1.32 express@^5 zod@^4 qrcode@^1.5 @whiskeysockets/baileys@6.7.24 qrcode-terminal pino@9'

async function cargarDependencias() {
  try {
    const [express, mcp, http, router, bearer, errores, zod] = await Promise.all([
      import('express'),
      import('@modelcontextprotocol/sdk/server/mcp.js'),
      import('@modelcontextprotocol/sdk/server/streamableHttp.js'),
      import('@modelcontextprotocol/sdk/server/auth/router.js'),
      import('@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js'),
      import('@modelcontextprotocol/sdk/server/auth/errors.js'),
      import('zod'),
    ])
    let qrcode = null
    try { qrcode = (await import('qrcode')).default } catch {}
    return { express: express.default, McpServer: mcp.McpServer, Transporte: http.StreamableHTTPServerTransport, router, bearer, errores, z: zod.z, qrcode }
  } catch {
    return null
  }
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export function registrarHerramientas(servidor, { panel, z }) {
  const envolver = (nombre, fn) => async (args) => {
    try {
      const r = await fn(args || {})
      const content = [{ type: 'text', text: r.texto }]
      if (r.imagen) content.push({ type: 'image', data: r.imagen, mimeType: 'image/png' })
      return { content }
    } catch (error) {
      const texto = error instanceof ErrorPanel ? error.message : `No se pudo: ${error.message}`
      return { content: [{ type: 'text', text: texto }], isError: true }
    }
  }
  const soloLectura = { readOnlyHint: true, destructiveHint: false, openWorldHint: false }

  servidor.registerTool('whatsapp_estado', {
    title: 'Estado de WhatsApp',
    description: 'Dice si el WhatsApp del asistente está conectado y con qué número, el modo (aprobar o auto), si el envío es real o seco, cuántos mensajes quedan hoy y cuántos borradores hay pendientes. Si falta vincular, devuelve el QR (imagen y un link de un solo uso que se actualiza solo). Llamala primero.',
    inputSchema: {},
    annotations: soloLectura,
  }, envolver('whatsapp_estado', () => panel.estadoWhatsapp()))

  servidor.registerTool('chats_recientes', {
    title: 'Chats recientes',
    description: 'Lista las charlas de WhatsApp con clientes, de la más nueva a la más vieja: número, hora, último mensaje y si tiene borradores pendientes.',
    inputSchema: { limite: z.number().int().min(1).max(50).optional().describe('Cuántos chats (10 por defecto)') },
    annotations: soloLectura,
  }, envolver('chats_recientes', (a) => panel.chats(a)))

  servidor.registerTool('leer_chat', {
    title: 'Leer un chat',
    description: 'Muestra los últimos mensajes de la charla con un número (cliente y asistente, con hora).',
    inputSchema: {
      numero: z.string().min(6).max(30).describe('Número con código de país, por ejemplo 5491122334455'),
      limite: z.number().int().min(1).max(100).optional().describe('Cuántos mensajes (20 por defecto)'),
    },
    annotations: soloLectura,
  }, envolver('leer_chat', (a) => panel.leerChat(a)))

  servidor.registerTool('pendientes', {
    title: 'Borradores pendientes',
    description: 'Lista los borradores que armó el asistente y esperan aprobación del dueño: id, número, qué escribió el cliente, el borrador partido en mensajes y el motivo por el que no salió solo.',
    inputSchema: {},
    annotations: soloLectura,
  }, envolver('pendientes', () => panel.pendientes()))

  const idPendiente = z.number().int().min(1).describe('Id del borrador, como lo muestra pendientes (sin #)')
  const escribe = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }

  servidor.registerTool('aprobar_pendiente', {
    title: 'Aprobar un borrador',
    description: 'Manda al cliente el borrador tal cual (igual que /aprobar). Solo cuando el dueño lo pidió en esta charla. Respeta WA_PERMITIDOS, el tope diario y el modo seco.',
    inputSchema: { id: idPendiente },
    annotations: escribe,
  }, envolver('aprobar_pendiente', (a) => panel.aprobar(a)))

  servidor.registerTool('rechazar_pendiente', {
    title: 'Rechazar un borrador',
    description: 'Descarta el borrador y le manda al cliente el aviso corto de que por ahora no se le puede confirmar (igual que /rechazar). Solo cuando el dueño lo pidió.',
    inputSchema: { id: idPendiente },
    annotations: { ...escribe, destructiveHint: true },
  }, envolver('rechazar_pendiente', (a) => panel.rechazar(a)))

  servidor.registerTool('editar_pendiente', {
    title: 'Editar y mandar un borrador',
    description: 'Manda al cliente el texto final que da el dueño en lugar del borrador, y el asistente lo guarda como ejemplo para aprender (igual que /editar). Solo con el texto que el dueño aprobó.',
    inputSchema: { id: idPendiente, texto: z.string().min(1).max(2000).describe('Texto final, tal cual lo aprobó el dueño') },
    annotations: escribe,
  }, envolver('editar_pendiente', (a) => panel.editar(a)))

  servidor.registerTool('cambiar_modo', {
    title: 'Cambiar el modo',
    description: 'aprobar: todo borrador espera al dueño. auto: el asistente contesta solo los temas seguros de reglas.md; lo sensible igual espera aprobación.',
    inputSchema: { modo: z.enum(['aprobar', 'auto']) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, envolver('cambiar_modo', (a) => panel.cambiarModo(a)))

  servidor.registerTool('enviar_whatsapp', {
    title: 'Mandar un WhatsApp',
    description: 'Manda un mensaje nuevo a un número, en dos pasos. 1) Sin confirmacion: devuelve la vista previa exacta (partida en mensajes de hasta 300 caracteres) y un código; no envía nada. 2) Mostrale la vista previa al dueño y, solo si dice que sí, llamá de nuevo con el mismo número, el mismo texto y confirmacion=<código>. El código vence en 5 minutos y sirve una vez. No repite el mismo texto al mismo número en 10 minutos.',
    inputSchema: {
      numero: z.string().min(8).max(30).describe('Número con código de país, por ejemplo 5491122334455'),
      texto: z.string().min(1).max(2000).describe('Texto a mandar'),
      confirmacion: z.string().min(4).max(12).optional().describe('Código que devolvió la vista previa. Omitir en el primer paso.'),
    },
    annotations: escribe,
  }, envolver('enviar_whatsapp', (a) => panel.enviarWhatsapp(a)))
}

// Links de un solo uso para ver el QR en el navegador. El primero que lo abre se queda con una cookie
// de 3 minutos para que la página se actualice sola (el QR cambia cada ~20 s).
export function crearLinksQr({ ahora = () => Date.now(), venceMs = 3 * 60_000 } = {}) {
  const tokens = new Map()
  const sesiones = new Map()
  const limpiar = () => {
    const t = ahora()
    for (const [k, v] of tokens) if (v < t) tokens.delete(k)
    for (const [k, v] of sesiones) if (v < t) sesiones.delete(k)
  }
  return {
    nuevo() {
      limpiar()
      const token = crypto.randomBytes(24).toString('base64url')
      tokens.set(token, ahora() + venceMs)
      return token
    },
    canjear(token) {
      limpiar()
      const vence = tokens.get(String(token || ''))
      if (!vence) return null
      tokens.delete(String(token))
      const sesion = crypto.randomBytes(24).toString('base64url')
      sesiones.set(sesion, vence)
      return sesion
    },
    valida(sesion) {
      limpiar()
      return sesiones.has(String(sesion || ''))
    },
  }
}

function cookieDe(req, nombre) {
  const m = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${nombre}=([^;]+)`))
  return m ? m[1] : ''
}

export async function iniciarPanelMcp({ panelDe, config, dirs, log = console }) {
  const dep = await cargarDependencias()
  if (!dep) {
    throw new Error(`Faltan las dependencias del panel. Instalalas con:\n${TEXTO_INSTALAR_MCP}`)
  }
  const { express, McpServer, Transporte, router, bearer, errores, z, qrcode } = dep
  const opciones = config.panel
  if (!opciones.clave || opciones.clave.length < 16) throw new Error('MCP_CLAVE falta o es corta (mínimo 16 caracteres).')
  const base = new URL(opciones.urlPublica || `http://localhost:${opciones.puerto}`)
  const recurso = new URL('/mcp', base)
  const auditoria = path.join(dirs.base, 'logs', 'panel-auditoria.jsonl')
  const { anexarJsonl } = await import('./panel.js')
  const auditar = (r) => anexarJsonl(auditoria, { t: new Date().toISOString(), ...r })

  const linksQr = crearLinksQr()
  const qrPng = async (texto) => {
    const salida = {}
    if (qrcode) salida.png = (await qrcode.toBuffer(texto, { type: 'png', width: 360, margin: 2 })).toString('base64')
    salida.link = `${base.href.replace(/\/$/, '')}/qr?t=${linksQr.nuevo()}`
    return salida
  }
  const panel = panelDe({ qrPng })

  const { proveedor, manejarIngreso } = crearProveedor({
    errores,
    archivoEstado: path.join(dirs.base, 'mcp-oauth.json'),
    recurso,
    usuarios: { duenio: { id: 'duenio', org_id: 'local', clave: opciones.clave } },
    redirectsPermitidos: [],
    auditar: (r) => auditar({ herramienta: 'oauth', ...r }),
  })

  const app = express()
  app.set('trust proxy', 'loopback')
  app.disable('x-powered-by')
  app.get('/salud', (_req, res) => res.json({ ok: true }))
  app.use(router.mcpAuthRouter({
    provider: proveedor,
    issuerUrl: base,
    resourceServerUrl: recurso,
    scopesSupported: ['panel', 'offline_access'],
    resourceName: 'Asistente de WhatsApp',
  }))
  const metadataRecurso = { resource: recurso.href, authorization_servers: [base.href], scopes_supported: ['panel', 'offline_access'], resource_name: 'Asistente de WhatsApp' }
  app.get('/.well-known/oauth-protected-resource', (_req, res) => res.json(metadataRecurso))
  app.post('/login', express.urlencoded({ extended: false, limit: '4kb' }), manejarIngreso)

  const cabeceras = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' }
  app.get('/qr', (req, res) => {
    res.set(cabeceras)
    let sesion = cookieDe(req, 'qr_sesion')
    if (!linksQr.valida(sesion)) {
      sesion = linksQr.canjear(req.query.t)
      if (!sesion) return res.status(403).type('html').send('<p style="font-family:system-ui">Link vencido o ya usado. Pedile a ChatGPT el estado de WhatsApp de nuevo.</p>')
      res.cookie?.('qr_sesion', sesion, { httpOnly: true, sameSite: 'strict', maxAge: 3 * 60_000, path: '/qr' })
    }
    res.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'")
    res.type('html').send(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="15"><title>QR de WhatsApp</title>
<style>body{font-family:system-ui;background:#0b0b0c;color:#eee;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;margin:0}img{background:#fff;border-radius:12px;padding:8px;width:320px;height:320px}</style></head>
<body><h1 style="font-size:18px">Escaneá con el celular del chip de prueba</h1><img src="/qr/imagen.png?${Date.now()}" alt="QR"><p>WhatsApp &gt; Dispositivos vinculados &gt; Vincular. Se actualiza solo.</p></body></html>`)
  })
  app.get('/qr/imagen.png', async (req, res) => {
    res.set(cabeceras)
    if (!linksQr.valida(cookieDe(req, 'qr_sesion'))) return res.status(403).end()
    const estado = panel.canalEstado?.() || {}
    if (estado.conectado) return res.status(410).type('text').send('Ya está conectado.')
    if (!estado.qr || !qrcode) return res.status(404).end()
    res.type('png').send(await qrcode.toBuffer(estado.qr, { type: 'png', width: 360, margin: 2 }))
  })

  const auth = bearer.requireBearerAuth({ verifier: proveedor, resourceMetadataUrl: router.getOAuthProtectedResourceMetadataUrl(recurso) })
  app.post('/mcp', auth, express.json({ limit: '256kb' }), async (req, res) => {
    const servidor = new McpServer({ name: 'asistente-whatsapp', title: 'Asistente de WhatsApp', version: '0.1.0' }, {
      instructions: 'Panel del dueño de un asistente de WhatsApp. Empezá con whatsapp_estado. Leé con chats_recientes, leer_chat y pendientes. Nunca mandes ni apruebes nada que el dueño no haya pedido en esta charla. enviar_whatsapp es en dos pasos: primero vista previa, después confirmación con el código.',
    })
    registrarHerramientas(servidor, { panel, z })
    const transporte = new Transporte({ sessionIdGenerator: undefined, enableJsonResponse: true })
    res.on('close', () => { transporte.close(); servidor.close() })
    try {
      await servidor.connect(transporte)
      await transporte.handleRequest(req, res, req.body)
    } catch (error) {
      log.error?.('mcp', { mensaje: error.message })
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Error interno' }, id: null })
    }
  })
  const noPermitido = (_req, res) => res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Método no permitido' }, id: null })
  app.get('/mcp', auth, noPermitido)
  app.delete('/mcp', auth, noPermitido)

  return new Promise((resolve, reject) => {
    const server = app.listen(opciones.puerto, '127.0.0.1', () => resolve({ server, url: recurso.href, cerrar: () => server.close() }))
    server.on('error', reject)
  })
}
