import { atiendeWhatsapp, esJidIgnorado, textoDeWhatsapp } from './whatsapp-texto.js'
import { aWhatsapp } from '../formato.js'

export { esJidIgnorado, textoDeWhatsapp }

// qrEnTerminal=false: no imprime el QR en ASCII (servidores con pm2: el QR se ve en una página de admin).
export async function crearWhatsapp({ dirSesion, onMensaje, log = () => {}, clientes = '', duenio = '', qrEnTerminal = true, adjuntos = false, onEntrega = null }) {
  let baileys
  let qrcode
  let pino
  try {
    baileys = await import('@whiskeysockets/baileys')
    qrcode = await import('qrcode-terminal')
    pino = await import('pino')
  } catch {
    return null
  }

  const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = baileys
  // La versión de WhatsApp Web que trae Baileys envejece y el servidor deja de mandar el QR: se pide la actual.
  let version
  try {
    version = (await fetchLatestBaileysVersion?.())?.version
  } catch {}
  let parado = false
  let sock = null
  let intento = 0
  const vistos = new Set()
  // Últimos enviados (id -> contenido): WhatsApp los vuelve a pedir si el otro teléfono no pudo descifrar.
  const enviados = new Map()
  // Chats que llegan como "@lid" (sin número): se guarda su número real para el panel y la guardia.
  const lids = new Map()
  // Para el panel del dueño: si está conectado, con qué número, y el último QR si falta vincular.
  const situacion = { conectado: false, numero: '', qr: '', qrDesde: 0, sesionCerrada: false }

  async function conectar() {
    if (parado) return
    const { state, saveCreds } = await useMultiFileAuthState(dirSesion)
    const hacerLogger = pino.default ?? pino
    const qr = qrcode.default ?? qrcode
    sock = makeWASocket({
      ...(version ? { version } : {}),
      auth: state,
      logger: hacerLogger({ level: 'silent' }),
      syncFullHistory: false,
      markOnlineOnConnect: false,
      getMessage: async (key) => enviados.get(key?.id),
    })
    sock.ev.on('creds.update', saveCreds)
    sock.ev.on('connection.update', (update) => {
      if (update.qr) {
        if (qrEnTerminal) {
          log('WhatsApp: escaneá el QR con un chip aparte (Ajustes → Dispositivos vinculados).')
          qr.generate(update.qr, { small: true })
        } else if (!situacion.qr) log('WhatsApp: falta vincular el chip (hay QR nuevo para escanear).')
        situacion.qr = update.qr
        situacion.qrDesde = Date.now()
      }
      if (update.connection === 'open') {
        intento = 0
        situacion.conectado = true
        situacion.qr = ''
        situacion.sesionCerrada = false
        situacion.numero = String(sock?.user?.id || '').split('@')[0].split(':')[0]
        log('WhatsApp conectado.')
      }
      if (update.connection === 'close') {
        situacion.conectado = false
        const codigo = update.lastDisconnect?.error?.output?.statusCode
        if (codigo === DisconnectReason.loggedOut) {
          log('WhatsApp cerró la sesión. Borrá data/sesion-whatsapp y volvé a escanear.')
          situacion.sesionCerrada = true
          return
        }
        if (parado) return
        const espera = Math.min(30000, 1000 * 2 ** intento)
        intento += 1
        setTimeout(conectar, espera)
      }
    })
    // Acuses de lo que mandamos: 0 error, 3 entregado, 4 leído, 5 reproducido.
    sock.ev.on('messages.update', (cambios) => {
      for (const { key, update } of cambios || []) {
        const n = update?.status
        const estado = n === 0 ? 'fallo' : n === 3 ? 'entregado' : n >= 4 ? 'leido' : ''
        if (onEntrega && key?.fromMe && key.id && estado) onEntrega({ id: key.id, estado })
      }
    })
    sock.ev.on('messages.upsert', async (evento) => {
      if (evento.type !== 'notify') return
      for (const mensaje of evento.messages || []) {
        const entrada = textoDeWhatsapp(mensaje, { adjuntos })
        if (!entrada || !atiendeWhatsapp(mensaje, { clientes, duenio })) continue
        const k = mensaje.key || {}
        const real = [k.senderPn, k.remoteJidAlt].find((j) => String(j || '').endsWith('@s.whatsapp.net'))
        if (String(k.remoteJid || '').endsWith('@lid') && real) lids.set(k.remoteJid, String(real).split('@')[0].split(':')[0])
        if (lids.size > 2000) lids.delete(lids.keys().next().value)
        const id = mensaje.key?.id
        if (id && vistos.has(id)) continue
        if (id) vistos.add(id)
        if (vistos.size > 500) vistos.delete(vistos.values().next().value)
        const nota = adjuntos && (mensaje.message?.ephemeralMessage?.message || mensaje.message)?.audioMessage
        if (nota) entrada.audio = { segundos: Number(nota.seconds) || 0, bytes: Number(nota.fileLength) || 0, tipo: String(nota.mimetype || 'audio/ogg'), bajar: () => baileys.downloadMediaMessage(mensaje, 'buffer', {}) }
        await onMensaje(entrada)
      }
    })
  }

  await conectar()
  return {
    nombre: 'whatsapp',
    estado() {
      return { ...situacion }
    },
    numeroDe(jid) {
      return lids.get(String(jid || '')) || String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '')
    },
    async indicarEscribiendo(jid) {
      if (!sock) return
      await sock.sendPresenceUpdate('composing', jid)
    },
    async enviar(jid, texto) {
      if (!sock) throw new Error('WhatsApp no está conectado.')
      const m = await sock.sendMessage(jid, { text: aWhatsapp(texto) })
      const id = m?.key?.id
      if (id && m.message) {
        enviados.set(id, m.message)
        if (enviados.size > 500) enviados.delete(enviados.keys().next().value)
      }
      await sock.sendPresenceUpdate('paused', jid).catch(() => {})
      return id
    },
    // true/false si el número tiene WhatsApp; null si no se pudo averiguar.
    async existe(numero) {
      try {
        const r = await sock.onWhatsApp(numero)
        return Array.isArray(r) ? r.some((x) => x.exists) : null
      } catch { return null }
    },
    // Documento adjunto (ej. el PDF de la guía): va como archivo, no como link.
    async enviarDocumento(jid, { buffer, fileName, mimetype = 'application/pdf', caption = '' }) {
      if (!sock) throw new Error('WhatsApp no está conectado.')
      await sock.sendMessage(jid, { document: buffer, mimetype, fileName, ...(caption ? { caption: aWhatsapp(caption) } : {}) })
    },
    cerrar() {
      parado = true
      sock?.end?.()
    },
  }
}
