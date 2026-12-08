// Textos que manda la línea de prueba por su cuenta. Fuente para revisar: docs/mensajes_prueba.md.
// Cada texto es una lista de mensajes (un WhatsApp por elemento, máx. 300 caracteres).
// Todos aprobados por Seba el 7/12/2026. La bandera textos_aprobados (PRUEBA_TEXTOS_APROBADOS=false) apaga
// AYUDA_CONEXION y TOQUES sin tocar el código; BIENVENIDA sale siempre.
const pila = (nombre) => String(nombre || '').trim().split(/\s+/)[0]
const ia = (cu) => cu.ia || 'tu ChatGPT'

// Invitación a una persona que se anotó en ruptiveai.com/asistente (aprobada por Seba, 7/12). Ajuste del 8/12: sin
// código (contestar "hola" desde ese WhatsApp ya lo verifica), así el único código es el de conectar la IA.
export const INVITACION = (cu) => [
  `¡Hola ${pila(cu.nombre)}! Para activar a ${cu.asistente} contestame: hola`,
]

// Código de la pantalla de conexión de la IA. Si el número tenía un alta pendiente, este mismo código la activa.
export const CODIGO_INGRESO = (asistente, codigo) => [
  `Tu código para conectar ${asistente ? `a ${asistente}` : 'tu asistente'}: ${codigo}. Vence en 10 minutos. Si no lo pediste, ignoralo.`,
]

// Texto del PDF de guía (va como pie del documento adjunto, al quedar activa la cuenta). Nuevo el 8/12: falta el OK de Seba.
export const GUIA = (cu) => `Te dejo la guía de ${cu.asistente}: qué puede hacer por vos y cómo pedírselo.`

export const BIENVENIDA = (cu, link) => [
  `¡Hola ${pila(cu.nombre)}! Soy ${cu.asistente}, tu asistente. En 2 minutos me conectás a tu ChatGPT y empiezo a trabajar: ${link}`,
]

export const AYUDA_CONEXION = (cu, link) => [
  `${pila(cu.nombre)}, vi que todavía no me conectaste. Si te trabaste, abrí de nuevo el link y elegí dónde usás la IA: son 4 pasos.`,
  link,
  'Si algo no te sale, contestame acá qué te aparece y lo vemos.',
]

export const TOQUES = {
  dia1: (cu) => [
    `${pila(cu.nombre)}, una idea para hoy: pedile a ${ia(cu)} que le escriba a alguien real de tu trabajo, un cliente o un proveedor.`,
    `Sumalo como contacto, decile qué querés que le diga y yo me presento solo. Cuando conteste, te aviso por acá.`,
  ],
  dia2: (cu) => [
    `Hola ${pila(cu.nombre)}, ¿cómo te va con ${cu.asistente}? ¿Hay algo que no salió como esperabas?`,
    'Contestame acá, que lo leemos.',
  ],
  dia5: (cu, { diasRestantes, precio }) => [
    `${pila(cu.nombre)}, a ${cu.asistente} le quedan ${diasRestantes} días de prueba.`,
    `Si te viene sirviendo, conectá tu propia línea de WhatsApp y sigue trabajando para vos por ${precio}.`,
  ],
  dia6: (cu, { enviados, respuestas, contactos, precio }) => [
    `Tu semana con ${cu.asistente}: mandó ${enviados} ${enviados === 1 ? 'mensaje' : 'mensajes'}, te ${respuestas === 1 ? 'contestaron 1 vez' : `contestaron ${respuestas} veces`} y sumaste ${contactos} ${contactos === 1 ? 'contacto' : 'contactos'}.`,
    `Para quedártelo: conectá tu línea de WhatsApp y sigue igual por ${precio}. Tus contactos y mensajes pasan con vos.`,
  ],
}

export const DIAS_TOQUE = { dia1: 1, dia2: 2, dia5: 5, dia6: 6 }
