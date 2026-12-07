# Mensajes automáticos de la prueba gratis (para aprobar)

Cada renglón numerado es un WhatsApp aparte (máx. 300 caracteres). Entre `<…>` va lo que se completa solo.
El código está en `src/prueba/textos.js`. **Mientras `PRUEBA_TEXTOS_APROBADOS` no sea `true`, ninguno de los
borradores sale** (el servidor lo registra como "texto sin aprobar"). Para aprobar: corregí acá, pasá los cambios
a `textos.js` y arrancá con `PRUEBA_TEXTOS_APROBADOS=true`.

Todos van solo al WhatsApp de la propia persona. Los toques de días salen una vez, dentro de su día y entre 9 y 21 h AR.

## Aprobado

**Bienvenida** (al mandar "hola CÓDIGO", al toque)
1. ¡Hola <Lucas>! Soy <Max>, tu asistente. En 2 minutos me conectás a tu ChatGPT y empiezo a trabajar: <link a la página de conexión>

## Borradores (no salen hasta aprobar)

**Ayuda para conectar** (a los 3 min del link, si todavía no conectó su IA; una vez)
1. <Lucas>, vi que todavía no me conectaste. Si te trabaste, abrí de nuevo el link y elegí dónde usás la IA: son 4 pasos.
2. <link>
3. Si algo no te sale, contestame acá qué te aparece y lo vemos.

**Día 1: escribirle a alguien real**
1. <Lucas>, una idea para hoy: pedile a <ChatGPT|Claude|Grok> que le escriba a alguien real de tu trabajo, un cliente o un proveedor.
2. Sumalo como contacto, decile qué querés que le diga y yo me presento solo. Cuando conteste, te aviso por acá.

**Día 2: check-in**
1. Hola <Lucas>, ¿cómo te va con <Max>? ¿Hay algo que no salió como esperabas?
2. Contestame acá, que lo leemos.

**Día 5: recordatorio**
1. <Lucas>, a <Max> le quedan <2> días de prueba.
2. Si te viene sirviendo, conectá tu propia línea de WhatsApp y sigue trabajando para vos por USD 39/mes.

**Día 6: resumen con números reales**
1. Tu semana con <Max>: mandó <N> mensajes, te contestaron <N> veces y sumaste <N> contactos.
2. Para quedártelo: conectá tu línea de WhatsApp y sigue igual por USD 39/mes. Tus contactos y mensajes pasan con vos.

Notas para decidir:
- Día 2 y la ayuda piden "contestame acá": esas respuestas quedan guardadas en la cuenta de la persona y hoy solo se ven
  como conteo en `npm run prueba:metricas` (columna "le escribió a la línea"). Falta una bandeja para leerlas.
- Día 6 no tiene link para conectar la línea propia porque ese flujo todavía no existe.
- Los números del resumen salen de la cuenta: "mandó" = WhatsApp que salieron (a contactos y a la persona),
  "te contestaron" = mensajes recibidos de contactos, "contactos" = contactos que sumó en la prueba.
