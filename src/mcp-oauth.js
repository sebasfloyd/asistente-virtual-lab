// OAuth 2.1 mínimo para el panel MCP del asistente (un solo usuario: el dueño, con MCP_CLAVE).
// Usa los handlers del SDK oficial (metadata, /register, /authorize, /token, /revoke, PKCE S256)
// y acá solo va: guardado de clientes y tokens, la página de ingreso y la emisión de tokens.
// Tokens opacos al azar; en disco se guarda solo su hash. Las dependencias del SDK se pasan desde mcp.js.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const MIN = 60_000;
const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');
const azar = (n = 32) => crypto.randomBytes(n).toString('base64url');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

// Opcionales para otros ingresos (prueba gratis multi-persona): existeUsuario(id) reemplaza a usuarios[id],
// paginaAutorizar({ id, cliente, redirect }) reemplaza la página de clave (cabecerasAutorizar ajusta su CSP), y conceder(pedido, usuario, res) cierra el ingreso.
export function crearProveedor({ errores, archivoEstado, recurso, usuarios = {}, existeUsuario = (id) => Boolean(usuarios[id]), paginaAutorizar = null, cabecerasAutorizar = null, scopePorDefecto = 'panel', redirectsPermitidos = [], auditar, ttlAccesoSeg = 3600, ttlRefrescoDias = 30 }) {
  const { InvalidClientMetadataError, InvalidGrantError, InvalidTokenError, InvalidTargetError } = errores;
  // ---------- estado persistente ----------
  let estado = { clientes: {}, accesos: {}, refrescos: {} };
  try { estado = { ...estado, ...JSON.parse(fs.readFileSync(archivoEstado, 'utf8')) }; } catch {}
  fs.mkdirSync(path.dirname(archivoEstado), { recursive: true, mode: 0o700 });
  let guardadoPendiente = null;
  function guardar() {
    clearTimeout(guardadoPendiente);
    guardadoPendiente = setTimeout(() => {
      const ahora = Date.now() / 1000;
      for (const [k, v] of Object.entries(estado.accesos)) if (v.expiresAt < ahora) delete estado.accesos[k];
      for (const [k, v] of Object.entries(estado.refrescos)) if (v.expiresAt < ahora) delete estado.refrescos[k];
      const tmp = archivoEstado + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(estado), { mode: 0o600 });
      fs.renameSync(tmp, archivoEstado);
    }, 50);
  }

  const pendientes = new Map(); // id de ingreso -> datos del pedido /authorize (10 min)
  const codigos = new Map();    // código -> concesión (5 min, un solo uso)
  const intentos = new Map();   // ip -> [ts] de ingresos fallidos

  const redirectValido = (u) => {
    let url; try { url = new URL(u); } catch { return false; }
    if (url.hash) return false;
    if (url.protocol === 'http:' && LOOPBACK.has(url.hostname)) return true;
    // ChatGPT usa un callback por conector: https://chatgpt.com/connector/oauth/<id>
    if (url.protocol === 'https:' && url.hostname === 'chatgpt.com' && /^\/connector\/oauth\/[A-Za-z0-9_-]+$/.test(url.pathname) && !url.search) return true;
    return redirectsPermitidos.includes(u);
  };

  const clientsStore = {
    getClient: (id) => estado.clientes[id],
    registerClient: (cliente) => {
      const uris = cliente.redirect_uris || [];
      if (!uris.length || !uris.every(redirectValido)) {
        auditar({ evento: 'registro_rechazado', redirect_uris: uris, client_name: cliente.client_name });
        throw new InvalidClientMetadataError('redirect_uri no permitido para este servidor');
      }
      // tope: si hay demasiados clientes, se borran los que nunca se usaron
      const ids = Object.keys(estado.clientes);
      if (ids.length >= 300) {
        const viejos = ids.filter(id => !estado.clientes[id]._usado).sort((a, b) => estado.clientes[a].client_id_issued_at - estado.clientes[b].client_id_issued_at);
        for (const id of viejos.slice(0, 100)) delete estado.clientes[id];
      }
      const id = crypto.randomUUID();
      const nuevo = { ...cliente, client_id: id, client_id_issued_at: Math.floor(Date.now() / 1000) };
      estado.clientes[id] = nuevo;
      guardar();
      auditar({ evento: 'cliente_registrado', client_id: id, client_name: cliente.client_name, redirect_uris: uris });
      return nuevo;
    },
  };

  const nombreCliente = (c) => (c?.client_name || 'cliente-mcp').slice(0, 60);

  function emitir({ clienteId, clienteNombre, usuario, org, scopes, recursoTok }) {
    const acceso = azar(32);
    const refresco = azar(48);
    const ahora = Math.floor(Date.now() / 1000);
    const datos = { client_id: clienteId, client: clienteNombre, user_id: usuario, org_id: org, scopes, resource: recursoTok };
    estado.accesos[hash(acceso)] = { ...datos, expiresAt: ahora + ttlAccesoSeg };
    estado.refrescos[hash(refresco)] = { ...datos, expiresAt: ahora + ttlRefrescoDias * 86400 };
    if (estado.clientes[clienteId]) estado.clientes[clienteId]._usado = ahora;
    guardar();
    return { access_token: acceso, token_type: 'bearer', expires_in: ttlAccesoSeg, refresh_token: refresco, scope: scopes.join(' ') };
  }

  const recursoOk = (r) => !r || r.href === recurso.href || r.href === recurso.href.replace(/\/$/, '');

  const proveedor = {
    clientsStore,

    async authorize(cliente, params, res) {
      if (!recursoOk(params.resource)) throw new InvalidTargetError('resource no corresponde a este servidor');
      const id = azar(24);
      pendientes.set(id, { cliente: cliente.client_id, nombre: nombreCliente(cliente), params: { ...params, resource: params.resource?.href }, exp: Date.now() + 10 * MIN });
      res.status(200).set({ ...cabecerasPagina(), ...(cabecerasAutorizar || {}) }).send((paginaAutorizar || paginaIngreso)({ id, cliente: nombreCliente(cliente), redirect: params.redirectUri }));
    },

    async challengeForAuthorizationCode(cliente, codigo) {
      const c = codigos.get(codigo);
      if (!c || c.cliente !== cliente.client_id || c.exp < Date.now()) throw new InvalidGrantError('código inválido o vencido');
      return c.params.codeChallenge;
    },

    async exchangeAuthorizationCode(cliente, codigo, _verifier, redirectUri, resource) {
      const c = codigos.get(codigo);
      codigos.delete(codigo); // un solo uso
      if (!c || c.cliente !== cliente.client_id || c.exp < Date.now()) throw new InvalidGrantError('código inválido o vencido');
      if (redirectUri && redirectUri !== c.params.redirectUri) throw new InvalidGrantError('redirect_uri no coincide');
      if (!recursoOk(resource)) throw new InvalidTargetError('resource no corresponde a este servidor');
      const tok = emitir({ clienteId: cliente.client_id, clienteNombre: c.nombre, usuario: c.usuario, org: c.org, scopes: c.params.scopes?.length ? c.params.scopes : [scopePorDefecto], recursoTok: recurso.href });
      auditar({ evento: 'token_emitido', org: c.org, usuario: c.usuario, cliente: c.nombre, client_id: cliente.client_id });
      return tok;
    },

    async exchangeRefreshToken(cliente, refresco, _scopes, resource) {
      const h = hash(refresco);
      const r = estado.refrescos[h];
      if (!r || r.client_id !== cliente.client_id || r.expiresAt < Date.now() / 1000) throw new InvalidGrantError('refresh token inválido o vencido');
      if (!recursoOk(resource)) throw new InvalidTargetError('resource no corresponde a este servidor');
      if (!existeUsuario(r.user_id)) throw new InvalidGrantError('usuario deshabilitado');
      delete estado.refrescos[h]; // rotación: el viejo deja de servir
      return emitir({ clienteId: r.client_id, clienteNombre: r.client, usuario: r.user_id, org: r.org_id, scopes: r.scopes, recursoTok: r.resource });
    },

    async verifyAccessToken(token) {
      const a = estado.accesos[hash(token)];
      if (!a || a.expiresAt < Date.now() / 1000 || !existeUsuario(a.user_id)) throw new InvalidTokenError('token inválido o vencido');
      return { token, clientId: a.client_id, scopes: a.scopes, expiresAt: a.expiresAt, resource: new URL(a.resource), extra: { org_id: a.org_id, user_id: a.user_id, client: a.client, client_id: a.client_id } };
    },

    async revokeToken(cliente, { token }) {
      const h = hash(token);
      for (const tabla of [estado.accesos, estado.refrescos]) if (tabla[h]?.client_id === cliente.client_id) delete tabla[h];
      guardar();
    },
  };

  // POST /login: valida usuario y contraseña, emite el código y vuelve al cliente.
  function manejarIngreso(req, res) {
    const ip = req.ip || 'sin-ip';
    const ahora = Date.now();
    const fallas = (intentos.get(ip) || []).filter(t => ahora - t < 15 * MIN);
    const totalFallas = [...intentos.values()].flat().filter(t => ahora - t < 60 * MIN).length;
    const { pedido, usuario, clave } = req.body || {};
    const p = pendientes.get(String(pedido || ''));
    res.set(cabecerasPagina());
    if (!p || p.exp < ahora) return res.status(400).send(paginaMensaje('El pedido de ingreso venció. Volvé a conectar desde ChatGPT.'));
    if (fallas.length >= 5 || totalFallas >= 30) {
      auditar({ evento: 'ingreso_bloqueado', ip });
      return res.status(429).send(paginaMensaje('Demasiados intentos. Esperá 15 minutos.'));
    }
    const u = usuarios[String(usuario || '').trim().toLowerCase()];
    const ok = u && u.clave && claveIgual(String(clave || ''), u.clave);
    if (!ok) {
      fallas.push(ahora); intentos.set(ip, fallas);
      auditar({ evento: 'ingreso_fallido', ip, usuario: String(usuario || '').slice(0, 40), cliente: p.nombre });
      return res.status(401).send(paginaIngreso({ id: pedido, cliente: p.nombre, redirect: p.params.redirectUri, error: 'Usuario o contraseña incorrectos.' }));
    }
    intentos.delete(ip);
    conceder(pedido, u, res, { ip });
  }

  // Pedido /authorize vigente (o null).
  function pedido(id) {
    const p = pendientes.get(String(id || ''));
    return p && p.exp >= Date.now() ? p : null;
  }

  // Cierra un ingreso válido: emite el código de un solo uso y vuelve al cliente (ChatGPT, Claude...).
  function conceder(idPedido, u, res, extra = {}) {
    const p = pedido(idPedido);
    if (!p) return res.status(400).set(cabecerasPagina()).send(paginaMensaje('El pedido de ingreso venció. Volvé a conectar desde ChatGPT.'));
    pendientes.delete(String(idPedido));
    const codigo = azar(32);
    codigos.set(codigo, { cliente: p.cliente, nombre: p.nombre, params: p.params, usuario: u.id, org: u.org_id, exp: Date.now() + 5 * MIN });
    auditar({ evento: 'ingreso_ok', ...extra, usuario: u.id, org: u.org_id, cliente: p.nombre, client_id: p.cliente });
    const destino = new URL(p.params.redirectUri);
    destino.searchParams.set('code', codigo);
    if (p.params.state) destino.searchParams.set('state', p.params.state);
    res.redirect(302, destino.href);
  }

  // limpieza de memoria
  setInterval(() => {
    const t = Date.now();
    for (const [k, v] of pendientes) if (v.exp < t) pendientes.delete(k);
    for (const [k, v] of codigos) if (v.exp < t) codigos.delete(k);
  }, 5 * MIN).unref();

  return { proveedor, manejarIngreso, pedido, conceder };
}

function claveIgual(a, b) {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function cabecerasPagina() {
  return {
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https: http://localhost:* http://127.0.0.1:*; frame-ancestors 'none'; base-uri 'none'",
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
  };
}

export const ESTILO = `body{font-family:-apple-system,system-ui,sans-serif;background:#0b0b0c;color:#f2f2f2;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:16px}
main{max-width:380px;width:100%;background:#17171a;border:1px solid #2a2a2e;border-radius:14px;padding:28px}
h1{font-size:20px;margin:0 0 6px}p{color:#b8b8be;font-size:14px;line-height:1.5}label{display:block;font-size:13px;margin:14px 0 6px;color:#cfcfd4}
input{width:100%;box-sizing:border-box;padding:11px;border-radius:9px;border:1px solid #333;background:#0f0f11;color:#fff;font-size:15px}
button{margin-top:20px;width:100%;padding:12px;border:0;border-radius:9px;background:#ff6a1a;color:#111;font-weight:700;font-size:15px;cursor:pointer}
.err{color:#ff8a80}.dest{font-family:ui-monospace,monospace;color:#fff}`;

function paginaIngreso({ id, cliente, redirect, error }) {
  let host = '';
  try { host = new URL(redirect).host; } catch {}
  const loop = /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host);
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Asistente · Conectar</title><style>${ESTILO}</style></head><body><main>
<h1>Conectar con tu asistente</h1>
<p><b>${esc(cliente)}</b> pide ver los chats de WhatsApp de tu asistente, aprobar borradores y mandar mensajes con tu confirmación.</p>
<p>Al aceptar vuelve a: <span class="dest">${esc(host)}</span>${loop ? '<br><span class="err">Es una dirección local de esta compu: aceptá solo si lo abriste vos.</span>' : ''}</p>
${error ? `<p class="err">${esc(error)}</p>` : ''}
<form method="post" action="/login" autocomplete="on">
<input type="hidden" name="pedido" value="${esc(id)}">
<input type="hidden" name="usuario" value="duenio">
<label for="c">Clave del panel (MCP_CLAVE del .env)</label><input id="c" name="clave" type="password" autocomplete="current-password" required>
<button type="submit">Permitir acceso</button></form></main></body></html>`;
}

export function paginaMensaje(m) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Asistente</title><style>${ESTILO}</style></head><body><main><h1>Asistente</h1><p>${esc(m)}</p></main></body></html>`;
}
