// Página de conexión guiada (/conectar/<token>): llega por WhatsApp en el alta. Mobile first, sistema visual de
// ruptiveai.com/asistente (blanco, tinta #0b0b0c, naranja #f56300, Geist). Sin scripts inline: el JS es /publico/conectar.js.
import { esc } from '../mcp-oauth.js'

export const CSP_CONEXION = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

const PASOS = {
  chatgpt: {
    nombre: 'ChatGPT',
    pasos: [
      'Necesitás un plan pago de ChatGPT (Plus, Pro o Business). Hacelo desde la compu, en chatgpt.com.',
      'Abrí <b>Ajustes → Apps y conectores</b> y activá el <b>Modo desarrollador</b>.',
      'Tocá <b>Crear conector</b>. Nombre: <b>{A}</b>. URL: pegá la dirección de arriba.',
      'Te va a pedir tu WhatsApp: ponelo y escribí el código que te llega de {A}.',
      'En un chat nuevo, sumá a {A} desde el <b>+</b> y pedile algo.',
    ],
  },
  claude: {
    nombre: 'Claude',
    pasos: [
      'Entrá a claude.ai o a la app de Claude en la compu.',
      'Abrí <b>Ajustes → Conectores</b> y tocá <b>Agregar conector personalizado</b>.',
      'Nombre: <b>{A}</b>. URL: pegá la dirección de arriba. Tocá <b>Agregar</b> y después <b>Conectar</b>.',
      'Poné tu WhatsApp y el código que te llega de {A}.',
      'En un chat, activá {A} en el menú de herramientas y pedile algo.',
    ],
  },
  // TODO(verificar): pasos de Grok sin probar todavía; confirmar menú y callback de OAuth antes de la tanda.
  grok: {
    nombre: 'Grok',
    aVerificar: true,
    pasos: [
      'En Grok, buscá en <b>Ajustes</b> la opción de conectores o herramientas externas (MCP).',
      'Agregá uno nuevo con nombre <b>{A}</b> y la dirección de arriba.',
      'Poné tu WhatsApp y el código que te llega de {A}.',
    ],
  },
}

const ESTILO = `
@font-face{font-family:Geist;src:url(/publico/Geist-Regular.woff2) format('woff2');font-weight:400;font-display:swap}
@font-face{font-family:Geist;src:url(/publico/Geist-SemiBold.woff2) format('woff2');font-weight:600;font-display:swap}
@font-face{font-family:Geist;src:url(/publico/Geist-Bold.woff2) format('woff2');font-weight:700;font-display:swap}
:root{--o:#f56300;--ink:#0b0b0c;--mut:#5b5b66;--mut2:#8a8a94;--line:#e9e9ee;--soft:#f6f6f8;--peach:#fff4ec;--ok:#12a150}
*{box-sizing:border-box}
body{margin:0;font-family:Geist,system-ui,-apple-system,sans-serif;color:var(--ink);background:#fff;-webkit-font-smoothing:antialiased;font-size:16px;line-height:1.5}
main{max-width:520px;margin:0 auto;padding:20px 18px 48px}
.marca{display:flex;align-items:center;gap:8px;font-weight:700;font-size:19px;letter-spacing:-.02em}
.marca img{width:26px;height:26px}
.eti{display:inline-block;margin-top:28px;font-size:13px;font-weight:600;color:var(--o);background:var(--peach);border-radius:999px;padding:4px 10px}
h1{font-size:30px;line-height:1.12;letter-spacing:-.03em;margin:12px 0 8px;font-weight:700}
.sub{color:var(--mut);margin:0 0 18px}
.estado{display:flex;align-items:center;gap:10px;border:1px solid var(--line);border-radius:14px;padding:12px 14px;font-weight:600;font-size:15px}
.estado .pt{width:10px;height:10px;border-radius:50%;background:var(--mut2);flex:none;animation:lat 1.4s ease-in-out infinite}
.estado.ok{border-color:#bfe8cf;background:#effaf3;color:#0d6b37}
.estado.ok .pt{background:var(--ok);animation:none}
@keyframes lat{50%{opacity:.35}}
.tarjeta{background:var(--soft);border-radius:20px;padding:16px;margin-top:16px}
.tarjeta h2{font-size:15px;margin:0 0 10px;font-weight:600}
.url{display:flex;gap:8px;align-items:stretch}
.url code{flex:1;min-width:0;background:#fff;border:1px solid var(--line);border-radius:12px;padding:11px 12px;font-family:ui-monospace,SFMono-Regular,monospace;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
button{font-family:inherit;font-size:15px;font-weight:600;border:0;border-radius:12px;padding:11px 16px;cursor:pointer;background:var(--ink);color:#fff}
button.cop{background:var(--o)}
.tabs{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;background:#fff;border:1px solid var(--line);border-radius:14px;padding:4px;margin-bottom:14px}
.tabs button{background:transparent;color:var(--mut);padding:9px 6px;border-radius:10px}
.tabs button[aria-selected=true]{background:var(--ink);color:#fff}
ol{margin:0;padding-left:22px}
ol li{margin:0 0 10px;color:#2a2a30}
ol li::marker{color:var(--o);font-weight:700}
.aviso{font-size:13px;color:#8a4b00;background:var(--peach);border-radius:10px;padding:8px 10px;margin:0 0 12px}
.video{margin-top:16px;aspect-ratio:16/9;border-radius:20px;background:var(--ink);color:#c9c9d1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;text-align:center;padding:16px}
.video .play{width:48px;height:48px;border-radius:50%;background:var(--o);display:flex;align-items:center;justify-content:center}
.video .play:after{content:'';border-left:14px solid #fff;border-top:9px solid transparent;border-bottom:9px solid transparent;margin-left:4px}
.pedido{background:#fff;border:1px solid var(--line);border-radius:14px;padding:12px;margin-top:10px}
.pedido p{margin:0 0 4px;font-weight:600}
.pedido small{display:block;color:var(--mut);margin-bottom:8px}
.pie{margin-top:28px;font-size:14px;color:var(--mut2);text-align:center}
[hidden]{display:none!important}`

export function paginaConexion({ vista, token, urlMcp }) {
  const A = esc(vista.asistente)
  const tabs = Object.entries(PASOS).map(([k, p], i) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${i === 0}">${p.nombre}</button>`).join('')
  const paneles = Object.entries(PASOS).map(([k, p], i) => `<div role="tabpanel" data-panel="${k}"${i === 0 ? '' : ' hidden'}>
${p.aVerificar ? '<p class="aviso">Pasos a confirmar: todavía no los probamos en Grok.</p>' : ''}<ol>${p.pasos.map((x) => `<li>${x.replaceAll('{A}', A)}</li>`).join('')}</ol></div>`).join('\n')
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Conectá a ${A}</title><meta name="robots" content="noindex"><style>${ESTILO}</style></head>
<body><main data-token="${esc(token)}" data-asistente="${A}">
<div class="marca"><img src="/publico/ruptive_isotipo-96.webp" alt="" width="26" height="26">Ruptive</div>
<span class="eti">Prueba gratis · 7 días</span>
<h1>Hola ${esc(vista.nombre)}, conectá a ${A}</h1>
<p class="sub">Elegí dónde usás la IA y seguí los pasos. Tarda 2 minutos.</p>
<div class="estado${vista.conectado ? ' ok' : ''}" id="estado" role="status" aria-live="polite"><span class="pt"></span><span id="estado-texto">${vista.conectado ? `Tu ${esc(nombreIA(vista.ia))} ya habla con ${A} ✅` : `Esperando que conectes a ${A}…`}</span></div>
<section id="pedidos" class="tarjeta"${vista.conectado ? '' : ' hidden'}><h2>Probá con uno de estos pedidos</h2><div id="lista-pedidos"></div></section>
<section class="tarjeta"><h2>La dirección de ${A}</h2>
<div class="url"><code id="url">${esc(urlMcp)}</code><button type="button" class="cop" data-copiar="#url">Copiar</button></div></section>
<section class="tarjeta"><div class="tabs" role="tablist">${tabs}</div>
${paneles}</section>
<!-- TODO: video de 40 s hecho con IA (cómo conectarlo). Reemplazar este bloque por el <video> cuando esté. -->
<div class="video" aria-label="Video próximamente"><span class="play"></span><span>Video de 40 s: cómo conectarlo</span><small>Muy pronto</small></div>
<p class="pie">¿Te trabaste? Escribile a ${A} por WhatsApp y lo vemos.</p>
</main><script src="/publico/conectar.js"></script></body></html>`
}

export const nombreIA = (ia) => (!ia || ia === 'Otra IA' ? 'IA' : ia)
