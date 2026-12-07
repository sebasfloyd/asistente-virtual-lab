// Normalización de teléfonos a E.164 sin "+" (misma regla que el MCP de Juli en Mente AI).
// Argentina: 549 + característica + número (10 dígitos nacionales), sacando 0 y 15 y agregando el 9.
// Otro país: solo con + o 00 adelante (8 a 15 dígitos).
export class ErrorPrueba extends Error {}

export const digitos = (s) => String(s || '').replace(/\D/g, '')

export function normalizarTelefono(crudo) {
  const s = String(crudo || '').trim()
  if (!/^[\d\s()+.\-]+$/.test(s)) throw new ErrorPrueba(`"${s.slice(0, 40)}" no es un teléfono válido.`)
  let d = digitos(s)
  const internacional = s.startsWith('+') || d.startsWith('00')
  if (d.startsWith('00')) d = d.slice(2)
  const invalido = (por) => new ErrorPrueba(`El teléfono "${s}" no es válido (${por}). Pasalo con característica, por ejemplo 11 1234-5678 o +54 9 351 123-4567.`)
  if (internacional && !d.startsWith('54')) {
    if (d.length < 8 || d.length > 15) throw invalido('largo internacional fuera de 8 a 15 dígitos')
    return d
  }
  let nacional
  if (d.startsWith('54') && (internacional || d.length >= 12)) {
    nacional = d.slice(2)
    if (nacional.startsWith('9')) nacional = nacional.slice(1)
  } else {
    nacional = d
  }
  if (nacional.startsWith('0')) nacional = nacional.slice(1)
  if (nacional.length === 12) {
    const a = [2, 3, 4].find((n) => (n !== 2 || nacional.startsWith('11')) && nacional.slice(n, n + 2) === '15')
    if (a) nacional = nacional.slice(0, a) + nacional.slice(a + 2)
  }
  if (nacional.length !== 10) throw invalido(`tiene ${nacional.length} dígitos nacionales y un número argentino lleva 10 con la característica`)
  if (!/^[1-3]/.test(nacional)) throw invalido('las características argentinas empiezan con 1, 2 o 3')
  return '549' + nacional
}

// Para números que llegan de WhatsApp (ya vienen con código de país): 54 sin el 9 se completa.
export function numeroEntrante(crudo) {
  const d = digitos(crudo)
  if (d.startsWith('54') && !d.startsWith('549') && d.length === 12) return '549' + d.slice(2)
  return d
}
