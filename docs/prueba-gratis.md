# Prueba gratis de 7 días (fases 1 y 2)

Cada persona conecta su ChatGPT, Claude o Grok a un conector MCP y tiene "su" asistente (ej. "Max") que escribe por WhatsApp
desde **una línea de prueba compartida**. Código en `src/prueba/`, tests en `test/prueba-*.test.js`.

## Cómo correrlo en la compu (línea simulada, sin chip)

```bash
npm run prueba                                        # servidor en http://localhost:8820/mcp, línea simulada
npm run prueba:alta -- "Lucas Pérez" Max "11 2222-3333" --hace "Clases de guitarra"   # otra terminal; --precios y --tono opcionales
# en la terminal del servidor, simular que Lucas escribe:  5491122223333 hola XXXXXX
# ahí aparece la bienvenida con el link a la página de conexión (/conectar/<token>): abrilo en el navegador
npm run prueba:metricas                               # embudo de la tanda: alta → verificó → conectó IA → envío → respuesta
```

Textos automáticos: ver `docs/mensajes_prueba.md` (aprobados el 7/12; `PRUEBA_TEXTOS_APROBADOS=false` apaga ayuda y toques).
Misiones de los primeros 10 minutos (falta el OK de Seba): `PRUEBA_MISIONES=true` las prende; ver `docs/mensajes_prueba.md`.
Bandeja: `PRUEBA_ADMIN_WHATSAPP=549...` recibe lo que las personas le escriben a la línea.

Lo que "sale" por WhatsApp se ve en la terminal del servidor. Para conectarlo a ChatGPT de verdad: un túnel
(ngrok) y `PRUEBA_URL_PUBLICA=https://...` antes de `npm run prueba`; el código de ingreso llega a la terminal.
Tests: `npm test` (dependencias: ver `docs/chatgpt.md`, mismo `npm install --no-save`).

Variables: `PRUEBA_LINEA` (`simulada` | `baileys`), `PRUEBA_ENVIO_REAL` (`true` para que salga de verdad con Baileys),
`PRUEBA_TEXTOS_APROBADOS` (`true`), `PRUEBA_MISIONES` (`false`), `PRUEBA_ADMIN_WHATSAPP` (vacío), `PRUEBA_PUERTO` (8820), `PRUEBA_URL_PUBLICA`, `PRUEBA_DIR` (`data/prueba`), `PRUEBA_TOPE_LINEA` (150), `PRUEBA_TOPE_USUARIO` (20).

## Servidor (Hetzner, desplegado el 7/12)

- Código en `/opt/asistente-prueba/app` (rsync, sin git), datos en `/opt/asistente-prueba/datos`, variables en
  `/opt/asistente-prueba/.env` (600, usuario de sistema `asistente-prueba`). pm2 `asistente-prueba`, puerto 8830 solo en 127.0.0.1.
- nginx `prueba.ruptiveai.com` → 8830 (`deploy/nginx-prueba.conf`). Certificado: `certbot --nginx -d prueba.ruptiveai.com`
  cuando el registro A apunte a 46.224.223.225. Lo hace solo `/etc/cron.d/asistente-prueba-cert` (cada 5 min mira el DNS,
  corre certbot y se borra).
- Backup diario 04:15 (`/etc/cron.d/asistente-prueba-backup` → `deploy/backup.sh`), 14 días en `/opt/asistente-prueba/backups`.
- Línea: arranca sin chip; QR y estado en `https://prueba.ruptiveai.com/admin/qr` (usuario cualquiera, contraseña =
  `PRUEBA_CLAVE_ADMIN` del `.env`). Con `PRUEBA_ENVIO_REAL=false` no sale nada (queda en `datos/logs/salida-seca.jsonl`)
  y las invitaciones de la web esperan en cola hasta que la línea esté conectada y en envío real.
- Alta desde la web: `POST /api/alta` con `Authorization: Bearer <PRUEBA_ALTA_CLAVE>` y `{ nombre, whatsapp, negocio?, asistente? }`.
- Verificación: `node deploy/verificar.mjs` en el servidor, con `PRUEBA_PERMITIR_SIMULAR=true` mientras corre
  (`--via http://127.0.0.1:8830` para probar sin DNS). Hace alta, activación simulada, OAuth completo con el SDK y limpia.
- Charla por WhatsApp (18/12/2026): lo que la persona le escribe a la línea lo contesta su asistente (`src/prueba/charla.js` +
  `atenderUsuario` en `motor.js`). IA por el gateway LiteLLM con clave propia `asistente-prueba` (tope USD 10/30 días):
  `PRUEBA_IA_URL`, `PRUEBA_IA_CLAVE`, `PRUEBA_IA_MODELO`. Sin IA o con el tope agotado contesta un texto fijo. Tope: 40 mensajes
  por persona y por día. Un mensaje a un contacto sale solo con el sí al borrador mostrado inmediatamente antes (lo controla el código).
- Fuera de horario (9 a 21 h AR), un mensaje a un contacto aprobado queda en `cuenta.programados` y sale solo a las 9, una vez.
  Se saca de la cola antes de mandar (ante un corte no se repite) y, si falla, se le avisa a la persona. Se cancela por el chat.
- A una hora pedida: `preparar_mensaje` acepta `cuando` (9 a 21 h, antes del vencimiento). Si la línea estuvo caída y pasaron 3 h, no sale: avisa.
- Audios: se transcriben (`crearTranscriptor`, `PRUEBA_IA_MODELO_AUDIO`, por defecto gemini-3.1-flash-lite) solo si son de una persona
  con prueba activa o de sus contactos; hasta 3 min y 20 por día y cuenta. Quedan guardados como texto `[audio] …`, sin el archivo.
- Entregas: cada mensaje guarda su acuse (`entrega`: fallo, entregado, leido). Sin acuse a los 30 min, se le avisa a la persona.
- Agenda de Google Calendar: ver "Agenda" más abajo.
- Escribirle a alguien de la prueba: `POST /admin/mensaje` `{ cuenta, partes }` con la clave de admin.
- Actualizar: rsync del repo (excluyendo `node_modules`, `data`, `.git`, `.env`), `chown -R asistente-prueba`, `pm2 restart asistente-prueba`.

## Simulador de WhatsApp (`/simulador`, 19/12)

Página con aspecto de WhatsApp para probar a Max de punta a punta desde el celular, como el "Probar por chat" de Botmaker
que usamos con Gout: "Empezar de cero" crea una persona de prueba (nombre editable, número falso +54 9 11 0000-0001) y le
llega la invitación como si se hubiera anotado en ruptiveai.com/asistente. Después se chatea con Max (motor, textos y
bienvenida paso a paso de producción, con la misma IA de la charla) y en la pestaña Contactos se hace del contacto: se ve
lo que Max le manda y se le contesta. El menú adelanta el reloj (+3 min, +20 min, +1 h, +1 día, corriendo el cron como en
producción) y simula que la persona conectó ChatGPT o Claude. La guía en PDF sale como documento y se abre.

- Código: `src/prueba/simulador.js` (núcleo), `simulador-web.js` (servidor y arranque), `simulador-pagina.js` (página).
  Tests: `test/simulador.test.js`.
- Todo aparte: almacén en memoria (se pierde al reiniciar; nunca `datos/prueba.json` ni sus métricas), línea simulada
  (nunca Baileys, no sale ningún WhatsApp), sin bandeja al admin y sin agenda de Google. Proceso propio, no toca a `servidor.js`.
- Una sola prueba a la vez (para Seba): "Empezar de cero" borra la anterior. El reloj arranca a la hora real o, de noche, a las 10.
- Acceso: la clave `PRUEBA_CLAVE_ADMIN` (galleta de 7 días; 5 intentos mal por IP cada 10 min). Tope: `SIMULADOR_TOPE_DIA`
  mensajes por día (150), más el de la charla (40 por persona y día). La IA gasta de la clave `asistente-prueba` del gateway.
- Sin `PRUEBA_IA_URL`/`PRUEBA_IA_CLAVE` contesta con un guion fijo (sirve para probar en la compu: `npm run prueba:simulador`,
  con `PRUEBA_CLAVE_ADMIN` de 16+ caracteres, y abrir http://127.0.0.1:8831/simulador/).
- Variables propias (opcionales): `SIMULADOR_PUERTO` (8831), `SIMULADOR_HOST` (127.0.0.1), `SIMULADOR_TOPE_DIA` (150),
  `SIMULADOR_IA_MODELO` (si no, `PRUEBA_IA_MODELO`). Lee además `PRUEBA_URL_PUBLICA`, `PRUEBA_TEXTOS_APROBADOS` y `PRUEBA_MISIONES`.

Despliegue (desde la compu, con el código ya en la rama):

```bash
rsync -az --exclude node_modules --exclude data --exclude .git --exclude .env ./ root@46.224.223.225:/opt/asistente-prueba/app/
ssh root@46.224.223.225
chown -R asistente-prueba:asistente-prueba /opt/asistente-prueba/app
# asistente-prueba NO se reinicia: la rama solo suma archivos y package.json (lo que corre no cambia)
pm2 start /opt/asistente-prueba/app/deploy/ecosystem.simulador.cjs && pm2 save
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8831/simulador/    # 200 (pantalla de la clave)
cp /opt/asistente-prueba/app/deploy/nginx-simulador.conf /etc/nginx/snippets/asistente-simulador.conf
# en /etc/nginx/sites-available/prueba.ruptiveai.com, dentro del server de 443 (y del de 80), antes de "location /":
#   include snippets/asistente-simulador.conf;
nginx -t && systemctl reload nginx
```

Abrir https://prueba.ruptiveai.com/simulador/ y entrar con `PRUEBA_CLAVE_ADMIN`. Logs: `pm2 logs asistente-simulador`.
Apagarlo: `pm2 delete asistente-simulador && pm2 save` (y sacar el include).

## Agenda (Google Calendar)

La persona conecta su Google Calendar y el asistente le cuenta qué tiene, busca horarios libres y agenda. Solo por la charla de
WhatsApp (el conector MCP no la usa). Código: `agenda.js` (Google y cifrado) y `agenda-cuentas.js` (reglas).

- Se prende solo con `PRUEBA_GOOGLE_ID`, `PRUEBA_GOOGLE_SECRETO` y `PRUEBA_AGENDA_CLAVE` (`openssl rand -base64 32`), y con la charla
  con IA. Sin eso, todo queda como antes. Si la clave está mal, arranca igual y registra `agenda_apagada`.
- Mientras la app de Google esté en modo prueba, cada persona se habilita a mano: cuando pasa su mail (`agendaMail`, aviso al admin), se
  carga en Google Cloud > Público > Usuarios de prueba, se suma su WhatsApp a `PRUEBA_AGENDA_HABILITADAS` y se reinicia.
- En Google Cloud: API de Google Calendar habilitada, cliente OAuth de tipo "Aplicación web", URI de redireccionamiento
  `https://prueba.ruptiveai.com/agenda/google/vuelta` (sale de `PRUEBA_URL_PUBLICA`) y en la pantalla de consentimiento solo
  `calendar.freebusy` y `calendar.events.owned`. Para abrirla al público, revisar antes ahí mismo si Google pide verificar la app.
- Conexión: `/agenda/<token>` (el mismo token de `/conectar`) explica los permisos; el botón va a Google con PKCE. El `state` sirve una
  vez, 15 min, para esa cuenta y ese navegador (cookie `__Host-agenda`). Vive en memoria: si el servidor se reinicia en el medio, se empieza de nuevo.
  Sin los dos permisos no se guarda nada.
- El permiso largo queda en `cuenta.agenda` cifrado (AES-256-GCM, atado a la cuenta). El corto, solo en memoria. Al desconectar, dar de
  baja o vencer la prueba se borra y se revoca en Google (un intento). Los respaldos diarios conservan la copia cifrada hasta 14 días.
- Agendar arma un borrador; se crea solo con un sí claro en el mensaje siguiente (`esSi`), controlado por código. Ante un sí con cambios
  o una pregunta, se muestra de nuevo. Un sí confirma el mensaje y el evento que se mostraron juntos; si uno falla, el otro sigue y se cuenta.
- Antes de crear se mira de nuevo si está ocupado. El id del evento lo ponemos nosotros: un reintento no duplica.
- No invita, no manda mails, no mueve ni borra eventos. Mira solo el calendario principal.
- Un mensaje a un contacto que incluye el título de un evento que la persona no dictó se rechaza y la IA lo escribe de nuevo.
- Lo que el asistente le cuenta de su agenda queda en el historial de la charla (`prueba.json`), como el resto de sus mensajes.
- nginx guarda en su log la dirección de la vuelta de Google, con un código de un solo uso que sin el PKCE y el secreto no sirve.

## Decisiones tomadas

- **Persistencia: un JSON con escritura atómica** (tmp + fsync + rename, 0600). Un solo proceso, decenas de pruebas y cero dependencias nativas en el servidor; si pasa de unos cientos de cuentas activas, migrar a SQLite.
- **Un solo código (8/12)**: el código de la pantalla de conexión de la IA también verifica un alta pendiente (queda activa y conectada en un paso, sin bienvenida). Un número sin alta, después del código, completa nombre y nombre del asistente (Max por defecto) ahí mismo, con las mismas reglas de `alta()`. A números sin alta se les manda código solo si la línea puede enviar, no es el número de la línea ni contacto de otra prueba activa; tope de 30 por hora en toda la línea y 10 por hora por IP. La invitación web ya no lleva código: un "hola" desde ese número la activa ("hola CÓDIGO" sigue andando).
- **Guía en PDF**: al quedar activa una cuenta sale una vez `publico/guia-asistente.pdf` como documento (Baileys `document`), en horario; si no puede, el cron la reintenta hasta 24 h. Línea simulada y modo seco solo la registran. Las cuentas que ya estaban activas sin la guía la reciben una vez en el primer ciclo después del despliegue (marca `guiaRetro` en los datos), en horario.
- **Ingreso sin contraseña**: en el OAuth la persona pone su WhatsApp y le llega un código de 6 dígitos por la línea de prueba (10 min, 5 intentos, 4 códigos por hora). La respuesta es la misma exista o no la cuenta. El token queda atado a esa cuenta; ninguna herramienta recibe la cuenta como argumento.
- **OAuth**: se reusa `src/mcp-oauth.js` (registro dinámico, PKCE S256, refresh con rotación, tokens hasheados), con ingreso enchufable. Callbacks aceptados: ChatGPT, Claude (claude.ai y claude.com) y loopback.
- **Los 7 días corren desde la verificación** (el "hola CÓDIGO"), no desde el alta. Alta sin verificar vence a las 48 h. Una prueba por número: un número que ya la usó no puede repetir.
- **El código de alta se acepta solo desde el número registrado**; desde otro número se le contesta que escriba desde el correcto.
- **Topes**: cuentan WhatsApp reales (cada renglón es un mensaje). 20/día por persona y 150/día la línea. Los mensajes del sistema al propio usuario (códigos, "te contestó", recordatorio) no cuentan en esos topes; los avisos tienen su propio techo (40/día por persona).
- **Horario 9 a 21 h AR** a contactos (se revisa al preparar y al enviar); al propio usuario, siempre. El recordatorio del día 5 sale solo en horario.
- **Prefijo** "Hola, soy Max, el asistente de Lucas." en el primer mensaje a cada contacto, o si otra persona le escribió por la misma línea en el medio; después va sin presentación (si no entra en 300 caracteres, va como mensaje aparte). Lo pone el servidor, no el modelo.
- **Contactos**: hasta 3 a la vez y 6 altas en toda la prueba (para que quitar y sumar no sirva para escribirle a medio mundo). Un número que es contacto o usuario de otra prueba activa no se puede sumar. Al vencer una prueba sus contactos quedan libres.
- **Vencida**: no puede sumar, preparar ni enviar (mensaje con cómo seguir: su línea + USD 39/mes); sí puede ver estado y respuestas. Las respuestas que llegan después se guardan pero no se avisan.
- **Desconocidos**: no se les contesta; se guarda número y hora (sin el texto).
- Mismo texto al mismo número en menos de 10 min: no se repite. Auditoría en `logs/prueba-auditoria.jsonl` sin textos.
- **Página de conexión** (`/conectar/<token>`): un token al azar por cuenta, llega solo por WhatsApp. Muestra nombre, asistente y nombre del primer contacto; nada más. Sistema visual de ruptiveai.com/asistente (naranja #f56300, Geist e isotipo servidos desde el propio servidor). El indicador consulta `/conectar/<token>/estado` cada 3 s (polling: más simple que SSE detrás de nginx).
- **"Conectó"** = la primera llamada MCP autenticada de esa cuenta. Qué IA es se deduce del nombre del cliente (`initialize` o registro OAuth): ChatGPT, Claude, Grok u "Otra IA".
- **Pedidos sugeridos**: no hay recordatorios en el motor, así que el tercero es "Guardá en mi negocio que…" (llena la memoria). El segundo nombra al primer contacto si ya hay uno; si no, pide sumarlo.
- **Memoria del negocio**: 3 campos (qué hace, precios, cómo habla; 600 caracteres c/u). Entra en la descripción de `preparar_mensaje` de esa cuenta (el servidor MCP se arma por pedido) y en la vista previa del borrador.
- **Textos automáticos** (aprobados por Seba el 7/12): bienvenida siempre; ayuda a los 3 min y toques de días 1, 2, 5 y 6 salen salvo con `textos_aprobados=false` (el cron corre cada 30 s y registra el bloqueo una vez). Un toque cuyo día ya pasó no se manda tarde.
- **Misiones de los primeros 10 minutos** (apagadas: `PRUEBA_MISIONES=true`, falta el OK de Seba): 1) primer encargo según el rubro de "negocio", en lugar de la ayuda de los 3 min; 2) "Listo, salió" al primer envío a un contacto y, en la primera respuesta, el aviso cierra con "preguntale a tu IA qué te respondió"; 3) invitación a guardar algo en "mi negocio" (10 min después de la respuesta o 24 h después del envío). Una vez cada una (`cuenta.misiones`), en horario, con 2 min de aire entre mensajes del sistema. `estado` devuelve la misión actual y la frase sugerida. Solo para cuentas verificadas después de prender la bandera.
- **Bandeja mínima**: lo que la persona le escribe a la línea se guarda y se reenvía al WhatsApp de `PRUEBA_ADMIN_WHATSAPP` por la misma línea ("Prueba · Nombre (número): texto", máx. 300 caracteres, 50 por día). No cuenta en los topes de envío de la persona ni de la línea. Las respuestas de contactos no van a la bandeja.

## Qué falta para producción

1. Decidir si se avisa también al vencer la prueba.
2. Página pública de alta (hoy el alta es `POST /admin/alta` con clave de admin, solo desde la compu del servidor).
3. Chip prepago, vincularlo por QR (`PRUEBA_LINEA=baileys`) y probar con `PRUEBA_ENVIO_REAL=false` primero; después `true`. Ver el QR: hoy solo por la terminal.
4. Probar con Baileys real los chats que llegan como `@lid` sin número: si no se resuelve el número, la respuesta cae como desconocida.
5. Despliegue en Hetzner: pm2, nginx con TLS, dominio bajo ruptiveai.com, `trust proxy` acorde al nginx, respaldo diario de `data/prueba/`.
6. Alertas: línea desconectada o sesión cerrada, tope global alcanzado, errores de envío.
7. Ritmo anti-bloqueo de la línea no oficial (pausas, tope de números nuevos por día) a validar con tráfico real.
8. Cobro con Stripe y migración de contactos y mensajes a la línea propia de la persona.
9. Términos y aviso de privacidad (se guardan mensajes de terceros) y forma de borrar una cuenta a pedido.
10. Probar el conector desde ChatGPT, Claude y Grok reales (Grok: confirmar su callback de OAuth y sumarlo a `REDIRECTS_PRUEBA`).
11. Video de 40 s para la página de conexión (hoy un hueco marcado TODO en `src/prueba/pagina-conexion.js`).
12. Verificar los pasos de Grok (marcados "a confirmar") y revisar en vivo los menús de ChatGPT y Claude.
13. Configurar `PRUEBA_ADMIN_WHATSAPP=5491135618553` en el servidor (bandeja de Seba).
