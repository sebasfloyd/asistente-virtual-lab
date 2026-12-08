# Panel del dueño desde ChatGPT

El asistente sigue funcionando igual (Claude arma las respuestas, `MODO=aprobar` o `MODO=auto`).
Con `npm run chatgpt` se suma un servidor MCP en tu compu para manejarlo desde ChatGPT:
ver si WhatsApp está conectado (y el QR), leer chats, ver borradores, aprobarlos, rechazarlos o editarlos,
cambiar el modo y mandar un WhatsApp nuevo con confirmación.

## 1. Instalar (una vez)

```bash
npm install --no-save @modelcontextprotocol/sdk@^1.32 express@^5 zod@^4 qrcode@^1.5 @whiskeysockets/baileys@7.0.0-rc.9 qrcode-terminal pino@9
```

## 2. `.env`

```
CEREBRO=claude            # o simulacion para practicar sin Claude
MODO=aprobar
OWNER_WHATSAPP=549...     # tu número
WHATSAPP_CLIENTES=549...  # a quién atiende el asistente
WA_PERMITIDOS=549...      # a quién puede escribir el panel (vacío = a nadie)
WA_ENVIO_REAL=false       # false: no sale nada, queda en data/logs/salida.jsonl
WA_TOPE_DIARIO=30
MCP_URL_PUBLICA=          # la URL de ngrok (paso 3)
```

`MCP_CLAVE` se crea sola la primera vez que corrés `npm run chatgpt`: se muestra una vez y queda en `.env`.

## 3. Túnel

```bash
ngrok http 8810
```

Copiá la URL `https://....ngrok-free.app`, ponela en `MCP_URL_PUBLICA` (sin `/mcp`) y arrancá:

```bash
npm run chatgpt
```

Si cambia la URL de ngrok, actualizá `MCP_URL_PUBLICA`, reiniciá y volvé a conectar en ChatGPT.

## 4. ChatGPT

Ajustes > Apps (o Conectores) > Modo desarrollador activado > Crear / Add custom MCP server:

- URL: `https://....ngrok-free.app/mcp`
- Autenticación: OAuth

Al conectar se abre la página del asistente: pegá la `MCP_CLAVE`. (ngrok gratis puede mostrar antes un aviso "Visit Site": aceptalo.)

## 5. Probar

- "¿Está conectado mi WhatsApp?" → si falta vincular, te da el QR y un link que se actualiza solo (sirve una vez, 3 minutos).
- "¿Qué pendientes hay?" / "Aprobá el 3" / "Mandale al 549... que mañana abrimos a las 10".
- `enviar_whatsapp` primero muestra la vista previa con un código; solo envía si confirmás.

## Reglas de seguridad

- Sin `WA_ENVIO_REAL=true` no sale ningún WhatsApp (ni respuestas, ni avisos al dueño).
- Con envío real, a clientes solo se escribe a `WA_PERMITIDOS`, hasta `WA_TOPE_DIARIO` mensajes por día, de hasta 300 caracteres cada uno.
- El mismo texto al mismo número no se repite en 10 minutos.
- Todo queda en `data/logs/panel-auditoria.jsonl` (herramienta, número, hash del texto, resultado).
