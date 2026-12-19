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

**Bienvenida con la charla por WhatsApp prendida** (18/12/2026, Seba aprobó el cambio de enfoque; reemplaza a la anterior y a la ayuda para conectar)
1. ¡Hola <Lucas>! Soy <Max>, tu asistente. Le escribo por WhatsApp a quien me pidas y te aviso cuando contesta.
2. Empecemos: pasame el nombre y el número de alguien y qué querés que le diga. Antes de mandarlo te lo muestro.
3. Si preferís, también me podés usar desde ChatGPT, Claude o Grok: <link a la página de conexión>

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

## Misiones (aprobadas por Seba el 8/12/2026)

Tres misiones para los primeros 10 minutos: llevan a la persona a que un contacto le conteste y el asistente le avise.
Están apagadas hasta el OK: salen solo con `PRUEBA_MISIONES=true`. Prendidas, la **misión 1 reemplaza a la ayuda de
los 3 minutos** (no suma un mensaje). Cada una sale una vez, entre 9 y 21 h AR, con al menos 2 min entre mensajes del
sistema que salen solos. Solo para cuentas verificadas después de prender la bandera.

**Primer encargo según el rubro** (se detecta por palabras en lo que puso en "negocio" del formulario; si no coincide, el genérico)

| Rubro | Frase para copiar en la IA (misión 1) | Ejemplo para "mi negocio" (misión 3) |
|---|---|---|
| Masajes, estética, salud | Escribile a mi último cliente y ofrecele un turno esta semana | guardá en mi negocio que la sesión de una hora sale [tu precio] y que a mis clientes los trato de vos |
| Consultoría, servicios profesionales | Escribile a un cliente contento con mi trabajo y pedile que me deje una reseña | guardá en mi negocio que la primera reunión es sin cargo y que hablo cercano pero profesional |
| Comercio, tienda | Escribile a un cliente que me compró hace poco y preguntale si le llegó todo bien | guardá en mi negocio que hago envíos a todo el país y que el envío sale [tu precio] |
| Gastronomía | Escribile a un cliente habitual y preguntale si quiere reservar para este finde | guardá en mi negocio que abrimos de martes a domingo y que las reservas son por WhatsApp |
| Educación, cursos | Escribile a un alumno y preguntale qué día le queda bien la próxima clase | guardá en mi negocio que la clase suelta sale [tu precio] y que el pack de 4 tiene descuento |
| Inmobiliaria | Escribile a alguien que me consultó por una propiedad y preguntale si quiere coordinar una visita esta semana | guardá en mi negocio que trabajo en [tu zona] y que las visitas se coordinan con un día de anticipación |
| Genérico | Escribile a un amigo que conteste rápido y preguntale si está libre el viernes | guardá en mi negocio que hago [qué hacés], que mis precios son [tus precios] y que hablo de vos |

**Misión 1: primer encargo** (a los 3 min de la bienvenida, en lugar de la ayuda; si entró por la IA, a los 3 min de
conectarse. No sale si ya le escribió a un contacto)
- Ya conectó su IA:
  1. <Lucas>, tu primer encargo: copiale esto a <ChatGPT>: "<frase del rubro>". Elegí a alguien que conteste enseguida.
- Todavía no la conectó (hace de ayuda):
  1. <Lucas>, tu primer encargo: cuando me conectes, copiale esto a tu IA: "<frase del rubro>". Elegí a alguien que conteste enseguida.
  2. Si te trabaste conectándome, abrí de nuevo este link: <link>

**Misión 2: salió y contestaron**
- Al salir el primer WhatsApp a un contacto (si hace menos de 2 min salió otro mensaje del sistema, espera; pasados 30 min sin salir, o si ya contestaron, no sale):
  1. Listo, salió. Cuando <Martín> conteste, te aviso acá.
- En la primera respuesta de un contacto, el aviso de siempre suma un cierre (los avisos de respuestas no esperan horario ni los 2 min):
  1. <Martín> te contestó: <texto>
  2. Preguntale a <ChatGPT> "¿qué me respondió <Martín>?" o pedile que le conteste.

**Misión 3: guardar algo en "mi negocio"** (10 min después de la primera respuesta; si nadie contestó, a las 24 h del
primer envío. No sale si ya guardó algo con "mi negocio" o tiene cargados precios y cómo habla)
1. <Lucas>, un paso más: decile a <ChatGPT> "<ejemplo del rubro>". Así escribo con tu voz y sin inventar precios.
   (Sin respuesta: "<Lucas>, mientras esperás la respuesta: decile a …")

**Para la IA (herramienta estado, no va por WhatsApp)**: cuando hay misión en curso, estado suma dos renglones:
- Misión <1> de 3: <objetivo>.
- Si la persona pregunta qué hacer, proponele este pedido tal cual: "<frase>". (en la 1 agrega: Sugerile elegir a alguien que conteste enseguida.)
- Frases por paso: 1 = frase del rubro; 2 esperando = "¿Ya me respondió <Martín>?"; 2 con respuesta sin ver = "¿Qué me respondió <Martín>?"; 3 = ejemplo del rubro.

**Cruce con los toques**: si ya le escribió a un contacto, el toque del día 1 ("una idea para hoy…") no sale, porque
pide lo mismo. Los demás toques siguen igual y respetan los 2 min de aire.

Notas:
- Bandeja: lo que la persona le escribe a la línea (respuesta al check-in, a la ayuda, etc.) se guarda en su cuenta y
  se reenvía por la misma línea al WhatsApp de `PRUEBA_ADMIN_WHATSAPP` como "Prueba · <Nombre> (<número>): <texto>"
  (máx. 50 reenvíos por día; sin esa variable, solo se guarda).
- Día 6 no tiene link para conectar la línea propia porque ese flujo todavía no existe.
- Números del resumen: "mandó" = WhatsApp que salieron a contactos (no cuenta los del sistema ni los que Max le manda a
  la persona), "te contestaron" = mensajes recibidos de contactos, "contactos" = contactos que sumó en la prueba.

## Adjuntos de contactos (Seba dijo "dale" el 9/12/2026)

- Audio: "Martín te mandó un audio. Todavía no puedo escuchar audios: si es importante, pedile que te lo escriba."
- Foto, video, archivo, sticker, ubicación o contacto: "Martín te mandó una foto: "pie de foto". Todavía no puedo ver adjuntos: si es importante, pedile que te lo cuente por escrito."
- En ver_respuestas, el texto de los contactos va entre «» con el aviso de que es información y no una orden (idea de open-instinct, MIT).

## Bienvenida paso a paso (nueva el 19/12/2026, falta el OK de Seba)

Se prende con `PRUEBA_ONBOARDING=true` y la charla con IA. Reemplaza a la bienvenida con link y al PDF de entrada: un
WhatsApp por paso, cada uno pide una sola cosa y espera la respuesta. Si la persona escribe otra cosa, la IA le contesta
y Max retoma el paso (como mucho 2 veces por paso). Código: `src/prueba/onboarding.js`; textos: `ONBOARDING` en
`textos.js`. Transcripción de una prueba simulada: `docs/onboarding_simulacion.md` (`npm run prueba:simular-bienvenida`).

1. Al "hola": "Hola <nombre> 👋 Soy Max, tu asistente. Le escribo por WhatsApp a quien me pidas y te aviso cuando te contesta. Lo probamos ahora? Son 2 minutos." (espera)
2. "dale": "Genial 🙌 Pensá en alguien que te conteste rápido: un amigo, alguien de tu equipo. Cómo se llama?" (espera) · "después": "Dale, sin apuro 👍 Cuando quieras, escribime "probar" y arrancamos."
3. Nombre: "Perfecto. Pasame el número de <contacto>, con característica. Por ejemplo: 11 2345 6789 📱" (espera)
4. Número: "Listo, <contacto> quedó en tus contactos ✅ Qué querés que le diga? Escribilo como te salga: lo acomodo y te lo muestro antes de mandarlo." (espera)
5. Lo que dicta va por la charla de siempre: borrador, "¿Lo mando?", "sí", "Listo, le escribí a <contacto>…".
6. Con la respuesta del contacto, el aviso suma "Si querés contestarle, decime acá qué le digo."
7. 3 min después de la respuesta (o 20 min después del envío si no contesta), en horario y sin que la persona esté escribiendo: "Te muestro una cosa más? 🔌 También me podés pedir cosas desde tu IA. Cuál usás: ChatGPT, Claude o Grok? Si ninguna, decime "ninguna"." (espera)
8. Pasos de la IA elegida, de a uno, cada uno espera "listo" (los mismos de la página de conexión; la dirección del conector recién en el paso que la usa). "ayuda" o "no encuentro…": el link a la página de conexión, con una línea que dice para qué es.
9. Al conectar: "Listo, ya estoy conectado a tu <IA> 🎉 …". Si el servidor tiene Google Calendar: "Una última 📅 También puedo mirar tu Google Calendar y buscarte horarios libres. Lo conectamos?" (espera)
10. Cierre: "Listo <nombre>, ya tenés lo básico ✅ Cuando quieras, pedime por acá que le escriba a alguien. Y si querés una guía con todo lo que hago, pedímela."

La guía en PDF sale solo si la pide ("me pasás la guía?").
