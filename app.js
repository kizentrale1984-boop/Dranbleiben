'use strict';
/* Dranbleiben – Verzicht und Sport festhalten.
   Alle Daten bleiben auf dem Gerät (IndexedDB). Es wird nichts ins Internet gesendet. */
const VERSION = '1.1';
const FORMAT = 1;                    // Datenformat, für spätere Erweiterungen
const DRAFT = 'dranbleiben-entwurf'; // angefangenes Training

/* ---------- Kleine Helfer ---------- */
const $app = document.getElementById('app');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const dayNo = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const diff = (a, b) => dayNo(b) - dayNo(a);
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const isDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && iso(parse(s)) === s;
const MON = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
const dShort = s => { const d = parse(s); return `${d.getDate()}. ${MON[d.getMonth()]}` + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''); };
const dRel = s => { const n = diff(s, today()); return n === 0 ? 'heute' : n === 1 ? 'gestern' : dShort(s); };
const nf = (n, k = 0) => n.toLocaleString('de-DE', { maximumFractionDigits: k });
const tage = n => `${nf(n)} ${n === 1 ? 'Tag' : 'Tage'}`;
const sum = a => a.reduce((x, y) => x + y, 0);
const max = a => a.length ? Math.max(...a) : 0;
const dur = s => s % 60 ? `${Math.floor(s / 60)}:${pad(s % 60)} min` : `${s / 60} min`;
const durLong = s => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min` : dur(s);
const dec = t => { const s = String(t).trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN; };

/* Baut HTML-Elemente. Text wird immer als Text eingefügt, nie als Code. */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') Object.assign(el.style, v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = true;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(9)) if (c != null && c !== false) el.append(c);
  return el;
}
const PATHS = {
  stop: 'M12 3.500a8.500 8.500 0 1 0 0 17a8.500 8.500 0 1 0 0-17M6 6l12 12',
  bell: 'M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12',
  home: 'M4 11l8-7 8 7v9H4z', back: 'M15 5l-7 7 7 7', plus: 'M12 5v14M5 12h14', check: 'M5 12.500l4.500 4.500L19 7.500',
  edit: 'M4 20l1-4L16 5l3 3L8 19z', x: 'M7 7l10 10M17 7L7 17',
  safe: 'M12 3l8 3v6c0 4.500-3.500 7.500-8 9c-4.500-1.500-8-4.500-8-9V6zM8.500 12l2.500 2.500l4.500-4.500'
};
function icon(name, size = 24) {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  p.setAttribute('d', PATHS[name]); s.append(p); return s;
}
let toastT;
function toast(t) { const e = document.getElementById('toast'); e.textContent = t; clearTimeout(toastT); toastT = setTimeout(() => e.textContent = '', 3500); }
function ask(title, text, yes, danger) {
  return new Promise(res => {
    const done = v => { d.close(); d.remove(); res(v); };
    const d = h('dialog', { 'aria-label': title }, h('div', null, h('h2', null, title), h('p', null, text),
      h('button', { type: 'button', class: 'btn' + (danger ? ' danger' : ''), onclick: () => done(true) }, yes),
      h('button', { type: 'button', class: 'btn', onclick: () => done(false) }, 'Abbrechen')));
    d.addEventListener('cancel', e => { e.preventDefault(); done(false); });
    document.body.append(d); d.showModal();
  });
}

function choose(title, text, opts) {
  return new Promise(res => {
    const done = v => { d.close(); d.remove(); res(v); };
    const d = h('dialog', { 'aria-label': title }, h('div', null, h('h2', null, title), h('p', null, text),
      opts.map(([v, l, c]) => h('button', { type: 'button', class: 'btn ' + c, onclick: () => done(v) }, l)),
      h('button', { type: 'button', class: 'btn', onclick: () => done(null) }, 'Abbrechen')));
    d.addEventListener('cancel', e => { e.preventDefault(); done(null); });
    document.body.append(d); d.showModal();
  });
}
/* ---------- Speicher ---------- */
let S = { format: FORMAT, items: [] };
let M = { changed: 0, saved: 0, auto: null }; // Stand der Sicherung
let autoState = 'aus';                         // aus | an | erlaubnis | fehler
let dbp;
function db() {
  return dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('dranbleiben', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function kvGet(k) { const d = await db(); return new Promise((res, rej) => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function kvSet(o) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('kv', 'readwrite', { durability: 'strict' });
    for (const [k, v] of Object.entries(o)) t.objectStore('kv').put(v, k);
    t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error);
  });
}
async function save() {
  M.changed = Date.now();
  try { await kvSet({ state: S, meta: M }); }
  catch (e) { toast('Speichern fehlgeschlagen! Bitte Speicherplatz prüfen.'); throw e; }
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  autoBackup();
}
const backupText = () => JSON.stringify({ app: 'dranbleiben', format: FORMAT, exportiert: new Date().toISOString(), items: S.items }, null, 1);

/* Automatische Sicherung in eine selbst gewählte Datei (wenn der Browser das kann). */
let autoQ = Promise.resolve();
function autoBackup(askUser) {
  const run = async () => {
    if (!M.auto) { autoState = 'aus'; return false; }
    try {
      let p = await M.auto.queryPermission({ mode: 'readwrite' });
      if (p !== 'granted' && askUser) p = await M.auto.requestPermission({ mode: 'readwrite' });
      if (p !== 'granted') { autoState = 'erlaubnis'; return false; }
      const stand = M.changed, w = await M.auto.createWritable();
      await w.write(backupText()); await w.close();
      M.saved = stand; autoState = 'an'; await kvSet({ meta: M }); return true;
    } catch (e) { autoState = 'fehler'; return false; }
  };
  return autoQ = autoQ.then(run, run);
}
/* Prüft eine Sicherungsdatei streng, bevor sie übernommen wird. */
function checkBackup(text) {
  const o = JSON.parse(text);
  if (o.app !== 'dranbleiben' || !Array.isArray(o.items)) throw new Error('Das ist keine Sicherung dieser App.');
  if (o.format > FORMAT) throw new Error('Die Sicherung stammt aus einer neueren App-Version. Bitte zuerst die App aktualisieren.');
  const str = v => typeof v === 'string' ? v.slice(0, 500) : '';
  const num = v => typeof v === 'number' && isFinite(v) && v >= 0 ? v : 0;
  return o.items.map(i => {
    const b = { id: str(i.id) || uid(), type: i.type, name: str(i.name) || 'Ohne Namen' };
    if (i.type === 'verzicht') {
      b.tries = (i.tries || []).filter(t => isDate(t.start) && (t.end == null || (isDate(t.end) && t.end >= t.start)))
        .map(t => ({ id: str(t.id) || uid(), start: t.start, end: t.end ?? null, reason: str(t.reason) }));
      sortTries(b);
    } else if (i.type === 'sport') {
      b.m = Object.fromEntries(Object.keys(MEASURE).map(k => [k, !!i.m?.[k]]));
      b.log = (i.log || []).filter(l => isDate(l.date)).map(l => ({ id: str(l.id) || uid(), date: l.date, at: num(l.at), sets: (Array.isArray(l.sets) ? l.sets : []).map(num), sec: num(l.sec), km: num(l.km), kg: num(l.kg), note: str(l.note) }));
      sortLog(b);
    } else throw new Error('Die Datei enthält unbekannte Einträge.');
    return b;
  });
}

/* ---------- Auswertung ---------- */
const MEASURE = {
  count: { name: 'Anzahl', ex: 'z. B. 45 Stück', title: 'Wie viele', get: l => sum(l.sets), show: v => nf(v), full: v => `${nf(v)} Stück`, agg: sum },
  time: { name: 'Dauer', ex: 'z. B. 7 Minuten', title: 'Wie lange, in Minuten', get: l => l.sec, show: v => nf(v / 60, v < 600 ? 1 : 0), full: durLong, agg: sum },
  dist: { name: 'Strecke', ex: 'z. B. 5,2 km', title: 'Strecke, in km', get: l => l.km, show: v => nf(v, 1), full: v => `${nf(v, 2)} km`, agg: sum },
  weight: { name: 'Gewicht', ex: 'z. B. 20 kg', title: 'Gewicht, in kg', get: l => l.kg, show: v => nf(v, 1), full: v => `${nf(v, 1)} kg`, agg: max }
};
const measures = i => Object.keys(MEASURE).filter(k => i.m[k]);
const sortTries = i => i.tries.sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : (a.end || '9') < (b.end || '9') ? -1 : 1);
const sortLog = i => i.log.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.at - b.at);
const len = t => Math.max(0, diff(t.start, t.end || today()));
const running = i => i.tries.find(t => !t.end);
function vInfo(i) {
  const now = running(i), old = i.tries.filter(t => t.end).map(len), all = i.tries.map(len), n = now ? len(now) : 0, best = max(old);
  let line;
  if (!now) line = 'Gerade Pause. Starte neu, wenn du so weit bist.';
  else if (!old.length) line = n ? 'Dein erster Versuch läuft' : 'Tag 0. Los geht’s!';
  else if (n > best) line = `Neuer Rekord! Vorher: ${tage(best)}`;
  else if (n === best) line = best ? 'Rekord eingestellt. Morgen ist es ein neuer.' : 'Tag 0. Los geht’s!';
  else line = `Noch ${tage(best - n)} bis zu deinem Rekord`;
  return { now, n, best: max(all), line, total: sum(all), avg: old.length ? sum(old) / old.length : null };
}
const logText = (i, l) => measures(i).filter(k => MEASURE[k].get(l)).map(k => MEASURE[k].full(MEASURE[k].get(l))).join(', ') || 'Erledigt';
const RISK = /kratom|alkohol|bier|wein|schnaps|vodka|wodka|whisk|benzo|diazepam|valium|tavor|lorazepam|beruhigung|schlaftablet|schlafmittel|opio|opiat|heroin|tramadol|tilidin|oxycod|fentanyl|morphi|ghb|gbl|lyrica|pregabalin|schmerzmittel|schmerztablet/i;
const riskNote = () => h('div', { class: 'note' }, h('p', null, h('b', null, 'Wichtig: '), 'Bei starker Abhängigkeit von Alkohol, Beruhigungs-, Schlaf- oder Schmerzmitteln oder Kratom kann plötzliches Aufhören sehr belastend bis lebensgefährlich sein. Sprich vorher mit einem Arzt. Bei Krampfanfall, Verwirrtheit oder starkem Zittern: 112.'));

/* ---------- Bausteine ---------- */
let internal = 0;
const go = p => { internal++; location.hash = p; };
function back(p) { if (internal > 0) { internal--; history.back(); } else location.replace('#' + p); }
const link = (p, props, ...k) => h('a', { ...props, href: '#' + p, onclick: () => { internal++; } }, k);
const bar = (t, sub, up, extra) => h('header', { class: 'top' },
  h('button', { type: 'button', class: 'icon plain', 'aria-label': 'Zurück', onclick: () => back(up) }, icon('back')),
  h('div', { class: 'grow' }, h('h1', null, t), sub && h('p', { class: 'mut' }, sub)), extra);
const btn = (t, cls, fn) => h('button', { type: 'button', class: 'btn ' + cls, onclick: fn }, t);
const stat = (v, l) => h('div', null, h('b', null, v), h('span', { class: 'mut' }, l));
const iconLink = (p, name, label) => link(p, { class: 'icon', 'aria-label': label, style: { color: 'inherit' } }, icon(name));
function field(label, input, hint) { const id = 'f' + uid(); input.id = id; return h('div', { class: 'field' }, h('label', { for: id }, label), input, hint && h('p', { class: 'mut' }, hint)); }
const dateIn = (v, on) => h('input', { type: 'date', value: v, max: today(), onchange: e => on(e.target.value) });
function nav(a) {
  const n = (p, t, i) => link(p, { 'aria-current': a === p ? 'page' : null }, icon(i), h('span', null, t));
  return h('nav', { 'aria-label': 'Hauptmenü' }, h('div', null, n('/', 'Heute', 'home'), n('/verzicht', 'Verzicht', 'stop'), n('/sport', 'Sport', 'bell')));
}
function mini(vals, cls, label) {
  const m = max(vals) || 1;
  return h('div', { class: 'mini ' + cls, role: 'img', 'aria-label': label }, vals.map((v, k) => h('i', { class: k === vals.length - 1 ? 'now' : null, style: { height: v / m * 100 + '%' } })));
}
function hero(i) {
  const f = vInfo(i), v = i.tries.slice(-6).map(len);
  return h('section', { class: 'hero' }, link('/i/' + i.id, null, h('div', { class: 'row nm' }, icon('stop'), h('span', { class: 'grow' }, i.name)),
    h('div', { class: 'low' }, h('div', { class: 'row', style: { alignItems: 'baseline', gap: '8px' } }, h('span', { class: 'n' }, f.now ? nf(f.n) : '–'), h('b', null, f.now ? (f.n === 1 ? 'Tag' : 'Tage') : 'Pause')),
      v.length > 1 && mini(v, '', 'Letzte Versuche in Tagen: ' + v.join(', '))),
    h('div', null, f.line)));
}
function vRow(i) {
  const f = vInfo(i);
  return h('div', { class: 'item' }, link('/i/' + i.id, null, h('span', { class: 'c-t' }, icon('stop', 28)), h('div', { class: 'grow' }, h('div', { class: 'nm' }, i.name), h('div', { class: 'mut' }, f.now ? `Rekord ${tage(f.best)}` : 'Gerade Pause')),
    f.now && h('div', { class: 'num' }, nf(f.n), ' ', h('small', null, f.n === 1 ? 'Tag' : 'Tage'))));
}
function sRow(i, chart) {
  const l = i.log.at(-1), done = l && l.date === today(), k = measures(i)[0], d = i.log.filter(x => x.date === today());
  const r = dRel(l?.date || today());
  const text = !l ? 'Noch kein Training' : done ? (d.length > 1 ? `Heute ${d.length} Mal trainiert` : logText(i, l)) : `${r[0].toUpperCase() + r.slice(1)}: ${logText(i, l)}`;
  const v = k ? i.log.slice(-6).map(MEASURE[k].get) : [];
  return h('div', { class: 'item' }, link('/i/' + i.id, null, h('span', { class: 'c-o' }, icon('bell', 28)), h('div', { class: 'grow' }, h('div', { class: 'nm' }, i.name), h('div', { class: 'mut' }, text))),
    chart ? v.length > 1 && mini(v, 'o', `${MEASURE[k].name}, letzte Einheiten: ` + v.map(MEASURE[k].show).join(', '))
      : done ? h('span', { class: 'done', role: 'img', 'aria-label': 'Heute erledigt' }, icon('check', 22)) : link(`/i/${i.id}/neu`, { class: 'btn small orsoft', style: { textDecoration: 'none', display: 'grid', placeItems: 'center' }, 'aria-label': i.name + ' eintragen' }, 'Eintragen'));
}
const V = () => S.items.filter(i => i.type === 'verzicht'), P = () => S.items.filter(i => i.type === 'sport');
const empty = t => h('p', { class: 'empty' }, t);
function backupNote() {
  if (!S.items.length) return null;
  if (M.auto && autoState !== 'an') return h('div', { class: 'note' }, h('p', null, autoState === 'fehler' ? 'Die automatische Sicherung hat nicht geklappt.' : 'Die automatische Sicherung braucht kurz deine Erlaubnis.'),
    btn('Jetzt sichern', 'small', async () => { const ok = await autoBackup(true); toast(ok ? 'Gesichert' : 'Hat nicht geklappt. Bitte unter „Sicherung“ neu einrichten.'); render(); }));
  if (!M.auto && M.changed > M.saved && Date.now() - M.saved > 7 * 864e5) return h('div', { class: 'note' }, h('p', null, M.saved ? 'Deine letzte Sicherung ist über eine Woche alt.' : 'Deine Daten liegen nur auf diesem Handy und sind noch nicht gesichert.'), btn('Zur Sicherung', 'small', () => go('/sicherung')));
  return null;
}

/* ---------- Seiten ---------- */
function pHeute() {
  const v = V(), s = P();
  return [h('main', { class: 'tab' },
    h('div', { class: 'row between' }, h('div', null, h('p', { class: 'mut' }, new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })), h('h1', { class: 'big1' }, 'Heute')), iconLink('/sicherung', 'safe', 'Sicherung')),
    backupNote(),
    h('div', { class: 'row between sec' }, h('h2', null, 'Verzicht'), iconLink('/anlegen/verzicht', 'plus', 'Neuen Verzicht anlegen')),
    v.length ? v.map((i, k) => k ? vRow(i) : hero(i)) : empty('Wovon möchtest du loskommen? Tippe auf das Plus, zum Beispiel für „Kein Kaffee“.'),
    h('div', { class: 'row between sec' }, h('h2', null, 'Sport'), iconLink('/anlegen/sport', 'plus', 'Neue Sportart anlegen')),
    s.length ? s.map(i => sRow(i)) : empty('Was möchtest du trainieren? Tippe auf das Plus, zum Beispiel für „Liegestütze“.')), nav('/')];
}
function pListe(type) {
  const v = type === 'verzicht', l = v ? V() : P();
  return [h('main', { class: 'tab' }, h('div', { class: 'row between' }, h('h1', { class: 'big1' }, v ? 'Verzicht' : 'Sport'), iconLink('/anlegen/' + type, 'plus', 'Neu anlegen')),
    l.length ? l.map(i => v ? hero(i) : sRow(i, true)) : empty('Hier ist noch nichts. Tippe oben auf das Plus.')), nav('/' + type)];
}
function pAnlegen(type, item) {
  let t = type, m = { count: true, time: true, dist: false, weight: false, ...(item?.m) }, start = today();
  const name = h('input', { type: 'text', maxlength: 60, autocomplete: 'off', value: item?.name || '', oninput: () => { err.textContent = ''; risk(); } });
  const err = h('p', { class: 'err', role: 'alert' }), rest = h('div', { class: 'field', style: { gap: '16px' } }), rk = h('div');
  const risk = () => rk.replaceChildren(...(t === 'verzicht' && RISK.test(name.value) ? [riskNote()] : []));
  const types = h('div', { class: 'row', style: { alignItems: 'stretch' } });
  const draw = () => {
    if (!item) types.replaceChildren(...[['verzicht', 'Verzicht', 'Tage ohne zählen', 'stop'], ['sport', 'Sport', 'Leistung festhalten', 'bell']].map(([k, a, b, ic]) =>
      h('button', { type: 'button', class: 'type' + (k === 'verzicht' ? ' v' : ''), 'aria-pressed': String(t === k), onclick: () => { t = k; draw(); } }, icon(ic, 28), h('b', null, a), h('span', null, b))));
    name.placeholder = t === 'verzicht' ? 'z. B. Kein Kaffee' : 'z. B. Liegestütze';
    ok.className = 'btn ' + (t === 'verzicht' ? 'teal' : 'or');
    rest.replaceChildren(...(t === 'verzicht' ? (item ? [] : [field('Seit wann?', dateIn(start, v => start = v), 'Du kannst auch einen Tag in der Vergangenheit wählen.')])
      : [h('section', { class: 'card', style: { gap: '4px' } }, h('h2', null, 'Was möchtest du messen?'), Object.entries(MEASURE).map(([k, x]) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: m[k], onchange: e => m[k] = e.target.checked }), h('b', null, x.name), h('span', { class: 'mut' }, x.ex))), h('p', { class: 'mut' }, 'Ohne Häkchen hältst du nur fest, dass du trainiert hast.'))]));
    risk();
  };
  const ok = btn(item ? 'Speichern' : 'Anlegen', '', async () => {
    const n = name.value.trim();
    if (!n) { err.textContent = 'Bitte gib einen Namen ein.'; name.focus(); return; }
    if (item) { item.name = n; if (t === 'sport') item.m = m; }
    else {
      if (t === 'verzicht' && (!isDate(start) || start > today())) { err.textContent = 'Bitte wähle ein gültiges Datum bis heute.'; return; }
      S.items.push(t === 'verzicht' ? { id: uid(), type: t, name: n, tries: [{ id: uid(), start, end: null, reason: '' }] } : { id: uid(), type: t, name: n, m, log: [] });
    }
    await save(); back('/');
  });
  draw();
  return [bar(item ? 'Bearbeiten' : 'Neu anlegen', item ? item.name : 'Verzicht oder Sport', item ? '/i/' + item.id : '/'),
    h('main', null, !item && types, field('Name', name), rk, rest, err,
      h('div', { class: 'bottom' }, ok,
        item && btn('In der Liste ganz nach oben', '', async () => { S.items = [item, ...S.items.filter(x => x !== item)]; await save(); toast('Steht jetzt ganz oben'); }),
        item && btn('Löschen', 'danger', async () => {
          if (!await ask(`„${item.name}“ löschen?`, 'Alle Einträge und Diagramme dazu werden gelöscht. Das lässt sich nicht rückgängig machen.', 'Endgültig löschen', true)) return;
          S.items = S.items.filter(x => x !== item); await save(); internal = 0; location.replace('#/');
        })))];
}
function pVerzicht(i) {
  const f = vInfo(i), many = i.tries.length > 12, shown = [...i.tries].reverse().slice(0, many && !showAll ? 10 : undefined);
  const m = max(shown.map(len)) || 1, best = max(i.tries.map(len));
  const rec = i.tries.find(t => len(t) === best && t.end);
  const bars = shown.map(t => {
    const n = len(t), pct = n / m * 100, on = pct >= 16, lab = nf(n), r = t === rec && i.tries.length > 1 && pct > 45 && h('span', null, 'Rekord');
    return h('button', { type: 'button', class: 'try' + (t.end ? '' : ' now'), 'aria-label': `${tage(n)}, ${t.end ? `${dShort(t.start)} bis ${dShort(t.end)}` : 'läuft seit ' + dShort(t.start)}. Bearbeiten`, onclick: () => go(`/i/${i.id}/v/${t.id}`) },
      h('div', { class: 'l' }, h('b', null, t.end ? `${dShort(t.start)} bis ${dShort(t.end)}` : 'seit ' + dShort(t.start)), h('span', null, t.end ? t.reason : 'läuft gerade')),
      h('div', { class: 't' }, h('div', { class: 'f' + (on ? ' in' : ''), style: { width: pct + '%' } }, on && h('span', null, lab), on && r), !on && h('span', null, lab)));
  });
  return [bar(i.name, f.now ? `${i.tries.length}. Versuch, seit ${dShort(f.now.start)}` : 'Gerade Pause', '/', iconEdit(i)),
    h('main', null,
      h('div', { class: 'head c-t' }, f.now && h('b', null, nf(f.n)), h('span', null, f.now ? (f.n === 1 ? 'Tag geschafft' : 'Tage geschafft') : 'Pause')),
      h('p', null, f.line),
      RISK.test(i.name) && riskNote(),
      i.tries.length > 0 && h('div', { class: 'stats' }, stat(tage(f.best), 'Rekord'), f.avg != null && stat(tage(Math.round(f.avg)), 'im Schnitt'), stat(tage(f.total), 'insgesamt')),
      many && monthChart(i),
      bars.length > 0 && h('section', { class: 'card' }, h('h2', null, many ? (showAll ? `Alle ${i.tries.length} Versuche` : 'Deine letzten 10 Versuche') : 'So lange hast du durchgehalten'), bars, h('p', { class: 'mut' }, 'Tippe auf einen Balken, um ihn zu ändern.'),
        many && !showAll && btn(`Alle ${i.tries.length} anzeigen`, 'soft', () => { showAll = true; const y = scrollY; render(); scrollTo(0, y); })),
      h('div', { class: 'bottom' }, f.now ? btn('Rückfall eintragen', '', () => go(`/i/${i.id}/rueckfall`)) : btn('Neu starten', 'teal', async () => { i.tries.push({ id: uid(), start: today(), end: null, reason: '' }); sortTries(i); await save(); render(); }),
        f.now && h('p', { class: 'mut', style: { textAlign: 'center' } }, 'Deine bisherigen Tage bleiben gespeichert.')))];
}
function monthChart(i) {
  const now = parse(today()), ms = [];
  for (let k = 11; k >= 0; k--) { const d = new Date(now.getFullYear(), now.getMonth() - k, 1); ms.push(iso(d).slice(0, 7)); }
  while (ms.length > 1 && !i.tries.some(t => t.start.slice(0, 7) <= ms[0])) ms.shift();
  const v = ms.map(x => i.tries.filter(t => t.end && t.end.slice(0, 7) === x).length), mx = max(v) || 1, lab = x => MON[Number(x.slice(5)) - 1];
  return h('section', { class: 'card' }, h('h2', null, 'Rückfälle pro Monat'), h('p', { class: 'mut' }, 'Je kleiner der Balken, desto besser.'),
    h('div', { class: 'chart t', role: 'img', 'aria-label': ms.map((x, n) => `${lab(x)}: ${v[n]}`).join('; ') }, v.map((x, n) => h('div', { class: n === v.length - 1 ? 'now' : null }, h('span', null, x), h('i', { style: { height: Math.round(x / mx * 90) + 'px' } })))),
    h('div', { class: 'row between mut' }, h('span', null, lab(ms[0])), ms.length > 1 && h('span', null, 'dieser Monat')));
}
const iconEdit = i => link(`/i/${i.id}/bearbeiten`, { class: 'icon plain', 'aria-label': 'Bearbeiten', style: { color: 'inherit' } }, icon('edit'));
function pRueckfall(i) {
  const t = running(i); if (!t) return pVerzicht(i);
  let end = today(), again = true;
  const reason = h('input', { type: 'text', maxlength: 200, autocomplete: 'off', placeholder: 'z. B. Stress' }), err = h('p', { class: 'err', role: 'alert' });
  const seg = h('div', { class: 'seg' }), draw = () => seg.replaceChildren(...[[true, 'Gleich neu'], [false, 'Erst Pause']].map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(again === v), onclick: () => { again = v; draw(); } }, l)));
  draw();
  return [bar('Rückfall eintragen', i.name, '/i/' + i.id), h('main', null,
    h('p', null, `Du hast ${tage(len(t))} geschafft. Das kann dir keiner nehmen, der Balken bleibt stehen.`),
    field('Wann war das?', dateIn(end, v => end = v)), field('Was war der Auslöser? (freiwillig)', reason, 'So erkennst du mit der Zeit ein Muster.'),
    h('div', { class: 'field' }, h('span', { class: 'lab' }, 'Wie geht es weiter?'), seg), err,
    h('div', { class: 'bottom' }, btn('Eintragen', 'teal', async () => {
      if (!isDate(end) || end > today() || end < t.start) { err.textContent = `Das Datum muss zwischen ${dShort(t.start)} und heute liegen.`; return; }
      t.end = end; t.reason = reason.value.trim();
      if (again) i.tries.push({ id: uid(), start: end, end: null, reason: '' });
      sortTries(i); await save(); back('/i/' + i.id); toast(again ? 'Neuer Versuch läuft' : 'Eingetragen');
    })))];
}
function pVersuch(i, t) {
  let start = t.start, end = t.end;
  const reason = h('input', { type: 'text', maxlength: 200, autocomplete: 'off', value: t.reason }), err = h('p', { class: 'err', role: 'alert' });
  return [bar('Versuch ändern', i.name, '/i/' + i.id), h('main', null, field('Beginn', dateIn(start, v => start = v)), t.end && field('Rückfall am', dateIn(end, v => end = v)), t.end && field('Auslöser', reason), err,
    h('div', { class: 'bottom' }, btn('Speichern', 'teal', async () => {
      const e = t.end ? end : null, bis = e || today();
      if (!isDate(start) || !isDate(bis) || bis > today() || start > bis) { err.textContent = 'Der Beginn muss vor dem Ende liegen, und beide dürfen nicht in der Zukunft sein.'; return; }
      if (i.tries.some(o => o !== t && start < (o.end || '9999') && (e || '9999') > o.start)) { err.textContent = 'Das überschneidet sich mit einem anderen Versuch.'; return; }
      t.start = start; t.end = e; if (e) t.reason = reason.value.trim();
      sortTries(i); await save(); back('/i/' + i.id);
    }), btn('Versuch löschen', 'danger', async () => {
      if (!await ask('Versuch löschen?', `Die ${tage(len(t))} verschwinden aus Diagramm und Rekord.`, 'Löschen', true)) return;
      i.tries = i.tries.filter(x => x !== t); await save(); back('/i/' + i.id);
    })))];
}
let period = 'e';
function groups(i) {
  if (period === 'e') return i.log.slice(-8).map(l => ({ key: l.date, logs: [l] }));
  const out = [], now = parse(today());
  if (period === 'w') { const mo = addDays(today(), -((now.getDay() + 6) % 7)); for (let k = 7; k >= 0; k--) { const a = addDays(mo, -7 * k), b = addDays(a, 7); out.push({ key: a, logs: i.log.filter(l => l.date >= a && l.date < b) }); } }
  else for (let k = 5; k >= 0; k--) { const a = iso(new Date(now.getFullYear(), now.getMonth() - k, 1)); out.push({ key: a, logs: i.log.filter(l => l.date.slice(0, 7) === a.slice(0, 7)) }); }
  while (out.length > 1 && !out[0].logs.length) out.shift();
  return out;
}
function chart(i, k, hgt) {
  const M1 = MEASURE[k], g = groups(i), v = g.map(x => M1.agg(x.logs.map(M1.get))), m = max(v) || 1;
  const lab = s => period === 'm' ? MON[parse(s).getMonth()] : period === 'w' ? 'Woche ab ' + dShort(s) : dRel(s);
  return h('section', { class: 'card' }, h('h2', null, M1.title), h('div', { class: 'chart', role: 'img', 'aria-label': g.map((x, n) => `${lab(x.key)}: ${M1.full(v[n])}`).join('; ') },
    v.map((x, n) => h('div', { class: n === v.length - 1 ? 'now' : null }, h('span', null, M1.show(x)), h('i', { style: { height: Math.round(x / m * hgt) + 'px' } })))),
    h('div', { class: 'row between mut' }, h('span', null, lab(g[0].key)), g.length > 1 && h('span', null, period === 'w' ? 'diese Woche' : lab(g.at(-1).key))));
}
function calendar(i) {
  const mo = addDays(today(), -((parse(today()).getDay() + 6) % 7)), a = addDays(mo, -28), days = new Set(i.log.map(l => l.date));
  const n = new Set(i.log.filter(l => l.date >= a).map(l => l.date)).size;
  return h('section', { class: 'card' }, h('h2', null, 'Trainingstage'), h('div', { class: 'cal', role: 'img', 'aria-label': `${n} Trainingstage in den letzten 5 Wochen` }, ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(d => h('span', { class: 'h' }, d)),
    Array.from({ length: 35 }, (_, k) => addDays(a, k)).map(d => h('span', { class: (days.has(d) ? 'y' : d > today() ? 'f' : '') + (d === today() ? ' td' : '') }, parse(d).getDate()))));
}
let showAll = false;
function pSport(i) {
  const ms = measures(i), k = ms[0], l = i.log.at(-1), n = i.log.length;
  let head = null, stats = [];
  if (n && k) {
    const v = i.log.map(MEASURE[k].get), last = v.at(-1), prev = max(v.slice(0, -1)), best = max(v), txt = k === 'time' ? nf(last / 60, 1) : nf(last, 1), unit = { count: '', time: ' min', dist: ' km', weight: ' kg' }[k];
    const r = dRel(l.date), w = /^\d/.test(r) ? 'am ' + r : r;
    head = h('div', { class: 'head c-o' }, h('b', { class: txt.length > 3 ? 'long' : null }, txt), h('span', null, `${unit.trim()} ${w}`.trim() + (n > 1 && last > prev ? ', deine neue Bestleistung' : '')));
    if (!(n > 1 && last > prev)) stats.push(stat(MEASURE[k].full(best).replace(' Stück', ''), 'Bestleistung'));
    ms.filter(x => x !== 'weight').slice(0, 2).forEach(x => stats.push(stat(MEASURE[x].full(sum(i.log.map(MEASURE[x].get))).replace(' Stück', ''), x === 'time' ? 'trainiert' : 'insgesamt')));
    if (stats.length < 3) { const d = last - v[0]; stats.push(n > 1 && d > 0 ? stat('+' + MEASURE[k].show(d) + unit, 'seit Beginn') : stat(nf(n), n === 1 ? 'Einheit' : 'Einheiten')); }
  } else if (n) head = h('div', { class: 'head c-o' }, h('b', null, nf(n)), h('span', null, 'Mal trainiert'));
  const list = [...i.log].reverse(), vis = showAll ? list : list.slice(0, 5);
  return [bar(i.name, n ? `${n} ${n === 1 ? 'Einheit' : 'Einheiten'} seit ${dShort(i.log[0].date)}` : 'Noch kein Training', '/', iconEdit(i)), h('main', null, head,
    stats.length > 0 && h('div', { class: 'stats' }, stats),
    !n && empty('Trag dein erstes Training ein. Danach erscheinen hier deine Diagramme.'),
    n > 0 && k && h('div', { class: 'seg', role: 'group', 'aria-label': 'Zeitraum' }, [['e', 'Einzeln'], ['w', 'Wochen'], ['m', 'Monate']].map(([p, t]) => h('button', { type: 'button', 'aria-pressed': String(period === p), onclick: () => { period = p; const y = scrollY; render(); scrollTo(0, y); } }, t))),
    n > 0 && ms.map((x, q) => chart(i, x, q ? 70 : 120)), n > 0 && calendar(i),
    n > 0 && h('section', { class: 'card' }, h('h2', null, 'Alle Einträge'), h('div', { class: 'list' }, vis.map(x => link(`/i/${i.id}/e/${x.id}`, null, h('span', null, dRel(x.date), x.note && h('span', { class: 'mut', style: { display: 'block' } }, x.note)), h('b', null, logText(i, x))))),
      list.length > 5 && !showAll && btn('Alle anzeigen', 'soft', () => { showAll = true; const y = scrollY; render(); scrollTo(0, y); })),
    h('div', { class: 'bottom' }, btn('Training eintragen', 'or', () => go(`/i/${i.id}/neu`))))];
}
let timer;
function pEintrag(i, l) {
  const last = i.log.at(-1);
  let D = l ? { sets: [...l.sets], sec: l.sec, km: l.km, kg: l.kg, date: l.date, note: l.note, run: 0 } : null, restored = false;
  if (!l) {
    try { const d = JSON.parse(localStorage.getItem(DRAFT)); if (d && d.item === i.id && d.day === today()) { D = d; restored = true; } } catch { /* kein Entwurf */ }
    D ||= { item: i.id, day: today(), sets: last?.sets.length ? [...last.sets] : [10], sec: 0, km: 0, kg: last?.kg || 0, date: today(), note: '', run: 0 };
  }
  if (!D.sets.length) D.sets = [0];
  const keep = () => { if (!l) try { localStorage.setItem(DRAFT, JSON.stringify(D)); } catch { /* egal */ } };
  const err = h('p', { class: 'err', role: 'alert' }), sets = h('div', { class: 'field', style: { gap: '10px' } }), total = h('span', { class: 'num c-o' });
  const tot = () => { total.textContent = nf(sum(D.sets)); };
  const drawSets = () => {
    sets.replaceChildren(...D.sets.map((v, k) => {
      const inp = h('input', { type: 'text', inputmode: 'numeric', maxlength: 5, value: String(v), 'aria-label': `${k + 1}. Satz, Anzahl`, onfocus: e => e.target.select(), oninput: e => { D.sets[k] = Math.min(99999, parseInt(e.target.value.replace(/\D/g, '') || '0', 10)); tot(); keep(); } });
      const st = d => () => { D.sets[k] = Math.max(0, D.sets[k] + d); inp.value = D.sets[k]; tot(); keep(); };
      return h('div', { class: 'set' }, h('span', { class: 'lab' }, `${k + 1}. Satz`), h('button', { type: 'button', 'aria-label': 'Weniger', onclick: st(-1) }, '−'), inp, h('button', { type: 'button', 'aria-label': 'Mehr', onclick: st(1) }, '+'),
        D.sets.length > 1 && h('button', { type: 'button', class: 'x', 'aria-label': `${k + 1}. Satz entfernen`, onclick: () => { D.sets.splice(k, 1); drawSets(); keep(); } }, icon('x', 20)));
    })); tot();
  };
  drawSets();
  const secNow = () => D.sec + (D.run ? Math.max(0, Math.round((Date.now() - D.run) / 1000)) : 0);
  const mi = h('input', { type: 'text', inputmode: 'numeric', maxlength: 4, 'aria-label': 'Minuten' }), se = h('input', { type: 'text', inputmode: 'numeric', maxlength: 2, 'aria-label': 'Sekunden' });
  const showT = () => { const s = secNow(); mi.value = Math.floor(s / 60); se.value = pad(s % 60); };
  const typed = () => { D.sec = (parseInt(mi.value, 10) || 0) * 60 + Math.min(59, parseInt(se.value, 10) || 0); if (D.run) D.run = Date.now(); keep(); };
  for (const x of [mi, se]) { x.addEventListener('input', typed); x.addEventListener('focus', () => { if (D.run) watch(); x.select(); }); }
  const sw = btn('', 'small orsoft', () => watch());
  const watch = () => { if (D.run) { D.sec = secNow(); D.run = 0; } else D.run = Date.now(); keep(); tick(); };
  const tick = () => { clearInterval(timer); showT(); sw.textContent = D.run ? 'Stopp' : D.sec ? 'Weiter' : 'Stoppuhr'; if (D.run) timer = setInterval(showT, 500); };
  tick();
  const decIn = k => h('input', { type: 'text', inputmode: 'decimal', maxlength: 7, value: D[k] ? String(D[k]).replace('.', ',') : '', placeholder: '0', oninput: e => { D[k + 'T'] = e.target.value; keep(); } });
  const km = decIn('km'), kg = decIn('kg'); if (D.kmT != null) km.value = D.kmT; if (D.kgT != null) kg.value = D.kgT;
  const note = h('input', { type: 'text', maxlength: 200, autocomplete: 'off', value: D.note, oninput: e => { D.note = e.target.value; keep(); } });
  const store = async () => {
    const r = { id: l?.id || uid(), at: l?.at || Date.now(), date: D.date, sets: i.m.count ? D.sets.filter(x => x > 0) : l?.sets || [], sec: i.m.time ? secNow() : l?.sec || 0, km: l?.km || 0, kg: l?.kg || 0, note: note.value.trim() };
    for (const [k, inp, key] of [['dist', km, 'km'], ['weight', kg, 'kg']]) if (i.m[k]) { r[key] = inp.value.trim() ? dec(inp.value) : 0; if (isNaN(r[key])) { err.textContent = 'Bitte eine Zahl eingeben, zum Beispiel 5,2.'; inp.focus(); return; } }
    if (!isDate(r.date) || r.date > today()) { err.textContent = 'Bitte wähle ein gültiges Datum bis heute.'; return; }
    const ms = measures(i);
    if (ms.length && !ms.some(k => MEASURE[k].get(r))) { err.textContent = 'Bitte trag mindestens einen Wert ein.'; return; }
    const k = ms[0], prev = k ? max(i.log.filter(x => x !== l).map(MEASURE[k].get)) : 0, rec = !l && k && prev && MEASURE[k].get(r) > prev;
    if (l) i.log[i.log.indexOf(l)] = r; else i.log.push(r);
    sortLog(i); clearInterval(timer); await save(); if (!l) localStorage.removeItem(DRAFT);
    back('/i/' + i.id); toast(rec ? `Neue Bestleistung: ${MEASURE[k].full(MEASURE[k].get(r))}!` : 'Gespeichert');
  };
  return [bar(l ? 'Training ändern' : 'Training eintragen', i.name, '/i/' + i.id), h('main', null,
    restored && h('p', { class: 'mut' }, 'Dein angefangener Eintrag wurde wiederhergestellt.'),
    i.m.count && h('section', { class: 'card' }, h('h2', null, 'Wie viele'), !l && !restored && last?.sets.length > 0 && h('p', { class: 'mut' }, 'Vorausgefüllt wie beim letzten Mal. Bitte anpassen.'), sets, btn('Satz hinzufügen', 'soft', () => { D.sets.push(D.sets.at(-1) || 0); drawSets(); keep(); }), h('div', { class: 'row between' }, h('b', null, 'Zusammen'), total)),
    i.m.time && h('section', { class: 'card' }, h('h2', null, 'Wie lange'), h('div', { class: 'row between' }, h('div', { class: 'time' }, mi, ':', se), sw), h('p', { class: 'mut' }, 'Minuten : Sekunden')),
    i.m.dist && field('Strecke in km', km), i.m.weight && field('Gewicht in kg', kg),
    field('Datum', dateIn(D.date, v => { D.date = v; keep(); })), field('Notiz (freiwillig)', note), err,
    h('div', { class: 'bottom' }, btn('Speichern', 'or', store), l && btn('Eintrag löschen', 'danger', async () => {
      if (!await ask('Eintrag löschen?', `${dShort(l.date)}: ${logText(i, l)}`, 'Löschen', true)) return;
      i.log = i.log.filter(x => x !== l); await save(); back('/i/' + i.id);
    })))];
}
const when = ms => new Date(ms).toLocaleString('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + ' Uhr';
function pSicherung() {
  const can = 'showSaveFilePicker' in window, has = S.items.length > 0, fname = `dranbleiben-sicherung-${today()}`;
  const marked = async stand => { M.saved = stand; await kvSet({ meta: M }); render(); };
  const download = () => { const stand = M.changed, u = URL.createObjectURL(new Blob([backupText()], { type: 'application/json' })), a = h('a', { href: u, download: fname + '.json' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); toast('Datei liegt in deinen Downloads'); marked(stand); };
  const share = async () => {
    const stand = M.changed, f = [['.json', 'application/json'], ['.txt', 'text/plain']].map(([e, type]) => new File([backupText()], fname + e, { type })).find(x => navigator.canShare?.({ files: [x] }));
    if (!f) return download();
    try { await navigator.share({ files: [f], title: 'Sicherung Dranbleiben' }); marked(stand); } catch (e) { if (e.name !== 'AbortError') download(); }
  };
  const file = h('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', class: 'vh', tabindex: '-1', 'aria-hidden': 'true', onchange: async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      if (f.size > 2e7) throw new Error('Die Datei ist zu groß.');
      const items = checkBackup(await f.text());
      let mode = 'neu';
      if (S.items.length) mode = await choose('Wie einlesen?', `Die Datei enthält ${items.length} Einträge (${items.map(x => x.name).join(', ')}).`, [['add', 'Zu meinen Daten hinzufügen', ''], ['neu', 'Meine Daten ersetzen', 'danger']]);
      if (!mode) return;
      await kvSet({ vorher: S });
      if (mode === 'add') { const ids = new Set(items.map(x => x.id)); S = { format: FORMAT, items: [...S.items.filter(x => !ids.has(x.id)), ...items] }; }
      else S = { format: FORMAT, items }; await save(); toast(mode === 'add' ? 'Hinzugefügt' : 'Wiederhergestellt'); render();
    } catch (x) { toast(x instanceof SyntaxError ? 'Die Datei ist keine gültige Sicherung.' : x.message); }
  } });
  const status = !has ? 'Noch keine Daten vorhanden.' : M.saved ? `Letzte Sicherung: ${when(M.saved)}${M.changed > M.saved ? '. Seitdem gibt es Änderungen.' : ''}` : 'Noch nie gesichert.';
  return [bar('Sicherung', null, '/'), h('main', null,
    h('p', null, 'Deine Daten liegen nur auf diesem Handy. Wenn du die Browserdaten löschst oder das Handy verlierst, hilft nur eine Sicherung.'),
    h('p', null, h('b', null, status)),
    can && has && h('section', { class: 'card' }, h('h2', null, 'Automatisch'), h('p', { class: 'mut' }, M.auto ? (autoState === 'an' ? `Aktiv. Jede Änderung landet in „${M.auto.name}“.` : 'Pausiert. Der Browser braucht wieder deine Erlaubnis.') : 'Einmal eine Datei anlegen, danach sichert die App jede Änderung von selbst dorthin.'),
      M.auto && autoState !== 'an' && btn('Wieder erlauben', 'orsoft', async () => { toast(await autoBackup(true) ? 'Gesichert' : 'Hat nicht geklappt'); render(); }),
      btn(M.auto ? 'Andere Datei wählen' : 'Einrichten', 'soft', async () => {
        try { M.auto = await showSaveFilePicker({ suggestedName: 'dranbleiben-automatisch.json', types: [{ description: 'Sicherung', accept: { 'application/json': ['.json'] } }] }); await kvSet({ meta: M }); toast(await autoBackup(true) ? 'Automatische Sicherung läuft' : 'Hat nicht geklappt'); }
        catch (e) { if (e.name !== 'AbortError') toast('Das geht auf diesem Gerät leider nicht.'); } render();
      }), M.auto && btn('Ausschalten', 'soft', async () => { M.auto = null; autoState = 'aus'; await kvSet({ meta: M }); render(); })),
    has && h('section', { class: 'card' }, h('h2', null, 'Von Hand'), h('p', { class: 'mut' }, 'Am sichersten in Google Drive, denn das bleibt auch bei Handyverlust. Die App erinnert dich nach 7 Tagen.'), navigator.canShare && btn('Teilen, z. B. an Google Drive', 'orsoft', share), btn('Als Datei herunterladen', 'soft', download)),
    h('section', { class: 'card' }, h('h2', null, 'Wiederherstellen'), h('p', { class: 'mut' }, 'Lädt eine gespeicherte Sicherung in die App.'), file, btn('Sicherung auswählen', 'soft', () => file.click())),
    h('p', { class: 'mut', style: { textAlign: 'center' } }, `Dranbleiben, Version ${VERSION}. Keine Werbung, kein Tracking.`))];
}

/* ---------- Navigation ---------- */
function render() {
  clearInterval(timer);
  const p = (location.hash.slice(1) || '/').split('/').slice(1), it = p[0] === 'i' && S.items.find(x => x.id === p[1]);
  let v;
  if (p[0] === 'verzicht' || p[0] === 'sport') v = pListe(p[0]);
  else if (p[0] === 'anlegen') v = pAnlegen(p[1] === 'sport' ? 'sport' : 'verzicht');
  else if (p[0] === 'sicherung') v = pSicherung();
  else if (it && p[2] === 'bearbeiten') v = pAnlegen(it.type, it);
  else if (it?.type === 'verzicht') { const t = p[2] === 'v' && it.tries.find(x => x.id === p[3]); v = p[2] === 'rueckfall' ? pRueckfall(it) : t ? pVersuch(it, t) : pVerzicht(it); }
  else if (it) { const l = p[2] === 'e' && it.log.find(x => x.id === p[3]); v = p[2] === 'neu' ? pEintrag(it) : l ? pEintrag(it, l) : pSport(it); }
  else v = pHeute();
  $app.replaceChildren(...v.filter(Boolean));
}
addEventListener('hashchange', () => { showAll = false; render(); scrollTo(0, 0); });
/* Nach Mitternacht oder Rückkehr in die App die Tage neu zählen (nicht mitten im Formular). */
let shownDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || shownDay === today()) return;
  shownDay = today(); if (!$app.querySelector('main input')) render();
});

(async () => {
  try {
    const s = await kvGet('state'), m = await kvGet('meta');
    if (s) S = s; if (m) M = m;
  } catch (e) {
    $app.replaceChildren(h('main', null, h('h1', null, 'Speicher nicht verfügbar'), h('p', null, 'Die App kann hier nichts speichern. Bitte öffne sie in Chrome und nicht im Inkognito-Modus.')));
    return;
  }
  if (M.auto) { try { autoState = await M.auto.queryPermission({ mode: 'readwrite' }) === 'granted' ? 'an' : 'erlaubnis'; } catch { autoState = 'fehler'; } if (autoState === 'an' && M.changed > M.saved) await autoBackup(); }
  render();
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('Neue Version geladen. Sie startet beim nächsten Öffnen.'); });
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
