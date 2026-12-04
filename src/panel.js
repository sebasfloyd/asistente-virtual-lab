// Panel del dueño: lo que usa el MCP de ChatGPT (npm run chatgpt).
// Acá no hay HTTP ni SDK: solo reglas, para poder probarlas con un canal simulado.
//
// - crearGuardia: envuelve el canal de WhatsApp. Sin WA_ENVIO_REAL=true nada sale (queda en data/logs/salida.jsonl).
//   Con envío real, a clientes solo se manda a WA_PERMITIDOS y hasta WA_TOPE_DIARIO mensajes por día.
// - crearPanel: las herramientas (estado, chats, pendientes, aprobar, enviar en dos pasos, modo).
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { TEXTO_RECHAZO } from './aprobacion.js'
import { enviarConEstilo, partesFinales } from './envio.js'

const MIN = 60_000
const VENCE_CODIGO_MS = 5 * MIN
const VENTANA_DUPLICADO_MS = 10 * MIN

export const hashTexto = (texto) => crypto.createHash('sha256').update(String(texto || '').trim()).digest('hex').slice(0, 16)
export const soloDigitos = (valor) => String(valor || '').split('@')[0].split(':')[0].replace(/\D/g, '')

function leerJson(ruta, defecto) {
  try { return JSON.parse(fs.readFileSync(ruta, 'utf8')) } catch { return defecto }
}

function escribirJson(ruta, datos) {
  fs.mkdirSync(path.dirname(ruta), { recursive: true })
  const tmp = `${ruta}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(datos), { mode: 0o600 })
  fs.renameSync(tmp, ruta)
}

export function anexarJsonl(ruta, registro) {
  fs.mkdirSync(path.dirname(ruta), { recursive: true })
  fs.appendFileSync(ruta, `${JSON.stringify(registro)}\n`, { mode: 0o600 })
}

function diaDe(ms, zona) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms))
  } catch {
    return new Date(ms).toISOString().slice(0, 10)
  }
}

export function crearGuardia({ canal, config, rutaSalida, rutaCupo, ahora = () => Date.now() }) {
  const panel = config.panel || {}
  const duenio = String(config.ownerWhatsapp || '')
  const tope = Number.isFinite(panel.topeDiario) ? panel.topeDiario : 30

  function cupo() {
    const hoy = diaDe(ahora(), config.zona)
    const guardado = leerJson(rutaCupo, {})
    return guardado.dia === hoy ? { dia: hoy, usados: guardado.usados || 0 } : { dia: hoy, usados: 0 }
  }

  const esDuenio = (numero) => duenio.length >= 8 && numero === duenio
  const permitido = (numero) => esDuenio(numero) || (panel.permitidos || []).includes(numero)

  return {
    ...canal,
    nombre: canal.nombre,
    estado: typeof canal.estado === 'function' ? () => canal.estado() : undefined,
    indicarEscribiendo: async (destino) => {
      if (!panel.envioReal) return
      return canal.indicarEscribiendo?.(destino)
    },
    restante() {
      return Math.max(0, tope - cupo().usados)
    },
    permitido,
    esDuenio,
    numeroDe: (jid) => (typeof canal.numeroDe === 'function' ? canal.numeroDe(jid) : soloDigitos(jid)),
    async enviar(destino, texto) {
      const numero = typeof canal.numeroDe === 'function' ? canal.numeroDe(destino) : soloDigitos(destino)
      const registro = { t: new Date(ahora()).toISOString(), numero, largo: String(texto).length, hash: hashTexto(texto) }
      if (!esDuenio(numero)) {
        if (!permitido(numero)) {
          anexarJsonl(rutaSalida, { ...registro, resultado: 'bloqueado: no está en WA_PERMITIDOS' })
          throw new Error('Número fuera de WA_PERMITIDOS: no se envía.')
        }
        const c = cupo()
        if (c.usados >= tope) {
          anexarJsonl(rutaSalida, { ...registro, resultado: 'bloqueado: tope diario' })
          throw new Error(`Se llegó al tope diario de ${tope} mensajes.`)
        }
        escribirJson(rutaCupo, { dia: c.dia, usados: c.usados + 1 })
      }
      if (!panel.envioReal) {
        // Modo seco: queda el texto para revisar qué hubiera salido.
        anexarJsonl(rutaSalida, { ...registro, texto: String(texto), resultado: 'seco (WA_ENVIO_REAL=false): no salió' })
        return
      }
      await canal.enviar(destino, texto)
      anexarJsonl(rutaSalida, { ...registro, resultado: 'enviado' })
    },
  }
}

function hora(ms, zona) {
  if (!Number.isFinite(ms)) return 'sin hora'
  try {
    return new Date(ms).toLocaleString('es-AR', { timeZone: zona, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  } catch {
    return new Date(ms).toISOString()
  }
}

function jidDeNumero(numero) {
  return `${numero}@s.whatsapp.net`
}

export class ErrorPanel extends Error {}

export function crearPanel({ app, canal, entregar, config, rutaAuditoria, rutaRecientes, ahora = () => Date.now(), dormir, qrPng }) {
  const codigos = new Map()
  const zona = config.zona
  const real = Boolean(config.panel?.envioReal)
  const auditar = (registro) => anexarJsonl(rutaAuditoria, { t: new Date(ahora()).toISOString(), ...registro })
  const numeroDe = (jid) => (canal?.numeroDe ? canal.numeroDe(jid) : soloDigitos(jid))

  function recientes() {
    const lista = leerJson(rutaRecientes, [])
    return Array.isArray(lista) ? lista.filter((r) => ahora() - r.t < VENTANA_DUPLICADO_MS) : []
  }

  function chequearSalida(numero, partes) {
    if (!numero || numero.length < 8) throw new ErrorPanel('Número inválido: pasalo con código de país, por ejemplo 5491122334455.')
    if (!canal) throw new ErrorPanel('WhatsApp no está activo en esta corrida.')
    if (!canal.permitido(numero)) {
      throw new ErrorPanel(`El ${numero} no está en WA_PERMITIDOS del .env. Para esta prueba solo se le escribe a esos números.`)
    }
    if (!canal.esDuenio(numero) && canal.restante() < partes.length) {
      throw new ErrorPanel(`No alcanza el tope diario: quedan ${canal.restante()} mensajes hoy y este envío usa ${partes.length}.`)
    }
  }

  function vistaPartes(partes) {
    return partes.map((p, i) => `${i + 1}. ${p}`).join('\n')
  }

  async function estadoWhatsapp() {
    const s = canal?.estado?.() || null
    const estado = app.verEstado()
    const modo = estado.modo || config.modo
    const pie = `Modo: ${modo}. Envío: ${real ? 'REAL' : 'seco (no sale nada, queda en data/logs/salida.jsonl)'}. Quedan ${canal ? canal.restante() : 0} mensajes hoy. Pendientes: ${estado.pendientes.length}.`
    if (!s) return { texto: `WhatsApp no está activo.\n${pie}` }
    if (s.conectado) return { texto: `WhatsApp conectado${s.numero ? ` con el ${s.numero}` : ''}.\n${pie}` }
    if (s.sesionCerrada) return { texto: `WhatsApp cerró la sesión. Borrá data/sesion-whatsapp y reiniciá para vincular de nuevo.\n${pie}` }
    if (!s.qr) return { texto: `WhatsApp conectándose, todavía sin QR. Probá de nuevo en unos segundos.\n${pie}` }
    const extra = qrPng ? await qrPng(s.qr) : {}
    const lineas = [
      'WhatsApp no está vinculado. Escaneá el QR desde el celular del chip de prueba: WhatsApp > Dispositivos vinculados > Vincular un dispositivo.',
      'El QR cambia cada 20 segundos.',
    ]
    if (extra.link) lineas.push(`Abrí este link (sirve una sola vez, vence en 3 minutos; la página se actualiza sola): ${extra.link}`)
    lineas.push(pie)
    return { texto: lineas.join('\n'), imagen: extra.png }
  }

  function chats({ limite = 10 } = {}) {
    const estado = app.verEstado()
    const filas = Object.entries(estado.historial || {})
      .filter(([clave]) => !clave.startsWith('duenio:') && clave.startsWith('whatsapp:'))
      .map(([clave, items]) => {
        const id = clave.slice('whatsapp:'.length)
        const ultimo = items[items.length - 1] || {}
        const pend = estado.pendientes.filter((p) => p.canal === 'whatsapp' && p.senderId === id).length
        return { numero: numeroDe(id), ultimo, cuando: ultimo.cuando || 0, cantidad: items.length, pend }
      })
      .sort((a, b) => b.cuando - a.cuando)
      .slice(0, limite)
    if (!filas.length) return { texto: 'Todavía no hay chats de clientes.' }
    return {
      texto: filas.map((f) => `${f.numero} · ${hora(f.cuando, zona)} · ${f.cantidad} mensajes${f.pend ? ` · ${f.pend} pendiente(s)` : ''}\n  Último (${f.ultimo.rol === 'cliente' ? 'cliente' : 'asistente'}): ${String(f.ultimo.texto || '').slice(0, 140)}`).join('\n'),
    }
  }

  function leerChat({ numero, limite = 20 }) {
    const n = soloDigitos(numero)
    if (n.length < 6) throw new ErrorPanel('Pasá el número con código de país.')
    const estado = app.verEstado()
    const entrada = Object.entries(estado.historial || {}).find(([clave]) => clave.startsWith('whatsapp:') && numeroDe(clave.slice(9)).endsWith(n))
    if (!entrada) return { texto: `No hay charla guardada con ${n}.` }
    const items = entrada[1].slice(-limite)
    return {
      texto: [`Charla con ${numeroDe(entrada[0].slice(9))} (últimos ${items.length}):`,
        ...items.map((i) => `[${hora(i.cuando, zona)}] ${i.rol === 'cliente' ? 'Cliente' : 'Asistente'}: ${i.texto}`)].join('\n'),
    }
  }

  function pendientes() {
    const estado = app.verEstado()
    if (!estado.pendientes.length) return { texto: 'No hay borradores esperando.' }
    return {
      texto: estado.pendientes.map((p) => {
        const partes = partesFinales(p.borrador, config)
        return [`#${p.id} · ${p.canal} ${p.canal === 'whatsapp' ? numeroDe(p.senderId) : p.senderId} · motivo: ${p.motivo}`,
          `Cliente: ${p.textoCliente}`,
          `Borrador (${partes.length} mensaje(s)):`, vistaPartes(partes)].join('\n')
      }).join('\n\n'),
    }
  }

  function buscarPendiente(id) {
    const p = app.verEstado().pendientes.find((x) => x.id === id)
    if (!p) throw new ErrorPanel(`No encuentro el borrador #${id}. Mirá pendientes.`)
    return p
  }

  async function resolver(tipo, id, texto) {
    const p = buscarPendiente(id)
    if (tipo === 'editar' && !texto) throw new ErrorPanel('Falta el texto final.')
    const salida = tipo === 'rechazar' ? TEXTO_RECHAZO : (tipo === 'editar' ? texto : p.borrador)
    const numero = numeroDe(p.destino)
    try {
      if (p.canal === 'whatsapp') chequearSalida(numero, partesFinales(salida, config))
    } catch (error) {
      auditar({ herramienta: `${tipo}_pendiente`, numero, hash: hashTexto(salida), resultado: `error: ${error.message}` })
      throw error
    }
    const r = await app.desdePanel({ tipo, id, texto })
    await entregar(r.paraClientes)
    auditar({ herramienta: `${tipo}_pendiente`, numero, hash: hashTexto(r.paraClientes.map((x) => x.texto).join('\n')), resultado: real ? 'enviado' : 'seco' })
    return { texto: `${r.aviso}${real ? '' : ' (modo seco: no salió, quedó en data/logs/salida.jsonl)'}` }
  }

  async function cambiarModo({ modo }) {
    const r = await app.desdePanel({ tipo: 'modo', modo })
    auditar({ herramienta: 'cambiar_modo', resultado: modo })
    return { texto: r.aviso }
  }

  function prepararEnvio(numero, texto) {
    const limpio = String(texto || '').trim()
    if (!limpio) throw new ErrorPanel('El texto está vacío.')
    if (limpio.length > 2000) throw new ErrorPanel('El texto es muy largo (máx. 2000 caracteres).')
    const partes = partesFinales(limpio, config)
    if (!partes.length) throw new ErrorPanel('El texto quedó vacío después de limpiarlo.')
    chequearSalida(numero, partes)
    const h = hashTexto(limpio)
    if (recientes().some((r) => r.numero === numero && r.hash === h)) {
      throw new ErrorPanel('Ese mismo texto ya se le mandó a ese número en los últimos 10 minutos. No lo repito.')
    }
    return { limpio, partes, h }
  }

  async function enviarWhatsapp({ numero, texto, confirmacion }) {
    const n = soloDigitos(numero)
    try {
      const { limpio, partes, h } = prepararEnvio(n, texto)
      if (!confirmacion) {
        const codigo = crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6)
        codigos.set(codigo, { numero: n, hash: h, partes, vence: ahora() + VENCE_CODIGO_MS })
        auditar({ herramienta: 'enviar_whatsapp', numero: n, hash: h, resultado: 'vista_previa' })
        return {
          texto: [`Vista previa para ${n} (${partes.length} mensaje(s), máx. ${config.maxPorMensaje || 'sin tope de'} caracteres c/u). NO SE ENVIÓ.`,
            vistaPartes(partes), '',
            `Para enviarlo, mostrale esto al dueño y, si dice que sí, llamá de nuevo a enviar_whatsapp con el mismo número, el mismo texto y confirmacion="${codigo}". El código vence en 5 minutos y sirve una vez.`,
            real ? 'Envío REAL: va a salir por WhatsApp.' : 'Modo seco: aunque confirmes, no sale (queda en data/logs/salida.jsonl).'].join('\n'),
        }
      }
      const clave = String(confirmacion).trim().toUpperCase()
      const c = codigos.get(clave)
      codigos.delete(clave)
      if (!c) throw new ErrorPanel('Código de confirmación inválido o ya usado. Pedí una vista previa nueva.')
      if (c.vence < ahora()) throw new ErrorPanel('El código venció (5 minutos). Pedí una vista previa nueva.')
      if (c.numero !== n || c.hash !== h) throw new ErrorPanel('El número o el texto no coinciden con la vista previa. Pedí una vista previa nueva.')
      // Se anota antes de mandar: si llega otro pedido igual en paralelo, ya choca con el anti-duplicado.
      escribirJson(rutaRecientes, [...recientes(), { numero: n, hash: h, t: ahora() }])
      await enviarConEstilo({ canal, destino: jidDeNumero(n), partes: c.partes, config, dormir })
      await app.anotarEnviado({ canal: 'whatsapp', senderId: jidDeNumero(n), texto: limpio })
      auditar({ herramienta: 'enviar_whatsapp', numero: n, hash: h, resultado: real ? 'enviado' : 'seco' })
      return { texto: real ? `Enviado a ${n} (${c.partes.length} mensaje(s)).` : `Modo seco: no salió nada. Quedó registrado en data/logs/salida.jsonl (${c.partes.length} mensaje(s) para ${n}).` }
    } catch (error) {
      auditar({ herramienta: 'enviar_whatsapp', numero: n, hash: hashTexto(texto), resultado: `error: ${error.message}` })
      throw error
    }
  }

  return {
    canalEstado: () => canal?.estado?.() || null,
    estadoWhatsapp,
    chats,
    leerChat,
    pendientes,
    aprobar: ({ id }) => resolver('aprobar', id),
    rechazar: ({ id }) => resolver('rechazar', id),
    editar: ({ id, texto }) => resolver('editar', id, String(texto || '').trim()),
    cambiarModo,
    enviarWhatsapp,
    auditar,
  }
}
