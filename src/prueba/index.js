// npm run prueba: servidor de la prueba gratis (motor + MCP/OAuth + línea + cron de recordatorios).
// PRUEBA_LINEA=simulada (por defecto) no usa WhatsApp: lo que entra se escribe en esta terminal ("<número> <texto>")
// y lo que sale se muestra acá. PRUEBA_LINEA=baileys vincula un chip por QR (PRUEBA_ENVIO_REAL=true para que salga de verdad).
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { crearAlmacen } from './almacen.js'
import { crearMotor } from './motor.js'
import { crearLineaSimulada, crearLineaBaileys } from './linea.js'
import { crearCharla, crearTranscriptor } from './charla.js'
import { crearAgenda } from './agenda.js'
import { iniciarServidorPrueba } from './servidor.js'

const env = process.env
const dirDatos = path.resolve(env.PRUEBA_DIR || 'data/prueba')
fs.mkdirSync(dirDatos, { recursive: true, mode: 0o700 })
const log = (evento, datos = {}) => console.log(new Date().toISOString(), evento, JSON.stringify(datos))

// Clave de admin para dar altas (npm run prueba:alta). Se crea sola y queda en un archivo 0600.
const archivoClave = path.join(dirDatos, 'admin.key')
let claveAdmin = env.PRUEBA_CLAVE_ADMIN || ''
if (!claveAdmin) {
  try { claveAdmin = fs.readFileSync(archivoClave, 'utf8').trim() } catch {
    claveAdmin = crypto.randomBytes(24).toString('base64url')
    fs.writeFileSync(archivoClave, claveAdmin, { mode: 0o600 })
  }
}

const tipoLinea = env.PRUEBA_LINEA || 'simulada'
const linea = tipoLinea === 'baileys'
  ? await crearLineaBaileys({ dirSesion: path.join(dirDatos, 'sesion-whatsapp'), envioReal: env.PRUEBA_ENVIO_REAL === 'true', rutaSeco: path.join(dirDatos, 'logs', 'salida-seca.jsonl'), log: (m) => log('whatsapp', { m }) })
  : crearLineaSimulada({ numero: env.PRUEBA_NUMERO_LINEA || '5491100000000' })

const puerto = Number(env.PRUEBA_PUERTO || 8820)
const config = { urlBase: env.PRUEBA_URL_PUBLICA || `http://localhost:${puerto}`, textos_aprobados: env.PRUEBA_TEXTOS_APROBADOS !== 'false', misiones: env.PRUEBA_MISIONES === 'true', onboarding: env.PRUEBA_ONBOARDING === 'true', adminWhatsapp: env.PRUEBA_ADMIN_WHATSAPP || '' }
if (env.PRUEBA_TOPE_LINEA) config.topeLineaDia = Number(env.PRUEBA_TOPE_LINEA)
if (env.PRUEBA_TOPE_USUARIO) config.topeUsuarioDia = Number(env.PRUEBA_TOPE_USUARIO)
// Agenda: solo para estos WhatsApp (separados por coma). Sin la variable, para todos.
if (env.PRUEBA_AGENDA_HABILITADAS !== undefined) config.agendaHabilitadas = env.PRUEBA_AGENDA_HABILITADAS.split(',').map((x) => x.trim()).filter(Boolean)
if (tipoLinea === 'simulada') config.pausaMs = [0, 0]

// Charla por WhatsApp: sin PRUEBA_IA_URL y PRUEBA_IA_CLAVE el asistente contesta igual, con un texto fijo.
const charla = env.PRUEBA_IA_URL && env.PRUEBA_IA_CLAVE
  ? crearCharla({ url: env.PRUEBA_IA_URL, clave: env.PRUEBA_IA_CLAVE, ...(env.PRUEBA_IA_MODELO ? { modelo: env.PRUEBA_IA_MODELO } : {}) })
  : null
const transcribir = charla ? crearTranscriptor({ url: env.PRUEBA_IA_URL, clave: env.PRUEBA_IA_CLAVE, ...(env.PRUEBA_IA_MODELO_AUDIO ? { modelo: env.PRUEBA_IA_MODELO_AUDIO } : {}) }) : null
// Agenda (Google Calendar): se prende solo con las tres variables y con la charla. Mal configurada no frena la prueba: queda apagada.
let agenda = null
if (charla && env.PRUEBA_GOOGLE_ID && env.PRUEBA_GOOGLE_SECRETO && env.PRUEBA_AGENDA_CLAVE) {
  try {
    agenda = crearAgenda({ id: env.PRUEBA_GOOGLE_ID, secreto: env.PRUEBA_GOOGLE_SECRETO, clave: env.PRUEBA_AGENDA_CLAVE, urlVuelta: `${config.urlBase.replace(/\/$/, '')}/agenda/google/vuelta` })
  } catch (e) { log('agenda_apagada', { error: e.message }) }
}
const motor = crearMotor({ almacen: crearAlmacen(path.join(dirDatos, 'prueba.json')), linea, config, log, charla, transcribir, agenda })
linea.alRecibir((m) => motor.recibir(m))

const servidor = await iniciarServidorPrueba({ motor, linea, puerto, urlPublica: env.PRUEBA_URL_PUBLICA, dirDatos, claveAdmin, claveAlta: env.PRUEBA_ALTA_CLAVE || '', permitirSimular: env.PRUEBA_PERMITIR_SIMULAR === 'true', log: console })
console.log(`Prueba gratis: MCP en ${servidor.url} · línea ${tipoLinea}${config.textos_aprobados ? ' · textos aprobados' : ' · textos APAGADOS (ayuda y toques no salen)'}${config.misiones ? ' · misiones prendidas' : ''}${config.onboarding && charla ? ' · bienvenida paso a paso' : ''}${charla ? ' · charla con IA' : ' · charla SIN IA'}${agenda ? ' · agenda de Google' : ''}${config.adminWhatsapp ? ` · bandeja → ${config.adminWhatsapp}` : ' · bandeja: solo se guarda'}${tipoLinea === 'baileys' ? (env.PRUEBA_ENVIO_REAL === 'true' ? ' (envío REAL)' : ' (modo seco)') : ''} · datos en ${dirDatos}`)

const cron = setInterval(() => motor.tareasPeriodicas().then((h) => h.length && log('cron', { hechos: h.length })).catch((e) => log('cron_error', { e: e.message })), 30_000)
cron.unref()

// Consola de la línea simulada (solo con terminal; bajo pm2 no hay stdin).
if (tipoLinea === 'simulada' && process.stdin.isTTY) {
  const enviar = linea.enviar.bind(linea)
  linea.enviar = async (numero, texto) => { await enviar(numero, texto); console.log(`  → WhatsApp a ${numero}: ${texto}`) }
  console.log('Línea simulada. Para simular que alguien escribe: <número> <texto>   (ej. 5491122223333 hola ABC123)')
  readline.createInterface({ input: process.stdin }).on('line', async (l) => {
    const m = l.trim().match(/^(\+?\d[\d\s-]{6,}?)\s+(.+)$/)
    if (!m) return console.log('Formato: <número> <texto>')
    const r = await motor.recibir({ numero: m[1], texto: m[2] })
    console.log(`  (entrante: ${r.tipo})`)
  })
}

for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { linea.cerrar?.(); await servidor.cerrar(); process.exit(0) })
