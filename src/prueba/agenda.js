// Google Calendar de la persona de la prueba: permiso (OAuth con PKCE), lectura de la agenda y alta de eventos, por fetch.
// Acá vive solo el trato con Google y el cifrado del permiso. Las reglas (borrador, sí de la persona) están en motor.js.
// Nada de este archivo escribe en los logs; los errores llevan el código de Google, nunca un token ni un título.
import crypto from 'node:crypto'

// Lo mínimo: ver cuándo está ocupada, y leer y crear eventos en los calendarios que son suyos.
export const PERMISOS = ['https://www.googleapis.com/auth/calendar.freebusy', 'https://www.googleapis.com/auth/calendar.events.owned']
const URL_PERMISO = 'https://accounts.google.com/o/oauth2/v2/auth'
const URL_TOKEN = 'https://oauth2.googleapis.com/token'
const URL_REVOCAR = 'https://oauth2.googleapis.com/revoke'
const URL_API = 'https://www.googleapis.com/calendar/v3'
const FORMULARIO = { 'content-type': 'application/x-www-form-urlencoded' }

// tipo: 'desconectada' (hay que volver a dar el permiso), 'permisos' (no aceptó los dos), 'rechazo' (Google dijo que no:
// seguro no se hizo) o 'red' (corte, demora, 429 o 5xx: no se sabe si se hizo).
export class ErrorAgenda extends Error {
  constructor(tipo, detalle = '') {
    super(`agenda ${tipo}${detalle ? ` (${detalle})` : ''}`)
    this.tipo = tipo
  }
}

export const azar = () => crypto.randomBytes(32).toString('base64url')
const retoDe = (verificador) => crypto.createHash('sha256').update(verificador).digest('base64url')
const codigoLimpio = (x) => (/^[\w.-]{1,60}$/.test(String(x || '')) ? String(x) : '')

export function crearAgenda({ id, secreto, clave, urlVuelta, zona = 'America/Argentina/Buenos_Aires', pedir = fetch, ahora = () => Date.now(), esperaMs = 10_000, reintentoMs = 300 }) {
  const llave = Buffer.from(String(clave || ''), 'base64')
  if (llave.length !== 32) throw new Error('PRUEBA_AGENDA_CLAVE tiene que ser de 32 bytes en base64 (openssl rand -base64 32).')
  if (!id || !secreto || !urlVuelta) throw new Error('Faltan los datos de la app de Google.')
  const accesos = new Map() // cuenta -> { token, exp }: el permiso corto vive solo en memoria

  // El permiso guardado queda atado a su cuenta: copiado a otra, no se puede abrir.
  function cifrar(texto, cuenta) {
    const iv = crypto.randomBytes(12)
    const c = crypto.createCipheriv('aes-256-gcm', llave, iv).setAAD(Buffer.from(cuenta))
    const datos = Buffer.concat([c.update(texto, 'utf8'), c.final()])
    return ['v1', iv, c.getAuthTag(), datos].map((x) => (typeof x === 'string' ? x : x.toString('base64url'))).join('.')
  }
  function descifrar(guardado, cuenta) {
    try {
      const [version, iv, sello, datos] = String(guardado).split('.')
      if (version !== 'v1') throw new Error('versión')
      const d = crypto.createDecipheriv('aes-256-gcm', llave, Buffer.from(iv, 'base64url'), { authTagLength: 16 }).setAAD(Buffer.from(cuenta)).setAuthTag(Buffer.from(sello, 'base64url'))
      return Buffer.concat([d.update(Buffer.from(datos, 'base64url')), d.final()]).toString('utf8')
    } catch { throw new ErrorAgenda('desconectada', 'permiso ilegible') }
  }

  async function llamar(url, opciones = {}) {
    let r
    let cuerpo = {}
    try {
      r = await pedir(url, { ...opciones, signal: AbortSignal.timeout(esperaMs) })
      const texto = await r.text()
      try { cuerpo = texto ? JSON.parse(texto) : {} } catch { if (r.ok) throw new Error('respuesta ilegible') }
    } catch (e) { throw new ErrorAgenda('red', e.name === 'TimeoutError' ? 'demora' : 'corte') }
    return { ok: r.ok, estado: r.status, cuerpo }
  }
  const motivoDe = (r) => codigoLimpio(typeof r.cuerpo?.error === 'string' ? r.cuerpo.error : r.cuerpo?.error?.errors?.[0]?.reason || r.cuerpo?.error?.status)
  function fallar(r, deToken = false) {
    const motivo = motivoDe(r)
    const detalle = `${r.estado}${motivo ? ` ${motivo}` : ''}`
    if ((r.estado === 401 && !deToken) || motivo === 'invalid_grant' || /insufficientPermissions|insufficient_scope/i.test(motivo)) throw new ErrorAgenda('desconectada', detalle)
    throw new ErrorAgenda(r.estado >= 500 || r.estado === 429 || /rateLimitExceeded/i.test(motivo) ? 'red' : 'rechazo', detalle)
  }

  async function pedirToken(datos) {
    const r = await llamar(URL_TOKEN, { method: 'POST', headers: FORMULARIO, body: new URLSearchParams({ client_id: id, client_secret: secreto, ...datos }).toString() })
    if (!r.ok) fallar(r, true) // un 401 acá es la app mal configurada, no el permiso de la persona
    if (!r.cuerpo.access_token) throw new ErrorAgenda('rechazo', 'sin acceso')
    return r.cuerpo
  }
  const recordar = (cuenta, t) => accesos.set(cuenta, { token: t.access_token, exp: ahora() + (Number(t.expires_in) || 3600) * 1000 - 60_000 })

  async function acceso({ cuenta, token }) {
    const a = accesos.get(cuenta)
    if (a && a.exp > ahora()) return a.token
    const t = await pedirToken({ grant_type: 'refresh_token', refresh_token: descifrar(token, cuenta) })
    recordar(cuenta, t)
    return t.access_token
  }

  // Un 401 con el acceso guardado: se pide otro y se prueba una vez más (Google no llegó a hacer nada).
  async function api(sesion, ruta, { metodo = 'GET', cuerpo, aceptar = [] } = {}) {
    for (let vuelta = 0; ; vuelta++) {
      const token = await acceso(sesion)
      const r = await llamar(`${URL_API}${ruta}`, { method: metodo, headers: { authorization: `Bearer ${token}`, ...(cuerpo ? { 'content-type': 'application/json' } : {}) }, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}) })
      if (r.ok || aceptar.includes(r.estado)) return r
      if (r.estado === 401) { accesos.delete(sesion.cuenta); if (!vuelta) continue }
      fallar(r)
    }
  }
  // Solo lecturas: ante un corte, 429 o 5xx se prueba dos veces más.
  async function leer(fn) {
    for (let i = 0; ; i++) {
      try { return await fn() } catch (e) {
        if (i >= 2 || e.tipo !== 'red') throw e
        await new Promise((r) => setTimeout(r, reintentoMs * (i + 1)))
      }
    }
  }
  async function verEvento(sesion, evento) {
    const r = await leer(() => api(sesion, `/calendars/primary/events/${evento}?fields=id,status`, { aceptar: [404, 410] }))
    if (!r.ok) return r.estado === 410 ? 'borrado' : ''
    return r.cuerpo.status === 'cancelled' ? 'borrado' : 'creado'
  }

  async function revocarToken(token) {
    const r = await llamar(URL_REVOCAR, { method: 'POST', headers: FORMULARIO, body: new URLSearchParams({ token }).toString() })
    if (!r.ok) fallar(r)
  }

  return {
    // Para arrancar el permiso: la dirección de Google y el verificador (PKCE) que se guarda hasta la vuelta.
    pedirPermiso(estado) {
      const verificador = azar()
      const q = new URLSearchParams({ client_id: id, redirect_uri: urlVuelta, response_type: 'code', scope: PERMISOS.join(' '), access_type: 'offline', prompt: 'consent', state: estado, code_challenge: retoDe(verificador), code_challenge_method: 'S256' })
      return { url: `${URL_PERMISO}?${q}`, verificador }
    },
    // Devuelve el permiso largo ya cifrado. Si no aceptó los dos permisos, se devuelve a Google y no queda nada.
    async canjear({ cuenta, codigo, verificador }) {
      const t = await pedirToken({ grant_type: 'authorization_code', code: codigo, redirect_uri: urlVuelta, code_verifier: verificador })
      const dados = String(t.scope || '').split(/\s+/)
      const faltan = PERMISOS.some((p) => !dados.includes(p))
      if (faltan || !t.refresh_token) {
        await revocarToken(t.refresh_token || t.access_token).catch(() => {})
        throw new ErrorAgenda(faltan ? 'permisos' : 'rechazo', faltan ? '' : 'sin permiso largo')
      }
      recordar(cuenta, t)
      return cifrar(t.refresh_token, cuenta)
    },
    ocupados: (sesion, desde, hasta) => leer(async () => {
      const r = await api(sesion, '/freeBusy', { metodo: 'POST', cuerpo: { timeMin: new Date(desde).toISOString(), timeMax: new Date(hasta).toISOString(), timeZone: zona, items: [{ id: 'primary' }] } })
      const cal = r.cuerpo.calendars?.primary
      // Sin datos no es "libre": es que no se sabe.
      if (!cal || cal.errors?.length || !Array.isArray(cal.busy)) throw new ErrorAgenda('rechazo', codigoLimpio(cal?.errors?.[0]?.reason) || 'sin datos')
      return cal.busy.map((b) => ({ inicio: b.start, fin: b.end }))
    }),
    // Solo lo que hace falta mostrar: título y horario. Sin invitados, descripción ni lugar.
    eventos: (sesion, desde, hasta) => leer(async () => {
      const q = new URLSearchParams({ timeMin: new Date(desde).toISOString(), timeMax: new Date(hasta).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '100', maxAttendees: '1', timeZone: zona, fields: 'nextPageToken,items(status,eventType,summary,start,end,attendees(self,responseStatus))' })
      const r = await api(sesion, `/calendars/primary/events?${q}`)
      const lista = (r.cuerpo.items || []).filter((e) => e.status !== 'cancelled' && e.eventType !== 'workingLocation' && !e.attendees?.some((x) => x.self && x.responseStatus === 'declined'))
      return { hayMas: Boolean(r.cuerpo.nextPageToken), lista: lista.map((e) => ({ titulo: String(e.summary || ''), inicio: e.start?.dateTime || e.start?.date, fin: e.end?.dateTime || e.end?.date, todoElDia: !e.start?.dateTime })) }
    }),
    // Qué pasó con un evento nuestro, por su id: 'creado', 'borrado' (lo borró la persona) o '' si no existe.
    verEvento,
    // El id del evento es nuestro: repetir el pedido nunca crea otro. Sin invitados y sin mails. Devuelve 'creado' o
    // 'borrado' (ese id ya se usó). Google avisa que puede no detectar al momento un id repetido: antes de llamar, verEvento.
    async crearEvento(sesion, { evento, titulo, detalle, inicio, fin }) {
      let error = new ErrorAgenda('red', '409')
      try {
        const r = await api(sesion, '/calendars/primary/events?sendUpdates=none&fields=id,status', {
          metodo: 'POST', aceptar: [409],
          cuerpo: { id: evento, summary: titulo, ...(detalle ? { description: detalle } : {}), start: { dateTime: new Date(inicio).toISOString(), timeZone: zona }, end: { dateTime: new Date(fin).toISOString(), timeZone: zona } },
        })
        if (r.ok) return 'creado'
      } catch (e) {
        if (e.tipo !== 'red') throw e
        error = e
      }
      // 409 o corte: no se sabe si quedó creado. No se repite el alta: se mira. Si no se puede mirar, queda en duda.
      let visto
      try { visto = await verEvento(sesion, evento) } catch { error.dudoso = true }
      if (!visto) throw error
      return visto
    },
    olvidar: (cuenta) => accesos.delete(cuenta),
    // Avisarle a Google que el permiso ya no vale. Quien llama ya borró el token guardado.
    async revocar({ cuenta, token }) {
      accesos.delete(cuenta)
      await revocarToken(descifrar(token, cuenta))
    },
  }
}
