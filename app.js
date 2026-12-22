'use strict';
/* Dranbleiben – Verzicht und Sport festhalten.
   Alle Daten bleiben auf dem Gerät (IndexedDB). Es wird nichts ins Internet gesendet. */
const VERSION = '1.2';
const FORMAT = 2;                    // Datenformat, für spätere Erweiterungen
const DRAFT = 'dranbleiben-entwurf'; // angefangenes Training

/* ---------- Kleine Helfer ---------- */
const $app = document.getElementById('app');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
const parse = s => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const dayNo = s => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const diff = (a, b) => dayNo(b) - dayNo(a);
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const isDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && iso(parse(s)) === s;
/* Zeitpunkte beim Verzicht: „2026-12-22T07:30“ (Ortszeit des Handys) */
const isoT = d => `${iso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const nowT = () => isoT(new Date());
const isDT = s => typeof s === 'string' && /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(s) && isDate(s.slice(0, 10));
const msT = s => new Date(s).getTime();
/* Alte Einträge kannten nur den Tag: Mittag annehmen, beim heutigen Tag Mitternacht. */
const toDT = s => isDate(s) ? s + (s === today() ? 'T00:00' : 'T12:00') : s;
const MON = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
const dShort = s => { const d = parse(s); return `${d.getDate()}. ${MON[d.getMonth()]}` + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''); };
const dRel = s => { const n = diff(s, today()); return n === 0 ? 'heute' : n === 1 ? 'gestern' : dShort(s); };
const nf = (n, k = 0) => n.toLocaleString('de-DE', { maximumFractionDigits: k });
const tage = n => `${nf(n)} ${n === 1 ? 'Tag' : 'Tage'}`;
/* Dauer in Tagen (mit Nachkommastellen) als Text: „1 Tag 7 Std.“, unter einer Stunde in Minuten. */
function parts(d) { const min = Math.floor(d * 1440 + 1e-6); return [Math.floor(min / 1440), Math.floor(min % 1440 / 60), min % 60]; }
function dauer(d) {
  const [t, st, mi] = parts(d);
  return t ? tage(t) + (st ? ` ${st} Std.` : '') : st ? `${st} Std.` : `${mi} Min.`;
}
const zeit = s => `${dShort(s)}, ${s.slice(11)} Uhr`;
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
      b.tries = (i.tries || []).map(t => ({ ...t, start: toDT(t.start), end: t.end == null ? null : toDT(t.end) })).filter(t => isDT(t.start) && (t.end == null || (isDT(t.end) && t.end >= t.start)))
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

/* Gleicher Eintrag schon da (z. B. zweiter Import aus Sober Time): Neues vom Handy behalten. */
function merge(old, neu) {
  if (old.type !== 'verzicht' || neu.type !== 'verzicht') return neu;
  const run = running(neu), was = run && old.tries.find(t => t.id === run.id), ids = new Set(neu.tries.map(t => t.id));
  if (was) {
    if (was.start.slice(0, 10) !== run.start.slice(0, 10) && was.start > (neu.tries.filter(t => t.end).at(-1)?.start || '')) run.start = was.start;
    if (was.end) { run.end = was.end < run.start ? run.start : was.end; run.reason = was.reason; }
  }
  const own = old.tries.filter(t => !ids.has(t.id) && !/^st\d+$/.test(t.id));
  if (own.some(t => !t.end) && run && !run.end) neu.tries = neu.tries.filter(t => t !== run);
  neu.tries.push(...own); neu.name = old.name; sortTries(neu);
  return neu;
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
const len = t => Math.max(0, ((t.end ? msT(t.end) : Date.now()) - msT(t.start)) / 864e5); // in Tagen
const running = i => i.tries.find(t => !t.end);
function vInfo(i) {
  const now = running(i), old = i.tries.filter(t => t.end).map(len), all = i.tries.map(len), n = now ? len(now) : 0, best = max(old);
  let line;
  if (!now) line = 'Gerade Pause. Starte neu, wenn du so weit bist.';
  else if (!old.length) line = 'Dein erster Versuch läuft';
  else if (n > best) line = `Neuer Rekord! Vorher: ${dauer(best)}`;
  else line = `Noch ${dauer(best - n)} bis zu deinem Rekord`;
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
const timeIn = (v, on) => h('input', { type: 'datetime-local', value: v, max: nowT(), onchange: e => on(e.target.value.slice(0, 16)) });
function nav(a) {
  const n = (p, t, i) => link(p, { 'aria-current': a === p ? 'page' : null }, icon(i), h('span', null, t));
  return h('nav', { 'aria-label': 'Hauptmenü' }, h('div', null, n('/', 'Heute', 'home'), n('/verzicht', 'Verzicht', 'stop'), n('/sport', 'Sport', 'bell')));
}
/* ---------- Kurven (selbst gezeichnet, ohne fremde Bibliothek) ---------- */
function svg(tag, props, ...kids) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props || {})) if (v != null) e.setAttribute(k, v);
  e.append(...kids.flat().filter(k => k != null && k !== false)); return e;
}
const r1 = n => Math.round(n * 10) / 10;
/* Zackenkurve: steigt, solange ein Versuch läuft, und fällt beim Rückfall senkrecht auf 0. */
function zacken(i, days, W, H) {
  const now = Date.now(), first = i.tries.length ? msT(i.tries[0].start) : now;
  const a = Math.min(Math.max(now - days * 864e5, first), now - 36e5), segs = [];
  let last = -Infinity;
  for (const t of i.tries) {
    const s0 = msT(t.start), e = t.end ? msT(t.end) : now, s = Math.max(s0, last, a);
    if (e > last) last = e;
    if (e > s) segs.push({ t, s, e, v0: (s - s0) / 864e5, v1: (e - s0) / 864e5 });
  }
  const mx = max(segs.map(g => g.v1)) || 1, X = ms => r1((ms - a) / (now - a) * W), Y = v => r1(H - v / mx * H);
  let d = `M0 ${H}`;
  for (const g of segs) d += `L${X(g.s)} ${H}L${X(g.s)} ${Y(g.v0)}L${X(g.e)} ${Y(g.v1)}` + (g.t.end ? `L${X(g.e)} ${H}` : '');
  const run = segs.find(g => !g.t.end);
  if (!run) d += `L${W} ${H}`;
  return { a, now, segs, mx, X, Y, d, area: d + `L${W} ${H}Z`, run };
}
function miniV(i) {
  const z = zacken(i, 30, 112, 52);
  return svg('svg', { class: 'spark', viewBox: '-5 -5 122 62', width: 122, height: 62, role: 'img', 'aria-label': 'Verlauf der letzten 30 Tage' },
    svg('path', { d: z.d, class: 'l' }), z.run && svg('circle', { cx: 112, cy: z.Y(z.run.v1), r: 4, class: 'p' }));
}
function miniS(vals, label) {
  const m = max(vals) || 1, pt = vals.map((v, k) => [r1(k / (vals.length - 1) * 100), r1(44 - v / m * 44)]);
  return svg('svg', { class: 'spark o', viewBox: '-5 -5 110 54', width: 110, height: 54, role: 'img', 'aria-label': label },
    svg('path', { d: 'M' + pt.map(p => p.join(' ')).join('L'), class: 'l' }), svg('circle', { cx: pt.at(-1)[0], cy: pt.at(-1)[1], r: 4, class: 'p' }));
}
let range = 30;
const again = () => { const y = scrollY; render(); scrollTo(0, y); };
function vCurve(i) {
  const W = 320, H = 150, z = zacken(i, range, W, H), peak = z.segs.reduce((b, g) => !b || g.v1 > b.v1 ? g : b, null);
  const info = h('p', { class: 'mut', 'aria-live': 'polite', style: { minHeight: '2.7em' } }, 'Tippe auf die Kurve, um einen Versuch genauer zu sehen.');
  const cur = svg('line', { y1: 0, y2: H, class: 'cur', visibility: 'hidden' });
  const lx = peak ? Math.min(W - 48, Math.max(48, z.X(peak.e))) : 0;
  const pic = svg('svg', { class: 'curve', viewBox: '-6 -24 332 198', width: '100%', role: 'img', 'aria-label': `Verlauf von ${i.name}. Längste Phase im Zeitraum: ${dauer(z.mx)}. ${z.run ? 'Aktuell: ' + dauer(z.run.v1) : 'Gerade Pause'}.` },
    svg('line', { x1: 0, x2: W, y1: H / 2, y2: H / 2, class: 'g' }), svg('line', { x1: 0, x2: W, y1: H, y2: H, class: 'ax' }),
    svg('path', { d: z.area, class: 'a' }), svg('path', { d: z.d, class: 'l' }), cur,
    z.run && svg('circle', { cx: W, cy: z.Y(z.run.v1), r: 5, class: 'p' }),
    peak && svg('text', { x: lx, y: -9, 'text-anchor': 'middle', class: 'b' }, dauer(peak.v1)),
    svg('text', { x: 0, y: H + 18 }, dShort(iso(new Date(z.a)))), svg('text', { x: W, y: H + 18, 'text-anchor': 'end' }, 'jetzt'));
  const pick = e => {
    const b = pic.getBoundingClientRect(), x = ((e.clientX - b.left) / b.width * 332 - 6) / W, ms = z.a + Math.min(1, Math.max(0, x)) * (z.now - z.a);
    const g = z.segs.find(g => ms >= g.s && ms <= g.e);
    const px = z.X(ms); cur.setAttribute('x1', px); cur.setAttribute('x2', px); cur.setAttribute('visibility', 'visible');
    info.replaceChildren(...(g ? [h('b', null, dauer(g.v1)), g.t.end ? `: ${zeit(g.t.start)} bis ${zeit(g.t.end)}` + (g.t.reason ? `. Auslöser: ${g.t.reason}` : '') : `: läuft seit ${zeit(g.t.start)}`] : ['Hier war Pause.']));
  };
  pic.addEventListener('pointerdown', pick); pic.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || e.buttons) pick(e); });
  return h('section', { class: 'card' }, h('h2', null, 'Dein Verlauf'),
    h('div', { class: 'seg soft', role: 'group', 'aria-label': 'Zeitraum' }, [[30, '30 Tage'], [91, '3 Mon.'], [365, '1 Jahr'], [36500, 'Alles']].map(([r, t]) => h('button', { type: 'button', 'aria-pressed': String(range === r), onclick: () => { range = r; again(); } }, t))),
    pic, info);
}
/* Große Zahl: Tage, am ersten Tag Stunden bzw. Minuten. */
function gross(n) {
  const [t, st, mi] = parts(n);
  return t ? [nf(t), t === 1 ? 'Tag' : 'Tage', `${st} Std.`] : st ? [nf(st), st === 1 ? 'Stunde' : 'Stunden', `${mi} Min.`] : [nf(mi), mi === 1 ? 'Minute' : 'Minuten', ''];
}
function hero(i) {
  const f = vInfo(i), g = gross(f.n);
  return h('section', { class: 'hero' }, link('/i/' + i.id, null, h('div', { class: 'row nm' }, icon('stop'), h('span', { class: 'grow' }, i.name)),
    h('div', { class: 'low' }, h('div', { class: 'row', style: { alignItems: 'flex-end', gap: '8px' } }, h('span', { class: 'n' }, f.now ? g[0] : '–'), h('b', { style: { lineHeight: 1.2 } }, f.now ? g[1] : 'Pause', f.now && g[2] && h('br'), f.now && g[2])),
      i.tries.length > 0 && miniV(i)),
    h('div', null, f.line)));
}
function vRow(i) {
  const f = vInfo(i);
  return h('div', { class: 'item' }, link('/i/' + i.id, null, h('span', { class: 'c-t' }, icon('stop', 28)), h('div', { class: 'grow' }, h('div', { class: 'nm' }, i.name), h('div', { class: 'mut' }, f.now ? `Rekord ${dauer(f.best)}` : 'Gerade Pause')),
    f.now && h('div', { class: 'num', style: { textAlign: 'right', lineHeight: 1.1 } }, gross(f.n)[0], ' ', h('small', null, gross(f.n)[1]), gross(f.n)[2] && h('div', { class: 'mut', style: { fontWeight: 600 } }, gross(f.n)[2]))));
}
function sRow(i, chart) {
  const l = i.log.at(-1), done = l && l.date === today(), k = measures(i)[0], d = i.log.filter(x => x.date === today());
  const r = dRel(l?.date || today());
  const text = !l ? 'Noch kein Training' : done ? (d.length > 1 ? `Heute ${d.length} Mal trainiert` : logText(i, l)) : `${r[0].toUpperCase() + r.slice(1)}: ${logText(i, l)}`;
  const v = k ? i.log.slice(-12).map(MEASURE[k].get) : [];
  return h('div', { class: 'item' }, link('/i/' + i.id, null, h('span', { class: 'c-o' }, icon('bell', 28)), h('div', { class: 'grow' }, h('div', { class: 'nm' }, i.name), h('div', { class: 'mut' }, text))),
    chart ? v.length > 1 && miniS(v, `${MEASURE[k].name}, letzte Einheiten: ` + v.map(MEASURE[k].show).join(', '))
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
  let t = type, m = { count: true, time: true, dist: false, weight: false, ...(item?.m) }, start = nowT();
  const name = h('input', { type: 'text', maxlength: 60, autocomplete: 'off', value: item?.name || '', oninput: () => { err.textContent = ''; risk(); } });
  const err = h('p', { class: 'err', role: 'alert' }), rest = h('div', { class: 'field', style: { gap: '16px' } }), rk = h('div');
  const risk = () => rk.replaceChildren(...(t === 'verzicht' && RISK.test(name.value) ? [riskNote()] : []));
  const types = h('div', { class: 'row', style: { alignItems: 'stretch' } });
  const draw = () => {
    if (!item) types.replaceChildren(...[['verzicht', 'Verzicht', 'Tage ohne zählen', 'stop'], ['sport', 'Sport', 'Leistung festhalten', 'bell']].map(([k, a, b, ic]) =>
      h('button', { type: 'button', class: 'type' + (k === 'verzicht' ? ' v' : ''), 'aria-pressed': String(t === k), onclick: () => { t = k; draw(); } }, icon(ic, 28), h('b', null, a), h('span', null, b))));
    name.placeholder = t === 'verzicht' ? 'z. B. Kein Kaffee' : 'z. B. Liegestütze';
    ok.className = 'btn ' + (t === 'verzicht' ? 'teal' : 'or');
    rest.replaceChildren(...(t === 'verzicht' ? (item ? [] : [field('Seit wann?', timeIn(start, v => start = v), 'Voreingestellt ist jetzt. Du kannst auch einen früheren Zeitpunkt wählen.')])
      : [h('section', { class: 'card', style: { gap: '4px' } }, h('h2', null, 'Was möchtest du messen?'), Object.entries(MEASURE).map(([k, x]) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: m[k], onchange: e => m[k] = e.target.checked }), h('b', null, x.name), h('span', { class: 'mut' }, x.ex))), h('p', { class: 'mut' }, 'Ohne Häkchen hältst du nur fest, dass du trainiert hast.'))]));
    risk();
  };
  const ok = btn(item ? 'Speichern' : 'Anlegen', '', async () => {
    const n = name.value.trim();
    if (!n) { err.textContent = 'Bitte gib einen Namen ein.'; name.focus(); return; }
    if (item) { item.name = n; if (t === 'sport') item.m = m; }
    else {
      if (t === 'verzicht' && (!isDT(start) || start > nowT())) { err.textContent = 'Bitte wähle einen gültigen Zeitpunkt, der nicht in der Zukunft liegt.'; return; }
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
let listN = 0; // wie viele Versuche in der Liste stehen
function pVerzicht(i) {
  const f = vInfo(i), g = gross(f.n), all = [...i.tries].reverse(), vis = all.slice(0, listN);
  const st = (d, l) => { const [t, s] = parts(d); return h('div', null, h('b', null, t ? tage(t) : dauer(d)), t > 0 && h('div', { style: { fontWeight: 600 } }, `${s} Std.`), h('span', { class: 'mut' }, l)); };
  return [bar(i.name, f.now ? `${i.tries.length}. Versuch, seit ${zeit(f.now.start)}` : 'Gerade Pause', '/', iconEdit(i)),
    h('main', null,
      h('div', { class: 'head c-t' }, f.now && h('b', { class: g[0].length > 3 ? 'long' : null }, g[0]), h('span', null, f.now ? [g[1], h('br'), g[2], ' geschafft'] : 'Pause')),
      h('p', null, f.line),
      RISK.test(i.name) && riskNote(),
      i.tries.length > 0 && vCurve(i),
      i.tries.length > 0 && h('div', { class: 'stats' }, st(f.best, 'Rekord'), f.avg != null && st(f.avg, 'im Schnitt'), st(f.total, 'insgesamt')),
      all.length > 0 && h('section', { class: 'card' }, h('h2', null, 'Einzelne Versuche'),
        vis.length > 0 && h('p', { class: 'mut' }, 'Tippe auf einen Versuch, um Zeiten oder Auslöser zu ändern.'),
        vis.length > 0 && h('div', { class: 'list' }, vis.map(t => link(`/i/${i.id}/v/${t.id}`, null, h('span', null, t.end ? `${dShort(t.start)} bis ${dShort(t.end)}` : 'seit ' + zeit(t.start), h('span', { class: 'mut', style: { display: 'block' } }, t.end ? t.reason : 'läuft gerade')), h('b', null, dauer(len(t)))))),
        listN < all.length && btn(listN ? `Alle ${all.length} anzeigen` : all.length > 20 ? 'Letzte 20 anzeigen' : 'Anzeigen', 'soft', () => { listN = listN ? Infinity : 20; again(); }),
        listN > 0 && btn('Einklappen', 'soft', () => { listN = 0; again(); })),
      h('div', { class: 'bottom' }, f.now ? btn('Rückfall eintragen', '', () => go(`/i/${i.id}/rueckfall`)) : btn('Neu starten', 'teal', () => go(`/i/${i.id}/neustart`)),
        f.now && h('p', { class: 'mut', style: { textAlign: 'center' } }, 'Deine bisherigen Tage bleiben gespeichert.')))];
}
function pNeustart(i) {
  if (running(i)) return pVerzicht(i);
  let start = nowT(); const last = i.tries.reduce((m, t) => t.end > m ? t.end : m, ''), err = h('p', { class: 'err', role: 'alert' });
  return [bar('Neu starten', i.name, '/i/' + i.id), h('main', null, field('Ab wann?', timeIn(start, v => start = v), 'Voreingestellt ist jetzt.'), err,
    h('div', { class: 'bottom' }, btn('Starten', 'teal', async () => {
      if (!isDT(start) || start > nowT() || start < last) { err.textContent = last ? `Der Start muss zwischen ${zeit(last)} und jetzt liegen.` : 'Der Start darf nicht in der Zukunft liegen.'; return; }
      i.tries.push({ id: uid(), start, end: null, reason: '' }); sortTries(i); await save(); back('/i/' + i.id); toast('Neuer Versuch läuft');
    })))];
}
const iconEdit = i => link(`/i/${i.id}/bearbeiten`, { class: 'icon plain', 'aria-label': 'Bearbeiten', style: { color: 'inherit' } }, icon('edit'));
function pRueckfall(i) {
  const t = running(i); if (!t) return pVerzicht(i);
  let end = nowT(), weiter = true;
  const reason = h('input', { type: 'text', maxlength: 200, autocomplete: 'off', placeholder: 'z. B. Stress' }), err = h('p', { class: 'err', role: 'alert' });
  const seg = h('div', { class: 'seg' }), draw = () => seg.replaceChildren(...[[true, 'Gleich neu'], [false, 'Erst Pause']].map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(weiter === v), onclick: () => { weiter = v; draw(); } }, l)));
  draw();
  return [bar('Rückfall eintragen', i.name, '/i/' + i.id), h('main', null,
    h('p', null, `Du hast ${dauer(len(t))} geschafft. Das kann dir keiner nehmen, die Zacke bleibt in deinem Verlauf.`),
    field('Wann war das?', timeIn(end, v => end = v), 'Voreingestellt ist jetzt.'), field('Was war der Auslöser? (freiwillig)', reason, 'So erkennst du mit der Zeit ein Muster.'),
    h('div', { class: 'field' }, h('span', { class: 'lab' }, 'Wie geht es weiter?'), seg), err,
    h('div', { class: 'bottom' }, btn('Eintragen', 'teal', async () => {
      if (!isDT(end) || end > nowT() || end < t.start) { err.textContent = `Der Zeitpunkt muss zwischen ${zeit(t.start)} und jetzt liegen.`; return; }
      t.end = end; t.reason = reason.value.trim();
      if (weiter) i.tries.push({ id: uid(), start: end, end: null, reason: '' });
      sortTries(i); await save(); back('/i/' + i.id); toast(weiter ? 'Neuer Versuch läuft' : 'Eingetragen');
    })))];
}
function pVersuch(i, t) {
  let start = t.start, end = t.end;
  const reason = h('input', { type: 'text', maxlength: 200, autocomplete: 'off', value: t.reason }), err = h('p', { class: 'err', role: 'alert' });
  return [bar('Versuch ändern', i.name, '/i/' + i.id), h('main', null, field('Beginn', timeIn(start, v => start = v)), t.end && field('Rückfall am', timeIn(end, v => end = v)), t.end && field('Auslöser', reason), err,
    h('div', { class: 'bottom' }, btn('Speichern', 'teal', async () => {
      const e = t.end ? end : null, bis = e || nowT();
      if (!isDT(start) || !isDT(bis) || bis > nowT() || start > bis) { err.textContent = 'Der Beginn muss vor dem Ende liegen, und beide dürfen nicht in der Zukunft sein.'; return; }
      if (i.tries.some(o => o !== t && start < (o.end || '9999') && (e || '9999') > o.start)) { err.textContent = 'Das überschneidet sich mit einem anderen Versuch.'; return; }
      t.start = start; t.end = e; if (e) t.reason = reason.value.trim();
      sortTries(i); await save(); back('/i/' + i.id);
    }), btn('Versuch löschen', 'danger', async () => {
      if (!await ask('Versuch löschen?', `${dauer(len(t))} verschwinden aus Verlauf und Rekord.`, 'Löschen', true)) return;
      i.tries = i.tries.filter(x => x !== t); await save(); back('/i/' + i.id);
    })))];
}
let period = 'e';
function groups(i) {
  if (period === 'e') return i.log.slice(-12).map(l => ({ key: l.date, logs: [l] }));
  const out = [], now = parse(today());
  if (period === 'w') { const mo = addDays(today(), -((now.getDay() + 6) % 7)); for (let k = 7; k >= 0; k--) { const a = addDays(mo, -7 * k), b = addDays(a, 7); out.push({ key: a, logs: i.log.filter(l => l.date >= a && l.date < b) }); } }
  else for (let k = 5; k >= 0; k--) { const a = iso(new Date(now.getFullYear(), now.getMonth() - k, 1)); out.push({ key: a, logs: i.log.filter(l => l.date.slice(0, 7) === a.slice(0, 7)) }); }
  while (out.length > 1 && !out[0].logs.length) out.shift();
  return out;
}
/* Sport: Jedes Training ist ein Punkt, die gestrichelte Linie ist der bisher höchste Wert. */
function chart(i, k, H) {
  const M1 = MEASURE[k], g = groups(i), v = g.map(x => M1.agg(x.logs.map(M1.get))), W = 320;
  const best = period === 'e' ? max(i.log.map(M1.get)) : max(v), m = best || 1, name = { e: k === 'time' ? 'Längste Zeit' : 'Bestleistung', w: 'Beste Woche', m: 'Bester Monat' }[period];
  const lab = s => period === 'm' ? MON[parse(s).getMonth()] : period === 'w' ? 'Woche ab ' + dShort(s) : dRel(s);
  const pt = v.map((x, n) => [v.length > 1 ? r1(8 + n / (v.length - 1) * (W - 16)) : W / 2, r1(H - x / m * H)]), many = v.length > 8;
  const info = h('p', { class: 'mut', 'aria-live': 'polite' }, period === 'e' ? 'Jeder Punkt ist ein Training. Tippe darauf für Einzelheiten.' : 'Tippe auf einen Punkt für Einzelheiten.');
  const pic = svg('svg', { class: 'curve o', viewBox: `-6 -28 332 ${H + 54}`, width: '100%', role: 'img', 'aria-label': g.map((x, n) => `${lab(x.key)}: ${M1.full(v[n])}`).join('; ') },
    svg('line', { x1: 0, x2: W, y1: H, y2: H, class: 'ax' }), svg('line', { x1: 0, x2: W, y1: 0, y2: 0, class: 'best' }),
    svg('text', { x: 0, y: -11 }, `${name}: ${M1.full(best)}`),
    pt.length > 1 && svg('path', { d: 'M' + pt.map(p => p.join(' ')).join('L'), class: 'l' }),
    pt.map((p, n) => svg('circle', { cx: p[0], cy: p[1], r: n === pt.length - 1 ? 6 : 4.5, class: 'p' })),
    pt.map((p, n) => (n === pt.length - 1 || !many || n % 2 === (pt.length - 1) % 2) && svg('text', { x: p[0], y: p[1] > H - 24 ? p[1] - 10 : p[1] + 20, 'text-anchor': 'middle', class: n === pt.length - 1 ? 'b' : null }, M1.show(v[n]))),
    svg('text', { x: 0, y: H + 20 }, lab(g[0].key)), g.length > 1 && svg('text', { x: W, y: H + 20, 'text-anchor': 'end' }, period === 'w' ? 'diese Woche' : lab(g.at(-1).key)));
  pic.addEventListener('pointerdown', e => {
    const b = pic.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 332 - 6, n = pt.reduce((a, p, j) => Math.abs(p[0] - x) < Math.abs(pt[a][0] - x) ? j : a, 0), r = lab(g[n].key);
    info.replaceChildren(h('b', null, r[0].toUpperCase() + r.slice(1)), ': ' + M1.full(v[n]));
  });
  return h('section', { class: 'card' }, h('h2', null, M1.title), pic, info);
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
    n > 0 && ms.map((x, q) => chart(i, x, q ? 90 : 120)), n > 0 && calendar(i),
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
      if (mode === 'add') { const neu = new Map(items.map(x => [x.id, x])), old = S.items.map(x => { const n = neu.get(x.id); neu.delete(x.id); return n ? merge(x, n) : x; }); S = { format: FORMAT, items: [...old, ...neu.values()] }; }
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
  else if (it?.type === 'verzicht') { const t = p[2] === 'v' && it.tries.find(x => x.id === p[3]); v = p[2] === 'rueckfall' ? pRueckfall(it) : p[2] === 'neustart' ? pNeustart(it) : t ? pVersuch(it, t) : pVerzicht(it); }
  else if (it) { const l = p[2] === 'e' && it.log.find(x => x.id === p[3]); v = p[2] === 'neu' ? pEintrag(it) : l ? pEintrag(it, l) : pSport(it); }
  else v = pHeute();
  $app.replaceChildren(...v.filter(Boolean));
}
addEventListener('hashchange', () => { showAll = false; listN = 0; render(); scrollTo(0, 0); });
/* Zähler aktuell halten: jede Minute und bei Rückkehr in die App, aber nie mitten in einem Formular. */
let shown = '';
const stand = () => today() + V().map(i => dauer(vInfo(i).n) + (vInfo(i).n < 1 ? parts(vInfo(i).n)[2] : '')).join();
function refresh() {
  if (document.hidden || $app.querySelector('main input') || document.querySelector('dialog')) return;
  const s = stand(); if (s !== shown) { shown = s; again(); }
}
document.addEventListener('visibilitychange', refresh); setInterval(refresh, 30000);

(async () => {
  try {
    const s = await kvGet('state'), m = await kvGet('meta');
    if (s) S = s; if (m) M = m;
    if ((S.format || 1) < 2) { // ab Version 1.2 mit Uhrzeit
      if (S.items.length) await kvSet({ vorVersion12: S });
      S = { format: FORMAT, items: S.items.map(i => i.type === 'verzicht' ? { ...i, tries: i.tries.map(t => ({ ...t, start: toDT(t.start), end: t.end && toDT(t.end) })) } : i) };
      if (S.items.length) await save();
    }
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
