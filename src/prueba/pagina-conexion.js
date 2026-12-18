// Páginas públicas de la prueba: conexión guiada (/conectar/<token>, llega por WhatsApp en el alta) y las pantallas
// de ingreso que abre ChatGPT, Claude o Grok al conectar (número → código → alta si hace falta).
// Mobile first, sistema visual de ruptiveai.com/asistente: fondo claro, tinta #1d1d1f, naranja #f56300, Geist,
// isotipo + "Ruptive" en Geist 700. Sin scripts inline: el JS vive en /publico/.
import { esc } from '../mcp-oauth.js'
import { detectarIA } from './motor.js'

export const CSP_CONEXION = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
// Ingreso: los formularios vuelven al cliente OAuth (302 a chatgpt.com, claude.ai o loopback), por eso form-action abre https.
export const CSP_INGRESO = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self' https: http://localhost:* http://127.0.0.1:*; frame-ancestors 'none'"

// Agenda: el botón es un formulario que termina en Google.
export const CSP_AGENDA = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self' https://accounts.google.com; frame-ancestors 'none'"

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
      'En Grok, buscá en <b>Ajustes</b> la opción de conectores o herramientas externas.',
      'Agregá uno nuevo con nombre <b>{A}</b> y la dirección de arriba.',
      'Poné tu WhatsApp y el código que te llega de {A}.',
    ],
  },
}

// Base común: tipografía, colores, marca, botones y campos (los mismos que el formulario de ruptiveai.com/asistente).
const BASE = `
@font-face{font-family:Geist;src:url(/publico/Geist-Regular.woff2) format('woff2');font-weight:400;font-display:swap}
@font-face{font-family:Geist;src:url(/publico/Geist-SemiBold.woff2) format('woff2');font-weight:600;font-display:swap}
@font-face{font-family:Geist;src:url(/publico/Geist-Bold.woff2) format('woff2');font-weight:700;font-display:swap}
:root{--o:#f56300;--o-suave:#fff1e6;--ink:#1d1d1f;--ink2:#3a3a3c;--ink3:#6e6e73;--linea:#e8e8ed;--linea2:#d9d9e0;--suave:#f5f5f7;--ok:#1a8a4a;--mal:#c62828}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;font-family:Geist,system-ui,-apple-system,sans-serif;color:var(--ink);background:#fff;-webkit-font-smoothing:antialiased;font-size:16px;line-height:1.5}
:focus-visible{outline:3px solid var(--o);outline-offset:3px;border-radius:6px}
.marca{display:inline-flex;align-items:center;gap:9px;font-weight:700;font-size:18px;letter-spacing:-.02em;color:var(--ink);text-decoration:none}
.marca img{width:28px;height:28px;display:block}
h1{font-weight:700;letter-spacing:-.03em;margin:0}
p{margin:0}
.eti{display:inline-block;font-size:13px;font-weight:600;color:var(--o);background:var(--o-suave);border-radius:999px;padding:4px 11px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:54px;padding:0 24px;border:0;border-radius:999px;background:var(--ink);color:#fff;font:600 16.5px/1 Geist,system-ui,sans-serif;letter-spacing:-.01em;cursor:pointer;transition:background .2s}
.btn:hover{background:#000}
.btn[disabled]{cursor:default;opacity:.75}
.spin{width:16px;height:16px;border-radius:50%;border:2.4px solid rgba(255,255,255,.35);border-top-color:#fff;animation:gira .8s linear infinite}
@keyframes gira{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.spin{animation-duration:2.4s}}
[hidden]{display:none!important}`

function documento({ titulo, estilo, cuerpo, script }) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)} · Ruptive</title><meta name="robots" content="noindex"><meta name="theme-color" content="#ffffff"><style>${BASE}${estilo}</style></head>
<body>${cuerpo}${script ? `<script src="${script}"></script>` : ''}</body></html>`
}

const MARCA = '<span class="marca"><img src="/publico/ruptive_isotipo-96.webp" alt="" width="28" height="28">Ruptive</span>'

// ---------------------------------------------------------------- ingreso desde la IA (OAuth)

const ESTILO_INGRESO = `
body{background:var(--suave);min-height:100vh;min-height:100dvh;display:flex;flex-direction:column}
.top{width:100%;max-width:480px;margin:0 auto;padding:20px 20px 0}
.caja{width:100%;max-width:480px;margin:0 auto;padding:20px 16px 40px;flex:1}
.tarjeta{background:#fff;border-radius:28px;padding:26px 22px 24px;box-shadow:0 0 0 1px var(--linea2),0 40px 70px -48px rgba(17,17,17,.45)}
h1{font-size:28px;line-height:1.12;margin:14px 0 10px}
.sub{color:var(--ink2);font-size:16.5px}
.permisos{margin:18px 0 0;padding:14px 16px;border-radius:16px;background:var(--suave);font-size:14.5px;color:var(--ink2)}
.permisos b{display:block;color:var(--ink);font-weight:600;margin-bottom:6px}
.permisos ul{margin:0;padding-left:18px}
.permisos li{margin:2px 0}
.permisos li::marker{color:var(--o)}
form{display:grid;gap:16px;margin-top:22px}
.campo{display:grid;gap:7px}
.campo>span{font-weight:600;font-size:14.5px;letter-spacing:-.005em}
.campo small{color:var(--ink3);font-size:13.5px;line-height:1.4}
input{width:100%;height:54px;border:1.5px solid var(--linea2);border-radius:15px;padding:0 16px;background:#fff;color:var(--ink);font:400 17px Geist,system-ui,sans-serif;transition:border-color .2s,box-shadow .2s;-webkit-appearance:none;appearance:none}
input:focus{outline:none;border-color:var(--o);box-shadow:0 0 0 4px rgba(245,99,0,.16)}
input.mal{border-color:var(--mal)}
input.codigo{height:64px;text-align:center;font-size:28px;font-weight:600;letter-spacing:.32em;padding-left:calc(16px + .32em);font-variant-numeric:tabular-nums}
.error{display:flex;gap:10px;align-items:flex-start;margin-top:18px;padding:12px 14px;border-radius:14px;background:#fdecec;color:#8e1c1c;font-size:14.5px;line-height:1.45}
.error:before{content:'!';flex:none;width:20px;height:20px;border-radius:50%;background:var(--mal);color:#fff;font-weight:700;font-size:13px;line-height:20px;text-align:center;margin-top:1px}
.fino{font-size:13px;line-height:1.45;color:var(--ink3);text-align:center}
.otro{margin-top:14px;text-align:center}
.otro button{background:none;border:0;padding:8px;color:var(--ink2);font:600 14.5px Geist,system-ui,sans-serif;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.otro form{margin:0;display:block}
.ayuda{margin-top:16px;font-size:14.5px;color:var(--ink3)}
.pie{padding:0 20px 28px;text-align:center;font-size:13px;color:var(--ink3)}
@media (min-width:560px){.caja{padding-top:36px}.tarjeta{padding:34px 34px 30px}h1{font-size:32px}}`

const iaDe = (cliente) => {
  const ia = detectarIA(cliente)
  return ['ChatGPT', 'Claude', 'Grok'].includes(ia) ? ia : 'tu IA'
}

function pantalla({ titulo, paso, h1, sub, error, cuerpo }) {
  return documento({
    titulo,
    estilo: ESTILO_INGRESO,
    script: '/publico/ingreso.js',
    cuerpo: `<header class="top">${MARCA}</header>
<main class="caja"><div class="tarjeta">
${paso ? `<span class="eti">${esc(paso)}</span>` : ''}
<h1>${h1}</h1>
${sub ? `<p class="sub">${sub}</p>` : ''}
${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
${cuerpo}
</div></main>
<p class="pie">Prueba gratis de 7 días · Ruptive</p>`,
  })
}

const oculto = (id) => `<input type="hidden" name="pedido" value="${esc(id)}">`
const boton = (texto, cargando) => `<button class="btn" type="submit" data-cargando="${esc(cargando)}">${esc(texto)}</button>`

// Paso 1: el WhatsApp. Misma pantalla para quien ya tiene asistente y para quien no.
export function paginaNumero({ id, cliente, error, whatsapp = '' }) {
  const ia = iaDe(cliente)
  return pantalla({
    titulo: 'Conectá tu asistente',
    paso: 'Paso 1 · Tu WhatsApp',
    h1: `Conectá tu asistente a ${esc(ia)}`,
    sub: 'Poné tu WhatsApp y te mandamos un código para confirmar que es tuyo. Si todavía no creaste tu asistente, lo armás después del código.',
    error,
    cuerpo: `<div class="permisos"><b>Qué va a poder hacer ${esc(ia)}</b><ul><li>Ver tus contactos y lo que te contestan.</li><li>Preparar mensajes y mandarlos solo cuando se lo confirmás.</li></ul></div>
<form method="post" action="/ingreso/codigo" novalidate>${oculto(id)}
<label class="campo" for="w"><span>Tu WhatsApp</span>
<input id="w" name="whatsapp" type="tel" inputmode="tel" autocomplete="tel" placeholder="11 2345-6789" value="${esc(whatsapp)}" required${error ? ' class="mal" aria-invalid="true"' : ''}>
<small>Con la característica, sin 0 ni 15. Si no es de Argentina, empezá con + y el código del país.</small></label>
${boton('Mandame el código', 'Enviando el código…')}
</form>`,
  })
}

// Paso 2: el código. Si el número tenía un alta pendiente, este mismo código la activa.
export function paginaCodigo({ id, error }) {
  return pantalla({
    titulo: 'Revisá tu WhatsApp',
    paso: 'Paso 2 · El código',
    h1: 'Revisá tu WhatsApp',
    sub: 'En unos segundos te llega un código de 6 dígitos desde la línea de prueba. Vence en 10 minutos.',
    error,
    cuerpo: `<form method="post" action="/ingreso/confirmar" novalidate>${oculto(id)}
<label class="campo" for="c"><span>Código</span>
<input id="c" class="codigo${error ? ' mal' : ''}" name="codigo" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" placeholder="······" required autofocus${error ? ' aria-invalid="true"' : ''}></label>
${boton('Conectar', 'Conectando…')}
</form>
<div class="otro"><form method="post" action="/ingreso/otro">${oculto(id)}<button type="submit">¿No te llegó? Probá con otro número</button></form></div>`,
  })
}

// Paso 3 (solo si el número no tenía alta): se crea el asistente ahí mismo y queda conectado.
export function paginaAlta({ id, cliente, error, nombre = '', asistente = 'Max' }) {
  const ia = iaDe(cliente)
  return pantalla({
    titulo: 'Creá tu asistente',
    paso: 'Paso 3 · Tu asistente',
    h1: 'Creá tu asistente',
    sub: `Tu número todavía no tiene asistente. Ponele nombre y arrancan tus 7 días gratis, ya conectado a ${esc(ia)}.`,
    error,
    cuerpo: `<form method="post" action="/ingreso/alta" novalidate>${oculto(id)}
<label class="campo" for="n"><span>Tu nombre</span>
<input id="n" name="nombre" autocomplete="name" placeholder="Ej. Lucía Fernández" maxlength="60" value="${esc(nombre)}" required></label>
<label class="campo" for="a"><span>¿Cómo se llama tu asistente?</span>
<input id="a" name="asistente" autocomplete="off" maxlength="30" value="${esc(asistente)}" required>
<small>Así se presenta cuando le escribe a tus contactos. Si no se te ocurre, dejá Max.</small></label>
${boton('Crear y conectar', 'Creando tu asistente…')}
<p class="fino">Tu asistente le escribe solo a vos y a hasta 3 contactos que sumes, siempre con tu confirmación.</p>
</form>`,
  })
}

// Avisos y errores (pedido vencido, demasiados intentos, link inválido).
export function paginaAviso(texto, { titulo = 'Algo no salió', ayuda = '' } = {}) {
  return pantalla({ titulo, h1: esc(titulo), sub: esc(texto), cuerpo: ayuda ? `<p class="ayuda">${esc(ayuda)}</p>` : '' })
}

// ---------------------------------------------------------------- agenda (/agenda/<token>, el link lo manda el asistente)

const ESTILO_LINK = 'display:flex;text-decoration:none;margin-top:22px'
export function paginaAgenda({ vista, token }) {
  const A = esc(vista.asistente)
  const sacar = `<p class="ayuda"><b>Cómo se saca:</b> escribile a ${A} "desconectá mi agenda", o hacelo desde myaccount.google.com/connections. Cuando termina la prueba se corta solo.</p>`
  if (vista.conectada) return pantalla({ titulo: 'Tu agenda', h1: 'Tu agenda ya está conectada', sub: `Volvé a WhatsApp y pedile a ${A} que te busque un horario libre.`, cuerpo: sacar })
  return pantalla({
    titulo: 'Conectá tu agenda',
    paso: 'Google Calendar',
    h1: `Hola ${esc(vista.nombre)}, conectá tu agenda con ${A}`,
    sub: `Así te dice qué tenés, busca horarios libres y agenda lo que le confirmes.`,
    cuerpo: `<div class="permisos"><b>Google te va a pedir dos permisos. Vienen sin marcar, así que marcá los dos:</b><ul>
<li>Ver qué horarios tenés ocupados, para buscar los libres.</li>
<li>Ver y crear eventos en tus calendarios, para contarte qué tenés y agendar.</li></ul></div>
<div class="permisos"><b>Para que sepas</b><ul>
<li>Primero sale "Google no verificó esta app": es nuestra y todavía está en prueba. Tocá Continuar.</li>
<li>Google también nombra cambiar y borrar eventos: ${A} no hace ninguna de las dos.</li>
<li>No agenda nada sin tu sí, no invita a nadie y no les cuenta a tus contactos qué tenés.</li>
<li>Para contestarte, los eventos que le pidas ver pasan por la IA que usa ${A}.</li></ul></div>
<form method="post" action="/agenda/${esc(encodeURIComponent(token))}/permiso">${boton('Continuar con Google', 'Abriendo Google…')}</form>
${sacar}`,
  })
}

const VUELTAS = {
  cancelado: ['No conectaste nada', 'Cancelaste el permiso de Google, así que tu agenda sigue sin conectar.'],
  permisos: ['Faltó un permiso', 'Para funcionar hacen falta los dos permisos. No guardamos nada: probá de nuevo y marcá las dos casillas.'],
  fallo: ['No se pudo conectar', 'Google no completó el permiso. No guardamos nada.'],
  vencido: ['Empecemos de nuevo', 'Este permiso venció o se abrió en otro navegador. Abrí otra vez el link que te mandaron por WhatsApp y hacé todo ahí.'],
}
export function paginaVueltaAgenda({ ok, motivo, vista }) {
  if (ok) return pantalla({ titulo: 'Agenda conectada', h1: 'Listo, tu agenda quedó conectada', sub: `Volvé a WhatsApp y preguntale a ${esc(vista.asistente)} qué tenés mañana.`, cuerpo: '' })
  const [titulo, texto] = VUELTAS[motivo] || VUELTAS.fallo
  return pantalla({ titulo, h1: esc(titulo), sub: esc(texto), cuerpo: vista ? `<a class="btn" style="${ESTILO_LINK}" href="/agenda/${esc(encodeURIComponent(vista.token))}">Probar de nuevo</a>` : '' })
}

// ---------------------------------------------------------------- conexión guiada (/conectar/<token>)

const ESTILO_CONEXION = `
main{max-width:520px;margin:0 auto;padding:20px 18px 48px}
main>.marca{display:flex;width:max-content}
main>.eti{margin-top:28px}
h1{font-size:30px;line-height:1.12;margin:12px 0 8px}
.sub{color:var(--ink3);margin:0 0 18px}
.estado{display:flex;align-items:center;gap:10px;border:1px solid var(--linea);border-radius:14px;padding:12px 14px;font-weight:600;font-size:15px}
.estado .pt{width:10px;height:10px;border-radius:50%;background:#a1a1a8;flex:none;animation:lat 1.4s ease-in-out infinite}
.estado.ok{border-color:#bfe8cf;background:#effaf3;color:#0d6b37}
.estado.ok .pt{background:var(--ok);animation:none}
@keyframes lat{50%{opacity:.35}}
@media (prefers-reduced-motion:reduce){.estado .pt{animation:none}}
.tarjeta{background:var(--suave);border-radius:20px;padding:16px;margin-top:16px}
.tarjeta h2{font-size:15px;margin:0 0 10px;font-weight:600}
.url{display:flex;gap:8px;align-items:stretch}
.url code{flex:1;min-width:0;background:#fff;border:1px solid var(--linea);border-radius:12px;padding:11px 12px;font-family:ui-monospace,SFMono-Regular,monospace;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
button{font-family:inherit;font-size:15px;font-weight:600;border:0;border-radius:999px;padding:11px 18px;cursor:pointer;background:var(--ink);color:#fff}
button.cop{background:var(--o)}
.tabs{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;background:#fff;border:1px solid var(--linea);border-radius:999px;padding:4px;margin-bottom:14px}
.tabs button{background:transparent;color:var(--ink3);padding:9px 6px}
.tabs button[aria-selected=true]{background:var(--ink);color:#fff}
ol{margin:0;padding-left:22px}
ol li{margin:0 0 10px;color:var(--ink2)}
ol li::marker{color:var(--o);font-weight:700}
.aviso{font-size:13px;color:#8a4b00;background:var(--o-suave);border-radius:10px;padding:8px 10px;margin:0 0 12px}
.pedido{background:#fff;border:1px solid var(--linea);border-radius:14px;padding:12px;margin-top:10px}
.pedido p{margin:0 0 4px;font-weight:600}
.pedido small{display:block;color:var(--ink3);margin-bottom:8px}
.pie{margin-top:28px;font-size:14px;color:var(--ink3);text-align:center}`

export function paginaConexion({ vista, token, urlMcp }) {
  const A = esc(vista.asistente)
  const tabs = Object.entries(PASOS).map(([k, p], i) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${i === 0}">${p.nombre}</button>`).join('')
  const paneles = Object.entries(PASOS).map(([k, p], i) => `<div role="tabpanel" data-panel="${k}"${i === 0 ? '' : ' hidden'}>
${p.aVerificar ? '<p class="aviso">Pasos a confirmar: todavía no los probamos en Grok.</p>' : ''}<ol>${p.pasos.map((x) => `<li>${x.replaceAll('{A}', A)}</li>`).join('')}</ol></div>`).join('\n')
  return documento({
    titulo: `Conectá a ${vista.asistente}`,
    estilo: ESTILO_CONEXION,
    script: '/publico/conectar.js',
    cuerpo: `<main data-token="${esc(token)}" data-asistente="${A}">
${MARCA}
<span class="eti">Prueba gratis · 7 días</span>
<h1>Hola ${esc(vista.nombre)}, conectá a ${A}</h1>
<p class="sub">Elegí dónde usás la IA y seguí los pasos. Tarda 2 minutos.</p>
<div class="estado${vista.conectado ? ' ok' : ''}" id="estado" role="status" aria-live="polite"><span class="pt"></span><span id="estado-texto">${vista.conectado ? `Tu ${esc(nombreIA(vista.ia))} ya habla con ${A}` : `Esperando que conectes a ${A}…`}</span></div>
<section id="pedidos" class="tarjeta"${vista.conectado ? '' : ' hidden'}><h2>Probá con uno de estos pedidos</h2><div id="lista-pedidos"></div></section>
<section class="tarjeta"><h2>La dirección de ${A}</h2>
<div class="url"><code id="url">${esc(urlMcp)}</code><button type="button" class="cop" data-copiar="#url">Copiar</button></div></section>
<section class="tarjeta"><div class="tabs" role="tablist">${tabs}</div>
${paneles}</section>
<!-- TODO: video de 40 s hecho con IA (cómo conectarlo). Va acá, debajo de los pasos, cuando esté. -->
<p class="pie">¿Te trabaste? Escribile a ${A} por WhatsApp y lo vemos.</p>
</main>`,
  })
}

export const nombreIA = (ia) => (!ia || ia === 'Otra IA' ? 'IA' : ia)
