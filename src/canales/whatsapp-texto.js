export function esJidIgnorado(jid) {
  const id = String(jid || '')
  return !id || id === 'status@broadcast' || id.endsWith('@g.us') || id.endsWith('@newsletter')
}

export function textoPlano(message) {
  if (!message) return ''
  const interno = message.ephemeralMessage?.message || message.viewOnceMessage?.message || message
  return (interno.conversation || interno.extendedTextMessage?.text || '').trim()
}

// Vacío: no se atiende a nadie salvo al dueño. "todos": a cualquiera. Si no, números separados por coma.
export function atiendeNumeros(numeros, { clientes = '', duenio = '' } = {}) {
  const lista = String(clientes || '').trim().toLowerCase()
  if (lista === 'todos') return true
  const permitidos = [...lista.split(','), String(duenio || '')].map((n) => n.replace(/\D/g, '')).filter((n) => n.length >= 8)
  return numeros.map((n) => String(n || '').replace(/\D/g, '')).filter(Boolean).some((n) => permitidos.includes(n))
}

export function atiendeWhatsapp(mensaje, opciones = {}) {
  const numero = (jid) => {
    const s = String(jid || '')
    return s.endsWith('@s.whatsapp.net') ? s.split('@')[0].split(':')[0] : ''
  }
  const key = mensaje?.key || {}
  return atiendeNumeros([key.remoteJid, key.senderPn, key.remoteJidAlt].map(numero), opciones)
}

// Audios, fotos y otros adjuntos como una marca de texto ("[audio]", "[foto] pie de foto"), para no perderlos
// en silencio. Solo con adjuntos=true: el asistente que conversa con IA sigue recibiendo únicamente texto.
export function marcaDeAdjunto(message) {
  if (!message) return ''
  const m = message.ephemeralMessage?.message || message.viewOnceMessage?.message || message.viewOnceMessageV2?.message || message
  const pie = (x) => String(x?.caption || '').trim()
  const con = (marca, extra) => (extra ? `${marca} ${extra}` : marca)
  if (m.audioMessage) return '[audio]'
  if (m.imageMessage) return con('[foto]', pie(m.imageMessage))
  if (m.videoMessage) return con('[video]', pie(m.videoMessage))
  if (m.documentMessage || m.documentWithCaptionMessage) {
    const doc = m.documentMessage || m.documentWithCaptionMessage?.message?.documentMessage || {}
    return con(`[documento${doc.fileName ? `: ${doc.fileName}` : ''}]`, pie(doc))
  }
  if (m.stickerMessage) return '[sticker]'
  if (m.locationMessage || m.liveLocationMessage) return '[ubicación]'
  const tarjeta = m.contactMessage || m.contactsArrayMessage?.contacts?.[0]
  if (tarjeta) {
    const tel = String(tarjeta.vcard || '').match(/waid=(\d{8,15})/)?.[1]
    return tel ? `[contacto: ${String(tarjeta.displayName || 'sin nombre').replace(/[[\]\n]/g, ' ').trim().slice(0, 40)}, +${tel}]` : '[contacto]'
  }
  return ''
}

export function textoDeWhatsapp(mensaje, { adjuntos = false } = {}) {
  if (!mensaje || mensaje.key?.fromMe) return null
  const jid = mensaje.key?.remoteJid || ''
  if (esJidIgnorado(jid)) return null
  const texto = textoPlano(mensaje.message) || (adjuntos ? marcaDeAdjunto(mensaje.message) : '')
  if (!texto) return null
  return { canal: 'whatsapp', senderId: jid, responderId: jid, texto }
}
