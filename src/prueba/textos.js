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

// Con la charla por WhatsApp prendida se empieza acá mismo; conectar la IA es opcional.
export const BIENVENIDA_CHARLA = (cu, link) => [
  `¡Hola ${pila(cu.nombre)}! Soy ${cu.asistente}, tu asistente. Le escribo por WhatsApp a quien me pidas y te aviso cuando contesta.`,
  'Empecemos: pasame el nombre y el número de alguien y qué querés que le diga. Antes de mandarlo te lo muestro.',
  `Si preferís, también me podés usar desde ChatGPT, Claude o Grok: ${link}`,
]

export const AYUDA_CONEXION = (cu, link) => [
  `${pila(cu.nombre)}, vi que todavía no me conectaste. Si te trabaste, abrí de nuevo el link y elegí dónde usás la IA: son 4 pasos.`,
  link,
  'Si algo no te sale, contestame acá qué te aparece y lo vemos.',
]

export const TOQUES = {
  dia1: (cu, { porChat } = {}) => porChat ? [
    `${pila(cu.nombre)}, una idea para hoy: pedime que le escriba a alguien real de tu trabajo, un cliente o un proveedor.`,
    'Pasame su nombre, su número y qué le digo. Yo me presento solo y, cuando conteste, te aviso por acá.',
  ] : [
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

// ---------- Charla por WhatsApp con la persona (18/12): el asistente siempre contesta ----------
export const CHARLA = {
  sin_ia: (cu, link) => [`Ahora no puedo tomar tu pedido por acá. Pedímelo desde ${cu.conectoEn ? ia(cu) : `tu IA (se conecta acá: ${link})`} o probá de nuevo en un rato.`],
  audio: () => ['No pude escuchar ese audio. Mandame uno más corto o escribímelo.'],
  adjunto: () => ['Todavía no puedo ver adjuntos. Contame por escrito qué necesitás.'],
  tope: (cu) => [`Por hoy llegamos al máximo de mensajes por acá. Seguimos mañana${cu.conectoEn ? `, o pedímelo desde ${ia(cu)}` : ''}.`],
  confirmar_programado: (n, cuando) => `A esta hora no le escribo a tus contactos. ¿${n > 1 ? 'Los' : 'Lo'} mando ${cuando}? Contestame "sí" o decime qué cambio.`,
  confirmar_hora: (n) => `¿${n > 1 ? 'Los' : 'Lo'} dejo programado${n > 1 ? 's' : ''}? Contestame "sí" o decime qué cambio.`,
  programado: (nombres, cuando) => `Listo, le escribo a ${nombres} ${cuando}. Si cambiás de idea, decime y no lo mando.`,
  salio_programado: (nombre) => `Ya le mandé a ${nombre} el mensaje que dejaste programado. Cuando conteste, te aviso acá.`,
  descartado: () => ['Listo, no mando nada.'],
  cierre_respuesta: () => 'Si querés contestarle, decime acá qué le digo.',
  no_entendi: () => ['No te entendí bien. ¿Me lo decís de otra forma?'],
  borrador: (nombre, cuando = '') => `Así le va a llegar a ${nombre}${cuando ? `, ${cuando}` : ''}:`,
  confirmar: (n) => (n > 1 ? '¿Los mando? Contestame "sí" o decime qué cambio.' : '¿Lo mando? Contestame "sí" o decime qué cambio.'),
  enviado: (nombres) => `Listo, le escribí a ${nombres}. Cuando conteste, te aviso acá.`,
}
// ---------- Agenda (Google Calendar), solo si está configurada en el servidor (nuevo el 18/12, falta el OK de Seba) ----------
const entre = (t) => `"${t}"`
const varios = (l) => l.map(entre).join(' y ')
export const AGENDA = {
  // Mientras la app de Google esté en prueba, cada cuenta se carga a mano antes de pasarle el link.
  pedir_mail: () => 'Para ver tu agenda primero te la tenemos que habilitar. Pasame el mail de Google que usás para tu calendario.',
  anotado: (mail) => `Listo, anoté ${mail}. Cuando esté habilitado te paso por acá el link para conectarlo.`,
  link: (link) => `Para eso necesito ver tu Google Calendar. Conectalo acá, es un minuto: ${link}`,
  link_de_nuevo: (link) => `Google me cortó el acceso a tu agenda. Conectala de nuevo acá: ${link}`,
  conectada: () => ['Listo, ya puedo ver tu agenda. Preguntame qué tenés mañana o pedime que te busque un horario libre.'],
  desconectada: () => 'Listo, desconecté tu agenda. Ya no la puedo ver.',
  no_estaba: () => 'Tu agenda no está conectada.',
  borrador: ({ titulo, cuando, con }) => `Esto te agendo: ${entre(titulo)}${con ? `, con ${con}` : ''}, ${cuando}.`,
  ocupado: () => 'Ojo: a esa hora ya tenés algo.',
  confirmar: (n) => `¿${n > 1 ? 'Los' : 'Lo'} agendo? Contestame "sí" o decime qué cambio.`,
  confirmar_todo: ({ mensajes, eventos, cuando, programado }) => `${cuando ? 'A esta hora no le escribo a tus contactos. ' : ''}¿${programado ? 'Dejo programado' : 'Mando'} ${mensajes > 1 ? 'los mensajes' : 'el mensaje'}${cuando ? ` ${cuando}` : ''} y agendo ${eventos > 1 ? 'los eventos' : 'el evento'}? Contestame "sí" o decime qué cambio.`,
  listo: ({ titulo, cuando }) => `Listo, agendé ${entre(titulo)} ${cuando}.`,
  fallo: {
    ocupado: (t) => `No agendé ${entre(t)}: ese horario se ocupó recién.`,
    paso: (t) => `No agendé ${entre(t)}: esa hora ya pasó. Decime otra.`,
    desconectada: (t) => `No agendé ${entre(t)}.`,
    fallo: (t) => `No pude agendar ${entre(t)}: falló Google.`,
    duda: (t) => `Google no me confirmó si ${entre(t)} quedó agendado. Fijate en tu calendario.`,
  },
  igual: () => '¿Lo agendo igual? Contestame "sí" o decime otro horario.',
  de_nuevo: () => '¿Pruebo de nuevo? Contestame "sí". No se va a repetir.',
  descartado: (conMensajes) => [conMensajes ? 'Listo, no mando ni agendo nada.' : 'Listo, no agendo nada.'],
  no_agende: (pendientes) => [pendientes.length ? `Todavía no agendé ${varios(pendientes)}. Si querés que lo haga, decime "agendalo".` : 'Todavía no agendé nada. Decime qué, qué día y a qué hora, y te lo muestro antes.'],
}

// Un mensaje a un contacto que no se entregó.
export const SIN_ENTREGAR = (cu, { contacto, fallo }) => [fallo
  ? `No pude entregarle el mensaje a ${contacto}. Fijate si el número está bien.`
  : `El mensaje a ${contacto} salió, pero todavía no le llegó. Puede tener el teléfono apagado o sin señal.`]

// ---------- Primeros 10 minutos: tres misiones (nuevo el 8/12, falta el OK de Seba) ----------
// Salen solo con la bandera misiones (PRUEBA_MISIONES=true). Con la bandera apagada todo queda como antes.
// Rubro: se detecta por palabras en negocio.que_hace (el campo "negocio" del formulario). El orden importa: gana el
// primero que coincide ("venta de propiedades" es inmobiliaria, no comercio). Sin coincidencia, el genérico.
// frase: el primer encargo, para copiar y pegar en la IA. ejemplo: lo que se le propone guardar en "mi negocio".
export const RUBROS = [
  {
    id: 'inmobiliaria',
    palabras: /\b(inmobiliari|propiedad|alquiler|alquila|departamento|bienes raices|corredor|tasacion|real estate|loteo)/,
    frase: 'Escribile a alguien que me consultó por una propiedad y preguntale si quiere coordinar una visita esta semana',
    ejemplo: 'guardá en mi negocio que trabajo en [tu zona] y que las visitas se coordinan con un día de anticipación',
  },
  {
    id: 'gastronomia',
    palabras: /\b(restaurant|restoran|resto\b|restobar|bar\b|cafe|cafeteria|comida|catering|pasteler|panader|cocina|cociner|delivery|vianda|torta|pizz|hamburgues|chef|gastronom|helader|cerveceria|parrilla|sushi)/,
    frase: 'Escribile a un cliente habitual y preguntale si quiere reservar para este finde',
    ejemplo: 'guardá en mi negocio que abrimos de martes a domingo y que las reservas son por WhatsApp',
  },
  {
    id: 'salud',
    palabras: /\b(masaj|estetica|spa\b|unas|manicur|peluquer|barber|belleza|cosmetolog|depilacion|kinesiolog|fisio|nutricion|psicolog|terap|odontolog|dentist|medic|salud|pilates|yoga|entrenador|gimnasio|maquillaj|pestanas|facial|reiki)/,
    frase: 'Escribile a mi último cliente y ofrecele un turno esta semana',
    ejemplo: 'guardá en mi negocio que la sesión de una hora sale [tu precio] y que a mis clientes los trato de vos',
  },
  {
    id: 'educacion',
    palabras: /\b(clase|curso|profe|docente|escuela|academia|taller|capacitacion|ensen|tutor|idioma|ingles|alumn|educacion|apoyo escolar)/,
    frase: 'Escribile a un alumno y preguntale qué día le queda bien la próxima clase',
    ejemplo: 'guardá en mi negocio que la clase suelta sale [tu precio] y que el pack de 4 tiene descuento',
  },
  {
    id: 'consultoria',
    palabras: /\b(consult|asesor|contador|contable|abogad|juridic|legal|agencia|marketing|disen|freelance|coach|arquitect|programador|desarrollador|software|servicios profesionales|mentor|profesional)/,
    frase: 'Escribile a un cliente contento con mi trabajo y pedile que me deje una reseña',
    ejemplo: 'guardá en mi negocio que la primera reunión es sin cargo y que hablo cercano pero profesional',
  },
  {
    id: 'comercio',
    palabras: /\b(tienda|vendo|venta|vendemos|comercio|local|ropa|indumentaria|producto|e-?commerce|mayorista|minorista|kiosco|almacen|ferreteria|libreria|joyeria|accesorio|shop|distribuidor|emprendimiento)/,
    frase: 'Escribile a un cliente que me compró hace poco y preguntale si le llegó todo bien',
    ejemplo: 'guardá en mi negocio que hago envíos a todo el país y que el envío sale [tu precio]',
  },
]
export const RUBRO_GENERICO = {
  id: 'generico',
  frase: 'Escribile a un amigo que conteste rápido y preguntale si está libre el viernes',
  ejemplo: 'guardá en mi negocio que hago [qué hacés], que mis precios son [tus precios] y que hablo de vos',
}

// Misión 1: el primer encargo. Reemplaza a la ayuda de los 3 minutos (por eso, si todavía no conectó, lleva el link).
export const MISION_1 = (cu, { frase, link, conectado, porChat }) => porChat
  ? [`${pila(cu.nombre)}, una idea para arrancar: "${frase}". Pedímelo así, por acá, con su nombre y número. Elegí a alguien que conteste enseguida.`]
  : conectado
  ? [`${pila(cu.nombre)}, tu primer encargo: copiale esto a ${ia(cu)}: "${frase}". Elegí a alguien que conteste enseguida.`]
  : [
    `${pila(cu.nombre)}, tu primer encargo: cuando me conectes, copiale esto a tu IA: "${frase}". Elegí a alguien que conteste enseguida.`,
    `Si te trabaste conectándome, abrí de nuevo este link: ${link}`,
  ]

// Misión 2, parte 1: apenas sale el primer WhatsApp a un contacto.
export const MISION_2_SALIO = (cu, { contacto }) => [`Listo, salió. Cuando ${contacto} conteste, te aviso acá.`]
// Misión 2, parte 2: cierre del aviso "<contacto> te contestó: …", solo en la primera respuesta.
export const MISION_2_CIERRE = (cu, { contacto }) => `Preguntale a ${ia(cu)} "¿qué me respondió ${contacto}?" o pedile que le conteste.`

// Misión 3: guardar algo en "mi negocio". Tras la primera respuesta o, si nadie contestó, a las 24 h del primer envío.
export const MISION_3 = (cu, { ejemplo, hubo_respuesta, porChat }) => [
  `${pila(cu.nombre)}, ${hubo_respuesta ? 'un paso más' : 'mientras esperás la respuesta'}: ${porChat ? 'decime por acá' : `decile a ${ia(cu)}`} "${ejemplo}". Así escribo con tu voz y sin inventar precios.`,
]

// ---------- Bienvenida paso a paso por WhatsApp (19/12, falta el OK de Seba) ----------
// Sale con la bandera onboarding (PRUEBA_ONBOARDING=true) y la charla con IA prendida. Reemplaza a BIENVENIDA_CHARLA
// y al PDF de entrada: un WhatsApp por paso, cada uno pide una sola cosa y espera la respuesta. Lógica: onboarding.js.
// Sin ¿ ni ¡, como mucho un emoji por mensaje.
export const ONBOARDING = {
  hola: (cu) => [`Hola ${pila(cu.nombre)} 👋 Soy ${cu.asistente}, tu asistente. Le escribo por WhatsApp a quien me pidas y te aviso cuando te contesta. Lo probamos ahora? Son 2 minutos.`],
  pedir_nombre: () => ['Genial 🙌 Pensá en alguien que te conteste rápido: un amigo, alguien de tu equipo. Cómo se llama?'],
  pedir_nombre_solo: () => ['Y cómo se llama esa persona? 🙂'],
  pedir_numero: (nombre) => [`Perfecto. Pasame el número de ${nombre}, con característica. Por ejemplo: 11 2345 6789 📱`],
  pedir_mensaje: (nombre) => [`Listo, ${nombre} quedó en tus contactos ✅ Qué querés que le diga? Escribilo como te salga: lo acomodo y te lo muestro antes de mandarlo.`],
  pausa: () => ['Dale, sin apuro 👍 Cuando quieras, escribime "probar" y arrancamos.'],
  numero_propio: () => ['Ese es tu número 😅 Pasame el de la otra persona.'],
  numero_mal: () => ['Ese número no me cierra 🤔 Pasámelo con característica, por ejemplo 11 2345 6789 o +54 9 351 123 4567.'],
  // Herramientas: recién después del primer mensaje (con su respuesta, o 20 min sin respuesta).
  pedir_ia: () => ['Te muestro una cosa más? 🔌 También me podés pedir cosas desde tu IA. Cuál usás: ChatGPT, Claude o Grok? Si ninguna, decime "ninguna".'],
  otra_ia: () => ['Por ahora me conecto con ChatGPT, Claude y Grok. Si usás alguna, decime cuál. Si no, decime "ninguna" y seguimos por acá 🙂'],
  // Pasos por IA: los mismos de la página de conexión (pagina-conexion.js), de a uno. A = nombre del asistente, url = la del MCP.
  // Grok: pasos sin probar todavía (igual que en la página).
  ia: {
    ChatGPT: (A, url) => [
      'Dale 🙌 Son 4 pasos y te los paso de a uno. Primero: abrí chatgpt.com en la compu. Hace falta un plan pago (Plus, Pro o Business). Avisame con un "listo".',
      'Ahora andá a Ajustes, después Apps y conectores, y activá el Modo desarrollador. Listo?',
      `Tocá Crear conector. En Nombre poné ${A} y en URL pegá esta dirección: ${url}`,
      'Último paso 🔐 Te va a pedir tu WhatsApp: ponelo y escribí el código que te mando por acá.',
    ],
    Claude: (A, url) => [
      'Dale 🙌 Son 3 pasos y te los paso de a uno. Primero: entrá a claude.ai o a la app de Claude en la compu. Avisame con un "listo".',
      `Ahora andá a Ajustes, después Conectores, y tocá Agregar conector personalizado. En Nombre poné ${A} y en URL pegá esta dirección: ${url}`,
      'Último paso 🔐 Tocá Agregar y después Conectar. Te va a pedir tu WhatsApp: ponelo y escribí el código que te mando por acá.',
    ],
    Grok: (A, url) => [
      'Dale 🙌 Son 3 pasos y te los paso de a uno. Primero: en Grok, buscá en Ajustes la opción de conectores o herramientas externas. Avisame con un "listo".',
      `Agregá uno nuevo. En Nombre poné ${A} y en la dirección pegá esta: ${url}`,
      'Último paso 🔐 Te va a pedir tu WhatsApp: ponelo y escribí el código que te mando por acá.',
    ],
  },
  ia_conectada: (cu) => [{
    ChatGPT: 'Listo, ya estoy conectado a tu ChatGPT 🎉 En un chat nuevo sumame desde el + y probá: "mandame un WhatsApp con lo que podés hacer por mí".',
    Claude: 'Listo, ya estoy conectado a tu Claude 🎉 En un chat, activame en el menú de herramientas y probá: "mandame un WhatsApp con lo que podés hacer por mí".',
  }[cu.ia] || `Listo, ya estoy conectado a ${ia(cu)} 🎉 Probá pedirle: "mandame un WhatsApp con lo que podés hacer por mí".`],
  ia_ayuda: (link) => [`Acá tenés los mismos pasos en una página, con la dirección lista para copiar. El link es solo tuyo: ${link}`],
  ia_esperando: () => ['Todavía no me veo conectado 🤔 Fijate si te pidió tu WhatsApp y el código que te mandé. Si te trabás, escribime "ayuda".'],
  pedir_agenda: () => ['Una última 📅 También puedo mirar tu Google Calendar y buscarte horarios libres. Lo conectamos?'],
  cierre: (cu) => [`Listo ${pila(cu.nombre)}, ya tenés lo básico ✅ Cuando quieras, pedime por acá que le escriba a alguien. Y si querés una guía con todo lo que hago, pedímela.`],
  guia_no: () => ['Ahora no te la puedo mandar. Probá de nuevo en un rato.'],
  // Después de contestar algo que no era el paso, se retoma donde estaba (como mucho 2 veces por paso).
  retome: {
    arranque: () => 'Cuando quieras lo probamos: contestame "dale" 🙂',
    nombre: () => 'Volviendo a la prueba: cómo se llama la persona a la que le escribo? 🙂',
    numero: (n) => `Y el número de ${n}? Con característica, por ejemplo 11 2345 6789 📱`,
    mensaje: (n) => `Contame qué le digo a ${n} y te lo muestro antes de mandarlo ✍️`,
    confirmar: (n) => `Te quedó el mensaje para ${n} sin mandar. Lo mando? Contestame "sí" o decime qué cambio.`,
    herramienta: () => 'Seguimos? Decime qué IA usás: ChatGPT, Claude o Grok. Si ninguna, decime "ninguna".',
    ia: () => 'Cuando termines ese paso, avisame con un "listo" 👍 Si te trabás, escribime "ayuda".',
    agenda: () => 'Conectamos tu Google Calendar? Contestame sí o no 📅',
    agenda_mail: () => 'Pasame el mail de Google que usás para tu calendario 📧',
  },
}
