'use strict';
const $ = i => document.getElementById(i);
const API = 'https://gmail.googleapis.com/gmail/v1/users/me/';
const PERMISO = 'https://www.googleapis.com/auth/gmail.modify';
const C = [
  { k: 'imp', n: '3 Importante', t: 'Importante', d: 'Seguridad, pagos, compras, reservas y citas.' },
  { k: 'cur', n: '1 Curso', t: 'Curso', d: 'Todo lo de clase.' },
  { k: 'tra', n: '2 Trabajo', t: 'Trabajo', d: 'Empresas, ofertas de empleo, contratos y nóminas.' },
  { k: 'ofe', n: '4 Ofertas reales', t: 'Ofertas', d: 'Descuentos con cifra concreta o de tu lista de deseados.' },
  { k: 'bor', n: '5 Se puede borrar', t: 'Basura', d: 'Publicidad y ruido. La app lo saca sola de tu bandeja de entrada y no te avisa. Con un toque va todo a la papelera.' },
  { k: 'sub', n: '6 Suscripciones', t: 'Suscripciones', d: 'Un toque: se pide la baja, sus boletines van a la papelera y los siguientes se descartan cada vez que abras la app. Los recibos y avisos de cuenta no se tocan.' }];
// Marca de «ya lo he visto»: sale de Principal, sin borrarse ni salir de la bandeja
const VISTO = { n: '7 Visto' };
const SUB = C[5], MAIN = C.slice(0, 5);
// Pestañas de abajo. «Principal» es lo que importa; la publicidad queda apartada en «Promos».
const TABS = [{ k: 'pri', t: 'Principal' }, C[1], C[2], { k: 'pro', t: 'Promos' }], PROMOS = [C[4], C[3], SUB], BASURA = C[4];
const enTab = (t, k) => { const g = group(t)?.k || 'imp'; return k === 'pri' ? ['imp', 'cur', 'tra'].includes(g) : k === 'pro' ? g === 'ofe' || g === 'bor' : has(t, C.find(c => c.k === k)) };

// ---------- Datos guardados en este dispositivo (nunca correos) ----------
const lee = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } };
const pon = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { toast('Este navegador no deja guardar los ajustes.') } };
let cid = lee('cid', '') || ID_GOOGLE, mid = lee('mid', '') || ID_MICROSOFT, cuentas = lee('cuentas', []), rej = lee('rechazados', []), sabe = lee('aprendido', {});
// Una cuenta de Outlook se guarda como «ms:correo»; una de Gmail, solo con el correo.
const esMs = c => c.startsWith('ms:'), correo = c => c.replace(/^ms:/, '');
// Las llaves se borran al cerrar la app. La de Google dura una hora; la de Microsoft se renueva sola hasta 24 horas.
let llaves = {}; try { llaves = JSON.parse(sessionStorage.getItem('llaves')) || {} } catch {}
const guardaLlaves = () => { try { sessionStorage.setItem('llaves', JSON.stringify(llaves)) } catch {} };
const viva = c => llaves[c] && (esMs(c) ? llaves[c].hasta : llaves[c].fin) > Date.now() + 6e4;
const caducada = c => Error('La sesión de ' + correo(c) + ' ha caducado. Vuelve a conectarla.');

let sel = null, enPantalla = [], recien = false; // selección abierta (clave → correo) y correos que se ven
let busca = null, R = []; // búsqueda abierta y lo encontrado en las cuentas
let cat = 'pri', abierto = {}, acc = '', T = [], ids = {}, undoFn, tm;
const st = t => $('st').textContent = t;
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e };
const each = async (a, f, n = 4) => { let i = 0, bad = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < a.length) { const x = a[i++]; try { await f(x) } catch (e) { bad++; console.warn(e) } } })); return bad };
const norm = a => { const [l, d = ''] = String(a).toLowerCase().split('@'); return l.replace(/\./g, '') + '@' + d };
// Lo que decides sobre cada remitente (su grupo y si lo rechazas) se guarda en este dispositivo y, como etiquetas
// ocultas, en cada Gmail: «Correo en orden/remitente grupo ok|baja fecha». Así vale en todos tus dispositivos. Gana lo último.
const CAJON = 'Correo en orden/', memos = {};
let memoria = lee('memoria', null);
if (!memoria) { memoria = {}; const pasa = (de, x) => { const k = norm(de); memoria[k] = { g: '-', r: 0, t: 1, ...memoria[k], ...x } }; Object.keys(sabe).forEach(k => pasa(k, { g: sabe[k] })); rej.forEach(r => pasa(r.de, { r: 1 })); pon('memoria', memoria) }
const leeMemo = n => { const m = n.startsWith(CAJON) && n.slice(CAJON.length).match(/^(\S+@\S+) (imp|cur|tra|ofe|bor|-) (ok|baja) ([0-9a-z]+)$/); return m && [m[1], { g: m[2], r: m[3] === 'baja' ? 1 : 0, t: parseInt(m[4], 36) }] };
function aplicaMemoria() {
  sabe = Object.fromEntries(Object.entries(memoria).filter(([, m]) => m.g !== '-').map(([k, m]) => [k, m.g]));
  rej = Object.keys(memoria).filter(k => memoria[k].r).map(k => rej.find(r => norm(r.de) === k) || { de: k, nombre: k, web: '' });
  pon('memoria', memoria); pon('aprendido', sabe); pon('rechazados', rej);
}
function juntaMemoria() {
  for (const M of Object.values(memos)) for (const [k, n] of Object.entries(M)) {
    const m = memoria[k];
    if (!m || n.t > m.t) memoria[k] = { g: n.g, r: n.r, t: n.t };
    else if (n.t === m.t) memoria[k] = { g: n.g > m.g ? n.g : m.g, r: n.r | m.r, t: m.t };
  }
  aplicaMemoria();
}
let cadena = Promise.resolve();
const subeMemoria = () => cadena = cadena.then(async () => {
  for (const c of Object.keys(memos).filter(viva)) await each(Object.entries(memoria).filter(([k, m]) => { const s = memos[c][k]; return k.length < 180 && (!s || s.t < m.t || s.g !== m.g || s.r !== m.r) }), async ([k, m]) => {
    const s = memos[c][k], cuerpo = { name: CAJON + k + ' ' + m.g + ' ' + (m.r ? 'baja' : 'ok') + ' ' + m.t.toString(36), labelListVisibility: 'labelHide', messageListVisibility: 'hide' };
    const l = await api(c, 'labels' + (s ? '/' + s.id : ''), cuerpo, 0, s ? 'PATCH' : 'POST'); memos[c][k] = { ...m, id: s?.id || l.id };
  }, 2);
}).catch(console.warn);
function anota(de, x) { const k = norm(de), m = memoria[k] || { g: '-', r: 0, t: 0 }; memoria[k] = { ...m, ...x, t: Math.max(Math.floor(Date.now() / 1000), m.t + 1) }; aplicaMemoria(); subeMemoria() }
const plano = h => new DOMParser().parseFromString(h || '', 'text/html').documentElement.textContent;
const has = (t, c) => t.labels.has(ids[t.cuenta]?.[c.n]);
const group = t => MAIN.find(c => has(t, c));
const when = d => { const f = new Date(d); return isNaN(f) ? '' : f.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) };

function toast(t, f) { clearTimeout(tm); $('tt').textContent = t; undoFn = f; $('undo').hidden = !f; $('toast').hidden = false; tm = setTimeout(() => $('toast').hidden = true, 10000) }
$('undo').onclick = async () => { const f = undoFn; $('toast').hidden = true; if (f) try { await f() } catch (e) { toast(e.message) } };

// ---------- Leer Outlook ----------
async function leeMs(c) {
  ids[c] = Object.fromEntries([...C, VISTO].map(g => [g.n, g.n])); // en Outlook los grupos son categorías
  const out = [], desde = new Date(Date.now() - 30 * 864e5).toISOString();
  let u = 'mailFolders/inbox/messages?' + new URLSearchParams({ $filter: 'receivedDateTime ge ' + desde, $orderby: 'receivedDateTime desc', $top: '50', $select: CAMPOS });
  while (u && out.length < 300) {
    const h = await graph(c, u);
    out.push(...(h.value || []).map(m => correoMs(c, m)));
    u = h['@odata.nextLink'];
  }
  return { out, mal: 0 };
}
const CAMPOS = 'id,subject,from,toRecipients,ccRecipients,bodyPreview,receivedDateTime,isRead,categories,webLink,internetMessageHeaders';
function correoMs(c, m) {
      const f = m.from?.emailAddress || {}, H = n => (m.internetMessageHeaders || []).find(y => y.name.toLowerCase() === n)?.value || (n === 'to' ? lista(m.toRecipients) : n === 'cc' ? lista(m.ccRecipients) : '');
  return { id: m.id, cuenta: c, web: m.webLink, de: f.address || '', nombre: f.name || f.address || '', para: destino(c, H), asunto: m.subject || '', texto: m.bodyPreview || '', fecha: Date.parse(m.receivedDateTime),
        baja: H('list-unsubscribe'), unClic: /one-click/i.test(H('list-unsubscribe-post')), labels: new Set([...(m.categories || []), ...(m.isRead ? [] : ['UNREAD'])]) };
}
const lista = x => (x || []).map(y => y.emailAddress?.address).filter(Boolean).join(', ');

// ---------- Acciones comunes ----------
function etiqueta(t, mas, menos = []) {
  if (!esMs(t.cuenta)) return api(t.cuenta, 'threads/' + t.id + '/modify', { addLabelIds: mas, removeLabelIds: menos });
  const s = new Set([...t.labels, ...mas]); menos.forEach(x => s.delete(x));
  const isRead = !s.delete('UNREAD'); return graph(t.cuenta, 'messages/' + encodeURIComponent(t.id), 'PATCH', { categories: [...s], isRead });
}
const tira = t => esMs(t.cuenta) ? graph(t.cuenta, 'messages/' + encodeURIComponent(t.id) + '/move', 'POST', { destinationId: 'deleteditems' }) : api(t.cuenta, 'threads/' + t.id + '/trash', {});
const recupera = t => esMs(t.cuenta) ? graph(t.cuenta, 'messages/' + encodeURIComponent(t.id) + '/move', 'POST', { destinationId: 'inbox' }) : api(t.cuenta, 'threads/' + t.id + '/untrash', {});

// Dirección a la que se envió: la cuenta, su alias (nombre+algo@) o la cuenta que lo reenvió.
function destino(clave, H) {
  const cuenta = correo(clave);
  const dirs = x => x.match(/[^\s<>,;"']+@[^\s<>,;"']+/g) || [], sinAlias = a => norm(a.replace(/\+[^@]*(?=@)/, ''));
  const origen = dirs(H('x-forwarded-for'))[0];
  if (origen && norm(origen) !== norm(cuenta)) return origen + ' (reenviado a ' + cuenta + ')';
  return dirs(H('to') + ',' + H('cc')).find(a => sinAlias(a) === norm(cuenta)) || cuenta;
}

async function leeCuenta(c) {
  if (esMs(c)) return leeMs(c);
  const L = await api(c, 'labels'), m = {}, M = {};
  (L.labels || []).forEach(l => { const x = leeMemo(l.name); if (!x) m[l.name] = l.id; else if (!M[x[0]] || M[x[0]].t < x[1].t) M[x[0]] = { ...x[1], id: l.id } });
  memos[c] = M;
  for (const g of [...C, VISTO]) if (!m[g.n]) m[g.n] = (await api(c, 'labels', { name: g.n })).id;
  ids[c] = m;
  let lista = [], tok = '';
  do { const r = await api(c, 'threads?maxResults=100&q=' + encodeURIComponent('{in:inbox label:5-se-puede-borrar} newer_than:30d') + (tok ? '&pageToken=' + tok : '')); lista.push(...(r.threads || [])); tok = r.nextPageToken || '' } while (tok && lista.length < 300);
  const out = [], mal = await each(lista, async x => { out.push(await leeHilo(c, x.id)) });
  return { out, mal, mas: !!tok };
}
const CABECERAS = ['From', 'To', 'Cc', 'X-Forwarded-For', 'Subject', 'List-Unsubscribe', 'List-Unsubscribe-Post'].map(h => 'metadataHeaders=' + h).join('&');
async function leeHilo(c, id) {
    const h = await api(c, 'threads/' + id + '?format=metadata&' + CABECERAS), ms = h.messages.filter(y => !(y.labelIds || []).includes('SENT')), u = ms.at(-1) || h.messages.at(-1);
    const H = n => (u.payload?.headers || []).find(y => y.name.toLowerCase() === n)?.value || '';
    const f = H('from'), dir = (f.match(/<([^>]+)>/)?.[1] || f).trim();
    const labels = new Set(h.messages.flatMap(y => y.labelIds || [])), v = ids[c][VISTO.n];
    if (!(u.labelIds || []).includes(v)) labels.delete(v); // ha llegado algo nuevo a la conversación: vuelve a Principal
    return { id, cuenta: c, de: dir, nombre: f.replace(/<[^>]+>/, '').replace(/"/g, '').trim() || dir, para: destino(c, H), asunto: H('subject'), texto: plano(u.snippet), fecha: +u.internalDate,
      baja: H('list-unsubscribe'), unClic: /one-click/i.test(H('list-unsubscribe-post')), promo: (u.labelIds || []).includes('CATEGORY_PROMOTIONS'), labels };
}

// Lo último que se vio, para enseñarlo al abrir. Solo remitente, asunto y fecha; nunca el contenido.
function guardaUltimo() { pon('ultimo', { hora: Date.now(), ids, T: T.slice(0, 200).map(t => [t.id, t.cuenta, t.de, t.nombre, t.para, t.asunto.slice(0, 140), t.fecha, [...t.labels], t.web || '']) }) }
function recuerda() {
  const u = lee('ultimo', null); if (!u) return []; ids = u.ids || {};
  return u.T.filter(x => cuentas.includes(x[1])).map(([id, cuenta, de, nombre, para, asunto, fecha, labels, web]) => ({ id, cuenta, de, nombre, para, asunto, fecha, web, texto: '', baja: '', labels: new Set(labels) }));
}
async function load() {
  drawCuentas();
  const activas = cuentas.filter(viva);
  if (!activas.length && cuentas.length && T.length) { const h = new Date(lee('ultimo', {}).hora); $('nav').hidden = false; st('Visto por última vez ' + when(h) + ' a las ' + h.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) + '. Conecta para ver lo nuevo.'); draw(); return }
  if (!activas.length) { T = []; st(cuentas.length ? 'Toca una cuenta para conectarla.' : cid || mid ? 'Añade tu primera cuenta.' : ''); $('list').replaceChildren(); $('head').hidden = $('rej').hidden = $('nav').hidden = $('seg').hidden = true; $('titulo').textContent = 'Correo'; return }
  $('head').hidden = $('nav').hidden = false; $('reload').disabled = true; $('reload').classList.add('gira'); st('Leyendo ' + (activas.length === 1 ? 'tu correo' : activas.length + ' cuentas') + '…');
  const fallos = [], todo = []; let mal = 0;
  const antes = T;
  await Promise.all(activas.map(async c => { try { const r = await leeCuenta(c); todo.push(...r.out); mal += r.mal } catch (e) { fallos.push(e.message); todo.push(...antes.filter(t => t.cuenta === c)) } }));
  todo.push(...antes.filter(t => cuentas.includes(t.cuenta) && !activas.includes(t.cuenta))); // las que faltan por conectar, como estaban
  T = todo.sort((a, b) => b.fecha - a.fecha); juntaMemoria();
  // Clasifica lo que aún no tiene grupo
  mal += await each(T.filter(t => !group(t) && viva(t.cuenta)), async t => {
    const g = MAIN.find(c => c.k === (sabe[norm(t.de)] || clasificar(t))), l = [ids[t.cuenta][g.n]];
    if (esBoletin(t, g.k)) l.push(ids[t.cuenta][SUB.n]);
    await etiqueta(t, l); l.forEach(x => t.labels.add(x));
  });
  // Saca la basura de la bandeja de entrada de Gmail (no la borra: sigue en su etiqueta)
  mal += await each(T.filter(t => !esMs(t.cuenta) && viva(t.cuenta) && has(t, BASURA) && t.labels.has('INBOX')), async t => { await etiqueta(t, [], ['INBOX']); t.labels.delete('INBOX') });
  // Descarta los boletines de remitentes rechazados
  const fuera = T.filter(t => viva(t.cuenta) && descartable(t) && rej.some(r => norm(r.de) === norm(t.de)));
  const idos = new Set(); mal += await each(fuera, async t => { await tira(t); idos.add(t) });
  T = T.filter(t => !idos.has(t));
  st((fallos.length ? fallos.join(' ') + ' ' : '') + (T.length ? '' : 'No hay correos en los últimos 30 días.') + (idos.size ? idos.size + ' rechazados a la papelera. ' : '') + (mal ? mal + ' no se han podido procesar.' : ''));
  $('reload').disabled = false; $('reload').classList.remove('gira'); drawCuentas(); draw(); guardaUltimo(); subeMemoria();
}
const descartable = t => has(t, SUB) && !MAIN.slice(0, 3).some(c => has(t, c));

// ---------- Pantalla ----------
const vis = () => T.filter(t => !acc || t.cuenta === acc);
let ajustes = false;
const abreAjustes = () => { ajustes = true; $('cid').value = cid; $('mid').value = mid; drawCuentas(); $('setup').scrollIntoView() };
const PUNTOS = ['#3a6ff7', '#e0752d', '#1f9d6b', '#b04fd0', '#d13c5f', '#0e97a8', '#8a7a12'];
const punto = c => { const x = el('i', 'punto'); x.style.background = PUNTOS[Math.max(0, cuentas.indexOf(c)) % PUNTOS.length]; return x };
const conectar = c => esMs(c) ? conectaMs(correo(c)) : conecta(c);
function drawCuentas() {
  const listo = cid || mid;
  $('setup').hidden = !!listo && !ajustes; cabecera();
  const boton = (texto, clase, f) => { const x = el('button', clase, texto); x.onclick = f; return x };
  const mas = () => [boton('Añadir Gmail', 'suave', () => { $('hoja').close(); cid ? conecta() : abreAjustes() }), boton('Añadir Outlook', 'suave', () => { $('hoja').close(); mid ? conectaMs() : abreAjustes() })];
  // En la pantalla principal solo sale lo que hace falta hacer ahora
  $('cuentas').replaceChildren(...(!listo ? [] : cuentas.length ? porConectar() : mas()));
  function porConectar() {
    const m = cuentas.filter(c => !viva(c)), juntas = m.filter(c => !esMs(c) && !aMano.includes(c)), sueltas = juntas.length > 1 ? m.filter(c => !juntas.includes(c)) : m;
    return [...(juntas.length > 1 ? [boton('Conectar las ' + juntas.length + ' cuentas', 'lleno', () => conectaTodas(juntas))] : []), ...sueltas.map(c => boton('Conectar ' + correo(c), 'suave', () => conectar(c)))];
  }
  const fila = (texto, n, on, f, c) => { const x = el('button', 'fila'); x.append(...(c ? [punto(c)] : []), el('span', '', texto), el('b', '', n)); x.setAttribute('aria-pressed', on); x.onclick = f; return x };
  const filtra = c => () => { acc = c; $('hoja').close(); drawCuentas(); draw() };
  $('hcuentas').replaceChildren(...(cuentas.filter(viva).length > 1 ? [fila('Todas las cuentas', T.length, !acc, filtra(''))] : []),
    ...cuentas.map(c => viva(c) ? fila(correo(c), T.filter(t => t.cuenta === c).length, acc === c, filtra(c), c) : fila(correo(c), 'Conectar', false, () => { $('hoja').close(); conectar(c) }, c)));
  $('hmas').replaceChildren(...mas());
  $('quitar').replaceChildren(...cuentas.map(c => { const x = boton('Quitar ' + correo(c), 'suave', () => quita(x, c)); return x }), boton('Cambiar ID de cliente', 'suave', () => { $('hoja').close(); abreAjustes() }));
}
function quita(b, c) {
  if (!b.dataset.ok) { b.dataset.ok = 1; b.className = 'rojo'; b.textContent = 'Confirmar: quitar ' + correo(c); setTimeout(() => { if (b.isConnected) drawCuentas() }, 4000); return }
  if (llaves[c] && !esMs(c)) window.google?.accounts?.oauth2?.revoke(llaves[c].token, () => {});
  delete llaves[c]; guardaLlaves(); cuentas = cuentas.filter(x => x !== c); pon('cuentas', cuentas); if (acc === c) acc = ''; T = T.filter(t => t.cuenta !== c); guardaUltimo(); load();
}
const IC = {
  pri: 'M4 5h16v14H4zM4 14h5l1 2h4l1-2h5', cur: 'M2.5 9L12 5l9.5 4L12 13zM6.5 11v5c3 2.3 8 2.3 11 0v-5', tra: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16', pro: 'M4 4h8l8 8-8 8-8-8zM8.5 8.5v.01', bor: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', lupa: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.5 4.5', cierra: 'M6 6l12 12M18 6L6 18', visto: 'M5 12.5l4.5 4.5L19 7.5', elige: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.5l2.8 2.8L16 9.5', vuelve: 'M9 6L4 11l5 5M4 11h10a5 5 0 0 1 0 10h-2' };
const icono = k => { const v = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); v.setAttribute('viewBox', '0 0 24 24'); v.setAttribute('aria-hidden', 'true'); p.setAttribute('d', IC[k]); v.append(p); return v };
const boton = (texto, activo, f) => { const b = el('button', '', texto); b.setAttribute('aria-pressed', activo); b.onclick = f; return b };
// Grupo plegado: solo se ve el título y cuántos hay
function pliegue(titulo, filas) {
  if (!filas.length) return [];
  const li = el('li', 'pliegue'), b = el('button', '', titulo), on = !!abierto[titulo]; b.append(el('b', '', filas.length)); b.setAttribute('aria-expanded', on); b.onclick = () => { abierto[titulo] = !on; draw() }; li.append(b);
  return [li, ...(on ? agrupa(filas, true) : [])];
}
// Tres o más correos del mismo remitente se juntan en una línea con el más reciente
function agrupa(filas, deslizable) {
  const m = new Map(); filas.forEach(t => { const k = t.cuenta + ' ' + norm(t.de); m.has(k) ? m.get(k).push(t) : m.set(k, [t]) });
  return [...m].flatMap(([k, a]) => {
    if (a.length < 3) return a.map(t => [t]); return [[a[0], k, a]];
  }).sort((x, y) => y[0].fecha - x[0].fecha).flatMap(([t, k, a]) => {
    if (!a) return [row(t, deslizable)];
    const li = el('li', 'grupo' + (a.some(x => x.labels.has('UNREAD')) ? ' nuevo' : '')), b = el('button', 'm'), w = el('div', 'w'), p = el('div', 'para'), on = !!abierto[k], v = botonVisto(a);
    w.append(el('span', 'q', t.nombre + ' · ' + a.length + ' correos'), el('span', 'f', when(t.fecha))); p.append(punto(t.cuenta), el('span', '', t.para)); b.append(w, el('div', 's', t.asunto || '(sin asunto)'), p);
    b.setAttribute('aria-expanded', on); enPantalla.push(...a);
    if (sel) { casilla(li, b, a); b.removeAttribute('aria-expanded') }
    else { const seMueve = desliza(li, b, null, v.onclick, a); b.onclick = () => { if (seMueve()) return; abierto[k] = !on; draw() }; li.append(v, b) } return [li, ...(on ? a.map(x => { const f = row(x, true); f.classList.add('dentro-grupo'); return f }) : [])];
  });
}
// Código de inicio de sesión de la última hora, bien grande
function tarjeta(t) {
  const li = el('li', 'codigo'), n = codigo(t), d = el('button', 'cabeza'), min = Math.max(1, Math.round((Date.now() - t.fecha) / 6e4));
  d.append(el('span', '', t.nombre + ' · hace ' + min + ' min'), el('b', '', n || t.asunto)); d.onclick = () => abre(t); li.append(d);
  if (n) { const b = el('button', 'lleno', 'Copiar'); b.onclick = () => navigator.clipboard.writeText(n).then(() => toast('Código copiado'), () => toast('No se ha podido copiar.')); li.append(b) }
  return li;
}
function draw() { enPantalla = []; busca != null ? drawBusca() : drawTab(); drawSel() }
function drawTab() {
  $('nav').hidden = false;
  const V = vis(), promos = PROMOS.some(c => c.k === cat), e = $('empty');
  $('titulo').textContent = promos ? 'Promos' : TABS.find(x => x.k === cat).t; $('cual').hidden = !acc; $('cual').textContent = correo(acc) + '  ×';
  const actuales = t => t.fecha > Date.now() - 7 * 864e5, esCodigo = t => codigo(t) !== null, fresco = t => esCodigo(t) && t.fecha > Date.now() - 36e5;
  const visto = t => has(t, VISTO), P = V.filter(t => enTab(t, 'pri') && !visto(t));
  const importa = P.filter(t => !esAviso(t) && !esCodigo(t)), nuevos = importa.filter(actuales), hoy = new Date().setHours(0, 0, 0, 0);
  $('nav').replaceChildren(...TABS.map(x => {
    const on = x.k === cat || (x.k === 'pro' && promos), b = boton('', on, () => { cat = x.k === 'pro' ? 'bor' : x.k; draw(); scrollTo(0, 0) }), n = (x.k === 'pri' ? nuevos : V.filter(t => x.k !== 'pro' && enTab(t, x.k))).filter(t => t.labels.has('UNREAD')).length;
    b.append(icono(x.k), el('span', '', x.t)); if (n) b.append(el('b', '', n > 99 ? '99+' : n)); return b;
  }));
  $('seg').hidden = $('head').hidden = $('desc').hidden = !promos; e.hidden = true; $('rej').hidden = cat !== 'sub' || !rej.length;
  if (promos) {
    const c = PROMOS.find(x => x.k === cat), rows = V.filter(t => has(t, c));
    $('seg').replaceChildren(...PROMOS.map(x => boton((x === SUB ? 'Bajas' : x.t) + ' ' + (x === SUB ? senders().length : V.filter(t => has(t, x)).length), x.k === cat, () => { cat = x.k; draw() })));
    $('desc').textContent = c.d; e.hidden = cat !== 'bor' || !rows.length; e.textContent = rows.length === 1 ? 'Borrar 1 correo' : 'Borrar los ' + rows.length;
    if (cat === 'sub') drawSubs(); else $('list').replaceChildren(...(rows.length ? rows.map(row) : [el('li', 'nada', 'Nada por aquí')]));
  } else if (cat === 'pri') {
    $('list').replaceChildren(...V.filter(t => fresco(t) && !visto(t)).map(t => sel ? row(t) : tarjeta(t)), ...(nuevos.length ? agrupa(nuevos, true) : [el('li', 'nada', 'Todo al día')]), ...pliegue('Avisos y recibos', P.filter(t => esAviso(t) || (esCodigo(t) && !fresco(t)))), ...pliegue('Apartados hoy', V.filter(t => has(t, BASURA) && t.fecha >= hoy)), ...pliegue('Más de una semana', importa.filter(t => !actuales(t))), ...pliegue('Vistos', V.filter(t => enTab(t, 'pri') && visto(t))));
  } else { const rows = V.filter(t => enTab(t, cat)); $('list').replaceChildren(...(rows.length ? rows.map(row) : [el('li', 'nada', 'Nada por aquí')])) }
}
// Deslizar: a la izquierda borra, a la derecha marca como visto. Devuelve si el último toque fue un deslizamiento.
function desliza(li, a, izq, der, correos) {
  let x0 = null, dx = 0, y0 = 0, movido = false, largo, dedo = false;
  // Mantener pulsado empieza la selección
  a.oncontextmenu = e => { if (dedo) e.preventDefault() };
  a.onpointerdown = e => { clearTimeout(largo); dedo = e.pointerType !== 'mouse'; if (dedo) { largo = setTimeout(() => { if (x0 == null || movido) return; x0 = null; movido = true; recien = true; sel = new Map(correos.map(t => [claveDe(t), t])); draw() }, 450); x0 = e.clientX; y0 = e.clientY; dx = 0 } movido = false };
  a.onpointermove = e => { if (x0 == null) return; if (Math.hypot(e.clientX - x0, e.clientY - y0) > 10) clearTimeout(largo); dx = Math.max(izq ? -innerWidth : 0, Math.min(der ? innerWidth : 0, e.clientX - x0)); if (movido || (Math.abs(dx) > 10 && Math.abs(e.clientY - y0) < 40)) { movido = true; a.style.transform = 'translateX(' + dx + 'px)'; li.classList.toggle('fuera', dx < -110); li.classList.toggle('hecho', dx > 110) } };
  const fin = vale => () => { clearTimeout(largo); if (x0 == null) return; x0 = null; a.style.transform = ''; li.classList.remove('fuera', 'hecho'); if (vale && movido) { if (dx < -110) izq(); else if (dx > 110) der() } };
  a.onpointerup = fin(true); a.onpointercancel = fin(false); return () => movido;
}
function botonVisto(a) {
  const ya = a.every(t => has(t, VISTO)), v = el('button', 'v'); v.setAttribute('aria-label', ya ? 'Devolver a Principal' : 'Visto'); v.title = ya ? 'Devolver a Principal' : 'Visto'; v.append(icono(ya ? 'vuelve' : 'visto')); v.onclick = () => marcaVisto(a, !ya); return v;
}
async function marcaVisto(a, si) {
  const v = t => ids[t.cuenta]?.[VISTO.n]; if (a.some(t => !viva(t.cuenta) || !v(t))) { toast('Conecta la cuenta y espera a que cargue para marcarlo.'); return }
  const antes = new Map(a.map(t => [t, new Set(t.labels)]));
  // Pone en cada correo las etiquetas que tocan; se ve al momento y, si Gmail falla, se deja como estaba.
  const pon1 = async destino => {
    const era = new Map(a.map(t => [t, t.labels])); a.forEach(t => { t.labels = destino(t) }); draw();
    const mal = await each(a, async t => { const e = era.get(t), n = t.labels; try { await etiqueta(t, [...n].filter(x => !e.has(x)), [...e].filter(x => !n.has(x))) } catch (x) { t.labels = e; throw x } });
    if (mal) draw(); guardaUltimo(); return mal;
  };
  const mal = await pon1(t => { const n = new Set(t.labels); if (si) { n.add(v(t)); n.delete('UNREAD') } else n.delete(v(t)); return n });
  toast(mal ? mal + (mal === 1 ? ' no se ha podido cambiar.' : ' no se han podido cambiar.') : si ? (a.length === 1 ? 'Visto' : a.length + ' vistos') + '. No se ha borrado.' : 'De vuelta en Principal', async () => { if (await pon1(t => new Set(antes.get(t)))) toast('No se ha podido deshacer del todo.') });
}
function row(t, deslizable) {
  const li = el('li', t.labels.has('UNREAD') ? 'nuevo' : ''), a = el('a', 'm'), w = el('div', 'w'), p = el('div', 'para'), x = el('button', 'x');
  a.href = enGmail(t); a.draggable = false;
  w.append(el('span', 'q', t.nombre), el('span', 'f', when(t.fecha))); p.append(punto(t.cuenta), el('span', '', t.para));
  a.append(w, el('div', 's', t.asunto || '(sin asunto)'), p);
  if (!enPantalla.includes(t)) enPantalla.push(t);
  if (sel) { casilla(li, a, [t]); return li }
  x.setAttribute('aria-label', 'Borrar'); x.append(icono('bor')); x.onclick = () => trash([t], 'Correo en la papelera');
  const v = deslizable && botonVisto([t]), seMueve = desliza(li, a, x.onclick, v && v.onclick, [t]);
  a.onclick = e => { if (seMueve()) { e.preventDefault(); return } if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); abre(t) };
  li.append(x, ...(v ? [v] : []), a); return li;
}
const enGmail = t => esMs(t.cuenta) ? (/^https:\/\//.test(t.web || '') ? t.web : 'https://outlook.live.com/mail/') : 'https://mail.google.com/mail/?authuser=' + encodeURIComponent(t.cuenta) + '#all/' + t.id;

// ---------- Lector ----------
let leyendo = null;
function texto64(d, tipo) {
  const b = Uint8Array.from(atob(d.replace(/-/g, '+').replace(/_/g, '/')), x => x.charCodeAt(0));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b) } catch {}
  try { return new TextDecoder((tipo.match(/charset="?([\w-]+)/i) || [])[1] || 'windows-1252').decode(b) } catch { return new TextDecoder().decode(b) }
}
function partes(p, r = { html: '', plano: '', adj: [] }) {
  if (p.filename) r.adj.push(p.filename);
  else if (p.body?.data && /^text\/(html|plain)$/.test(p.mimeType)) { const k = p.mimeType === 'text/html' ? 'html' : 'plano'; r[k] = r[k] || texto64(p.body.data, (p.headers || []).find(h => h.name.toLowerCase() === 'content-type')?.value || '') }
  (p.parts || []).forEach(x => partes(x, r)); return r;
}
// Marco nuevo cada vez: así no se cuela en el historial y el botón Atrás cierra el correo.
function cuerpo(html) { const v = $('lcuerpo'), n = v.cloneNode(); n.srcdoc = html; v.replaceWith(n) }
async function abre(t) {
  leyendo = { t, ms: [], i: 0, img: false }; const L = leyendo;
  $('la').textContent = t.asunto || '(sin asunto)'; $('lde').textContent = 'De: ' + t.nombre + (t.nombre === t.de ? '' : ' <' + t.de + '>'); $('lpara').textContent = 'Para: ' + t.para; $('lf').textContent = 'Cargando…';
  $('lgmail').href = enGmail(t); $('lgmail').textContent = 'Abrir en ' + (esMs(t.cuenta) ? 'Outlook' : 'Gmail'); $('ladj').textContent = ''; $('lant').hidden = $('lsig').hidden = $('limg').hidden = true; cuerpo('');
  $('lmover').replaceChildren(...MAIN.map(c => { const o = el('option', '', c.t); o.value = c.k; o.selected = has(t, c); return o }));
  if (!$('lector').open) { $('lector').showModal(); history.pushState({ lector: 1 }, '') }
  try {
    if (esMs(t.cuenta)) {
      const m = await graph(t.cuenta, 'messages/' + encodeURIComponent(t.id) + '?$select=body,hasAttachments'), adj = m.hasAttachments ? (await graph(t.cuenta, 'messages/' + encodeURIComponent(t.id) + '/attachments?$select=name,isInline')).value.filter(a => !a.isInline).map(a => a.name) : [];
      if (leyendo !== L) return; const web = m.body?.contentType === 'html';
      L.ms = [{ fecha: t.fecha, p: { html: web ? m.body.content : '', plano: web ? '' : m.body?.content || '', adj } }];
    } else {
      const h = await api(t.cuenta, 'threads/' + t.id + '?format=full'); if (leyendo !== L) return;
      L.ms = h.messages.filter(m => !(m.labelIds || []).includes('DRAFT')).map(m => { const H = n => (m.payload.headers || []).find(y => y.name.toLowerCase() === n)?.value || ''; return { fecha: +m.internalDate, de: H('from'), para: (m.labelIds || []).includes('SENT') ? H('to') : destino(t.cuenta, H), p: partes(m.payload) } });
    }
    L.i = L.ms.length - 1; pinta();
    if (t.labels.has('UNREAD')) { await etiqueta(t, [], ['UNREAD']); t.labels.delete('UNREAD'); draw() }
  } catch (e) { if (leyendo === L) $('lf').textContent = e.message }
}
function pinta() {
  const { ms, i, img, t } = leyendo, m = ms[i]; if (!m) { $('lf').textContent = 'Este correo no tiene contenido.'; return }
  const p = m.p, donde = esMs(t.cuenta) ? 'Outlook' : 'Gmail';
  if (m.de) $('lde').textContent = 'De: ' + m.de; $('lpara').textContent = 'Para: ' + (m.para || t.para);
  $('lf').textContent = new Date(m.fecha).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }) + (ms.length > 1 ? ' · mensaje ' + (i + 1) + ' de ' + ms.length : '');
  $('ladj').textContent = p.adj.length ? 'Adjuntos (ábrelos en ' + donde + '): ' + p.adj.join(', ') : '';
  $('lant').hidden = i === 0; $('lsig').hidden = i >= ms.length - 1; $('limg').hidden = img || !/<img|url\(/i.test(p.html);
  const esc = x => x.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  // El correo se muestra aislado: sin scripts ni formularios, y sin imágenes remotas hasta que las pidas.
  cuerpo('<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:' + (img ? ' https:' : '') + '"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width"><base target="_blank"><style>body{margin:12px;font:16px/1.5 Arial,sans-serif;color:#000;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>' + (p.html || '<div style="white-space:pre-wrap">' + esc(p.plano || 'Este correo no tiene texto.') + '</div>'));
}
$('lant').onclick = () => { leyendo.i--; leyendo.img = false; pinta() };
$('lsig').onclick = () => { leyendo.i++; leyendo.img = false; pinta() };
$('limg').onclick = () => { leyendo.img = true; pinta() };
$('lmover').onchange = () => { const t = leyendo.t, c = MAIN.find(c => c.k === $('lmover').value); $('lector').close(); move(t, c) };
$('lcerrar').onclick = () => $('lector').close();
$('lborrar').onclick = () => { const t = leyendo.t; $('lector').close(); trash([t], 'Correo en la papelera') };
$('lector').onclose = () => { leyendo = null; cuerpo(''); if (history.state?.lector) history.back() };
addEventListener('popstate', () => { if ($('lector').open) $('lector').close() });

async function move(t, c) {
  const m = ids[t.cuenta], old = MAIN.filter(x => x !== c && has(t, x)).map(x => m[x.n]);
  if (MAIN.indexOf(c) < 3 && has(t, SUB)) old.push(m[SUB.n]);
  const mas = [m[c.n]]; if (!esMs(t.cuenta)) c === BASURA ? old.push('INBOX') : mas.push('INBOX');
  try {
    await etiqueta(t, mas, old); mas.forEach(i => t.labels.add(i)); old.forEach(i => t.labels.delete(i));
    anota(t.de, { g: c.k }); draw(); toast('Movido a ' + c.t + '. Lo próximo de ' + t.nombre + ' irá ahí.');
  } catch (e) { draw(); toast(e.message) }
}
async function trash(a, msg) {
  const done = [], eran = new Set(T), hallados = new Set(R); T = T.filter(t => !a.includes(t)); R = R.filter(t => !a.includes(t)); draw();
  const bad = await each(a, async t => { await tira(t); done.push(t) });
  const vuelve = x => { T = T.concat(x.filter(t => eran.has(t))).sort((p, q) => q.fecha - p.fecha); R = R.concat(x.filter(t => hallados.has(t))); draw() };
  if (bad) vuelve(a.filter(t => !done.includes(t)));
  const undo = async () => { const ok = [], b = await each(done, async t => { await recupera(t); ok.push(t) }); vuelve(ok); if (b) toast(b + ' siguen en la papelera.') };
  toast(bad ? done.length + ' en la papelera; ' + bad + ' han fallado' : msg, done.length ? undo : null); return undo;
}
$('empty').onclick = () => { const r = vis().filter(t => has(t, C[4])); trash(r, r.length === 1 ? '1 correo en la papelera' : r.length + ' correos en la papelera') };
function senders() { const m = new Map(); vis().filter(descartable).forEach(t => { const k = norm(t.de); if (rej.some(r => norm(r.de) === k)) return; m.has(k) ? m.get(k).push(t) : m.set(k, [t]) }); return [...m].sort((a, b) => b[1].length - a[1].length) }
const enlace = t => (t.baja.match(/<(https:\/\/[^>]+)>/i) || [])[1] || '';
// Si el correo no trae la marca de boletín, busca el enlace de baja dentro del texto.
async function enlaceDentro(t) {
  const html = esMs(t.cuenta) ? (await graph(t.cuenta, 'messages/' + encodeURIComponent(t.id) + '?$select=body')).body?.content : partes((await api(t.cuenta, 'threads/' + t.id + '?format=full')).messages.at(-1).payload).html;
  const A = [...new DOMParser().parseFromString(html || '', 'text/html').querySelectorAll('a[href^="https://" i]')], un = /unsubscribe|opt.?out|dar(se|me|te) de baja|(cancelar|anular) (la |tu )?suscripci|desuscrib/i;
  return (A.find(a => un.test(a.textContent.replace(/\s+/g, ' '))) || A.find(a => /unsub|opt-?out/i.test(a.getAttribute('href'))))?.getAttribute('href') || '';
}
function drawSubs() {
  const S = senders();
  $('list').replaceChildren(...(S.length ? S.map(([k, a]) => {
    const t = a[0], li = el('li', 'sub'), d = el('div'), b = el('button', 'rojo', 'Rechazar');
    d.append(el('div', 's', t.nombre), el('div', 'p', (a.length === 1 ? '1 correo' : a.length + ' correos') + ' en 30 días'));
    b.onclick = () => { b.disabled = true; reject(a) }; li.append(d, b); return li;
  }) : [el('li', 'nada', 'No quedan suscripciones por revisar')]));
  $('rejl').replaceChildren(...rej.map(r => { const li = el('li', 'sub'), d = el('div'), box = el('div', 'links'), b = el('button', 'suave', 'Readmitir'); d.append(el('div', 's', r.nombre), el('div', 'p', r.de)); box.style.flex = 'none';
    if (/^https:\/\//.test(r.web || '')) { const w = el('a', 'btn suave', 'Página de baja'); w.href = r.web; w.target = '_blank'; w.rel = 'noopener noreferrer'; box.append(w) }
    b.onclick = () => { readmite(r.de); draw() }; box.append(b); li.append(d, box); return li }));
}
const readmite = de => anota(de, { r: 0 });
async function reject(a) {
  // Una misma lista puede llegar a varias cuentas: se pide la baja en cada una.
  const t = a[0], porCuenta = [...new Map(a.map(x => [x.cuenta, x])).values()];
  let pedidas = 0, visitadas = 0;
  for (const x of porCuenta) if (!enlace(x)) try { const u = await enlaceDentro(x); if (u) x.baja = '<' + u + '>' } catch (e) { console.warn(e) }
  rej.push({ de: t.de, nombre: t.nombre, web: t.unClic ? '' : enlace(t) }); anota(t.de, { r: 1 });
  for (const x of porCuenta) {
    const u = enlace(x); if (!u) continue; const comun = { mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) };
    try { if (x.unClic) { await fetch(u, { ...comun, method: 'POST', body: new URLSearchParams({ 'List-Unsubscribe': 'One-Click' }) }); pedidas++ } else { await fetch(u, comun); visitadas++ } } catch (e) { console.warn(e) }
  }
  const undo = await trash(a, '');
  toast(t.nombre + ': ' + (pedidas ? 'baja solicitada. ' : visitadas ? 'página de baja visitada; puede pedir confirmación. ' : 'no tiene baja automática. ') + 'Sus próximos boletines irán a la papelera.', async () => { readmite(t.de); await undo() });
}

// ---------- Seleccionar varios ----------
const claveDe = t => t.cuenta + ' ' + t.id;
function cabecera() {
  const s = !!sel, b = busca != null; document.body.classList.toggle('eligiendo', s);
  $('reload').hidden = s || b || !cuentas.some(viva); $('perfil').hidden = s || b || !(cid || mid); $('lupa').hidden = s || !cuentas.length;
  $('elige').hidden = !s && (!enPantalla.length || (!b && cat === 'sub')); $('todo').hidden = !s; $('q').hidden = s || !b; $('titulo').hidden = b && !s;
  $('elige').replaceChildren(icono(s ? 'cierra' : 'elige')); $('elige').setAttribute('aria-label', s ? 'Cancelar selección' : 'Seleccionar');
}
function casilla(li, a, correos) {
  const on = correos.every(t => sel.has(claveDe(t))), m = el('span', 'marca'); m.append(icono('visto')); li.classList.toggle('elegido', on);
  a.setAttribute('role', 'checkbox'); a.setAttribute('aria-checked', on); li.append(m, a);
  a.onclick = e => { e.preventDefault(); if (recien) { recien = false; return } correos.forEach(t => on ? sel.delete(claveDe(t)) : sel.set(claveDe(t), t)); draw() };
}
const todos = () => enPantalla.length > 0 && enPantalla.every(t => sel.has(claveDe(t)));
function drawSel() {
  cabecera(); $('borrasel').hidden = !sel; if (!sel) return;
  const hay = new Set([...T, ...R].map(claveDe)); [...sel.keys()].forEach(k => hay.has(k) || sel.delete(k));
  const n = sel.size; $('nav').hidden = $('seg').hidden = $('head').hidden = $('rej').hidden = $('cual').hidden = true;
  $('titulo').textContent = n ? n + (n === 1 ? ' seleccionado' : ' seleccionados') : 'Selecciona'; $('todo').textContent = todos() ? 'Ninguno' : 'Todos';
  $('bsel').disabled = !n; $('bsel').textContent = n ? 'Borrar ' + n : 'Borrar';
}
addEventListener('pointerdown', () => { recien = false }, true);
$('elige').onclick = () => { sel = sel ? null : new Map(); draw() };
$('todo').onclick = () => { const quitar = todos(); enPantalla.forEach(t => quitar ? sel.delete(claveDe(t)) : sel.set(claveDe(t), t)); draw() };
$('bsel').onclick = () => {
  const a = [...new Map([...R, ...T].filter(t => sel.has(claveDe(t))).map(t => [claveDe(t), t])).values()], sin = [...new Set(a.filter(t => !viva(t.cuenta)).map(t => correo(t.cuenta)))];
  if (sin.length) { toast('Conecta antes ' + sin.join(', ') + ' para borrar sus correos.'); return }
  sel = null; trash(a, a.length === 1 ? '1 correo en la papelera' : a.length + ' correos en la papelera');
};
addEventListener('keydown', e => { if (e.key === 'Escape' && sel && !$('lector').open && !$('hoja').open) { sel = null; draw() } });

// ---------- Buscador ----------
// Primero enseña lo que ya está cargado y luego pregunta a cada cuenta por todo su correo. No guarda nada.
let espera, turno = 0;
const llano = x => String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function abreBusca(si) {
  busca = si ? '' : null; R = []; turno++; clearTimeout(espera); $('q').value = ''; $('q').hidden = !si;
  $('lupa').replaceChildren(icono(si ? 'cierra' : 'lupa')); $('lupa').setAttribute('aria-label', si ? 'Cerrar búsqueda' : 'Buscar'); st('');
  drawCuentas(); if (si) $('q').focus(); if (si || cuentas.some(viva)) draw(); else load(); if (!si) scrollTo(0, 0);
}
function drawBusca() {
  $('seg').hidden = $('head').hidden = $('rej').hidden = $('nav').hidden = true; $('cual').hidden = !acc; $('cual').textContent = correo(acc) + '  ×';
  const p = llano(busca).split(/\s+/).filter(Boolean), clave = t => t.cuenta + ' ' + t.id, m = new Map();
  if (p.length) { R.forEach(t => m.set(clave(t), t)); T.forEach(t => { if (m.has(clave(t)) || p.every(x => llano([t.nombre, t.de, t.asunto, t.para, t.texto].join(' ')).includes(x))) m.set(clave(t), t) }) }
  const rows = [...m.values()].filter(t => !acc || t.cuenta === acc).sort((a, b) => b.fecha - a.fecha);
  $('list').replaceChildren(...(rows.length ? rows.map(t => row(t)) : [el('li', 'nada', p.length ? 'Sin resultados' : 'Escribe un remitente, un asunto o una palabra')]));
}
async function buscaFuera() {
  const yo = ++turno, texto = busca.trim(); if (texto.length < 2) { R = []; st(''); draw(); return }
  const faltan = cuentas.filter(c => !viva(c)).length, hallado = [], donde = cuentas.filter(viva); let mal = 0;
  if (donde.length) st('Buscando…');
  await Promise.all(donde.map(async c => { try {
    if (esMs(c)) hallado.push(...((await graph(c, 'messages?' + new URLSearchParams({ $search: '"' + texto.replace(/["\\]/g, ' ') + '"', $top: '25', $select: CAMPOS }))).value || []).map(m => correoMs(c, m)));
    else { if (!ids[c]) return; const r = await api(c, 'threads?maxResults=25&q=' + encodeURIComponent(texto)); mal += await each(r.threads || [], async x => { hallado.push(T.find(t => t.cuenta === c && t.id === x.id) || await leeHilo(c, x.id)) }) }
  } catch (e) { mal++; console.warn(e) } }));
  if (yo !== turno || busca == null) return;
  R = hallado; st((faltan ? (faltan === 1 ? 'Falta 1 cuenta' : 'Faltan ' + faltan + ' cuentas') + ' por conectar: de ' + (faltan === 1 ? 'esa' : 'esas') + ' solo sale lo último que se vio. ' : '') + (mal ? 'Algo no se ha podido leer. ' : '')); draw();
}
$('lupa').append(icono('lupa')); $('lupa').onclick = () => abreBusca(busca == null);
$('q').oninput = () => { busca = $('q').value; R = []; turno++; clearTimeout(espera); draw(); espera = setTimeout(buscaFuera, 500) };
$('q').onkeydown = e => { if (e.key === 'Enter') { clearTimeout(espera); buscaFuera(); $('q').blur() } if (e.key === 'Escape') abreBusca(false) };

// ---------- Arranque ----------
$('origen').textContent = location.origin; $('vuelta').textContent = vuelta;
$('setup').onsubmit = e => {
  e.preventDefault(); const g = $('cid').value.trim(), m = $('mid').value.trim();
  $('cerr').textContent = g && !/^[\w-]+\.apps\.googleusercontent\.com$/.test(g) ? 'El de Google debe terminar en .apps.googleusercontent.com' : m && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(m) ? 'El de Microsoft tiene esta forma: 00000000-0000-0000-0000-000000000000' : !g && !m ? 'Pega al menos uno.' : '';
  if ($('cerr').textContent) return; cid = g; mid = m; pon('cid', g); pon('mid', m); ajustes = false; load();
};
$('reload').onclick = load; $('perfil').onclick = () => $('hoja').showModal(); $('cual').onclick = () => { acc = ''; drawCuentas(); draw() };
$('hoja').onclick = e => { if (e.target === $('hoja')) $('hoja').close() };
let inst; addEventListener('beforeinstallprompt', e => { e.preventDefault(); inst = e; $('instalar').hidden = false });
$('instalar').onclick = () => { inst?.prompt(); $('instalar').hidden = true };
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn);
T = recuerda(); if (T.length) draw();
vuelveGoogle().then(sigue => sigue || vuelveMs().then(() => load())).then(() => {}, e => load().then(() => toast(e.message)));
