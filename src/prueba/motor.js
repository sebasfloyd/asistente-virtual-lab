// Motor de la prueba gratis de 7 días: varias personas, cada una con "su" asistente, escribiendo desde UNA línea compartida.
// No sabe nada de HTTP ni de Baileys: recibe una `linea` ({ enviar(numero, texto) }) y un almacén.
// Toda función pública que toca datos de una persona recibe el id de SU cuenta (sale del token OAuth, nunca del modelo).
import crypto from 'node:crypto'
import { ErrorPrueba, normalizarTelefono, numeroEntrante, digitos } from './telefono.js'

export { ErrorPrueba }

const MIN = 60_000
const DIA = 1440 * MIN

export const CONFIG_PRUEBA = {
  zona: 'America/Argentina/Buenos_Aires',
  diasPrueba: 7,
  diaRecordatorio: 5,
  maxContactos: 3,
  sumasMax: 6, // altas de contactos en toda la prueba (quitar y sumar no sirve para rotar números sin fin)
  topeUsuarioDia: 20, // WhatsApp (renglones) que manda el asistente de una persona por día
  topeLineaDia: 150, // WhatsApp que mandan todos los asistentes juntos por día (protege la línea no oficial)
  avisosDia: 40, // avisos de "te contestó" por persona y por día (no cuentan en los topes de arriba)
  horaDesde: 9,
  horaHasta: 21, // a terceros solo de 9:00 a 20:59 hora AR; al propio usuario, siempre
  maxChars: 300,
  maxPartes: 5,
  borradorMin: 10,
  duplicadoMin: 10,
  altaPendienteHoras: 48,
  mensajesGuardados: 500, // por cuenta
  pausaMs: [4000, 8000], // entre renglones del mismo envío
  precioMensual: 'USD 39/mes',
}

const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const codigoAzar = (n = 6) => Array.from(crypto.randomBytes(n), (b) => ALFABETO[b % ALFABETO.length]).join('')
const hashTexto = (partes) => crypto.createHash('sha256').update(partes.join('\n')).digest('hex')
const limpio = (s, max) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max)
const plegar = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
const primerNombre = (s) => limpio(s, 60).split(' ')[0]

export function textoVencida(c = CONFIG_PRUEBA) {
  return `Tu prueba gratis de ${c.diasPrueba} días terminó, así que tu asistente ya no puede mandar mensajes desde la línea de prueba. Para seguir: conectá tu propia línea de WhatsApp y tu asistente sigue funcionando por ${c.precioMensual}. Tus contactos y mensajes quedan guardados y pasan a tu línea.`
}

// TODO(Seba): texto de venta definitivo del recordatorio del día 5. Es un placeholder: no salir a producción con esto.
export function textoRecordatorio(cuenta, c = CONFIG_PRUEBA) {
  const dias = Math.max(0, c.diasPrueba - c.diaRecordatorio)
  return `[TODO texto definitivo] ${primerNombre(cuenta.nombre)}, a ${cuenta.asistente} le quedan ${dias} días de prueba. Para no cortarlo, conectá tu propia línea (${c.precioMensual}).`
}

export function partirTexto(texto, { maxChars, maxPartes }) {
  const renglones = String(texto || '').replace(/\r/g, '').replace(/[¿¡]/g, '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
  if (!renglones.length) throw new ErrorPrueba('El texto está vacío.')
  const largos = renglones.map((p, i) => [i + 1, p.length]).filter(([, n]) => n > maxChars)
  if (largos.length) throw new ErrorPrueba(`Cada renglón sale como un WhatsApp de máximo ${maxChars} caracteres. Se pasan: ${largos.map(([i, n]) => `renglón ${i} (${n})`).join(', ')}. Partilo en renglones más cortos.`)
  if (renglones.length > maxPartes) throw new ErrorPrueba(`Son ${renglones.length} renglones; el máximo por envío es ${maxPartes}. Juntá o recortá.`)
  return renglones
}

export function crearMotor({ almacen, linea, config = {}, ahora = () => Date.now(), dormir, log = () => {} }) {
  const c = { ...CONFIG_PRUEBA, ...config }
  const d = () => almacen.datos
  const guardar = () => almacen.guardar()
  const esperar = dormir || ((ms) => new Promise((r) => setTimeout(r, ms)))
  const borradores = new Map() // id -> { cuenta, numero, partes, hash, exp }
  const numeroLinea = () => digitos(linea.numero?.() || c.numeroLinea || '')

  const fmtHora = new Intl.DateTimeFormat('en-GB', { timeZone: c.zona, hour: '2-digit', hourCycle: 'h23' })
  const horaAR = (t) => Number(fmtHora.format(new Date(t)))
  const diaAR = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: c.zona })
  const fechaAR = (t) => new Date(t).toLocaleString('es-AR', { timeZone: c.zona, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
  const enHorario = (t) => { const h = horaAR(t); return h >= c.horaDesde && h < c.horaHasta }

  // ---------- estado de cuentas ----------
  const cuentas = () => Object.values(d().cuentas)
  const activa = (cu, t = ahora()) => cu.estado === 'activa' && t < cu.venceEn
  const vencida = (cu, t = ahora()) => cu.estado === 'activa' && t >= cu.venceEn
  const pendienteViva = (cu, t = ahora()) => cu.estado === 'pendiente' && t - cu.creadaEn < c.altaPendienteHoras * 60 * MIN

  function cuentaDe(id) {
    const cu = d().cuentas[id]
    if (!cu) throw new ErrorPrueba('Cuenta inexistente.')
    return cu
  }
  // Una cuenta que ya venció sigue existiendo (sus datos quedan) y puede leer, pero no mandar.
  function exigirActiva(cu) {
    if (cu.estado !== 'activa') throw new ErrorPrueba('Tu prueba todavía no está activa: mandá el mensaje de alta con tu código a la línea de prueba.')
    if (vencida(cu)) throw new ErrorPrueba(textoVencida(c))
  }

  function usoHoy(mapa, t = ahora()) { return mapa?.[diaAR(t)] || 0 }
  function sumarUso(mapa, n, t = ahora()) {
    const k = diaAR(t)
    mapa[k] = (mapa[k] || 0) + n
    for (const dia of Object.keys(mapa)) if (dia < diaAR(t - 7 * DIA)) delete mapa[dia]
  }

  // Quién tiene asignado un número como contacto (solo pruebas activas: al vencer, el contacto queda libre).
  const duenioDeContacto = (numero, t = ahora()) => cuentas().find((cu) => activa(cu, t) && cu.contactos.some((x) => x.numero === numero))
  const cuentaDeUsuario = (numero, t = ahora()) => cuentas().find((cu) => cu.whatsapp === numero && (activa(cu, t) || pendienteViva(cu, t)))

  function registrarMensaje(cu, m) {
    cu.seq = (cu.seq || 0) + 1
    cu.mensajes.push({ ts: ahora(), n: cu.seq, ...m })
    if (cu.mensajes.length > c.mensajesGuardados) cu.mensajes.splice(0, cu.mensajes.length - c.mensajesGuardados)
  }

  // ---------- alta y verificación ----------
  function alta({ nombre, asistente, whatsapp }) {
    const t = ahora()
    const nom = limpio(nombre, 60)
    const asis = limpio(asistente, 30)
    if (nom.length < 2) throw new ErrorPrueba('Falta tu nombre.')
    if (!/^[\p{L}][\p{L}\p{N} .'-]{0,29}$/u.test(asis)) throw new ErrorPrueba('El nombre del asistente tiene que ser corto y con letras (ej. "Max").')
    const numero = normalizarTelefono(whatsapp)
    if (numero === numeroLinea()) throw new ErrorPrueba('Ese es el número de la línea de prueba.')
    const previa = cuentas().find((cu) => cu.whatsapp === numero && !(cu.estado === 'pendiente' && !pendienteViva(cu, t)))
    if (previa?.estado === 'activa') throw new ErrorPrueba(activa(previa, t) ? 'Ese número ya tiene una prueba activa.' : 'Ese número ya usó su prueba gratis.')
    if (duenioDeContacto(numero, t)) throw new ErrorPrueba('Ese número está como contacto en otra prueba activa; no puede tener una propia mientras tanto.')
    // Pendiente vieja o repetida del mismo número: se reemplaza.
    for (const cu of cuentas()) if (cu.whatsapp === numero && cu.estado === 'pendiente') delete d().cuentas[cu.id]
    let codigo
    do codigo = codigoAzar(); while (cuentas().some((cu) => cu.codigoAlta === codigo))
    const id = crypto.randomUUID()
    d().cuentas[id] = { id, nombre: nom, asistente: asis, whatsapp: numero, estado: 'pendiente', codigoAlta: codigo, creadaEn: t, verificadaEn: null, venceEn: null, recordatorioEn: null, contactos: [], sumas: 0, mensajes: [], uso: {}, avisos: {}, envios: [] }
    guardar()
    log('alta', { cuenta: id })
    return { cuenta: id, codigo, mensaje_de_alta: `hola ${codigo}`, numero }
  }

  async function mandarSistema(cu, texto) {
    try {
      await linea.enviar(cu.whatsapp, texto)
      return true
    } catch (error) {
      log('error_envio_sistema', { cuenta: cu.id, error: error.message })
      return false
    }
  }

  // ---------- mensajes entrantes ----------
  async function recibir({ numero: crudo, texto }) {
    const t = ahora()
    const numero = numeroEntrante(crudo)
    const cuerpo = String(texto || '').trim().slice(0, 2000)
    if (!numero || !cuerpo) return { tipo: 'ignorado' }

    // 1) Mensaje de alta: "hola ABC123" desde el número registrado.
    const posibles = cuerpo.toUpperCase().match(/\b[A-Z0-9]{6}\b/g) || []
    const pendiente = cuentas().find((cu) => cu.estado === 'pendiente' && pendienteViva(cu, t) && posibles.includes(cu.codigoAlta))
    if (pendiente) {
      if (pendiente.whatsapp !== numero) {
        log('alta_otro_numero', { cuenta: pendiente.id })
        await linea.enviar(numero, 'Ese código de alta está registrado con otro número. Escribí desde el WhatsApp que pusiste en el alta.').catch(() => {})
        return { tipo: 'alta_rechazada' }
      }
      Object.assign(pendiente, { estado: 'activa', codigoAlta: null, verificadaEn: t, venceEn: t + c.diasPrueba * DIA })
      registrarMensaje(pendiente, { dir: 'in', numero, quien: 'vos', texto: cuerpo })
      guardar()
      log('alta_verificada', { cuenta: pendiente.id })
      await mandarSistema(pendiente, `Listo, ${primerNombre(pendiente.nombre)}. ${pendiente.asistente} ya está activo por ${c.diasPrueba} días (hasta el ${fechaAR(pendiente.venceEn)}). Conectalo desde tu ChatGPT, Claude o Grok y pedile que le escriba a quien quieras.`)
      return { tipo: 'alta', cuenta: pendiente.id }
    }

    // 2) El propio usuario le escribe a la línea.
    const usuario = cuentas().filter((cu) => cu.whatsapp === numero && cu.estado === 'activa').sort((a, b) => b.verificadaEn - a.verificadaEn)[0]
    if (usuario) {
      registrarMensaje(usuario, { dir: 'in', numero, quien: 'vos', texto: cuerpo })
      guardar()
      return { tipo: 'usuario', cuenta: usuario.id }
    }

    // 3) Un contacto que sumó alguien: va a esa persona (primero la prueba activa; si no, la última que lo tuvo).
    const deContacto = duenioDeContacto(numero, t)
      || cuentas().filter((cu) => cu.estado === 'activa' && cu.contactos.some((x) => x.numero === numero)).sort((a, b) => b.verificadaEn - a.verificadaEn)[0]
    if (deContacto) {
      const contacto = deContacto.contactos.find((x) => x.numero === numero)
      registrarMensaje(deContacto, { dir: 'in', numero, quien: contacto.nombre, texto: cuerpo })
      let avisado = false
      if (activa(deContacto, t) && usoHoy(deContacto.avisos, t) < c.avisosDia) {
        sumarUso(deContacto.avisos, 1, t)
        guardar()
        const extracto = cuerpo.length > 240 ? `${cuerpo.slice(0, 239)}…` : cuerpo
        avisado = await mandarSistema(deContacto, `${contacto.nombre} te contestó: ${extracto}`)
      }
      guardar()
      return { tipo: 'contacto', cuenta: deContacto.id, avisado }
    }

    // 4) Desconocido: no se contesta; se registra el número (sin el texto).
    d().desconocidos.push({ ts: t, numero })
    if (d().desconocidos.length > 1000) d().desconocidos.splice(0, d().desconocidos.length - 1000)
    guardar()
    log('desconocido', { numero })
    return { tipo: 'desconocido' }
  }

  // ---------- herramientas por cuenta ----------
  function diasRestantes(cu, t = ahora()) { return Math.max(0, Math.ceil((cu.venceEn - t) / DIA)) }

  function estado(cuentaId) {
    const cu = cuentaDe(cuentaId)
    const t = ahora()
    const lineas = [`Asistente: ${cu.asistente} · de ${cu.nombre} · tu WhatsApp ${cu.whatsapp}`]
    if (cu.estado === 'pendiente') {
      lineas.push(`Prueba sin activar: mandá "hola ${cu.codigoAlta}" desde tu WhatsApp a la línea de prueba.`)
      return { texto: lineas.join('\n') }
    }
    if (vencida(cu, t)) lineas.push(`Prueba VENCIDA el ${fechaAR(cu.venceEn)}. ${textoVencida(c)}`)
    else lineas.push(`Prueba activa: quedan ${diasRestantes(cu, t)} día(s), vence el ${fechaAR(cu.venceEn)} (hora AR).`)
    lineas.push(`Contactos (${cu.contactos.length} de ${c.maxContactos}; altas usadas ${cu.sumas} de ${c.sumasMax}):`)
    lineas.push(...(cu.contactos.length ? cu.contactos.map((x) => `- ${x.nombre} · ${x.numero}`) : ['- (ninguno todavía: sumalos con sumar_contacto)']))
    lineas.push(`Mensajes hoy: ${usoHoy(cu.uso, t)} de ${c.topeUsuarioDia}. Horario para escribir a contactos: ${c.horaDesde} a ${c.horaHasta} h (hora AR); a vos, siempre.${enHorario(t) ? '' : ' Ahora está fuera de horario.'}`)
    lineas.push(`Línea de prueba hoy: ${usoHoy(d().linea.uso, t)} de ${c.topeLineaDia} mensajes en total.`)
    const sinLeer = cu.mensajes.filter((m) => m.dir === 'in' && m.quien !== 'vos' && m.n > (cu.leidoSeq || 0)).length
    lineas.push(`Respuestas sin ver: ${sinLeer}.`)
    return { texto: lineas.join('\n') }
  }

  function sumarContacto(cuentaId, { nombre, numero: crudo }) {
    const cu = cuentaDe(cuentaId)
    exigirActiva(cu)
    const nom = limpio(nombre, 40)
    if (nom.length < 2) throw new ErrorPrueba('Falta el nombre del contacto (ej. "Martín").')
    const numero = normalizarTelefono(crudo)
    if (numero === cu.whatsapp) throw new ErrorPrueba('Ese es tu propio número: tu asistente ya te puede escribir sin sumarte.')
    if (numero === numeroLinea()) throw new ErrorPrueba('Ese es el número de la línea de prueba.')
    if (cu.contactos.some((x) => x.numero === numero)) throw new ErrorPrueba('Ese contacto ya está en tu lista.')
    if (cu.contactos.some((x) => plegar(x.nombre) === plegar(nom))) throw new ErrorPrueba(`Ya tenés un contacto llamado ${nom}. Usá otro nombre (ej. con el apellido).`)
    if (cu.contactos.length >= c.maxContactos) throw new ErrorPrueba(`En la prueba podés tener hasta ${c.maxContactos} contactos. Quitá uno con quitar_contacto para sumar otro.`)
    if (cu.sumas >= c.sumasMax) throw new ErrorPrueba(`Ya sumaste ${c.sumasMax} contactos en esta prueba, que es el máximo. Con tu propia línea no hay este límite.`)
    const t = ahora()
    const otro = duenioDeContacto(numero, t)
    const esUsuario = cuentaDeUsuario(numero, t)
    if ((otro && otro.id !== cu.id) || (esUsuario && esUsuario.id !== cu.id)) {
      throw new ErrorPrueba('Ese contacto ya está en otra prueba; lo vas a poder usar cuando conectes tu propia línea.')
    }
    cu.contactos.push({ nombre: nom, numero, sumadoEn: t })
    cu.sumas += 1
    guardar()
    return { texto: `Sumé a ${nom} (${numero}). Contactos: ${cu.contactos.length} de ${c.maxContactos}.` }
  }

  function buscarContacto(cu, contacto) {
    const q = String(contacto || '').trim()
    if (!q) throw new ErrorPrueba('Decime qué contacto (nombre o número).')
    let numero = null
    try { numero = normalizarTelefono(q) } catch {}
    const encontrado = cu.contactos.find((x) => x.numero === numero)
      || cu.contactos.find((x) => plegar(x.nombre) === plegar(q))
      || (() => { const v = cu.contactos.filter((x) => plegar(x.nombre).startsWith(plegar(q))); return v.length === 1 ? v[0] : null })()
    if (!encontrado) {
      const lista = cu.contactos.map((x) => x.nombre).join(', ') || 'ninguno'
      throw new ErrorPrueba(`"${q.slice(0, 40)}" no está entre tus contactos (${lista}). En la prueba tu asistente solo le escribe a vos y a los contactos que sumes con sumar_contacto.`)
    }
    return encontrado
  }

  function quitarContacto(cuentaId, { contacto }) {
    const cu = cuentaDe(cuentaId)
    const x = buscarContacto(cu, contacto)
    cu.contactos = cu.contactos.filter((y) => y !== x)
    for (const [k, b] of borradores) if (b.cuenta === cu.id && b.numero === x.numero) borradores.delete(k)
    guardar()
    return { texto: `Quité a ${x.nombre}. Si te escribe a la línea de prueba, ya no te llega. Contactos: ${cu.contactos.length} de ${c.maxContactos}.` }
  }

  const esParaMi = (para) => ['yo', 'mi', 'mí', 'a mi', 'a mí', 'vos', 'usuario', 'propio', 'mio', 'mío', 'me'].includes(plegar(para))

  function destinoDe(cu, para) {
    if (!para || esParaMi(para)) return { numero: cu.whatsapp, nombre: 'vos', tercero: false }
    let numero = null
    try { numero = normalizarTelefono(para) } catch {}
    if (numero && numero === cu.whatsapp) return { numero, nombre: 'vos', tercero: false }
    const x = buscarContacto(cu, para)
    return { numero: x.numero, nombre: x.nombre, tercero: true }
  }

  function prefijo(cu) { return `Hola, soy ${cu.asistente}, el asistente de ${primerNombre(cu.nombre)}.` }

  function chequeosDeEnvio(cu, destino, partes, hash, t) {
    if (destino.tercero && !enHorario(t)) throw new ErrorPrueba(`Fuera de horario: a tus contactos tu asistente les escribe de ${c.horaDesde} a ${c.horaHasta} h (hora AR). A vos te puede escribir siempre.`)
    if (usoHoy(cu.uso, t) + partes.length > c.topeUsuarioDia) throw new ErrorPrueba(`Tope del día: tu asistente puede mandar ${c.topeUsuarioDia} WhatsApp por día y hoy ya van ${usoHoy(cu.uso, t)} (este envío son ${partes.length}). Sigue mañana.`)
    if (usoHoy(d().linea.uso, t) + partes.length > c.topeLineaDia) throw new ErrorPrueba('La línea de prueba llegó a su tope de mensajes de hoy (es compartida). Sigue mañana, o sin límites con tu propia línea.')
    const reciente = cu.envios.find((e) => e.numero === destino.numero && e.hash === hash && t - e.ts < c.duplicadoMin * MIN)
    if (reciente) throw new ErrorPrueba(`Ese mismo mensaje ya salió a ${destino.nombre} hace menos de ${c.duplicadoMin} minutos. No lo repito.`)
  }

  function preparar(cuentaId, { para, texto }) {
    const cu = cuentaDe(cuentaId)
    exigirActiva(cu)
    const destino = destinoDe(cu, para)
    let partes = partirTexto(texto, c)
    if (destino.tercero) {
      const p = prefijo(cu)
      partes = (p.length + 1 + partes[0].length <= c.maxChars) ? [`${p} ${partes[0]}`, ...partes.slice(1)] : [p, ...partes]
    }
    const hash = hashTexto(partes)
    const t = ahora()
    chequeosDeEnvio(cu, destino, partes, hash, t)
    for (const [k, b] of borradores) if (b.exp < t) borradores.delete(k)
    const id = crypto.randomBytes(9).toString('base64url')
    borradores.set(id, { cuenta: cu.id, numero: destino.numero, tercero: destino.tercero, nombre: destino.nombre, partes, hash, exp: t + c.borradorMin * MIN })
    const texto2 = [
      'BORRADOR · todavía no se envió nada',
      `borrador_id: ${id}`,
      `para: ${destino.tercero ? `${destino.nombre} (${destino.numero})` : `vos (${cu.whatsapp})`}`,
      `vence: en ${c.borradorMin} min, un solo uso`,
      `mensajes (${partes.length} WhatsApp, uno por renglón, en este orden):`,
      ...partes.map((p, i) => `${i + 1}. ${p}`),
      destino.tercero ? 'El primer mensaje lleva la presentación de tu asistente (la agrega el sistema, siempre).' : '',
      'Mostrale esta vista previa a la persona y, solo si dice que sí, llamá a enviar_mensaje con este borrador_id.',
    ].filter(Boolean).join('\n')
    return { texto: texto2, borrador_id: id, partes }
  }

  async function enviar(cuentaId, { borrador_id }) {
    const cu = cuentaDe(cuentaId)
    const id = String(borrador_id || '').trim()
    const b = borradores.get(id)
    if (!b || b.cuenta !== cu.id) throw new ErrorPrueba('Borrador inexistente, vencido o ya usado. Armá uno nuevo con preparar_mensaje.')
    borradores.delete(id) // un solo uso, pase lo que pase
    const t = ahora()
    exigirActiva(cu)
    if (b.exp < t) throw new ErrorPrueba(`El borrador venció (${c.borradorMin} min). Armá uno nuevo con preparar_mensaje.`)
    if (b.tercero && !cu.contactos.some((x) => x.numero === b.numero)) throw new ErrorPrueba(`${b.nombre} ya no está entre tus contactos. No se mandó nada.`)
    chequeosDeEnvio(cu, { numero: b.numero, nombre: b.nombre, tercero: b.tercero }, b.partes, b.hash, t)
    // Reserva antes de mandar: frena otro envío en paralelo que se pasaría del tope.
    sumarUso(cu.uso, b.partes.length, t)
    sumarUso(d().linea.uso, b.partes.length, t)
    const registro = { ts: t, numero: b.numero, hash: b.hash, partes: b.partes.length, enviadas: 0 }
    cu.envios.push(registro)
    if (cu.envios.length > 200) cu.envios.splice(0, cu.envios.length - 200)
    guardar()
    let error = null
    for (let i = 0; i < b.partes.length; i++) {
      if (i > 0) { const [a, z] = c.pausaMs; await esperar(a + Math.floor(Math.random() * Math.max(0, z - a))) }
      try {
        await linea.enviar(b.numero, b.partes[i])
        registro.enviadas += 1
        registrarMensaje(cu, { dir: 'out', numero: b.numero, quien: b.tercero ? b.nombre : 'vos', texto: b.partes[i] })
      } catch (e) {
        error = e
        break
      }
    }
    const sinSalir = b.partes.length - registro.enviadas
    if (sinSalir) { sumarUso(cu.uso, -sinSalir, t); sumarUso(d().linea.uso, -sinSalir, t) }
    guardar()
    log('envio', { cuenta: cu.id, partes: b.partes.length, enviadas: registro.enviadas, tercero: b.tercero })
    if (error) {
      throw new ErrorPrueba(`Salieron ${registro.enviadas} de ${b.partes.length} mensajes a ${b.nombre}; el resto falló (${error.message}). Revisá con ver_respuestas antes de reintentar.`)
    }
    return { texto: `Listo: salieron ${registro.enviadas} WhatsApp a ${b.tercero ? b.nombre : 'vos'}. Hoy van ${usoHoy(cu.uso, t)} de ${c.topeUsuarioDia}.${b.tercero ? ' Cuando conteste, te aviso por WhatsApp y lo ves con ver_respuestas.' : ''}` }
  }

  function verRespuestas(cuentaId, { contacto, limite } = {}) {
    const cu = cuentaDe(cuentaId)
    const n = Math.min(100, Math.max(1, Number(limite) || 20))
    let lista = cu.mensajes
    let titulo = 'Últimos mensajes de todas tus charlas'
    if (contacto) {
      const destino = destinoDe(cu, contacto)
      lista = lista.filter((m) => m.numero === destino.numero)
      titulo = `Charla con ${destino.nombre}`
    } else {
      lista = lista.filter((m) => m.dir === 'in')
      titulo = 'Respuestas recibidas (todas)'
    }
    const ultimos = lista.slice(-n)
    cu.leidoSeq = cu.seq || 0
    guardar()
    if (!ultimos.length) return { texto: `${titulo}: no hay mensajes todavía.` }
    return { texto: [`${titulo} (hora AR):`, ...ultimos.map((m) => `${fechaAR(m.ts)} ${m.dir === 'in' ? `← ${m.quien}` : `→ ${m.quien === 'vos' ? 'a vos' : m.quien}`}: ${m.texto}`)].join('\n') }
  }

  // ---------- tareas periódicas (cron) ----------
  async function tareasPeriodicas() {
    const t = ahora()
    const hechos = []
    for (const cu of cuentas()) {
      if (!activa(cu, t) || cu.recordatorioEn) continue
      if (t < cu.verificadaEn + c.diaRecordatorio * DIA || !enHorario(t)) continue
      cu.recordatorioEn = t
      guardar()
      await mandarSistema(cu, textoRecordatorio(cu, c))
      hechos.push({ tipo: 'recordatorio', cuenta: cu.id })
    }
    return hechos
  }

  // ---------- ingreso (OAuth) ----------
  // Cuenta que puede conectar su ChatGPT/Claude: verificada (activa o vencida, para leer sus datos).
  function cuentaParaIngreso(crudo) {
    let numero
    try { numero = normalizarTelefono(crudo) } catch { return null }
    return cuentas().filter((cu) => cu.whatsapp === numero && cu.estado === 'activa').sort((a, b) => b.verificadaEn - a.verificadaEn)[0] || null
  }

  return {
    config: c,
    alta,
    recibir,
    estado,
    sumarContacto,
    quitarContacto,
    preparar,
    enviar,
    verRespuestas,
    tareasPeriodicas,
    cuentaParaIngreso,
    existeCuenta: (id) => Boolean(d().cuentas[id] && d().cuentas[id].estado === 'activa'),
    mandarSistema: (cuentaId, texto) => mandarSistema(cuentaDe(cuentaId), texto),
    _borradores: borradores,
  }
}
