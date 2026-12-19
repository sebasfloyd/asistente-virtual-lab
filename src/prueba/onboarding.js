// Bienvenida paso a paso por WhatsApp (19/12, falta el OK de Seba; bandera onboarding / PRUEBA_ONBOARDING=true).
// Máquina de pasos con estado en la cuenta (cu.onboarding.paso). Cada paso manda UN WhatsApp que pide UNA cosa y espera:
//   arranque → nombre → numero → mensaje → confirmar → espera (primer uso real: un WhatsApp a un contacto suyo)
//   → herramienta → ia (pasos de a uno) → post_ia → agenda → agenda_mail → cerrar → hecho
//   pausa: dijo "después" al arrancar; vuelve con "probar".
// Lo que no es el paso (una pregunta, otro pedido) lo contesta la IA de la charla y después se retoma el paso.
// Lo que manda de verdad (borrador, "sí", envío, freno, presentación) sigue siendo el camino de siempre del motor.
import { ONBOARDING as T, AGENDA } from './textos.js'
import { ErrorPrueba } from './telefono.js'

const MIN = 60_000
const ANTES_DEL_ENVIO = ['arranque', 'pausa', 'nombre', 'numero', 'mensaje', 'confirmar']
const SIN_CONTACTO = ['arranque', 'pausa', 'nombre', 'numero']

const plegar = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const simple = (s) => plegar(s).replace(/^\[audio\]\s*/, '').replace(/[^\p{L}\p{N}@+ ]+/gu, ' ').replace(/\s+/g, ' ').trim()

const SI = /^(si+|sip|dale|ok|okey|oka|okis|listo|lista|ya|hecho|bueno|vamos|de una|obvio|claro|perfecto|joya|genial|buenisimo|va|arranquemos|probemos|empecemos|probar|lo hice|ya esta|ahi esta|hagamoslo|por supuesto|me copa|bien)\b/
const NO = /^(no|nop|nah|ahora no|despues|mas tarde|en otro momento|otro dia|manana|paso)\b/
const SALTEAR = /^(despues|mas tarde|ahora no|dejalo|deja|otro dia|en otro momento|paso|saltea|salteemos)\b/
const NINGUNA = /\b(ninguna|ninguno|no uso|nada|ni idea)\b/
const AYUDA = /\b(ayuda|no me sale|no encuentro|no puedo|me trabe|no aparece|no entiendo|no me deja|no lo veo)\b/
const RETOMAR = /\b(probar|probemos|arranquemos|empecemos|arrancar|empezar)\b/
const PREGUNTA = /^(que|quien|quienes|como|cuanto|cuanta|cuantos|donde|cuando|por que|porque|para que|cual|cuales|sos|eres|puedo|podes|puede|se puede|tenes|hay|necesito|quiero)\b/
const GUIA = /\b(guia|pdf|manual|instructivo|tutorial)\b/
// Grok queda afuera hasta probar sus pasos (19/12, Seba): si lo nombran, cae en OTRA_IA.
const IAS = [['ChatGPT', /\b(chat ?gpt|gpt|openai)\b/], ['Claude', /\bclaude\b/]]
const OTRA_IA = /\b(grok|gemini|copilot|perplexity|meta ai|deepseek|mistral|bard)\b/
const TEL = /\+?\d[\d\s().-]{6,}\d/
const TARJETA = /^\[contacto:\s*([^,\]]+),\s*([^\]]+)\]/i
const MAIL = /[^\s@<>,;:]+@[^\s@<>,;:]+\.[a-z]{2,}/i
// Palabras de relleno alrededor de un nombre ("es mi amigo Juan", "Juan, su número es").
const RELLENO = new Set(['es', 'se', 'llama', 'le', 'dicen', 'mi', 'su', 'numero', 'tel', 'telefono', 'cel', 'celular', 'whatsapp', 'wsp', 'wpp', 'contacto', 'amigo', 'amiga', 'hermano', 'hermana', 'socio', 'socia', 'primo', 'prima', 'novio', 'novia', 'pareja', 'jefe', 'jefa', 'vecino', 'vecina', 'el', 'la', 'y', 'de', 'a', 'al', 'con', 'que'])

// Palabras que no van en un nombre: si aparecen, el mensaje es otra cosa (una pregunta, un pedido).
const NO_NOMBRE = new Set(['vos', 'sos', 'que', 'quien', 'como', 'cual', 'donde', 'cuando', 'porque', 'esto', 'eso', 'esta', 'para', 'si', 'no', 'se', 'tengo', 'quiero', 'puedo', 'podes', 'hola', 'gracias', 'bien', 'ok', 'dale', 'alguien', 'cualquiera', 'nadie', 'trabajo', 'algo', 'nada', 'mandale', 'escribile', 'decile', 'preguntale', 'me', 'te', 'yo', 'tu', 'un', 'una', 'todavia', 'ahora', 'despues', 'momento', 'espera', 'onda', 'tipo', 'persona'])

// Un nombre de persona razonable, o ''.
export function nombreDe(texto) {
  const palabras = String(texto || '').replace(/^\[audio\]\s*/, '').replace(/[,:;.!?¿¡()"]+/g, ' ').split(/\s+/).filter(Boolean)
  while (palabras.length && RELLENO.has(plegar(palabras[0]))) palabras.shift()
  while (palabras.length && RELLENO.has(plegar(palabras.at(-1)))) palabras.pop()
  const n = palabras.join(' ').slice(0, 40)
  const s = simple(n)
  if (n.length < 2 || palabras.length > 4 || !/^[\p{L}][\p{L} .'-]*$/u.test(n)) return ''
  if (palabras.some((p) => NO_NOMBRE.has(simple(p)))) return ''
  if (SI.test(s) || NO.test(s) || PREGUNTA.test(s) || NINGUNA.test(s)) return ''
  return n.charAt(0).toUpperCase() + n.slice(1)
}

// Nombre y número en un mismo mensaje (o la tarjeta de contacto de WhatsApp). null si no hay número.
export function contactoDe(texto) {
  const s = String(texto || '').replace(/^\[audio\]\s*/, '')
  const t = s.match(TARJETA)
  if (t) return { nombre: nombreDe(t[1]), numero: t[2].trim(), largo: 0 }
  const m = s.match(TEL)
  if (!m) return null
  const resto = s.replace(m[0], ' ')
  // largo: palabras que sobran aparte del número y el relleno ("mandale saludos a ... de parte mía" es un pedido, no un contacto).
  const largo = simple(resto).split(' ').filter((p) => p && !RELLENO.has(p)).length
  return { nombre: nombreDe(resto), numero: m[0].trim(), largo }
}

export function crearOnboarding({ c, ahora, guardar, log, contestar, registrarMensaje, sumarContacto, mandarGuia, linkConexion, urlMcp, agendas, ejecutarAgenda, linkAgenda, pendientes, enHorario, espacioLibre }) {
  const pasosIA = (cu) => (T.ia[cu.onboarding.ia] || T.ia.ChatGPT)(cu.asistente, urlMcp())

  function iniciar(cu, t = ahora()) {
    cu.onboarding = { paso: 'arranque', desde: t, retomes: {} }
    delete cu.guiaPendiente // la guía en PDF ya no sale de entrada: solo si la pide
    guardar()
  }
  const vivo = (cu) => Boolean(cu.onboarding && cu.onboarding.paso !== 'hecho')

  async function ir(cu, paso, partes) {
    const ob = cu.onboarding
    if (ob.paso !== paso) { ob.paso = paso; log('onboarding', { cuenta: cu.id, paso }) }
    guardar()
    return { listo: true, llego: partes ? await contestar(cu, partes) : true }
  }
  const decir = async (cu, partes) => ({ listo: true, llego: await contestar(cu, partes) })

  async function guia(cu) {
    if (await mandarGuia(cu)) {
      registrarMensaje(cu, { dir: 'out', numero: cu.whatsapp, quien: 'vos', texto: '(guía en PDF)', nota: '(el sistema le mandó la guía en PDF)' })
      guardar()
      return { listo: true, llego: true }
    }
    return decir(cu, T.guia_no())
  }

  async function sumar(cu, { nombre, numero }) {
    const ob = cu.onboarding
    if (!nombre) { ob.numero = numero; return ir(cu, 'nombre', T.pedir_nombre_solo()) }
    try {
      sumarContacto(cu.id, { nombre, numero })
    } catch (e) {
      if (!(e instanceof ErrorPrueba)) throw e
      if (/tu propio número/.test(e.message)) return decir(cu, T.numero_propio())
      if (/no es (un teléfono )?válido/.test(e.message)) return decir(cu, T.numero_mal())
      if (!/ya está en tu lista/.test(e.message)) return decir(cu, [e.message])
    }
    delete ob.numero
    ob.nombre = nombre
    return ir(cu, 'mensaje', T.pedir_mensaje(nombre))
  }

  // Después de la IA (o sin ella): agenda si el servidor la tiene, si no el cierre.
  function trasIA(cu) {
    if (agendas() && !agendas().conectada(cu)) return ir(cu, 'agenda', T.pedir_agenda())
    return cerrar(cu)
  }
  async function cerrar(cu) {
    log('onboarding_fin', { cuenta: cu.id })
    return ir(cu, 'hecho', T.cierre(cu))
  }

  async function conectarAgenda(cu, cuerpo) {
    const turno = {}
    await ejecutarAgenda(cu, turno, cuerpo, 'conectar_agenda', {})
    if (turno.espera) return cu.agendaMail ? ir(cu, 'cerrar', [AGENDA.anotado(cu.agendaMail)]) : ir(cu, 'agenda_mail', [AGENDA.pedir_mail()])
    if (turno.link) return ir(cu, 'cerrar', [AGENDA.link(linkAgenda(cu))])
    return cerrar(cu)
  }

  // Un mensaje de la persona. { listo, llego }: el paso lo contestó. { libre }: lo contesta la IA y después se retoma.
  // null: la bienvenida ya terminó (sigue la charla de siempre).
  async function atender(cu, cuerpo, t = ahora()) {
    const ob = cu.onboarding
    if (!ob) return null
    const s = simple(cuerpo)
    if (GUIA.test(s) && (s.split(' ').length <= 6 || /\b(mand|pas|quiero|tenes|hay|dame|envi|tiene)/.test(s))) return guia(cu)
    if (ob.paso === 'hecho') return null
    const libre = { libre: true }
    // Un número solo, o nombre y número: es el contacto. Un pedido largo con un número lo resuelve la IA (y el paso se adelanta).
    const visto = contactoDe(cuerpo)
    const contacto = visto && (visto.nombre || visto.largo <= 1) ? visto : null
    switch (ob.paso) {
      case 'arranque':
        if (contacto) return sumar(cu, contacto)
        if (SI.test(s)) return ir(cu, 'nombre', T.pedir_nombre())
        if (NO.test(s)) return ir(cu, 'pausa', T.pausa())
        return libre
      case 'pausa':
        if (RETOMAR.test(s)) return ir(cu, 'nombre', T.pedir_nombre())
        return libre
      case 'nombre': {
        if (contacto) return sumar(cu, { nombre: contacto.nombre || ob.nombre, numero: contacto.numero })
        if (NO.test(s)) return ir(cu, 'pausa', T.pausa())
        const n = nombreDe(cuerpo)
        if (!n) return libre
        if (ob.numero) return sumar(cu, { nombre: n, numero: ob.numero })
        ob.nombre = n
        return ir(cu, 'numero', T.pedir_numero(n))
      }
      case 'numero':
        if (contacto) return sumar(cu, { nombre: contacto.nombre || ob.nombre, numero: contacto.numero })
        if (NO.test(s)) return ir(cu, 'pausa', T.pausa())
        return libre
      case 'herramienta': {
        if (cu.conectoEn) return trasIA(cu)
        const ia = IAS.find(([, re]) => re.test(s))
        if (ia) { ob.ia = ia[0]; ob.iaPaso = 0; return ir(cu, 'ia', [pasosIA(cu)[0]]) }
        if (NINGUNA.test(s) || NO.test(s)) return trasIA(cu)
        if (OTRA_IA.test(s)) return decir(cu, T.otra_ia())
        return libre
      }
      case 'ia': {
        if (cu.conectoEn) return ir(cu, 'post_ia', T.ia_conectada(cu))
        if (AYUDA.test(s)) { cu.linkEnviadoEn ??= t; return decir(cu, T.ia_ayuda(linkConexion(cu))) }
        if (SALTEAR.test(s)) return trasIA(cu)
        if (!SI.test(s)) return libre
        const pasos = pasosIA(cu)
        if (ob.iaPaso >= pasos.length - 1) return decir(cu, T.ia_esperando())
        ob.iaPaso += 1
        if (/https?:\/\//.test(pasos[ob.iaPaso])) cu.linkEnviadoEn ??= t
        guardar()
        return decir(cu, [pasos[ob.iaPaso]])
      }
      case 'agenda':
        if (SI.test(s)) return conectarAgenda(cu, cuerpo)
        if (NO.test(s)) return cerrar(cu)
        return libre
      case 'agenda_mail':
        if (MAIL.test(cuerpo)) return conectarAgenda(cu, cuerpo)
        if (NO.test(s)) return cerrar(cu)
        return libre
      default: // mensaje, confirmar, espera, post_ia, cerrar: la charla de siempre
        return libre
    }
  }

  // Lo que la IA hizo en el turno puede adelantar el paso (sumó un contacto, armó o mandó un mensaje).
  // Si no adelantó y la IA no quedó esperando una respuesta, se retoma el paso con un mensaje corto.
  async function despues(cu, turno, texto, t = ahora()) {
    const ob = cu.onboarding
    if (!vivo(cu)) return
    const antes = ob.paso
    if (ANTES_DEL_ENVIO.includes(ob.paso)) {
      if (turno.enviados.length || turno.programados.length) { ob.envioEn = t; await ir(cu, 'espera'); return }
      if (turno.nuevos.length) { ob.nombre = turno.nuevos[0].nombre; await ir(cu, 'confirmar'); return }
      if (turno.sumo && SIN_CONTACTO.includes(ob.paso) && cu.contactos.length) {
        ob.nombre = cu.contactos.at(-1).nombre
        await ir(cu, 'mensaje', /\?\s*$/.test(String(texto).trim()) ? null : T.pedir_mensaje(ob.nombre))
        return
      }
      if (ob.paso === 'confirmar' && !pendientes(cu, t).length) await ir(cu, 'mensaje')
    }
    const retome = T.retome[ob.paso]
    if (!retome || turno.errores?.length) return
    if (ob.paso === antes && /\?\s*$/.test(String(texto).trim())) return // la IA preguntó algo: se espera la respuesta
    ob.retomes ||= {}
    ob.retomes[ob.paso] = (ob.retomes[ob.paso] || 0) + 1
    guardar()
    if (ob.retomes[ob.paso] > 2) return // no insistir más: la persona sigue cuando quiera
    await contestar(cu, [retome(ob.nombre)])
  }

  // Pistas para la IA de la charla sobre en qué paso está la persona.
  function pista(cu) {
    const ob = cu.onboarding
    if (!vivo(cu)) return ''
    if (ob.paso === 'mensaje') return `Bienvenida paso a paso: le preguntaste qué querés que le diga a ${ob.nombre}. Si lo que escribe es un mensaje o un pedido para ${ob.nombre}, usá preparar_mensaje con ese contacto de una.`
    const que = {
      arranque: 'le preguntaste si quiere probarte ahora',
      nombre: 'le pediste el nombre de alguien a quien escribirle',
      numero: `le pediste el número de ${ob.nombre}`,
      herramienta: 'le preguntaste qué IA usa (ChatGPT o Claude) para conectarte',
      ia: `le estás explicando cómo conectarte a su ${ob.ia}. Paso que le diste: ${ob.ia ? pasosIA(cu)[ob.iaPaso] : ''}`,
      agenda: 'le preguntaste si quiere conectar su Google Calendar',
      agenda_mail: 'le pediste el mail de Google de su calendario',
    }[ob.paso]
    return que ? `Bienvenida paso a paso: ${que}. Contestá corto lo que te pregunta o pide. No le repitas la pregunta del paso ni le pidas esos datos: el sistema la retoma solo.` : ''
  }

  // Al conectar la IA durante los pasos: se festeja y se sigue (el cron manda lo próximo).
  async function conecto(cu) {
    const ob = cu.onboarding
    if (!vivo(cu) || !['ia', 'herramienta'].includes(ob.paso)) return
    await ir(cu, 'post_ia', T.ia_conectada(cu))
  }

  // Cada 30 s: lo que avanza solo, siempre en horario, con aire desde el último mensaje del sistema y de la persona.
  async function cron(cu, t, hechos) {
    const ob = cu.onboarding
    if (!vivo(cu) || !enHorario(t) || !espacioLibre(cu, t)) return
    const suyo = cu.mensajes.findLast((m) => m.dir === 'in' && m.quien === 'vos')
    if (suyo && t - suyo.ts < c.onboardingQuietoMin * MIN) return
    const antes = ob.paso
    if (ob.paso === 'espera') {
      const listo = cu.primeraRespuestaEn
        ? t - cu.primeraRespuestaEn >= c.onboardingQuietoMin * MIN
        : cu.primerEnvioTerceroEn && t - cu.primerEnvioTerceroEn >= c.onboardingSinRespuestaMin * MIN
      if (!listo) return
      if (cu.conectoEn) await trasIA(cu)
      else await ir(cu, 'herramienta', T.pedir_ia())
    } else if (ob.paso === 'post_ia') await trasIA(cu)
    else if (ob.paso === 'cerrar') await cerrar(cu)
    if (ob.paso !== antes) hechos.push({ tipo: 'onboarding', paso: ob.paso, cuenta: cu.id })
  }

  return { iniciar, vivo, atender, despues, pista, conecto, cron }
}
