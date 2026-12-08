# Mensajes automáticos de la prueba gratis

**Todos aprobados por Seba el 7/12/2026**, tal cual, con un ajuste: en el resumen del día 6, "mandó" cuenta solo los
WhatsApp a contactos. Cada renglón numerado es un WhatsApp aparte (máx. 300 caracteres). Entre `<…>` va lo que se
completa solo. El código está en `src/prueba/textos.js`. Para apagar la ayuda y los toques sin tocar código:
`PRUEBA_TEXTOS_APROBADOS=false` (la bienvenida sale siempre). Un cambio de texto se hace acá y en `textos.js` a la vez.

Todos van solo al WhatsApp de la propia persona. Los toques de días salen una vez, dentro de su día y entre 9 y 21 h AR.

## Aprobados (7/12/2026, Seba)

**Invitación** (alta desde la web; ajuste del 8/12: sin código, así el único código es el de conectar la IA)
1. ¡Hola <Lucas>! Para activar a <Max> contestame: hola

**Bienvenida** (al contestar "hola" o "hola CÓDIGO", al toque)
1. ¡Hola <Lucas>! Soy <Max>, tu asistente. En 2 minutos me conectás a tu ChatGPT y empiezo a trabajar: <link a la página de conexión>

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

**Día 6: resumen con números reales** ("mandó" = solo WhatsApp a contactos)
1. Tu semana con <Max>: mandó <N> mensajes, te contestaron <N> veces y sumaste <N> contactos.
2. Para quedártelo: conectá tu línea de WhatsApp y sigue igual por USD 39/mes. Tus contactos y mensajes pasan con vos.

## Nuevos (aprobados por Seba el 8/12/2026)

**Código para conectar la IA** (pantalla de conexión de ChatGPT, Claude o Grok; también activa un alta pendiente)
1. Tu código para conectar a <Max>: <123456>. Vence en 10 minutos. Si no lo pediste, ignoralo.
   (Número sin alta: "Tu código para conectar tu asistente: …")

**Guía en PDF** (documento adjunto "Guía de tu asistente.pdf", una vez, al quedar activa; en horario 9 a 21 h; si falta
`src/prueba/publico/guia-asistente.pdf` no sale)
- Pie del documento: Te dejo la guía de <Max>: qué puede hacer por vos y cómo pedírselo.

Notas:
- Bandeja: lo que la persona le escribe a la línea (respuesta al check-in, a la ayuda, etc.) se guarda en su cuenta y
  se reenvía por la misma línea al WhatsApp de `PRUEBA_ADMIN_WHATSAPP` como "Prueba · <Nombre> (<número>): <texto>"
  (máx. 50 reenvíos por día; sin esa variable, solo se guarda).
- Día 6 no tiene link para conectar la línea propia porque ese flujo todavía no existe.
- Números del resumen: "mandó" = WhatsApp que salieron a contactos (no cuenta los del sistema ni los que Max le manda a
  la persona), "te contestaron" = mensajes recibidos de contactos, "contactos" = contactos que sumó en la prueba.
