// Página del simulador (simulador-web.js): HTML, CSS y JS sin dependencias, con aspecto de WhatsApp y pensada para el celular.
// Sin scripts en línea (la CSP solo deja 'self'): el JS sale de <base>/app.js.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const CABEZA = (base, titulo) => `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content">
<meta name="theme-color" content="#008069"><meta name="robots" content="noindex">
<title>${esc(titulo)}</title><link rel="stylesheet" href="${esc(base)}/app.css"></head>`

export function PAGINA_ENTRAR({ base, error = '', aviso = '' }) {
  return `${CABEZA(base, 'Simulador de Max')}<body class="entrar"><main class="tarjeta">
<div class="logo">M</div><h1>Simulador de Max</h1>
${aviso
    ? `<p>${esc(aviso)}</p><p><a class="boton" href="${esc(base)}/">Volver al chat</a></p>`
    : `<p>WhatsApp de prueba para probar la bienvenida de punta a punta. No sale ningún mensaje real.</p>
<form method="post" action="${esc(base)}/entrar"><label for="clave">Clave</label>
<input id="clave" name="clave" type="password" autocomplete="current-password" required autofocus>
${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}<button class="boton" type="submit">Entrar</button></form>`}
</main></body></html>`
}

export function PAGINA({ base }) {
  return `${CABEZA(base, 'Simulador de Max')}<body data-base="${esc(base)}"><div class="app">
<header class="barra">
  <button class="icono" id="volver" type="button" aria-label="Volver a los contactos" hidden>‹</button>
  <div class="avatar" id="avatar" aria-hidden="true">M</div>
  <div class="titulo"><b id="titulo">Max</b><span id="subtitulo">simulador</span></div>
  <span class="reloj" id="reloj" title="Reloj simulado (hora argentina)">--:--</span>
  <button class="icono" id="abrirMenu" type="button" aria-label="Menú" aria-expanded="false" aria-controls="menu">⋮</button>
</header>
<nav class="pestanas" role="tablist">
  <button role="tab" id="tabPersona" aria-selected="true" type="button">Vos</button>
  <button role="tab" id="tabContactos" aria-selected="false" type="button">Contactos <span id="cuentaContactos"></span></button>
</nav>
<section class="chat" id="chat" aria-live="polite"></section>
<section class="lista" id="lista" hidden></section>
<form class="escribir" id="form" autocomplete="off">
  <input id="texto" type="text" maxlength="2000" placeholder="Mensaje" aria-label="Mensaje" enterkeyhint="send">
  <button class="enviar" type="submit" aria-label="Enviar">➤</button>
</form>
<div class="velo" id="velo" hidden></div>
<aside class="menu" id="menu" hidden>
  <h2>Empezar de cero</h2>
  <p class="nota">Borra la prueba simulada y arranca como si te hubieras anotado en ruptiveai.com/asistente.</p>
  <form id="formEmpezar" class="fila"><input id="nombre" type="text" maxlength="60" value="Ana Gómez" aria-label="Nombre de la persona de prueba"><button class="boton" type="submit">Empezar</button></form>
  <h2>Adelantar el reloj</h2>
  <p class="nota">Corre lo que espera minutos (avisos, oferta de conectar la IA) como pasaría de verdad.</p>
  <div class="botones" id="adelantar"><button type="button" data-min="3">+3 min</button><button type="button" data-min="20">+20 min</button><button type="button" data-min="60">+1 h</button><button type="button" data-min="1440">+1 día</button></div>
  <h2>Simular la conexión de la IA</h2>
  <div class="botones"><button type="button" data-ia="ChatGPT">Conectó ChatGPT</button><button type="button" data-ia="Claude">Conectó Claude</button></div>
  <p class="nota" id="info"></p>
  <form method="post" id="formSalir"><button class="link" type="submit">Salir</button></form>
</aside>
<div class="aviso" id="aviso" role="alert" hidden></div>
</div><script src="${esc(base)}/app.js"></script></body></html>`
}

export const APP_CSS = `
@font-face{font-family:Geist;src:url(fuentes/Geist-Regular.woff2) format("woff2");font-weight:400;font-display:swap}
@font-face{font-family:Geist;src:url(fuentes/Geist-SemiBold.woff2) format("woff2");font-weight:600;font-display:swap}
@font-face{font-family:Geist;src:url(fuentes/Geist-Bold.woff2) format("woff2");font-weight:700;font-display:swap}
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{font-family:Geist,system-ui,-apple-system,"Segoe UI",sans-serif;font-size:15px;line-height:1.35;color:#111b21;background:#d1d7db;-webkit-text-size-adjust:100%}
button,input{font:inherit;color:inherit}
.app{position:relative;display:flex;flex-direction:column;height:100dvh;max-width:560px;margin:0 auto;background:#efeae2;overflow:hidden}
.barra{display:flex;align-items:center;gap:10px;padding:10px 10px calc(10px);padding-top:max(10px,env(safe-area-inset-top));background:#008069;color:#fff}
.avatar{flex:none;display:grid;place-items:center;width:38px;height:38px;border-radius:50%;background:#dfe5e7;color:#008069;font-weight:700}
.titulo{flex:1;min-width:0;display:flex;flex-direction:column}
.titulo b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.titulo span{font-size:13px;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.reloj{flex:none;font-size:12px;font-variant-numeric:tabular-nums;background:rgba(255,255,255,.16);padding:4px 8px;border-radius:999px}
.icono{flex:none;min-width:44px;min-height:44px;border:0;background:transparent;color:#fff;font-size:24px;line-height:1;border-radius:50%;cursor:pointer}
.icono:focus-visible,.pestanas button:focus-visible,.botones button:focus-visible,.boton:focus-visible,.enviar:focus-visible,.contacto:focus-visible{outline:2px solid #fff;outline-offset:2px}
.pestanas{display:flex;background:#008069}
.pestanas button{flex:1;min-height:44px;border:0;background:transparent;color:rgba(255,255,255,.75);font-weight:600;border-bottom:3px solid transparent;cursor:pointer}
.pestanas button[aria-selected=true]{color:#fff;border-bottom-color:#fff}
.chat,.lista{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:12px 10px 16px}
.chat{display:flex;flex-direction:column;gap:4px}
.lista{background:#fff;padding:0}
.globo{position:relative;max-width:85%;padding:6px 8px 4px;border-radius:8px;background:#fff;box-shadow:0 1px .5px rgba(11,20,26,.13);white-space:pre-wrap;overflow-wrap:anywhere}
.globo.entra{align-self:flex-start;border-top-left-radius:0}
.globo.sale{align-self:flex-end;background:#d9fdd3;border-top-right-radius:0}
.globo .pie{display:block;text-align:right;font-size:11px;color:#667781;margin-top:2px;font-variant-numeric:tabular-nums}
.globo .pie .tilde{color:#53bdeb;margin-left:3px}
.globo a{color:#027eb5}
.doc{display:flex;align-items:center;gap:10px;padding:8px;margin-bottom:4px;border-radius:6px;background:rgba(11,20,26,.05);text-decoration:none;color:inherit}
.doc .tipo{flex:none;display:grid;place-items:center;width:34px;height:40px;border-radius:4px;background:#e54d42;color:#fff;font-size:11px;font-weight:700}
.nota-chat{align-self:center;max-width:90%;margin:6px 0;padding:5px 10px;border-radius:8px;background:#ffeecd;color:#54656f;font-size:12.5px;text-align:center}
.dia{align-self:center;margin:8px 0;padding:4px 10px;border-radius:8px;background:#fff;color:#54656f;font-size:12.5px;box-shadow:0 1px .5px rgba(11,20,26,.13)}
.vacio{margin:auto;max-width:320px;padding:24px;text-align:center;color:#54656f}
.vacio .boton{margin-top:12px}
.escribiendo{align-self:flex-start;padding:10px 14px;border-radius:8px;border-top-left-radius:0;background:#fff;color:#667781;box-shadow:0 1px .5px rgba(11,20,26,.13)}
.escribiendo span{display:inline-block;width:6px;height:6px;margin:0 2px;border-radius:50%;background:#8696a0;animation:salto 1.2s infinite ease-in-out}
.escribiendo span:nth-child(2){animation-delay:.15s}.escribiendo span:nth-child(3){animation-delay:.3s}
@keyframes salto{0%,60%,100%{transform:translateY(0);opacity:.5}30%{transform:translateY(-3px);opacity:1}}
@media (prefers-reduced-motion:reduce){.escribiendo span{animation:none}}
.escribir{display:flex;gap:8px;padding:8px;padding-bottom:max(8px,env(safe-area-inset-bottom));background:#f0f2f5}
.escribir input{flex:1;min-width:0;min-height:44px;padding:10px 14px;border:0;border-radius:22px;background:#fff;font-size:16px}
.escribir input:focus-visible{outline:2px solid #008069}
.enviar{flex:none;width:44px;height:44px;border:0;border-radius:50%;background:#008069;color:#fff;font-size:18px;cursor:pointer}
.enviar:disabled{opacity:.5;cursor:default}
.contacto{display:flex;align-items:center;gap:12px;width:100%;min-height:64px;padding:10px 14px;border:0;border-bottom:1px solid #e9edef;background:#fff;text-align:left;cursor:pointer}
.contacto .avatar{background:#dfe5e7;color:#54656f}
.contacto div{min-width:0;flex:1}
.contacto b{display:block;font-weight:600}
.contacto span{display:block;color:#667781;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.velo{position:absolute;inset:0;background:rgba(11,20,26,.35)}
.menu{position:absolute;left:0;right:0;bottom:0;max-height:88%;overflow-y:auto;padding:16px 16px max(16px,env(safe-area-inset-bottom));background:#fff;border-radius:16px 16px 0 0;box-shadow:0 -4px 24px rgba(11,20,26,.2)}
.menu h2{margin:14px 0 4px;font-size:15px;font-weight:600}
.menu h2:first-child{margin-top:0}
.nota{margin:0 0 8px;color:#667781;font-size:13.5px}
.fila{display:flex;gap:8px}
.fila input{flex:1;min-width:0;min-height:44px;padding:8px 12px;border:1px solid #d1d7db;border-radius:8px;font-size:16px}
.botones{display:flex;flex-wrap:wrap;gap:8px}
.botones button,.boton{min-height:44px;padding:8px 14px;border:1px solid #008069;border-radius:22px;background:#fff;color:#008069;font-weight:600;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
.boton{background:#008069;color:#fff}
.botones button:disabled,.boton:disabled{opacity:.5;cursor:default}
.link{margin-top:14px;min-height:44px;border:0;background:none;color:#667781;text-decoration:underline;cursor:pointer;padding:0}
.aviso{position:absolute;left:12px;right:12px;bottom:76px;padding:10px 14px;border-radius:8px;background:#111b21;color:#fff;font-size:14px}
.entrar{display:grid;place-items:center;min-height:100dvh;padding:16px;background:#efeae2}
.tarjeta{width:100%;max-width:380px;padding:24px;border-radius:12px;background:#fff;box-shadow:0 1px 3px rgba(11,20,26,.15)}
.tarjeta h1{margin:8px 0;font-size:20px}
.tarjeta p{color:#54656f}
.tarjeta label{display:block;margin:12px 0 6px;font-weight:600}
.tarjeta input{width:100%;min-height:44px;padding:8px 12px;border:1px solid #d1d7db;border-radius:8px;font-size:16px}
.tarjeta .boton{margin-top:14px;width:100%;justify-content:center}
.logo{display:grid;place-items:center;width:48px;height:48px;border-radius:50%;background:#008069;color:#fff;font-weight:700;font-size:20px}
.error{color:#c62828}
`

// JS de la página. Sondea el estado cada 1,5 s; lo que escribís va por POST y espera la respuesta del motor.
export const APP_JS = `(() => {
const base = document.body.dataset.base
const $ = (id) => document.getElementById(id)
const est = { sesion: null, ultimo: 0, mensajes: [], vista: null, pestana: 'persona', contacto: null, pendiente: 0 }
const ZONA = 'America/Argentina/Buenos_Aires'
const hora = (t) => new Date(t).toLocaleTimeString('es-AR', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: false })
const fecha = (t) => new Date(t).toLocaleDateString('es-AR', { timeZone: ZONA, weekday: 'short', day: '2-digit', month: '2-digit' })
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

// Links: los de conexión o agenda de la prueba se abren en la página simulada; el resto, como en WhatsApp.
function enlace(url) {
  const m = url.match(/\\/(conectar|agenda)\\/([\\w-]+)/)
  const href = m ? base + '/conectar/' + m[2] : url
  return '<a href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + esc(url) + '</a>'
}
function formato(texto) {
  return String(texto).split(/(https?:\\/\\/[^\\s<>"]+)/g).map((p, i) => {
    if (i % 2) return enlace(p)
    return esc(p).replace(/(^|\\s)\\*([^*\\n]+)\\*(?=\\s|$|[.,!?])/g, '$1<b>$2</b>').replace(/(^|\\s)_([^_\\n]+)_(?=\\s|$|[.,!?])/g, '$1<i>$2</i>')
  }).join('')
}
const nombreContacto = (numero) => (est.vista?.contactos || []).find((c) => c.numero === numero)?.nombre || '+' + numero

function globo(m, propio) {
  const doc = m.documento ? '<a class="doc" href="' + base + '/doc/' + m.documento.n + '" target="_blank" rel="noopener"><span class="tipo">PDF</span><span>' + esc(m.documento.nombre) + '</span></a>' : ''
  const pie = '<span class="pie">' + hora(m.t) + (propio ? '<span class="tilde" aria-label="leído">✓✓</span>' : '') + '</span>'
  return '<div class="globo ' + (propio ? 'sale' : 'entra') + '">' + doc + (m.texto ? formato(m.texto) : '') + pie + '</div>'
}

function pintarChat() {
  const chat = $('chat')
  const v = est.vista
  if (!v || !v.empezado) {
    chat.innerHTML = '<div class="vacio"><p>Arrancá como si alguien se hubiera anotado en ruptiveai.com/asistente: Max le manda la invitación y seguís la charla desde acá.</p><button class="boton" type="button" id="empezarVacio">Empezar de cero</button></div>'
    $('empezarVacio').onclick = () => abrirMenu(true)
    return
  }
  const clave = est.pestana === 'persona' ? 'persona' : est.contacto
  const propio = est.pestana === 'persona' ? 'persona' : 'contacto'
  let html = ''
  let dia = ''
  for (const m of est.mensajes) {
    if (m.chat !== clave && m.chat !== '*') continue
    const d = fecha(m.t)
    if (d !== dia) { dia = d; html += '<div class="dia">' + esc(d) + '</div>' }
    html += m.de === 'nota' ? '<div class="nota-chat">' + esc(m.texto) + '</div>' : globo(m, m.de === propio)
  }
  if (est.pendiente) html += '<div class="escribiendo" aria-label="escribiendo"><span></span><span></span><span></span></div>'
  const abajo = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80
  chat.innerHTML = html || '<div class="vacio"><p>Todavía no hay mensajes.</p></div>'
  if (abajo || est.pendiente) chat.scrollTop = chat.scrollHeight
}

function pintarLista() {
  const lista = $('lista')
  const cs = est.vista?.contactos || []
  if (!cs.length) { lista.innerHTML = '<div class="vacio"><p>Cuando Max le escriba a un contacto, aparece acá y le podés contestar como si fueras esa persona.</p></div>'; return }
  lista.innerHTML = cs.map((c) => {
    const ult = est.mensajes.filter((m) => m.chat === c.numero).at(-1)
    return '<button class="contacto" type="button" data-numero="' + esc(c.numero) + '"><span class="avatar">' + esc((c.nombre || '#').charAt(0).toUpperCase()) + '</span><div><b>' + esc(c.nombre || '+' + c.numero) + '</b><span>' + esc(ult ? (ult.de === 'contacto' ? 'Vos: ' : '') + (ult.texto || ult.documento?.nombre || '') : '') + '</span></div></button>'
  }).join('')
  for (const b of lista.querySelectorAll('.contacto')) b.onclick = () => { est.contacto = b.dataset.numero; pintar() }
}

function pintar() {
  const v = est.vista
  const enLista = est.pestana === 'contactos' && !est.contacto
  $('tabPersona').setAttribute('aria-selected', String(est.pestana === 'persona'))
  $('tabContactos').setAttribute('aria-selected', String(est.pestana === 'contactos'))
  $('tabPersona').textContent = v?.empezado ? 'Vos (' + v.nombre.split(' ')[0] + ')' : 'Vos'
  $('cuentaContactos').textContent = v?.contactos?.length ? '(' + v.contactos.length + ')' : ''
  $('chat').hidden = enLista
  $('lista').hidden = !enLista
  $('form').hidden = enLista || !v?.empezado
  $('volver').hidden = !(est.pestana === 'contactos' && est.contacto)
  $('reloj').textContent = v?.empezado ? fecha(v.reloj) + ' ' + hora(v.reloj) : '--:--'
  if (est.pestana === 'contactos' && est.contacto) {
    $('titulo').textContent = nombreContacto(est.contacto)
    $('subtitulo').textContent = 'hacés de contacto · le escribe ' + (v?.asistente || 'Max')
    $('avatar').textContent = nombreContacto(est.contacto).charAt(0).toUpperCase()
    $('texto').placeholder = 'Contestar como ' + nombreContacto(est.contacto)
  } else {
    $('titulo').textContent = v?.asistente || 'Max'
    $('subtitulo').textContent = est.pendiente ? 'escribiendo…' : (v?.empezado ? 'simulador · ' + (v.ia ? 'IA real' : 'sin IA, guion fijo') : 'simulador')
    $('avatar').textContent = (v?.asistente || 'M').charAt(0).toUpperCase()
    $('texto').placeholder = 'Mensaje'
  }
  $('info').textContent = v?.empezado ? 'Paso de la bienvenida: ' + (v.paso || '-') + ' · mensajes hoy: ' + v.uso + ' de ' + v.tope + ' · ' + (v.ia ? 'IA real (cuesta)' : 'sin IA') : (v ? 'Mensajes hoy: ' + v.uso + ' de ' + v.tope : '')
  if (enLista) pintarLista(); else pintarChat()
}

function avisar(texto) {
  const a = $('aviso'); a.textContent = texto; a.hidden = false
  clearTimeout(avisar.t); avisar.t = setTimeout(() => { a.hidden = true }, 5000)
}

async function pedir(ruta, cuerpo) {
  const r = await fetch(base + ruta, cuerpo === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) })
  if (r.status === 401) { location.reload(); throw new Error('sesión vencida') }
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || 'Algo falló (' + r.status + ')')
  return j
}

function sumar(v) {
  if (v.empezado && v.sesion !== est.sesion) { est.sesion = v.sesion; est.ultimo = 0; est.mensajes = []; est.contacto = null }
  if (!v.empezado) { est.sesion = null; est.ultimo = 0; est.mensajes = [] }
  for (const m of v.mensajes || []) if (m.n > est.ultimo) { est.mensajes.push(m); est.ultimo = m.n }
  est.vista = v
  pintar()
}

let sondeando = false
async function sondear() {
  if (sondeando) return
  sondeando = true
  try {
    const v = await pedir('/api/estado?desde=' + est.ultimo)
    if (v.empezado && v.sesion !== est.sesion && est.ultimo) { est.ultimo = 0; sumar(await pedir('/api/estado?desde=0')) } else sumar(v)
  } catch {} finally { sondeando = false }
}

async function accion(fn) {
  est.pendiente++; pintar(); setTimeout(sondear, 150)
  try { sumar(await fn()) } catch (e) { avisar(e.message) } finally { est.pendiente--; pintar(); sondear() }
}

$('form').onsubmit = (e) => {
  e.preventDefault()
  const texto = $('texto').value.trim()
  if (!texto) return
  $('texto').value = ''
  const quien = est.pestana === 'contactos' && est.contacto ? est.contacto : 'persona'
  // Se muestra al toque; el motor lo anota igual y el sondeo lo trae con su número.
  accion(() => pedir('/api/escribir', { quien, texto }))
}

function abrirMenu(abrir) {
  $('menu').hidden = !abrir; $('velo').hidden = !abrir
  $('abrirMenu').setAttribute('aria-expanded', String(abrir))
  if (abrir) $('nombre').focus()
}
$('abrirMenu').onclick = () => abrirMenu($('menu').hidden)
$('velo').onclick = () => abrirMenu(false)
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('menu').hidden) abrirMenu(false) })
$('formEmpezar').onsubmit = (e) => {
  e.preventDefault()
  if (est.vista?.empezado && !confirm('Se borra la prueba simulada actual. Empezar de cero?')) return
  abrirMenu(false); est.pestana = 'persona'; est.contacto = null
  accion(() => pedir('/api/empezar', { nombre: $('nombre').value }))
}
for (const b of document.querySelectorAll('#adelantar button')) b.onclick = () => { abrirMenu(false); accion(() => pedir('/api/adelantar', { minutos: Number(b.dataset.min) })) }
for (const b of document.querySelectorAll('[data-ia]')) b.onclick = () => { abrirMenu(false); est.pestana = 'persona'; est.contacto = null; accion(() => pedir('/api/conectar-ia', { ia: b.dataset.ia })) }
$('formSalir').action = base + '/salir'
$('tabPersona').onclick = () => { est.pestana = 'persona'; est.contacto = null; pintar() }
$('tabContactos').onclick = () => { est.pestana = 'contactos'; est.contacto = null; pintar() }
$('volver').onclick = () => { est.contacto = null; pintar() }

sondear()
setInterval(sondear, 1500)
})()
`
