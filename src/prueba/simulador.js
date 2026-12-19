// Simulador de WhatsApp de la prueba gratis: el mismo motor de producción (textos, bienvenida paso a paso, IA de la
// charla) pero con TODO aparte: almacén en memoria (nunca el archivo de producción ni sus métricas), línea simulada
// (nunca Baileys: de acá no sale ningún WhatsApp) y un reloj propio que se puede adelantar.
// Lo usa src/prueba/simulador-web.js (la página tipo WhatsApp). Una sesión por vez: "Empezar de cero" arma todo de nuevo.
import { crearAlmacen } from './almacen.js'
import { crearMotor } from './motor.js'
import { crearLineaSimulada } from './linea.js'
import { normalizarTelefono } from './telefono.js'

const MIN = 60_000
const HORA = 60 * MIN
const DIA = 24 * HORA
const AR = -3 * HORA // Argentina, sin horario de verano

export const NUMERO_LINEA = '5491100000000' // falso, como en simular-onboarding.js
export const NUMERO_PERSONA = '5491100000001' // falso
export const PASO_RELOJ_MS = 30_000 // el cron de producción corre cada 30 s: adelantar el reloj lo corre igual

const plegar = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

// Hora argentina 9 a 20:59 (horario para escribir a contactos). Si el reloj real cae fuera, el simulado arranca a las 10.
export function relojEnHorario(t) {
  const h = new Date(t + AR).getUTCHours()
  if (h >= 9 && h < 21) return t
  const dia = Math.floor((t + AR) / DIA) * DIA
  return dia + 10 * HORA - AR + (h >= 21 ? DIA : 0)
}

// Sin IA configurada: un guion fijo que hace lo mismo que haría la IA en el camino principal (armar el borrador con el
// pedido, mandarlo con el sí). Sirve para probar en la compu sin gastar.
export function charlaDeGuion(contactos) {
  return async ({ historial, ejecutar }) => {
    const ultimo = String(historial.at(-1)?.content || '').split('\n').at(-1).trim()
    const s = plegar(ultimo)
    if (/^(si|sip|dale|mandalo|mandaselo|ok|listo|de una)\b/.test(s)) { await ejecutar('enviar_borradores', {}); return '' }
    const lista = contactos()
    if (/^(preguntale|decile|mandale|escribile|avisale|contale)\b/.test(s) && lista.length) {
      await ejecutar('preparar_mensaje', { contacto: lista.at(-1).nombre, texto: ultimo })
      return ''
    }
    return 'Simulador sin IA: acá contestaría la IA de la charla.'
  }
}

// charla: la misma función de producción (crearCharla) o null para el guion fijo.
// config: lo que se pisa del motor (textos_aprobados, misiones, urlBase). onboarding va siempre prendido.
export function crearSimulador({ charla = null, config = {}, topeDia = 150, ahoraReal = () => Date.now(), log = () => {}, maxAdelantoMin = 2 * 24 * 60 } = {}) {
  let s = null // sesión actual
  let generacion = 0
  let ocupado = Promise.resolve()
  const uso = { dia: '', n: 0 }

  const diaReal = () => new Date(ahoraReal() + AR).toISOString().slice(0, 10)
  function contar() {
    const hoy = diaReal()
    if (uso.dia !== hoy) { uso.dia = hoy; uso.n = 0 }
    if (uso.n >= topeDia) throw new Error(`Llegaste al tope del simulador por hoy (${topeDia} mensajes). Mañana se renueva.`)
    uso.n++
  }
  // Una cosa por vez sobre el reloj (adelantar, cron): las escrituras de mensajes van por la fila del motor.
  const enSerie = (fn) => { const p = ocupado.then(fn, fn); ocupado = p.catch(() => {}); return p }

  function empezar({ nombre = 'Ana Gómez' } = {}) {
    const gen = ++generacion
    const nom = String(nombre || '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Ana Gómez'
    const offset = relojEnHorario(ahoraReal()) - ahoraReal()
    const sesion = { gen, nombre: nom, offset, mensajes: [], seq: 0, cuenta: null, almacen: crearAlmacen(), linea: crearLineaSimulada({ numero: NUMERO_LINEA }) }
    const ahora = () => ahoraReal() + sesion.offset
    const anotar = (m) => { sesion.mensajes.push({ n: ++sesion.seq, t: ahora(), ...m }); return sesion.seq }
    sesion.ahora = ahora
    sesion.anotar = anotar

    const { linea } = sesion
    const enviar = linea.enviar.bind(linea)
    linea.enviar = async (numero, texto) => {
      const id = await enviar(numero, texto)
      anotar({ chat: String(numero) === NUMERO_PERSONA ? 'persona' : String(numero), de: 'max', texto: String(texto) })
      return id
    }
    const enviarDoc = linea.enviarDocumento.bind(linea)
    linea.enviarDocumento = async (numero, d) => {
      await enviarDoc(numero, d)
      const doc = linea.documentos.length - 1
      anotar({ chat: String(numero) === NUMERO_PERSONA ? 'persona' : String(numero), de: 'max', texto: String(d.caption || ''), documento: { n: doc, nombre: d.nombre } })
    }

    const contactos = () => (sesion.cuenta && sesion.almacen.datos.cuentas[sesion.cuenta]?.contactos) || []
    sesion.motor = crearMotor({
      almacen: sesion.almacen,
      linea,
      config: { ...config, onboarding: true, adminWhatsapp: '', pausaMs: [0, 0] },
      ahora,
      dormir: async () => {},
      charla: charla || charlaDeGuion(contactos),
      log: (evento, datos) => log(evento, datos),
    })
    linea.alRecibir((m) => sesion.motor.recibir(m))
    s = sesion
    anotar({ chat: 'persona', de: 'nota', texto: `${nom} se anotó en ruptiveai.com/asistente` })
    return sesion.motor.altaWeb({ nombre: nom, whatsapp: NUMERO_PERSONA }).then((r) => {
      if (s?.gen === gen) sesion.cuenta = r.cuenta
      return vista()
    })
  }

  const exigir = () => { if (!s) throw new Error('Todavía no empezaste: tocá "Empezar de cero".'); return s }

  // quien: 'persona' (la persona de prueba le escribe a Max) o un número (un contacto le contesta a Max).
  async function escribir({ quien = 'persona', texto }) {
    const sesion = exigir()
    const cuerpo = String(texto || '').trim().slice(0, 2000)
    if (!cuerpo) throw new Error('El mensaje está vacío.')
    let numero = NUMERO_PERSONA
    if (quien !== 'persona') {
      numero = normalizarTelefono(quien)
      if (numero === NUMERO_PERSONA || numero === NUMERO_LINEA) throw new Error('Ese número no es de un contacto.')
    }
    contar()
    sesion.anotar({ chat: quien === 'persona' ? 'persona' : numero, de: quien === 'persona' ? 'persona' : 'contacto', texto: cuerpo })
    await sesion.linea.entrar(numero, cuerpo)
    return vista()
  }

  // Adelanta el reloj simulado de a 30 s, corriendo las tareas periódicas como el cron de producción.
  async function adelantar(minutos) {
    const sesion = exigir()
    const min = Math.round(Number(minutos))
    if (!Number.isFinite(min) || min < 1 || min > maxAdelantoMin) throw new Error(`Se adelanta de 1 a ${maxAdelantoMin} minutos.`)
    return enSerie(async () => {
      sesion.anotar({ chat: '*', de: 'nota', texto: `Reloj adelantado ${min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`}` })
      for (let i = 0; i < (min * MIN) / PASO_RELOJ_MS; i++) {
        sesion.offset += PASO_RELOJ_MS
        await sesion.motor.tareasPeriodicas()
      }
      return vista()
    })
  }

  // El cron de verdad (cada 30 s reales), mientras hay sesión.
  function tic() {
    if (!s) return Promise.resolve([])
    const sesion = s
    return enSerie(() => sesion.motor.tareasPeriodicas())
  }

  // Simula que la persona terminó de conectar su IA (en producción lo marca el MCP al primer uso).
  function conectarIA(ia = 'ChatGPT') {
    const sesion = exigir()
    if (!sesion.cuenta) throw new Error('La cuenta todavía no está lista.')
    const cliente = /claude/i.test(ia) ? 'claude-ai' : 'chatgpt'
    sesion.anotar({ chat: 'persona', de: 'nota', texto: `Simulado: ${sesion.nombre} conectó ${cliente === 'claude-ai' ? 'Claude' : 'ChatGPT'}` })
    sesion.motor.registrarActividad(sesion.cuenta, cliente)
    return vista()
  }

  function documento(n) {
    const d = s?.linea.documentos[Number(n)]
    return d ? { archivo: d.archivo, nombre: d.nombre } : null
  }

  function vista(desde = 0) {
    if (!s) return { empezado: false, ia: Boolean(charla), uso: uso.n, tope: topeDia }
    const cu = s.cuenta && s.almacen.datos.cuentas[s.cuenta]
    const mensajes = s.mensajes.filter((m) => m.n > desde)
    const contactos = [...new Set(s.mensajes.filter((m) => m.chat !== 'persona' && m.chat !== '*').map((m) => m.chat))]
      .map((numero) => ({ numero, nombre: cu?.contactos?.find((x) => x.numero === numero)?.nombre || '' }))
    return {
      empezado: true,
      sesion: s.gen,
      nombre: s.nombre,
      asistente: cu?.asistente || 'Max',
      numero: NUMERO_PERSONA,
      reloj: s.ahora(),
      paso: cu?.onboarding?.paso || null,
      linea: s.linea.nombre,
      ia: Boolean(charla),
      uso: uso.n,
      tope: topeDia,
      ultimo: s.seq,
      mensajes,
      contactos,
    }
  }

  return { empezar, escribir, adelantar, tic, conectarIA, documento, vista, get sesion() { return s } }
}
