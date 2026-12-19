// npm run prueba:simulador: página tipo WhatsApp para probar a Max de punta a punta (Empezar de cero → invitación →
// bienvenida paso a paso → mensaje a un contacto → respuesta → conectar la IA), con el motor de producción y la misma
// IA de la charla, pero con datos y línea aparte (simulador.js). Proceso propio, puerto propio (8831 en 127.0.0.1):
// no toca al servidor de la prueba (servidor.js) ni a su almacén, sus métricas o su línea.
// Entra con su propia clave (SIMULADOR_CLAVE; si no está, la de admin de la prueba, PRUEBA_CLAVE_ADMIN). Tras 5 claves mal por IP, corta. Tope de mensajes por día: SIMULADOR_TOPE_DIA (150).
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { crearSimulador } from './simulador.js'
import { crearCharla } from './charla.js'
import { PAGINA, PAGINA_ENTRAR, APP_JS, APP_CSS } from './simulador-pagina.js'

const DIA = 24 * 60 * 60_000
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
const FUENTES = new Set(['Geist-Regular.woff2', 'Geist-SemiBold.woff2', 'Geist-Bold.woff2'])
const PUBLICO = fileURLToPath(new URL('./publico/', import.meta.url))

const igual = (a, b) => typeof a === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))

export async function iniciarSimuladorWeb({ simulador, clave, puerto = 8831, host = '127.0.0.1', base = '/simulador', seguro = 'auto', log = console }) {
  if (!clave || clave.length < 10) throw new Error('El simulador necesita SIMULADOR_CLAVE o PRUEBA_CLAVE_ADMIN (10 caracteres o más).')
  const firma = crypto.createHmac('sha256', clave).update('simulador-sesion').digest()
  const galleta = (exp) => `${exp}.${crypto.createHmac('sha256', firma).update(String(exp)).digest('base64url')}`
  const fallas = new Map() // ip -> [ts]

  function autorizado(req) {
    const v = String(req.headers.cookie || '').split(/;\s*/).find((x) => x.startsWith('simulador='))?.slice(10) || ''
    const exp = Number(v.split('.')[0])
    return Number.isFinite(exp) && exp > Date.now() && igual(v, galleta(exp))
  }
  const ipDe = (req) => String(req.headers['x-real-ip'] || req.socket.remoteAddress || '')
  const esHttps = (req) => (seguro === 'auto' ? req.headers['x-forwarded-proto'] === 'https' : Boolean(seguro))

  function mandar(res, estado, cuerpo, tipo = 'application/json; charset=utf-8', extra = {}) {
    res.writeHead(estado, { 'content-type': tipo, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': CSP, ...extra })
    res.end(typeof cuerpo === 'string' || Buffer.isBuffer(cuerpo) ? cuerpo : JSON.stringify(cuerpo))
  }
  async function leer(req, max = 16_384) {
    let largo = 0
    const partes = []
    for await (const p of req) { largo += p.length; if (largo > max) throw Object.assign(new Error('demasiado grande'), { estado: 413 }); partes.push(p) }
    return Buffer.concat(partes).toString('utf8')
  }
  async function leerJson(req) {
    if (!/^application\/json/.test(String(req.headers['content-type'] || ''))) throw Object.assign(new Error('falta JSON'), { estado: 415 })
    try { return JSON.parse((await leer(req)) || '{}') } catch (e) { if (e.estado) throw e; throw Object.assign(new Error('JSON inválido'), { estado: 400 }) }
  }

  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x')
    const p = url.pathname
    try {
      if (p === base) return mandar(res, 301, '', 'text/plain', { location: `${base}/` })
      if (!p.startsWith(`${base}/`)) return mandar(res, 404, { error: 'no existe' })
      const r = p.slice(base.length)
      if (r === '/app.css') return mandar(res, 200, APP_CSS, 'text/css; charset=utf-8')
      if (r.startsWith('/fuentes/') && FUENTES.has(r.slice(9))) return mandar(res, 200, fs.readFileSync(PUBLICO + r.slice(9)), 'font/woff2', { 'cache-control': 'max-age=86400' })

      if (r === '/entrar' && req.method === 'POST') {
        const ip = ipDe(req)
        const recientes = (fallas.get(ip) || []).filter((x) => x > Date.now() - 10 * 60_000)
        if (recientes.length >= 5) return mandar(res, 429, PAGINA_ENTRAR({ base, error: 'Demasiados intentos. Probá en 10 minutos.' }), 'text/html; charset=utf-8')
        const enviada = new URLSearchParams(await leer(req, 2048)).get('clave') || ''
        if (!igual(enviada, clave)) {
          fallas.set(ip, [...recientes, Date.now()])
          return mandar(res, 401, PAGINA_ENTRAR({ base, error: 'Clave incorrecta.' }), 'text/html; charset=utf-8')
        }
        const exp = Date.now() + 7 * DIA
        return mandar(res, 303, '', 'text/plain', { location: `${base}/`, 'set-cookie': `simulador=${galleta(exp)}; Path=${base}; HttpOnly; SameSite=Strict; Max-Age=${7 * 24 * 3600}${esHttps(req) ? '; Secure' : ''}` })
      }

      if (!autorizado(req)) {
        if (r === '/' && req.method === 'GET') return mandar(res, 200, PAGINA_ENTRAR({ base }), 'text/html; charset=utf-8')
        return mandar(res, 401, { error: 'no autorizado' })
      }

      if (r === '/' && req.method === 'GET') return mandar(res, 200, PAGINA({ base }), 'text/html; charset=utf-8')
      if (r === '/app.js') return mandar(res, 200, APP_JS, 'text/javascript; charset=utf-8')
      if (r === '/salir' && req.method === 'POST') return mandar(res, 303, '', 'text/plain', { location: `${base}/`, 'set-cookie': `simulador=; Path=${base}; HttpOnly; SameSite=Strict; Max-Age=0` })
      if (r === '/api/estado' && req.method === 'GET') return mandar(res, 200, simulador.vista(Number(url.searchParams.get('desde')) || 0))

      const doc = r.match(/^\/doc\/(\d{1,4})$/)
      if (doc && req.method === 'GET') {
        const d = simulador.documento(doc[1])
        if (!d || !fs.existsSync(d.archivo)) return mandar(res, 404, { error: 'no está' })
        return mandar(res, 200, fs.readFileSync(d.archivo), 'application/pdf', { 'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(d.nombre)}` })
      }
      // Los links de conexión que manda Max apuntan a la prueba de verdad; en la página se cambian por este aviso.
      if (/^\/conectar\/[\w-]{1,100}$/.test(r) && req.method === 'GET') {
        return mandar(res, 200, PAGINA_ENTRAR({ base, aviso: 'Esta es la página de conexión, simulada. Para seguir el camino, volvé al chat y tocá "Simular: conectó ChatGPT" o "Claude" en el menú.' }), 'text/html; charset=utf-8')
      }

      if (req.method === 'POST' && r.startsWith('/api/')) {
        const b = await leerJson(req)
        if (r === '/api/empezar') return mandar(res, 200, await simulador.empezar({ nombre: typeof b.nombre === 'string' ? b.nombre : undefined }))
        if (r === '/api/escribir') return mandar(res, 200, await simulador.escribir({ quien: typeof b.quien === 'string' ? b.quien : 'persona', texto: typeof b.texto === 'string' ? b.texto : '' }))
        if (r === '/api/adelantar') return mandar(res, 200, await simulador.adelantar(b.minutos))
        if (r === '/api/conectar-ia') return mandar(res, 200, simulador.conectarIA(typeof b.ia === 'string' ? b.ia : 'ChatGPT'))
      }
      return mandar(res, 404, { error: 'no existe' })
    } catch (error) {
      if (!error.estado) log.error?.('simulador_error', error.message)
      return mandar(res, error.estado || 400, { error: error.message })
    }
  })
  await new Promise((ok, mal) => { servidor.once('error', mal); servidor.listen(puerto, host, ok) })
  const cron = setInterval(() => simulador.tic().catch((e) => log.error?.('simulador_cron', e.message)), 30_000)
  cron.unref()
  return {
    url: `http://${host}:${servidor.address().port}${base}/`,
    puerto: servidor.address().port,
    cerrar: () => { clearInterval(cron); return new Promise((ok) => servidor.close(() => ok())) },
  }
}

// Arranque directo (pm2 o npm run prueba:simulador). Solo lee las variables de la IA, la clave y los textos:
// nunca PRUEBA_DIR, PRUEBA_LINEA ni PRUEBA_ENVIO_REAL (no tiene ni archivo ni línea de verdad).
// pm2 lo corre desde su contenedor (process.argv[1] no es este archivo): por eso simulador.config.cjs pone SIMULADOR_ARRANCAR=1.
if (process.env.SIMULADOR_ARRANCAR === '1' || process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const env = process.env
  const modelo = env.SIMULADOR_IA_MODELO || env.PRUEBA_IA_MODELO
  const charla = env.PRUEBA_IA_URL && env.PRUEBA_IA_CLAVE ? crearCharla({ url: env.PRUEBA_IA_URL, clave: env.PRUEBA_IA_CLAVE, ...(modelo ? { modelo } : {}) }) : null
  const config = {
    urlBase: env.PRUEBA_URL_PUBLICA || 'https://prueba.ruptiveai.com',
    textos_aprobados: env.PRUEBA_TEXTOS_APROBADOS !== 'false',
    misiones: env.PRUEBA_MISIONES === 'true',
  }
  const simulador = crearSimulador({ charla, config, topeDia: Number(env.SIMULADOR_TOPE_DIA) || 150, log: (evento, datos) => console.log(new Date().toISOString(), 'motor', evento, JSON.stringify(datos || {})) })
  const web = await iniciarSimuladorWeb({ simulador, clave: env.SIMULADOR_CLAVE || env.PRUEBA_CLAVE_ADMIN || '', puerto: Number(env.SIMULADOR_PUERTO) || 8831, host: env.SIMULADOR_HOST || '127.0.0.1', seguro: env.SIMULADOR_HTTPS === 'true' ? true : 'auto' })
  console.log(`Simulador de WhatsApp en ${web.url} · ${charla ? `IA de la charla (${modelo || 'modelo por defecto'})` : 'SIN IA: guion fijo'} · línea simulada, datos en memoria`)
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await web.cerrar(); process.exit(0) })
}
