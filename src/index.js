import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { crearAplicacion } from './app.js'
import { soltarCandado, textoOtraCopia, tomarCandado } from './candado.js'
import { crearTelegram } from './canales/telegram.js'
import { crearWhatsapp } from './canales/whatsapp.js'
import { crearWhatsappApi } from './canales/whatsapp-api.js'
import { leerConfig, revisarConfig } from './config.js'
import { enviarConEstilo } from './envio.js'
import { iniciarPanelMcp } from './mcp.js'
import { crearGuardia, crearPanel } from './panel.js'
import { crearRebote } from './rebote.js'

// npm run chatgpt: WhatsApp por QR + panel MCP para ChatGPT, en este mismo proceso.
const modoPanel = process.argv.includes('--chatgpt')
if (modoPanel) {
  process.env.WHATSAPP = 'true'
  process.env.WHATSAPP_MODO = 'qr'
  if (!process.env.MAX_POR_MENSAJE) process.env.MAX_POR_MENSAJE = '300'
  if (!String(process.env.MCP_CLAVE || '').trim()) {
    // Primera vez: se genera la clave, se guarda en .env y se muestra una sola vez.
    const clave = crypto.randomBytes(18).toString('base64url')
    fs.appendFileSync('.env', `\n# Clave del panel MCP (ChatGPT la pide al conectar)\nMCP_CLAVE=${clave}\n`, { mode: 0o600 })
    process.env.MCP_CLAVE = clave
    console.log(`\nClave del panel (guardala, no se vuelve a mostrar; quedó en .env como MCP_CLAVE):\n  ${clave}\n`)
  }
}

const config = leerConfig()
const problemas = revisarConfig(config)
if (config.telegram && !config.telegramToken) {
  console.error(problemas[0])
  process.exit(1)
}
if (config.whatsapp && config.whatsappModo === 'api' && !config.whatsappApi.activo) {
  console.error(problemas.find((linea) => linea.includes('WHATSAPP_MODO')))
  process.exit(1)
}
if (config.cerebro === 'anthropic' && !config.anthropicKey) {
  console.error(problemas.find((linea) => linea.includes('ANTHROPIC')) || 'Falta ANTHROPIC_API_KEY.')
  process.exit(1)
}

const canalesActivos = [config.telegram ? 'telegram' : '', config.whatsapp ? 'whatsapp' : ''].filter(Boolean)
if (!canalesActivos.length) {
  console.log('No hay canales activos. Para practicar: npm run simulador')
  console.log('Para Telegram: en .env poné TELEGRAM=true y el token de @BotFather, y después npm start.')
  process.exit(0)
}

// Una sola copia por carpeta: si ya hay otra corriendo, avisamos y salimos.
const candado = path.resolve(config.dirDatos, 'asistente.pid')
const lock = tomarCandado(candado)
if (!lock.ok) {
  console.error(textoOtraCopia(lock.pid))
  process.exit(1)
}
process.on('exit', () => soltarCandado(candado))

const canales = {}

function avisarYa(entrada, texto) {
  const canal = canales[entrada.canal]
  if (!canal) return
  return enviarConEstilo({ canal, destino: entrada.responderId || entrada.senderId, texto, config })
}

const app = await crearAplicacion({ canalesActivos, avisarYa })

async function entregar(respuestas) {
  for (const respuesta of respuestas) {
    const canal = canales[respuesta.canal]
    if (!canal) {
      app.log.info('sin_canal', { canal: respuesta.canal })
      continue
    }
    if (respuesta.texto) {
      await enviarConEstilo({ canal, destino: respuesta.destino, texto: respuesta.texto, config })
    }
    if (respuesta.archivo && typeof canal.enviarArchivo === 'function') {
      await canal.enviarArchivo(respuesta.destino, respuesta.archivo, respuesta.epigrafe || '')
    } else if (respuesta.archivo && !respuesta.texto) {
      await enviarConEstilo({
        canal,
        destino: respuesta.destino,
        texto: `Te armé el archivo ${String(respuesta.archivo).split('/').pop()}.`,
        config,
      })
    }
  }
}

// Mientras Claude piensa, Telegram/WhatsApp muestran "escribiendo…" (dura ~5 s, lo renovamos).
function mantenerEscribiendo(entrada) {
  const canal = canales[entrada.canal]
  if (!canal?.indicarEscribiendo) return () => {}
  const destino = entrada.responderId || entrada.senderId
  const tic = () => canal.indicarEscribiendo(destino).catch(() => {})
  tic()
  const timer = setInterval(tic, 4500)
  return () => clearInterval(timer)
}

async function despachar(entrada) {
  const parar = mantenerEscribiendo(entrada)
  try {
    const respuestas = await app.manejar(entrada)
    parar()
    await entregar(respuestas)
  } catch (error) {
    parar()
    app.log.error('mensaje', { mensaje: error.message })
    const canal = canales[entrada.canal]
    if (canal) {
      await enviarConEstilo({
        canal,
        destino: entrada.responderId || entrada.senderId,
        texto: 'Se me complicó procesar ese mensaje.',
        config,
      }).catch(() => {})
    }
  }
}

const rebote = crearRebote({
  esperaMs: config.debounceMensajesMs,
  esperaComandoMs: 250,
  onLote: despachar,
})

function onMensaje(entrada) {
  rebote.recibir(entrada)
}

if (config.telegram) {
  canales.telegram = crearTelegram({
    token: config.telegramToken,
    onMensaje,
    log: (mensaje) => app.log.error('telegram', { mensaje }),
    onError: (error) => {
      if (error.conflicto) console.error(`\n>>> ${error.message}\n`)
    },
  })
  console.log(config.ownerTelegramId
    ? 'Telegram escuchando. Escribile al bot desde tu Telegram. Para frenarlo: Ctrl-C.'
    : 'Telegram escuchando. Escribile /start al bot: te contesta "Tu ID es ...". (Más fácil: npm run setup)')
}

if (config.whatsapp && config.whatsappModo === 'api') {
  canales.whatsapp = await crearWhatsappApi({
    api: config.whatsappApi,
    clientes: config.whatsappClientes,
    duenio: config.ownerWhatsapp,
    onMensaje,
    log: (mensaje) => console.log(mensaje),
  })
  console.log(config.whatsappClientes
    ? 'WhatsApp API oficial: atiendo al dueño y a los clientes de WHATSAPP_CLIENTES.'
    : 'WhatsApp API oficial: por ahora solo te atiendo a vos (OWNER_WHATSAPP). Para clientes, completá WHATSAPP_CLIENTES en .env.')
} else if (config.whatsapp) {
  const whatsapp = await crearWhatsapp({
    dirSesion: app.dirs.sesionWhatsapp,
    clientes: config.whatsappClientes,
    duenio: config.ownerWhatsapp,
    onMensaje,
    log: (mensaje) => console.log(mensaje),
  })
  if (!whatsapp) {
    console.error('WhatsApp no está instalado a propósito, para que npm install tarde segundos.')
    console.error('Cuando quieras probarlo: npm install @whiskeysockets/baileys@6.7.24 qrcode-terminal pino@9')
    if (!config.telegram) process.exit(1)
  } else {
    canales.whatsapp = modoPanel
      ? crearGuardia({
        canal: whatsapp,
        config,
        rutaSalida: path.join(app.dirs.base, 'logs', 'salida.jsonl'),
        rutaCupo: path.join(app.dirs.base, 'panel-cupo.json'),
      })
      : whatsapp
    console.log('WhatsApp por QR no es oficial: usá un chip aparte, Meta puede bloquear el número.')
    console.log(config.whatsappClientes
      ? `WhatsApp: atiendo al dueño y a ${config.whatsappClientes === 'todos' ? 'cualquiera que escriba' : 'los números de WHATSAPP_CLIENTES'}.`
      : 'WhatsApp: por ahora solo te atiendo a vos (OWNER_WHATSAPP). Para clientes, completá WHATSAPP_CLIENTES en .env.')
  }
}

let panelMcp = null
if (modoPanel) {
  try {
    panelMcp = await iniciarPanelMcp({
      config,
      dirs: app.dirs,
      log: app.log,
      panelDe: ({ qrPng }) => crearPanel({
        app,
        canal: canales.whatsapp,
        entregar,
        config,
        rutaAuditoria: path.join(app.dirs.base, 'logs', 'panel-auditoria.jsonl'),
        rutaRecientes: path.join(app.dirs.base, 'panel-recientes.json'),
        qrPng,
      }),
    })
    console.log(`Panel MCP escuchando en http://127.0.0.1:${config.panel.puerto}/mcp (público: ${panelMcp.url}).`)
    console.log(config.panel.envioReal
      ? `Envío REAL. Solo a WA_PERMITIDOS (${config.panel.permitidos.length} número(s)), tope ${config.panel.topeDiario} por día.`
      : 'Envío SECO: no sale ningún WhatsApp, queda en data/logs/salida.jsonl. Para mandar de verdad: WA_ENVIO_REAL=true.')
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}

const reloj = setInterval(() => {
  app.revisarReloj().then(async (respuestas) => {
    for (const respuesta of respuestas) {
      const canal = canales[respuesta.canal]
      if (!canal) continue
      await enviarConEstilo({ canal, destino: respuesta.destino, texto: respuesta.texto, config })
    }
  }).catch((error) => app.log.error('reloj', { mensaje: error.message }))
}, 20000)

if (!config.ownerEmail) {
  console.log('OWNER_EMAIL está vacío. Igual tapo cualquier mail que no esté en reglas.md, pero conviene poner el de tu cuenta de Claude.')
}

function cerrar() {
  clearInterval(reloj)
  rebote.cerrar()
  canales.telegram?.cerrar()
  canales.whatsapp?.cerrar()
  panelMcp?.cerrar()
  process.exit(0)
}

process.on('SIGINT', cerrar)
process.on('SIGTERM', cerrar)
