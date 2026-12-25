'use strict';
// Acceso a Google y Microsoft. No contiene claves: los ID de cliente se ponen en la app.

// ---------- Gmail ----------
async function api(cuenta, ruta, cuerpo, intento = 0, metodo = cuerpo ? 'POST' : 'GET') {
  if (!viva(cuenta)) throw caducada(cuenta);
  const r = await fetch(API + ruta, { method: metodo, headers: { Authorization: 'Bearer ' + llaves[cuenta].token, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  if (r.ok) return r.json();
  const texto = await r.text();
  if ((r.status === 429 || r.status >= 500 || (r.status === 403 && /rateLimit/i.test(texto))) && intento < 4) { await new Promise(s => setTimeout(s, 800 * 2 ** intento)); return api(cuenta, ruta, cuerpo, intento + 1, metodo) }
  if (r.status === 401) { delete llaves[cuenta]; guardaLlaves(); drawCuentas(); throw caducada(cuenta) }
  if (r.status === 403 && /accessNotConfigured|has not been used/i.test(texto)) throw Error('Falta activar la Gmail API en tu proyecto de Google Cloud.');
  throw Error('Gmail ha respondido con un error (' + r.status + ').');
}

// ---------- Outlook (Microsoft Graph) ----------
const GRAPH = 'https://graph.microsoft.com/v1.0/me/', MSLOGIN = 'https://login.microsoftonline.com/common/oauth2/v2.0/';
const MSPERMISO = 'offline_access https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.ReadWrite';
const vuelta = location.origin + location.pathname.replace(/index\.html$/, '');
const b64url = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function pideMs(datos) {
  const r = await fetch(MSLOGIN + 'token', { method: 'POST', body: new URLSearchParams({ client_id: mid, scope: MSPERMISO, ...datos }) }), d = await r.json().catch(() => ({}));
  if (!r.ok) throw Error('Microsoft no ha dado acceso: ' + (d.error_description || d.error || r.status).split(/[\r\n]/)[0]);
  return d;
}
async function conectaMs(quien) {
  const verificador = b64url(crypto.getRandomValues(new Uint8Array(48))), estado = b64url(crypto.getRandomValues(new Uint8Array(16)));
  sessionStorage.setItem('ms', JSON.stringify({ verificador, estado }));
  const reto = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador)));
  location.assign(MSLOGIN + 'authorize?' + new URLSearchParams({ client_id: mid, response_type: 'code', redirect_uri: vuelta, response_mode: 'query', scope: MSPERMISO, state: estado, code_challenge: reto, code_challenge_method: 'S256', ...(quien ? { login_hint: quien } : { prompt: 'select_account' }) }));
}
// Al volver de Microsoft, cambia el código por las llaves.
async function vuelveMs() {
  const q = new URLSearchParams(location.search); if (!q.has('state')) return;
  let g = null; try { g = JSON.parse(sessionStorage.getItem('ms')) } catch {}
  sessionStorage.removeItem('ms'); history.replaceState(null, '', vuelta);
  if (!g || g.estado !== q.get('state')) throw Error('El acceso de Microsoft no se ha completado. Prueba otra vez.');
  if (!q.get('code')) throw Error('Microsoft no ha dado acceso: ' + (q.get('error_description') || q.get('error') || '').split(/[\r\n]/)[0]);
  const d = await pideMs({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: vuelta, code_verifier: g.verificador });
  const p = await fetch(GRAPH, { headers: { Authorization: 'Bearer ' + d.access_token } }); if (!p.ok) throw Error('No se ha podido leer la cuenta de Microsoft.');
  const yo = await p.json(), c = 'ms:' + (yo.mail || yo.userPrincipalName).toLowerCase();
  llaves[c] = { token: d.access_token, fin: Date.now() + d.expires_in * 1000, renueva: d.refresh_token, hasta: Date.now() + (d.refresh_token ? 864e5 : d.expires_in * 1000) }; guardaLlaves();
  if (!cuentas.includes(c)) { cuentas.push(c); pon('cuentas', cuentas) }
}
const renovando = {};
async function llaveMs(c) {
  if (!viva(c)) throw caducada(c);
  if (llaves[c].fin < Date.now() + 6e4) await (renovando[c] = renovando[c] || pideMs({ grant_type: 'refresh_token', refresh_token: llaves[c].renueva }).then(d => { Object.assign(llaves[c], { token: d.access_token, fin: Date.now() + d.expires_in * 1000, renueva: d.refresh_token || llaves[c].renueva }); guardaLlaves() })
    .catch(e => { if (/^Microsoft/.test(e.message)) { delete llaves[c]; guardaLlaves(); drawCuentas(); throw caducada(c) } throw e }).finally(() => delete renovando[c]));
  return llaves[c].token;
}
async function graph(c, ruta, metodo = 'GET', cuerpo, intento = 0) {
  const u = ruta.startsWith('https:') ? ruta : GRAPH + ruta; if (!u.startsWith('https://graph.microsoft.com/')) throw Error('Dirección de Microsoft no válida.');
  const r = await fetch(u, { method: metodo, headers: { Authorization: 'Bearer ' + await llaveMs(c), Prefer: 'IdType="ImmutableId"', ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  if (r.ok) return r.json();
  if ((r.status === 429 || r.status >= 500) && intento < 4) { await new Promise(s => setTimeout(s, Math.min(30, +r.headers.get('Retry-After') || 2 ** intento) * 1000)); return graph(c, ruta, metodo, cuerpo, intento + 1) }
  if (r.status === 401) { delete llaves[c]; guardaLlaves(); drawCuentas(); throw caducada(c) }
  throw Error('Outlook ha respondido con un error (' + r.status + ').');
}
// ---------- Entrar con Google ----------
// En iPhone y iPad las ventanas emergentes fallan en las apps instaladas: ahí se entra en la misma pantalla.
let aMano = []; try { aMano = JSON.parse(sessionStorage.getItem('aMano')) || [] } catch {}
const enIphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
async function entraGoogle(r) {
  if (!String(r.scope || '').split(' ').includes(PERMISO)) throw Error('Marca la casilla de Gmail al dar permiso; sin ella la app no puede leer el correo.');
  const p = await fetch(API + 'profile', { headers: { Authorization: 'Bearer ' + r.access_token } });
  if (!p.ok) throw Error(p.status === 403 ? 'Falta activar la Gmail API en tu proyecto de Google Cloud.' : 'No se ha podido leer la cuenta.');
  const email = (await p.json()).emailAddress;
  llaves[email] = { token: r.access_token, fin: Date.now() + r.expires_in * 1000 }; guardaLlaves();
  if (!cuentas.includes(email)) { cuentas.push(email); pon('cuentas', cuentas) }
  aMano = aMano.filter(x => x !== email); sessionStorage.setItem('aMano', JSON.stringify(aMano));
}
function vaGoogle(extra) {
  const estado = b64url(crypto.getRandomValues(new Uint8Array(16))); pon('estadoGoogle', estado);
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: cid, redirect_uri: vuelta, response_type: 'token', scope: PERMISO, state: estado, ...extra }));
}
// Reconecta varias cuentas seguidas sin preguntar. Las que Google quiera confirmar quedan para tocarlas a mano.
function conectaTodas(lista) { pon('cola', { quedan: lista, hasta: Date.now() + 12e4 }); siguiente() }
function siguiente() {
  const c = lee('cola', null); if (!c) return false;
  if (!c.quedan.length || c.hasta < Date.now()) { pon('cola', null); return false }
  const quien = c.quedan.shift(); pon('cola', { ...c, ahora: quien }); vaGoogle({ login_hint: quien, prompt: 'none' }); return true;
}
function conecta(quien) {
  pon('cola', null);
  if (enIphone) { vaGoogle(quien ? { login_hint: quien } : { prompt: 'select_account' }); return }
  if (!window.google?.accounts?.oauth2) { toast('No se ha cargado el acceso de Google. Revisa la conexión o el bloqueador de anuncios.'); return }
  google.accounts.oauth2.initTokenClient({
    client_id: cid, scope: PERMISO,
    callback: async r => {
      if (r.error) { toast('Google no ha dado acceso: ' + r.error); return }
      try { await entraGoogle(r); await load() } catch (e) { toast(e.message) }
    },
    error_callback: e => { if (e.type !== 'popup_closed') toast('No se ha abierto la ventana de Google. Permite las ventanas emergentes.') }
  }).requestAccessToken(quien ? { login_hint: quien, prompt: '' } : { prompt: 'select_account' });
}
// Al volver de Google en iPhone, la llave llega en la parte # de la dirección y se borra de ahí enseguida.
async function vuelveGoogle() {
  const h = new URLSearchParams(location.hash.slice(1)); if (!h.has('state')) return;
  const estado = lee('estadoGoogle', ''); history.replaceState(null, '', vuelta); pon('estadoGoogle', '');
  const cola = lee('cola', null);
  if (!estado || estado !== h.get('state')) { pon('cola', null); throw Error('El acceso de Google no se ha completado. Prueba otra vez.') }
  if (cola) {
    try { if (!h.get('access_token')) throw Error(h.get('error')); await entraGoogle({ access_token: h.get('access_token'), expires_in: +h.get('expires_in') || 3600, scope: h.get('scope') }) }
    catch (e) { console.warn(e); aMano.push(cola.ahora); sessionStorage.setItem('aMano', JSON.stringify(aMano)) }
    return siguiente();
  }
  if (!h.get('access_token')) throw Error('Google no ha dado acceso: ' + (h.get('error') || 'cancelado'));
  await entraGoogle({ access_token: h.get('access_token'), expires_in: +h.get('expires_in') || 3600, scope: h.get('scope') });
}
