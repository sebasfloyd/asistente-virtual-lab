import { partesParaEnviar, pausaPorLargo } from './estilo.js'

const dormirDefault = (ms) => new Promise((resolve) => { setTimeout(resolve, Math.max(0, ms)) })

// Corta un texto en trozos de hasta `max` caracteres sin partir palabras (salvo una palabra más larga que max).
export function cortarEn(texto, max) {
  const limpio = String(texto || '').trim()
  if (!max || limpio.length <= max) return limpio ? [limpio] : []
  const out = []
  let resto = limpio
  while (resto.length > max) {
    const ventana = resto.slice(0, max + 1)
    let corte = Math.max(ventana.lastIndexOf('\n'), ventana.lastIndexOf('. ') + 1, ventana.lastIndexOf('? ') + 1, ventana.lastIndexOf('! ') + 1)
    if (corte < max * 0.4) corte = ventana.lastIndexOf(' ')
    if (corte <= 0) corte = max
    out.push(resto.slice(0, corte).trim())
    resto = resto.slice(corte).trim()
  }
  if (resto) out.push(resto)
  return out.filter(Boolean)
}

// Los mensajes tal cual van a salir. Con config.maxPorMensaje, ninguno pasa de ese largo.
export function partesFinales(texto, config = {}) {
  const partes = partesParaEnviar(texto, {
    partir: config.partirMensajes !== false,
    nombre: config.nombre,
  })
  const max = Number(config.maxPorMensaje) || 0
  return max > 0 ? partes.flatMap((p) => cortarEn(p, max)) : partes
}

export async function enviarConEstilo({
  canal,
  destino,
  texto,
  partes: dadas,
  config = {},
  dormir = dormirDefault,
} = {}) {
  const partes = Array.isArray(dadas) ? dadas : partesFinales(texto, config)
  const baseMs = config.pausaEntreMensajesMs ?? 700
  for (const parte of partes) {
    if (typeof canal?.indicarEscribiendo === 'function') {
      await canal.indicarEscribiendo(destino).catch(() => {})
    }
    const pausa = pausaPorLargo(parte, { baseMs, minMs: Math.min(350, baseMs), maxMs: 2800 })
    if (pausa > 0) await dormir(pausa)
    await canal.enviar(destino, parte)
  }
  return partes
}
