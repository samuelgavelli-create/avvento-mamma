/* Calendario dell'Avvento — motore.
   Non serve modificarlo: i contenuti stanno in contenuti.js (window.CALENDARIO). */
(() => {
'use strict';

/* i contenuti possono arrivare in chiaro (window.CALENDARIO) o codificati (window.CALENDARIO_X) */
function decodifica(s) {
  try {
    const k = 'avvento-2026';
    const b = Uint8Array.from(atob(s), c => c.charCodeAt(0));
    for (let i = 0; i < b.length; i++) b[i] ^= k.charCodeAt(i % k.length) ^ ((i * 7) & 255);
    return JSON.parse(new TextDecoder().decode(b));
  } catch (e) { return {}; }
}
const C = window.CALENDARIO || (window.CALENDARIO_X ? decodifica(window.CALENDARIO_X) : {});
const GIORNI = C.giorni || {};
const CODICI = C.codici || {};
const Q = new URLSearchParams(location.search);
const impronta = s => { let x = 0x811c9dc5; for (const ch of String(s)) { x ^= ch.codePointAt(0); x = Math.imul(x, 0x01000193) >>> 0; } return x.toString(16); };
/* con "chiaveAnteprima" l'anteprima funziona solo con ?anteprima=CHIAVE giusta */
const ANTEPRIMA = !!window.AVVENTO_ANTEPRIMA || (Q.has('anteprima') && (!C.chiaveAnteprima || impronta(Q.get('anteprima')) === C.chiaveAnteprima));
const RIDOTTO = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ANNO = C.anno || new Date().getFullYear();
const DA = C.da || '';
const PER = C.per || '';
const ID = C.id || location.pathname.replace(/index\.html$/, '');
const HA25 = !!GIORNI[25];
const N = HA25 ? 25 : 24;
const GIOCHI = new Set(['albero', 'tombola', 'lanterna', 'acchiappa', 'differenze', 'quiz', 'piano', 'regalo', 'grattavinci', 'benzina', 'puzzle', 'memory', 'indovinello', 'impiccato', 'attraversa', 'lotteria']);

/* ---------- utilità ---------- */
function h(tag, props, ...figli) {
  const el = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [p, val] of Object.entries(v)) p.startsWith('--') ? el.style.setProperty(p, val) : (el.style[p] = val);
    } else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const f of figli.flat(Infinity)) {
    if (f == null || f === false) continue;
    el.append(f instanceof Node ? f : document.createTextNode(String(f)));
  }
  return el;
}
const attesa = ms => new Promise(r => setTimeout(r, ms));
const pad = n => String(n).padStart(2, '0');
const varCss = n => getComputedStyle(document.documentElement).getPropertyValue('--' + n).trim();
const vibra = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* niente */ } };
const mescola = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const SCUOTI = [{ transform: 'none' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(2px)' }, { transform: 'none' }];

function parseData(s) {
  if (s instanceof Date) return s;
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/);
  return m ? new Date(+m[1], m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0) : new Date(s);
}
const inizioGiorno = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const dataBreve = iso => { const d = new Date(iso); return `${d.getDate()} ${MESI[d.getMonth()].slice(0, 3)}`; };

function righe(testo) {
  const out = [];
  String(testo || '').split('\n').forEach((r, i) => { if (i) out.push(h('br')); out.push(r); });
  return out;
}
function paragrafi(testo, cls) {
  const box = h('div', { class: cls || 'testo' });
  String(testo || '').split(/\n\s*\n/).forEach(p => p.trim() && box.append(h('p', null, righe(p.trim()))));
  return box;
}

/* ---------- memoria (localStorage, in anteprima solo in RAM) ---------- */
const memoria = (() => {
  const pref = `avvento:${ID}:`;
  const ram = {};
  let ls = null;
  try { if (!ANTEPRIMA) { localStorage.setItem(pref + 't', '1'); localStorage.removeItem(pref + 't'); ls = localStorage; } } catch (e) { ls = null; }
  return {
    get(k, d) { try { const v = ls ? ls.getItem(pref + k) : ram[k]; return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { const s = JSON.stringify(v); try { if (ls) ls.setItem(pref + k, s); else ram[k] = s; } catch (e) { ram[k] = s; } },
    aggiungi(k, val) { const a = this.get(k, []); if (!a.includes(val)) { a.push(val); this.set(k, a); } },
    ha(k, val) { return this.get(k, []).includes(val); },
    svuota() { Object.keys(ram).forEach(k => delete ram[k]); if (ls) Object.keys(ls).filter(k => k.startsWith(pref)).forEach(k => ls.removeItem(k)); }
  };
})();

/* ---------- tempo ---------- */
let dataSim = null;
if (Q.get('data') && (ANTEPRIMA || !C.chiaveAnteprima)) dataSim = parseData(Q.get('data') + (Q.get('data').length <= 10 ? 'T12:00' : ''));
let tuttoAperto = ANTEPRIMA;

/* Ora sicura: si usa l'ora del server (non quella del telefono) e il fuso orario
   del calendario, così cambiare data o fuso sul telefono non sblocca niente.
   Senza connessione si arriva al massimo al giorno dell'ultima verifica. */
const FUSO = C.fuso || 'Europe/Rome';
const ORA_SICURA = C.oraSicura !== false;
let fmtFuso = null;
try { fmtFuso = new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }); } catch (e) { fmtFuso = null; }
function muro(ms) {
  if (!fmtFuso) return new Date(ms);
  const p = {};
  for (const x of fmtFuso.formatToParts(new Date(ms))) p[x.type] = +x.value;
  return new Date(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
}
let scarto = null;
function adesso() {
  if (dataSim) return new Date(dataSim);
  if (scarto !== null) return muro(Date.now() + scarto);
  const m = muro(Date.now());
  const v = ORA_SICURA ? memoria.get('oraVerificata', 0) : 0;
  if (v) { const fine = muro(v); fine.setHours(23, 59, 59, 999); if (m > fine) return fine; }
  return m;
}
async function sincronizzaOra() {
  if (dataSim || !ORA_SICURA || !/^https?:$/.test(location.protocol)) return;
  try {
    const r = await fetch(location.pathname + '?ora=' + Date.now(), { method: 'HEAD', cache: 'no-store' });
    const t = Date.parse(r.headers.get('Date') || '');
    if (isNaN(t)) return;
    scarto = t - Date.now();
    if (t > memoria.get('oraVerificata', 0)) memoria.set('oraVerificata', t);
    aggiornaTutto();
  } catch (e) { /* senza rete: resta il limite dell'ultima verifica */ }
}
const apertura = g => (GIORNI[g] && GIORNI[g].apre ? parseData(GIORNI[g].apre) : new Date(ANNO, 11, g));
const apribile = g => tuttoAperto || adesso() >= apertura(g);
const giornoOggi = () => { const a = adesso(); return a.getFullYear() === ANNO && a.getMonth() === 11 ? a.getDate() : 0; };
const prelancio = () => !tuttoAperto && adesso() < new Date(ANNO, 11, 1);
let aperti = new Set(memoria.get('aperti', []));
const salvaAperti = () => memoria.set('aperti', [...aperti]);

/* ---------- tema ---------- */
const radice = document.documentElement;
radice.dataset.tema = C.tema || 'bosco';
if (C.colori) for (const [k, v] of Object.entries(C.colori)) radice.style.setProperty('--' + k, v);
if (PER) document.title = `${C.sopra || "Il calendario dell'Avvento di"} ${PER}`;

/* ---------- icone ---------- */
const SVG = {
  portafoglio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7.5V18a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1v-3"/><path d="M20 12V9a1 1 0 0 0-1-1H6a2 2 0 0 1 0-4h11v4"/><path d="M20 12h-3a2 2 0 0 0 0 4h3z"/></svg>',
  suonoSi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  suonoNo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9.5l5 5M22 9.5l-5 5"/></svg>',
  chiave: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M10.8 12.2L20 3M16.5 6.5l3 3M14.2 8.8l2 2"/></svg>',
  chiudi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  lucchetto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2.5" fill="currentColor" fill-opacity=".25"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  condividi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M7 11H5v10h14V11h-2"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
  pausa: '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>',
  fiocco: '<svg viewBox="0 0 160 112" aria-hidden="true"><defs><linearGradient id="avv-fg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--nastro-chiaro)"/><stop offset=".55" style="stop-color:var(--nastro)"/><stop offset="1" style="stop-color:var(--nastro-scuro)"/></linearGradient></defs><path d="M76 60L53 108l12-6 7 9 16-49z" style="fill:var(--nastro-scuro)"/><path d="M84 60l23 48-12-6-7 9-16-49z" style="fill:var(--nastro)"/><path d="M80 52C58 14 14 10 14 40c0 26 36 26 66 12z" fill="url(#avv-fg)"/><path d="M80 52c22-38 66-42 66-12 0 26-36 26-66 12z" fill="url(#avv-fg)"/><path d="M80 52C64 30 36 26 32 42c6 10 28 14 48 10z" style="fill:var(--nastro-scuro)" opacity=".42"/><path d="M80 52c16-22 44-26 48-10-6 10-28 14-48 10z" style="fill:var(--nastro-scuro)" opacity=".42"/><rect x="68" y="40" width="24" height="25" rx="8" fill="url(#avv-fg)" style="stroke:var(--nastro-scuro)" stroke-opacity=".45"/></svg>'
};
const MOTIVI = [
  '<svg viewBox="0 0 24 24"><path d="M12 2l2.6 6.3 6.8.5-5.2 4.4 1.6 6.6L12 16.3l-5.8 3.5 1.6-6.6-5.2-4.4 6.8-.5z" fill="currentColor"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M12 5.5L9.8 3.3M12 5.5l2.2-2.2M12 18.5l-2.2 2.2M12 18.5l2.2 2.2"/></svg>',
  '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 13c-2-4-6-5-9-4 1 1 1 3 0 4 2 0 3 1 3 3 1-1 3-1 4 0 0-1 1-2 2-3zM12 13c2-4 6-5 9-4-1 1-1 3 0 4-2 0-3 1-3 3-1-1-3-1-4 0 0-1-1-2-2-3z"/><circle cx="10.4" cy="12.2" r="1.7"/><circle cx="13.6" cy="12.2" r="1.7"/><circle cx="12" cy="9.8" r="1.7"/></svg>'
];
const SVG_SPRITZ = '<svg viewBox="0 0 40 48" aria-hidden="true"><path d="M9 5h22l-1.4 14c-.6 6-4.6 9.4-9.6 9.4S11 25 10.4 19z" fill="rgba(255,255,255,.55)" stroke="#7a3a12" stroke-width="1.4"/><path d="M10.1 12h19.8l-.9 7c-.6 5.2-4 8.1-9 8.1s-8.4-2.9-9-8.1z" fill="#f2611c"/><rect x="13" y="14" width="4" height="4" rx="1" fill="rgba(255,255,255,.7)"/><rect x="20" y="16" width="4" height="4" rx="1" fill="rgba(255,255,255,.6)" transform="rotate(14 22 18)"/><path d="M24 2l-3 24" stroke="#2b8a3e" stroke-width="1.8" stroke-linecap="round"/><circle cx="30" cy="9" r="5.2" fill="#ffb347" stroke="#ea7a00" stroke-width="1.3"/><path d="M30 4.6v8.8M25.6 9h8.8M27 6l6 6M33 6l-6 6" stroke="#ea7a00" stroke-width=".7"/><rect x="19" y="28" width="2" height="12" fill="#7a3a12" opacity=".55"/><ellipse cx="20" cy="41.5" rx="8" ry="2.2" fill="#7a3a12" opacity=".55"/></svg>';
const SVG_BISCOTTO = '<svg viewBox="0 0 200 224"><defs><linearGradient id="bz" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d98a45"/><stop offset="1" stop-color="#b8682c"/></linearGradient></defs>'
  + '<g fill="url(#bz)" stroke="#8a4a1c" stroke-width="3" stroke-linejoin="round">'
  + '<g data-pezzo="gamba-s"><rect x="60" y="138" width="34" height="72" rx="17" transform="rotate(12 77 174)"/><path d="M58 196l6 4 6-4 6 4 6-4 6 4" transform="rotate(12 77 174)" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g>'
  + '<g data-pezzo="gamba-d"><rect x="106" y="138" width="34" height="72" rx="17" transform="rotate(-12 123 174)"/><path d="M106 196l6 4 6-4 6 4 6-4 6 4" transform="rotate(-12 123 174)" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g>'
  + '<g data-pezzo="braccio-s"><rect x="14" y="88" width="62" height="32" rx="16" transform="rotate(20 45 104)"/><path d="M24 94l-4 6 4 6-4 6 4 6" transform="rotate(20 45 104)" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g>'
  + '<g data-pezzo="braccio-d"><rect x="124" y="88" width="62" height="32" rx="16" transform="rotate(-20 155 104)"/><path d="M176 94l4 6-4 6 4 6-4 6" transform="rotate(-20 155 104)" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g>'
  + '<g data-pezzo="busto"><rect x="62" y="74" width="76" height="90" rx="32"/></g>'
  + '<g data-pezzo="testa"><circle cx="100" cy="46" r="34"/><circle cx="88" cy="40" r="4.5" fill="#fff" stroke="none"/><circle cx="112" cy="40" r="4.5" fill="#fff" stroke="none"/><circle cx="80" cy="54" r="5" fill="#f08a8a" stroke="none" opacity=".7"/><circle cx="120" cy="54" r="5" fill="#f08a8a" stroke="none" opacity=".7"/><path d="M87 55q13 12 26 0" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/></g>'
  + '</g><g data-pezzo="busto-deco"><circle cx="100" cy="96" r="6" fill="#e03131"/><circle cx="100" cy="118" r="6" fill="#fff"/><circle cx="100" cy="140" r="6" fill="#2f9e44"/>'
  + '<path d="M84 80l8 6 8-6 8 6 8-6" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g></svg>';
const ICONE = { albero: '🎄', tombola: '🎱', lanterna: '🏮', acchiappa: '🎟️', differenze: '🔎', piano: '🎹', regalo: '🎁', benzina: '⛽', puzzle: '🧩', lotteria: '🎟️', attraversa: '🎮', impiccato: '🍪', scherzo: '🤔', grattavinci: '🎰', frase: '✨', lettera: '💌', foto: '📷', buono: '🎟️', uscita: '📍', quiz: '❓', memory: '🃏', indovinello: '🔍', audio: '🎧', video: '🎬', musica: '🎵' };
const TITOLI = { albero: "L'albero dei 24 giorni", tombola: 'La tombola di Natale', lanterna: 'La notte più lunga', acchiappa: 'Acchiappa la fortuna', differenze: 'Trova le differenze', piano: 'Suona con me', regalo: "Dov'è il regalo?", benzina: 'Fai il pieno!', puzzle: 'Puzzle', lotteria: 'Lotteria di Natale', attraversa: 'Attraversa la strada', impiccato: 'Indovina la frase', scherzo: 'Chi è questa?', grattavinci: 'Gratta e vinci', frase: 'Un pensiero per te', lettera: 'Una lettera per te', foto: 'Un ricordo', buono: 'Un buono tutto per te', uscita: 'Si esce!', quiz: 'Quiz', memory: 'Memory', indovinello: 'Indovinello', audio: 'Ascolta', video: 'Guarda', musica: 'Una canzone per te' };

/* ---------- suoni (sintetizzati, nessun file) ---------- */
const Suono = (() => {
  let ctx = null, master = null, rum = null;
  let attivo = memoria.get('suono', C.suono !== false);
  function ac() {
    if (!attivo) return null;
    try {
      if (!ctx) {
        const A = window.AudioContext || window.webkitAudioContext;
        if (!A) return null;
        ctx = new A(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    } catch (e) { return null; }
  }
  function tono(f, dopo, dur, vol = 0.2, tipo = 'sine', fFine) {
    const c = ac(); if (!c) return;
    const t = c.currentTime + dopo, o = c.createOscillator(), g = c.createGain();
    o.type = tipo; o.frequency.setValueAtTime(f, t);
    if (fFine) o.frequency.exponentialRampToValueAtTime(fFine, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function rumore(dopo, dur, vol = 0.2, freq = 2000, q = 1, tipoF = 'bandpass') {
    const c = ac(); if (!c) return;
    const t = c.currentTime + dopo;
    if (!rum) { rum = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = rum.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = rum; f.type = tipoF; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  function nota(f, dopo = 0, dur = 1.2) {
    const era = attivo; attivo = true; const c = ac(); attivo = era; if (!c) return;
    const t = c.currentTime + dopo;
    [[1, 0.22, 'triangle'], [2, 0.06, 'sine'], [3, 0.025, 'sine']].forEach(([m, v, tipo]) => {
      const o = c.createOscillator(), g = c.createGain(); o.type = tipo; o.frequency.value = f * m;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006);
      g.gain.exponentialRampToValueAtTime(v * 0.35, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
    });
  }
  function campana(f, dopo, vol = 0.12) { tono(f, dopo, 1.6, vol); tono(f * 2.76, dopo, 0.5, vol * 0.35); tono(f * 5.4, dopo, 0.25, vol * 0.15); }
  return {
    nota,
    tick: () => tono(1400, 0, 0.05, 0.05, 'triangle'),
    bussa: () => { tono(150, 0, 0.14, 0.35, 'sine', 70); rumore(0, 0.07, 0.12, 400, 0.8, 'lowpass'); tono(140, 0.13, 0.12, 0.25, 'sine', 70); },
    strappo: () => { rumore(0, 0.22, 0.22, 2600, 0.7); rumore(0.06, 0.18, 0.14, 4200, 1.2); },
    campanella: () => [1318.5, 1568, 2093].forEach((f, i) => campana(f, i * 0.08)),
    vittoria: () => [1046.5, 1318.5, 1568, 2093].forEach((f, i) => campana(f, i * 0.11, 0.1)),
    giusto: () => { campana(1568, 0, 0.1); campana(2093, 0.09, 0.1); },
    errore: () => tono(220, 0, 0.2, 0.12, 'triangle', 150),
    forbici: () => { rumore(0, 0.05, 0.25, 5000, 2, 'highpass'); rumore(0.11, 0.05, 0.25, 5000, 2, 'highpass'); },
    grattino: () => rumore(0, 0.06, 0.05, 3500, 0.6),
    timbro: () => { tono(110, 0, 0.12, 0.4, 'sine', 60); rumore(0, 0.08, 0.2, 800, 0.5, 'lowpass'); },
    get attivo() { return attivo; },
    imposta(v) { attivo = v; memoria.set('suono', v); }
  };
})();

/* ---------- effetti: coriandoli e scintille ---------- */
const FX = (() => {
  const cv = h('canvas', { class: 'fx', 'aria-hidden': 'true' });
  const c = cv.getContext('2d');
  let P = [], raf = 0, w = 0, hh = 0;
  function dim() { const dpr = Math.min(2, devicePixelRatio || 1); w = innerWidth; hh = innerHeight; cv.width = w * dpr; cv.height = hh * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0); }
  function stella(x, y, r) { c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * 0.38 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } c.closePath(); c.fill(); }
  function giro() {
    c.clearRect(0, 0, w, hh);
    P = P.filter(p => p.vita > 0 && p.y < hh + 40);
    for (const p of P) {
      p.vx *= p.att; p.vy = p.vy * p.att + p.g; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.vita -= p.dec;
      c.globalAlpha = Math.max(0, Math.min(1, p.vita * 1.6)); c.fillStyle = p.col;
      if (p.stella) stella(p.x, p.y, p.s * (0.65 + 0.35 * Math.sin(p.rot * 3)));
      else { c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.scale(1, Math.cos(p.rot * 2.3)); c.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); c.restore(); }
    }
    c.globalAlpha = 1;
    raf = P.length ? requestAnimationFrame(giro) : 0;
  }
  function aggiungi(arr) { P.push(...arr); if (!raf) raf = requestAnimationFrame(giro); }
  const colori = () => [varCss('oro-1'), varCss('oro-2'), varCss('accento'), varCss('luce'), '#ffffff'];
  const scegli = a => a[Math.floor(Math.random() * a.length)];
  return {
    cv, dim,
    coriandoli(x, y, o = {}) {
      const col = colori(), n = RIDOTTO ? 10 : (o.n || 60);
      const amp = (o.ampiezza ?? 110) * Math.PI / 180, base = (o.angolo ?? -90) * Math.PI / 180;
      aggiungi(Array.from({ length: n }, () => {
        const a = base + (Math.random() - 0.5) * amp, v = (o.forza || 9) * (0.45 + Math.random() * 0.75);
        return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0.22, att: 0.985, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, vita: 1, dec: 0.006 + Math.random() * 0.006, s: 6 + Math.random() * 6, col: scegli(col), stella: Math.random() < 0.2 };
      }));
    },
    scintille(x, y, n = 18) {
      const col = [varCss('oro-1'), varCss('luce'), '#ffffff'];
      aggiungi(Array.from({ length: RIDOTTO ? 4 : n }, () => {
        const a = Math.random() * Math.PI * 2, v = 1 + Math.random() * 3.5;
        return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, g: 0.05, att: 0.95, rot: Math.random() * 6, vr: 0.15, vita: 1, dec: 0.02 + Math.random() * 0.02, s: 3 + Math.random() * 4, col: scegli(col), stella: true };
      }));
    },
    pioggia() {
      const col = colori();
      aggiungi(Array.from({ length: RIDOTTO ? 20 : 170 }, () => ({ x: Math.random() * w, y: -20 - Math.random() * hh * 0.7, vx: (Math.random() - 0.5) * 1.5, vy: 2 + Math.random() * 3, g: 0.04, att: 0.995, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.25, vita: 1.7, dec: 0.003, s: 7 + Math.random() * 6, col: scegli(col), stella: Math.random() < 0.25 })));
    }
  };
})();

/* ---------- neve di sottofondo ---------- */
const Neve = (() => {
  const cv = h('canvas', { class: 'neve', 'aria-hidden': 'true' });
  const c = cv.getContext('2d');
  let F = [], raf = 0, w = 0, hh = 0, attiva = false;
  const nuovo = ovunque => ({ x: Math.random() * w, y: ovunque ? Math.random() * hh : -8, r: 0.8 + Math.random() * 2.1, v: 0.22 + Math.random() * 0.55, o: Math.random() * 6.28, a: 0.3 + Math.random() * 0.5 });
  function dim() {
    const dpr = Math.min(2, devicePixelRatio || 1); w = innerWidth; hh = innerHeight;
    cv.width = w * dpr; cv.height = hh * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
    F = Array.from({ length: Math.round(Math.min(65, (w * hh) / 12000)) }, () => nuovo(true));
  }
  function giro() {
    c.clearRect(0, 0, w, hh); c.fillStyle = varCss('neve') || '#fff';
    for (const f of F) {
      f.y += f.v; f.o += 0.01; f.x += Math.sin(f.o) * 0.3;
      if (f.y > hh + 5) Object.assign(f, nuovo(false));
      c.globalAlpha = f.a; c.beginPath(); c.arc(f.x, f.y, f.r, 0, 6.283); c.fill();
    }
    raf = requestAnimationFrame(giro);
  }
  return {
    cv, dim,
    avvia() { if (RIDOTTO || C.neve === false) return; attiva = true; dim(); if (!raf) raf = requestAnimationFrame(giro); },
    pausa(si) { if (!attiva) return; if (si) { cancelAnimationFrame(raf); raf = 0; } else if (!raf) raf = requestAnimationFrame(giro); }
  };
})();

/* ---------- disposizione delle porte: [colonna, riga, larghezza, altezza] ---------- */
const MAPPA = {
  7: [1, 1, 1, 1], 13: [2, 1, 1, 1], 2: [3, 1, 2, 1],
  19: [1, 2, 1, 2], 5: [2, 2, 1, 1], 11: [3, 2, 1, 1], 16: [4, 2, 1, 1],
  9: [2, 3, 2, 1], 22: [4, 3, 1, 1],
  1: [1, 4, 1, 1], 24: [2, 4, 2, 2], 14: [4, 4, 1, 2],
  17: [1, 5, 1, 1],
  3: [1, 6, 1, 1], 20: [2, 6, 1, 1], 6: [3, 6, 1, 1], 21: [4, 6, 1, 2],
  4: [1, 7, 1, 1], 12: [2, 7, 1, 1], 15: [3, 7, 1, 1],
  23: [1, 8, 1, 1], 18: [2, 8, 1, 1], 8: [3, 8, 1, 1], 10: [4, 8, 1, 1],
  25: [1, 9, 4, 1]
};
const CERNIERE = ['sx', 'dx', 'su', 'sx', 'dx', 'sx', 'su'];
const POSIZIONI = ['c', 'tl', 'br', 'c', 'bl', 'tr', 'c', 'br'];
const OPPOSTA = { tl: 'br', br: 'tl', tr: 'bl', bl: 'tr', c: 'br' };

function cerniera(g) {
  if (g >= 24) return 'doppia';
  const [, , w, hh] = MAPPA[g];
  if (w > 1) return g % 2 ? 'su' : 'dx';
  if (hh > 1) return g % 2 ? 'sx' : 'dx';
  return CERNIERE[g % CERNIERE.length];
}
const posNumero = g => { const [, , w, hh] = MAPPA[g]; return w > 1 || hh > 1 || g >= 24 ? 'c' : POSIZIONI[g % POSIZIONI.length]; };
const rotazione = g => (((g * 37) % 11) - 5) * 0.9;
const contenuto = g => GIORNI[g] || null;
const tipoDi = d => (!d ? null : Array.isArray(d) ? tipoDi(d[0]) : d.blocchi ? tipoDi(d.blocchi[0]) : d.tipo || 'frase');
const iconaDi = g => { const d = contenuto(g); return (d && (d.icona || ICONE[tipoDi(d)])) || '🎁'; };

/* rotazione di un'anta nel verso giusto (gradi positivi = si apre) */
function ruota(anta, porta) {
  const cer = porta.dataset.cerniera;
  if (anta.classList.contains('meta-sx') || cer === 'sx') return d => `rotateY(${-d}deg)`;
  if (anta.classList.contains('meta-dx') || cer === 'dx') return d => `rotateY(${d}deg)`;
  return d => `rotateX(${d}deg)`;
}

/* ---------- struttura della pagina ---------- */
const app = h('main', { class: 'app' });
const statoEl = h('p', { class: 'stato', 'aria-live': 'polite' });
const sottoEl = h('p', { class: 'sotto' });
const btnSuono = h('button', { class: 'btn-icona', type: 'button' });
const btnCodici = Object.keys(CODICI).length ? h('button', { class: 'btn-icona', type: 'button', 'aria-label': 'Ho un codice segreto', html: SVG.chiave }) : null;
const badgePf = h('span', { class: 'pf-badge', hidden: true });
const btnPortafoglio = h('button', { class: 'btn-icona pf-btn', type: 'button', 'aria-label': 'Portafoglio dei buoni' }, h('span', { html: SVG.portafoglio, style: { display: 'grid' } }), badgePf);
const testata = h('header', { class: 'testata' },
  h('div', null, h('p', { class: 'per' }, C.sopra || "Il calendario dell'Avvento di"), h('h1', { class: 'nome' }, PER), statoEl, sottoEl),
  h('div', { class: 'comandi' }, btnPortafoglio, btnSuono, btnCodici));
const tavola = h('div', { class: 'tavola' + (HA25 ? ' con-natale' : '') });
const wrap = h('div', { class: 'tavola-wrap' }, tavola);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const btnInstalla = h('button', { class: 'btn-testo', type: 'button', hidden: true }, 'Mettilo nella schermata Home');
const piede = h('footer', { class: 'piede' }, (C.piede || DA) ? h('p', null, C.piede || `Con affetto, ${DA}`) : null, btnInstalla);
app.append(testata, wrap, piede);

const velo = h('div', { class: 'velo' });
const chiudiBtn = h('button', { class: 'chiudi', type: 'button', 'aria-label': 'Chiudi', html: SVG.chiudi });
const dataEl = h('p', { class: 'scheda-data' });
const titoloEl = h('h2', { class: 'scheda-titolo', id: 'avv-titolo' });
const corpo = h('div', { class: 'scheda-corpo' });
const testaEl = h('div', { class: 'scheda-testa' }, dataEl, titoloEl);
const scheda = h('div', { class: 'scheda', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'avv-titolo' }, chiudiBtn, testaEl, corpo);
const palco = h('div', { class: 'palco', hidden: true }, scheda);
const foglio = h('div', { class: 'foglio', role: 'dialog', 'aria-modal': 'true' });
const avvisoEl = h('div', { class: 'avviso', role: 'status' });

document.body.append(Neve.cv, app, velo, palco, foglio, avvisoEl, FX.cv);

function aggiornaBtnSuono() {
  btnSuono.innerHTML = Suono.attivo ? SVG.suonoSi : SVG.suonoNo;
  btnSuono.setAttribute('aria-label', Suono.attivo ? 'Disattiva i suoni' : 'Attiva i suoni');
}
btnSuono.addEventListener('click', () => { Suono.imposta(!Suono.attivo); aggiornaBtnSuono(); Suono.tick(); });
aggiornaBtnSuono();

let timerAvviso = 0;
function avviso(testo, durata = 2800) {
  avvisoEl.textContent = testo; avvisoEl.classList.add('visibile');
  clearTimeout(timerAvviso); timerAvviso = setTimeout(() => avvisoEl.classList.remove('visibile'), durata);
}

/* ---------- porte ---------- */
function facciaFronte(g, meta) {
  const pos = posNumero(g);
  const parti = [h('span', { class: 'numero', 'data-pos': pos, style: { '--rot': rotazione(g) + 'deg' } }, String(g))];
  if (g === 24) parti.push(h('span', { class: 'etichetta' }, 'Vigilia'));
  if (g === 25) parti.push(h('span', { class: 'etichetta' }, 'Natale'));
  if (!meta && g % 3 === 0 && pos !== 'c') parti.push(h('span', { class: 'motivo', 'data-pos': OPPOSTA[pos], html: MOTIVI[(g / 3) % MOTIVI.length] }));
  return h('span', { class: 'faccia fronte' }, meta ? h('span', { class: 'numero-intero' }, parti) : parti);
}

function creaPorta(g) {
  const [c, r, w, hh] = MAPPA[g];
  const cer = cerniera(g);
  const anta = cls => h('span', { class: 'anta' + (cls ? ' ' + cls : '') }, facciaFronte(g, !!cls), h('span', { class: 'faccia retro' }));
  const el = h('div', { class: 'porta', role: 'button', tabindex: '0', 'data-g': g, 'data-cerniera': cer, style: { gridArea: `${r} / ${c} / span ${hh} / span ${w}` } },
    h('span', { class: 'vano' }, h('span', { class: 'bagliore' }), h('span', { class: 'icona', 'aria-hidden': 'true' }, iconaDi(g))),
    cer === 'doppia' ? [anta('meta-sx'), anta('meta-dx'), h('span', { class: 'sigillo-porta', 'aria-hidden': 'true' })] : anta());
  el.addEventListener('click', () => tocca(g, el));
  el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tocca(g, el); } });
  return el;
}

const porte = {};
for (let g = 1; g <= N; g++) { porte[g] = creaPorta(g); tavola.append(porte[g]); }

function aggiornaPorte() {
  const oggi = giornoOggi();
  for (let g = 1; g <= N; g++) {
    const el = porte[g], ap = aperti.has(g);
    el.classList.toggle('aperta', ap);
    el.classList.toggle('oggi', g === oggi && !ap && apribile(g) && !prelancio());
    el.querySelector('.icona').textContent = iconaDi(g);
    el.setAttribute('aria-label', `Casella ${g}` + (ap ? ', già aperta' : apribile(g) ? '' : ', non ancora'));
  }
}

function aggiornaStato() {
  const ora = adesso(), d1 = new Date(ANNO, 11, 1), natale = new Date(ANNO, 11, 25);
  const g = giornoOggi();
  let stato = '', sotto = '';
  if (tuttoAperto && ANTEPRIMA) stato = 'Anteprima: puoi aprire tutte le caselle.';
  else if (ora < d1) stato = 'Si comincia il 1° dicembre.';
  else if (g >= 1 && g <= 25) {
    if (g === 25) stato = 'Buon Natale!';
    else if (aperti.has(g)) stato = g === 24 ? (HA25 ? 'Domani ultima casella: Natale.' : 'Hai aperto anche l’ultima. Buon Natale!') : `Hai aperto la casella di oggi. Domani tocca alla ${g + 1}.`;
    else stato = `Oggi si apre la casella ${g}.`;
  } else stato = 'Buone feste! Puoi riaprire tutte le caselle quando vuoi.';
  const mancano = Math.round((inizioGiorno(natale) - inizioGiorno(ora)) / 864e5);
  if (mancano > 0 && mancano <= 30) sotto = mancano === 1 ? 'Natale è domani' : `Natale tra ${mancano} giorni`;
  statoEl.textContent = stato; sottoEl.textContent = sotto;
}

function testoAttesa(g) {
  const ap = apertura(g);
  const giorni = Math.round((inizioGiorno(ap) - inizioGiorno(adesso())) / 864e5);
  if (giorni <= 0) return `Si apre alle ${pad(ap.getHours())}:${pad(ap.getMinutes())}`;
  if (giorni === 1) return 'Si apre domani. Pazienza!';
  return `Si apre tra ${giorni} giorni`;
}

/* audio con autoplay: parte nel momento del tocco (i telefoni lo permettono solo così) */
let audioAuto = null;
function primoAudio(d) {
  if (!d) return null;
  if (Array.isArray(d)) return d.map(primoAudio).find(Boolean) || null;
  if (d.blocchi) return d.blocchi.map(primoAudio).find(Boolean) || null;
  return d.tipo === 'audio' && d.autoplay && d.src ? d : null;
}
function preparaAudio(d) {
  const a = primoAudio(d);
  if (!a) return;
  try {
    audioAuto = new Audio(a.src);
    audioAuto.preload = 'auto'; audioAuto.loop = !!a.ripeti; audioAuto.dataset.src = a.src;
    const p = audioAuto.play(); if (p) p.catch(() => {});
  } catch (e) { audioAuto = null; }
}

/* video con autoplay: si sblocca nel momento del tocco (play+pausa) e parte quando la scheda è aperta */
let videoAuto = null;
function primoVideo(d) {
  if (!d) return null;
  if (Array.isArray(d)) return d.map(primoVideo).find(Boolean) || null;
  if (d.blocchi) return d.blocchi.map(primoVideo).find(Boolean) || null;
  return d.tipo === 'video' && d.autoplay && d.src && !d.youtube ? d : null;
}
function preparaVideo(d) {
  videoAuto = null;
  const v = primoVideo(d);
  if (!v || primoAudio(d)) return; /* con un audio automatico nella stessa casella vince l'audio */
  try {
    const el = h('video', { src: v.src, playsinline: true, preload: 'auto' });
    el.playsInline = true; el.dataset.src = v.src;
    const p = el.play(); if (p) p.catch(() => {});
    el.pause();
    videoAuto = el;
  } catch (e) { videoAuto = null; }
}
function avviaVideo(v, cornice) {
  if (!v.isConnected) return;
  try { v.currentTime = 0; } catch (e) { /* niente */ }
  const p = v.play();
  if (!p) return;
  p.catch(() => {
    /* se il telefono non lo permette con l'audio, parte muto con un tasto per l'audio */
    v.muted = true;
    v.play().then(() => {
      const b = h('button', { class: 'v-audio', type: 'button' }, '🔊 Tocca per sentire');
      b.addEventListener('click', () => { v.muted = false; b.remove(); });
      v.addEventListener('volumechange', () => { if (!v.muted) b.remove(); });
      cornice.append(b);
    }).catch(() => {});
  });
}

let occupato = false;
function tocca(g, el) {
  if (occupato || incartoAttivo) return;
  if (!apribile(g)) return portaChiusa(g, el);
  const d = contenuto(g);
  if (!d) return portaVuota(el);
  Suono.tick();
  preparaAudio(d);
  preparaVideo(d);
  if (aperti.has(g)) return apriScheda({ g, d, da: el.querySelector('.vano') });
  apriPorta(g, el, d);
}

function scuotiAnta(el, ampiezze = [0, 8, 1, 6, 0, 3, 0], durata = 520) {
  return Promise.all([...el.querySelectorAll('.anta')].map(a => {
    const r = ruota(a, el);
    return a.animate(ampiezze.map(v => ({ transform: r(v) })), { duration: RIDOTTO ? 1 : durata, easing: 'ease-out' }).finished;
  }));
}

function portaChiusa(g, el) {
  Suono.bussa(); vibra([25, 40, 25]);
  scuotiAnta(el);
  const l = h('span', { class: 'lucchetto', html: SVG.lucchetto });
  el.append(l);
  l.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1.12)', offset: 0.3 }, { opacity: 1, transform: 'scale(1)', offset: 0.75 }, { opacity: 0, transform: 'scale(.9)' }], { duration: 1300, easing: 'ease-out' }).onfinish = () => l.remove();
  const soloRete = !dataSim && ORA_SICURA && scarto === null && muro(Date.now()) >= apertura(g);
  avviso(soloRete ? 'Collegati a internet per aprire questa casella' : testoAttesa(g));
}

function portaVuota(el) {
  Suono.bussa();
  scuotiAnta(el, [0, 22, 18, 0], 800);
  avviso('Questa sorpresa sta arrivando. Torna più tardi!');
}

async function apriPorta(g, el, d) {
  occupato = true;
  const ante = [...el.querySelectorAll('.anta')];
  const vano = el.querySelector('.vano');
  const dur = RIDOTTO ? 250 : 1150;
  el.classList.add('in-apertura'); el.classList.remove('oggi');
  Suono.strappo(); vibra(12);
  const sig = el.querySelector('.sigillo-porta');
  if (sig) sig.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.35)', opacity: 1, offset: 0.4 }, { transform: 'scale(.2)', opacity: 0 }], { duration: dur * 0.3, fill: 'forwards' });
  const anims = ante.map(a => {
    const r = ruota(a, el);
    return a.animate([
      { transform: r(0), easing: 'ease-out' },
      { transform: r(13), offset: 0.16, easing: 'ease-in' },
      { transform: r(7), offset: 0.26, easing: 'cubic-bezier(.15,.7,.3,1)' },
      { transform: r(118), offset: 0.7, easing: 'ease-in-out' },
      { transform: r(70), offset: 0.87, easing: 'ease-in-out' },
      { transform: r(76) }
    ], { duration: dur, fill: 'forwards', delay: sig ? dur * 0.15 : 0 });
  });
  const bag = vano.querySelector('.bagliore'), ico = vano.querySelector('.icona');
  const extra = sig ? dur * 0.15 : 0;
  bag.animate([{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1, offset: 0.6 }, { opacity: 0.55 }], { duration: dur + extra, fill: 'forwards' });
  ico.animate([{ opacity: 0, transform: 'scale(.3)' }, { opacity: 0, transform: 'scale(.3)', offset: 0.35 }, { opacity: 1, transform: 'scale(1.18)', offset: 0.72 }, { opacity: 1, transform: 'scale(1)' }], { duration: dur + extra, fill: 'forwards' });
  setTimeout(() => {
    Suono.campanella();
    const r = vano.getBoundingClientRect();
    FX.scintille(r.left + r.width / 2, r.top + r.height / 2, g >= 24 ? 40 : 22);
  }, extra + dur * 0.38);
  await Promise.all(anims.map(a => a.finished));
  aperti.add(g); salvaAperti();
  el.classList.add('aperta'); el.classList.remove('in-apertura');
  [...ante, bag, ico, sig].forEach(x => x && x.getAnimations().forEach(a => a.cancel()));
  aggiornaStato();
  if (g >= 24) { FX.pioggia(); Suono.vittoria(); }
  await attesa(RIDOTTO ? 30 : 140);
  occupato = false;
  apriScheda({ g, d, da: vano, nuovo: true });
}

/* ---------- scheda: vola fuori dalla porta ---------- */
let schedaAperta = null, inChiusura = false;

function apriScheda(o) {
  if (schedaAperta) return;
  occupato = true;
  schedaAperta = o;
  const d = o.d;
  const tipo = tipoDi(d);
  dataEl.textContent = o.codice ? 'Codice segreto' : `${o.g} dicembre`;
  titoloEl.textContent = (Array.isArray(d) ? d[0] && d[0].titolo : d.titolo) || TITOLI[tipo] || 'Una sorpresa';
  corpo.replaceChildren(); corpo.scrollTop = 0;
  const hooks = [];
  renderBlocco(d, { chiave: o.codice ? 'c:' + o.codice : 'g' + o.g, g: o.g, hooks, contenitore: corpo });

  palco.hidden = false; velo.classList.add('attivo'); document.body.classList.add('bloccato');
  scheda.classList.add('volo');
  const fin = scheda.getBoundingClientRect();
  const ini = o.da && o.da.isConnected ? o.da.getBoundingClientRect() : { left: innerWidth / 2 - 30, top: innerHeight / 2 - 30, width: 60, height: 60 };
  const a = scheda.animate([
    { transform: `translate(${ini.left - fin.left}px, ${ini.top - fin.top}px) scale(${ini.width / fin.width}, ${ini.height / fin.height})`, opacity: 0.4 },
    { opacity: 1, offset: 0.35 },
    { transform: 'none', opacity: 1 }
  ], { duration: RIDOTTO ? 1 : 560, easing: 'cubic-bezier(.2,.85,.25,1)' });
  try { history.pushState({ avvento: 'scheda' }, ''); } catch (e) { /* niente */ }
  a.finished.then(() => {
    scheda.classList.remove('volo');
    [testaEl, corpo, chiudiBtn].forEach(x => x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 }));
    hooks.forEach(fn => fn());
    if (o.nuovo && o.codice) { const r = scheda.getBoundingClientRect(); FX.coriandoli(r.left + r.width / 2, r.top + 40, { n: 80, ampiezza: 160 }); }
    occupato = false;
    chiudiBtn.focus({ preventScroll: true });
  });
}

function chiudiScheda(daStoria) {
  if (!schedaAperta || inChiusura) return;
  inChiusura = true;
  aggiornaBadge();
  const o = schedaAperta;
  corpo.querySelectorAll('audio,video').forEach(m => m.pause());
  const fin = scheda.getBoundingClientRect();
  const dest = o.da && o.da.isConnected ? o.da.getBoundingClientRect() : null;
  scheda.classList.add('volo'); velo.classList.remove('attivo');
  const kf = dest
    ? [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.6 }, { transform: `translate(${dest.left - fin.left}px, ${dest.top - fin.top}px) scale(${dest.width / fin.width}, ${dest.height / fin.height})`, opacity: 0 }]
    : [{ transform: 'none', opacity: 1 }, { transform: 'scale(.9)', opacity: 0 }];
  scheda.animate(kf, { duration: RIDOTTO ? 1 : 400, easing: 'cubic-bezier(.5,0,.75,0)' }).finished.then(() => {
    palco.hidden = true; scheda.classList.remove('volo'); corpo.replaceChildren();
    document.body.classList.remove('bloccato');
    schedaAperta = null; inChiusura = false;
    if (o.g && porte[o.g]) porte[o.g].focus({ preventScroll: true });
    aggiornaPorte();
  });
  if (!daStoria && history.state && history.state.avvento) history.back();
}
chiudiBtn.addEventListener('click', () => chiudiScheda());
/* un solo audio o video alla volta nella scheda */
corpo.addEventListener('play', e => corpo.querySelectorAll('audio,video').forEach(m => { if (m !== e.target && !m.paused) m.pause(); }), true);
velo.addEventListener('click', () => { if (schedaAperta) chiudiScheda(); else chiudiFoglio(); });
addEventListener('keydown', e => { if (e.key === 'Escape') { if (schedaAperta) chiudiScheda(); else chiudiFoglio(); } });
addEventListener('popstate', () => { if (schedaAperta && !inChiusura) chiudiScheda(true); else if (foglio.classList.contains('aperto')) chiudiFoglio(true); });

/* ---------- contenuti ---------- */
function renderBlocco(d, ctx) {
  if (Array.isArray(d)) d = { blocchi: d };
  if (d.blocchi) { d.blocchi.forEach((b, i) => renderBlocco(b, { ...ctx, chiave: `${ctx.chiave}.${i}` })); return; }
  const tipo = d.tipo || 'frase';
  const R = RENDER[tipo] || RENDER.frase;
  const el = h('div', { class: 'blocco r-' + tipo });
  ctx.contenitore.append(el);
  if (d.sottotitolo) el.append(h('p', { class: 'nota', style: { marginTop: 0 } }, d.sottotitolo));
  let premiato = false;
  const fine = () => {
    memoria.aggiungi('completati', ctx.chiave);
    if (d.premio && !premiato) { premiato = true; mostraPremio(el, d.premio, ctx, true); }
  };
  R(d, { ...ctx, el, fine });
  if (d.link) {
    const l = typeof d.link === 'string' ? { url: d.link } : d.link;
    el.append(h('div', { class: 'btn-riga' }, h('a', { class: 'btn secondario', href: l.url, target: '_blank', rel: 'noopener' }, l.testo || 'Apri il link')));
  }
  if (d.premio) {
    if (!GIOCHI.has(tipo) && !['buono', 'uscita', 'lettera'].includes(tipo)) { premiato = true; mostraPremio(el, d.premio, ctx, false); }
    else if (memoria.ha('completati', ctx.chiave)) { premiato = true; mostraPremio(el, d.premio, ctx, false); }
  }
}

function mostraPremio(el, premio, ctx, festa) {
  const dentro = h('div');
  const box = h('div', { class: 'premio' }, dentro);
  el.append(box);
  if (premio.annuncio !== false) dentro.append(h('p', { class: 'premio-testa' }, premio.annuncio || 'Ecco il tuo premio!'));
  const sub = { ...ctx, contenitore: dentro, chiave: ctx.chiave + ':p', hooks: [] };
  renderBlocco(premio, sub);
  if (!festa) { box.classList.add('svelato'); ctx.hooks.push(() => sub.hooks.forEach(f => f())); return; }
  requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('svelato')));
  setTimeout(() => {
    sub.hooks.forEach(f => f());
    box.scrollIntoView({ behavior: RIDOTTO ? 'auto' : 'smooth', block: 'start' });
    const r = box.getBoundingClientRect();
    FX.coriandoli(r.left + r.width / 2, Math.min(r.top + 30, innerHeight * 0.6), { n: 70 });
    Suono.vittoria();
  }, 500);
}

/* ---------- visore a tutto schermo per i buoni (allegato) ----------
   d.allegato = { src, codice: [x, y, w, h] (frazioni dell'immagine), codiceSrc, codiceTesto, pdf, nomePdf }
   src e codiceSrc possono essere data: URI (consigliato: repo pubblico). */
function apriVisore(a) {
  const img = h('img', { class: 'vs-img', src: a.src, alt: 'Il buono', draggable: 'false' });
  const tela = h('div', { class: 'vs-tela' }, img);
  const codiceImg = a.codiceSrc ? h('img', { class: 'vs-codice-img', src: a.codiceSrc, alt: 'Codice a barre', draggable: 'false' }) : null;
  const codiceBox = codiceImg ? h('div', { class: 'vs-codice', hidden: true }, codiceImg, a.codiceTesto ? h('div', { class: 'vs-codice-num' }, a.codiceTesto) : null, h('p', null, 'Alza la luminosità dello schermo prima di farlo leggere')) : null;
  const chiudi = h('button', { class: 'vs-btn vs-chiudi', type: 'button', 'aria-label': 'Chiudi' }, '✕');
  const btnCodice = (a.codice || a.codiceSrc) ? h('button', { class: 'vs-btn', type: 'button' }, 'Ingrandisci il codice') : null;
  const btnPdf = a.pdf ? h('a', { class: 'vs-btn', href: a.pdf, download: a.nomePdf || 'buono.pdf', target: '_blank', rel: 'noopener' }, 'Scarica il PDF') : null;
  const aiuto = h('p', { class: 'vs-aiuto' }, 'Allarga con due dita o tocca due volte per ingrandire');
  const ov = h('div', { class: 'vs', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Buono' },
    h('div', { class: 'vs-barra' }, chiudi, h('span', { class: 'vs-spazio' }), btnCodice, btnPdf),
    tela, codiceBox, aiuto);
  document.body.append(ov);
  const eraBloccato = document.body.classList.contains('bloccato');
  document.body.classList.add('bloccato');
  try { if (ov.requestFullscreen && matchMedia('(pointer: coarse)').matches) ov.requestFullscreen().catch(() => {}); } catch (e) { /* niente */ }

  /* zoom e spostamento */
  let s = 1, tx = 0, ty = 0;
  const base = () => { const r = tela.getBoundingClientRect(), iw = img.naturalWidth || 1, ih = img.naturalHeight || 1; const k = Math.min(r.width / iw, r.height / ih); return { r, w: iw * k, hh: ih * k }; };
  const limita = () => {
    const { r, w, hh } = base();
    const mx = Math.max(0, (w * s - r.width) / 2), my = Math.max(0, (hh * s - r.height) / 2);
    tx = Math.min(mx, Math.max(-mx, tx)); ty = Math.min(my, Math.max(-my, ty));
  };
  const applica = (anim) => { limita(); img.style.transition = anim ? 'transform .3s ease' : 'none'; img.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`; img.classList.toggle('vs-nitida', s > 2.5); };
  const zoomA = (ns, px, py) => { /* px, py: punto dello schermo che resta fermo */
    const { r } = base(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    ns = Math.min(10, Math.max(1, ns));
    tx = px - cx - (px - cx - tx) * ns / s; ty = py - cy - (py - cy - ty) * ns / s; s = ns;
  };
  const vaiAlCodice = () => {
    if (codiceBox) { const on = codiceBox.hidden; codiceBox.hidden = !on; tela.hidden = on; aiuto.hidden = on; btnCodice.textContent = on ? 'Mostra il buono intero' : 'Ingrandisci il codice'; return; }
    const [fx, fy, fw, fh] = a.codice; const { r, w, hh } = base();
    s = Math.min(10, Math.max(1, Math.min(r.width * 0.92 / (w * fw), r.height * 0.6 / (hh * fh))));
    tx = -((fx + fw / 2) - 0.5) * w * s; ty = -((fy + fh / 2) - 0.5) * hh * s; applica(true);
  };
  const punti = new Map(); let pinch = null, ultimoTocco = 0;
  tela.addEventListener('pointerdown', e => {
    tela.setPointerCapture(e.pointerId); punti.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (punti.size === 2) { const [p1, p2] = [...punti.values()]; pinch = { d: Math.hypot(p1.x - p2.x, p1.y - p2.y), s, mx: (p1.x + p2.x) / 2, my: (p1.y + p2.y) / 2 }; }
    if (punti.size === 1) {
      const ora = Date.now();
      if (ora - ultimoTocco < 300) { if (s > 1.2) { s = 1; tx = 0; ty = 0; } else zoomA(3, e.clientX, e.clientY); applica(true); ultimoTocco = 0; }
      else ultimoTocco = ora;
    }
  });
  tela.addEventListener('pointermove', e => {
    if (!punti.has(e.pointerId)) return;
    const prima = punti.get(e.pointerId); punti.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (punti.size === 2 && pinch) {
      const [p1, p2] = [...punti.values()]; const d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
      zoomA(pinch.s * d / pinch.d, mx, my); tx += mx - pinch.mx; ty += my - pinch.my; pinch.mx = mx; pinch.my = my; applica(false);
    } else if (punti.size === 1 && s > 1) { tx += e.clientX - prima.x; ty += e.clientY - prima.y; applica(false); }
  });
  const fine = e => { punti.delete(e.pointerId); if (punti.size < 2) pinch = null; };
  ['pointerup', 'pointercancel'].forEach(t => tela.addEventListener(t, fine));
  tela.addEventListener('wheel', e => { e.preventDefault(); zoomA(s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); applica(false); }, { passive: false });
  if (btnCodice) btnCodice.addEventListener('click', vaiAlCodice);
  const tasti = e => { if (e.key === 'Escape') { e.stopPropagation(); esci(); } };
  addEventListener('keydown', tasti, true);
  function esci() {
    removeEventListener('keydown', tasti, true);
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { /* niente */ }
    if (!eraBloccato) document.body.classList.remove('bloccato');
    ov.remove();
  }
  chiudi.addEventListener('click', esci);
  img.addEventListener('load', () => applica(false));
  addEventListener('resize', () => applica(false));
  applica(false);
  chiudi.focus({ preventScroll: true });
}

/* ---------- lucchetto: campi riservati cifrati (AES-GCM 256, chiave da PBKDF2-SHA256) ----------
   Nei contenuti: C.lucchetto = { sale, iter, domanda, esempio, tastiera, giusta, sbagliata }
   e, in un blocco qualsiasi, riservatoX = { iv, ct } (creato da strumenti/codifica.js dal campo `riservato`).
   La password si chiede una volta: la chiave derivata resta salvata sul dispositivo. */
const LUCCHETTO = C.lucchetto || null;
const MESI_NUM = { gennaio: 1, febbraio: 2, marzo: 3, aprile: 4, maggio: 5, giugno: 6, luglio: 7, agosto: 8, settembre: 9, ottobre: 10, novembre: 11, dicembre: 12 };
function normPassword(s) {
  s = String(s || '').trim().toLowerCase().normalize('NFC').replace(/\s+/g, ' ');
  let m = s.match(/^(\d{1,2})\s*[\/\-., ]\s*(\d{1,2})$/) || s.match(/^(\d{2})(\d{2})$/);
  if (m) return m[1].padStart(2, '0') + '/' + m[2].padStart(2, '0');
  m = s.match(/^(\d{1,2})\s*([a-z]+)$/);
  if (m && MESI_NUM[m[2]]) return m[1].padStart(2, '0') + '/' + String(MESI_NUM[m[2]]).padStart(2, '0');
  return s;
}
const normRisposta = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
/* testo da cui si ricava la chiave: una password, oppure le risposte alle domande unite con "|" */
const testoChiave = v => (LUCCHETTO && LUCCHETTO.domande) ? [].concat(v).map(normRisposta).join('|') : normPassword([].concat(v)[0]);
const daB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const aB64 = u => { let s = ''; new Uint8Array(u).forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };
async function chiaveDa(pw) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(testoChiave(pw)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: daB64(LUCCHETTO.sale), iterations: LUCCHETTO.iter || 600000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
}
async function apriRiservato(k, r) { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: daB64(r.iv) }, k, daB64(r.ct)))); }
function riservati() {
  const out = [];
  const cerca = d => { if (!d || typeof d !== 'object') return; if (Array.isArray(d)) { d.forEach(cerca); return; } if (d.riservatoX) out.push(d); Object.values(d).forEach(cerca); };
  cerca(GIORNI); return out;
}
const bloccato = d => !!(d && d.riservatoX && !d._aperto);
async function sbloccaTutto(k) { for (const d of riservati()) if (bloccato(d)) { Object.assign(d, await apriRiservato(k, d.riservatoX)); d._aperto = true; } }
async function provaPassword(pw) {
  const k = await chiaveDa(pw);
  const lista = riservati(); if (lista.length) await apriRiservato(k, lista[0].riservatoX); /* sbagliata = errore */
  memoria.set('lucchetto', aB64(await crypto.subtle.exportKey('raw', k)));
  await sbloccaTutto(k);
}
const prontoLucchetto = (async () => {
  const s = LUCCHETTO && memoria.get('lucchetto', null);
  if (!s || !window.crypto || !crypto.subtle) return;
  try { await sbloccaTutto(await crypto.subtle.importKey('raw', daB64(s), 'AES-GCM', false, ['decrypt'])); }
  catch (e) { memoria.set('lucchetto', null); }
})();
function boxLucchetto(aperto) {
  const L = LUCCHETTO || {};
  const campo = (q, i) => h('input', { class: 'lk-input' + (L.domande ? ' lk-lungo' : ''), type: 'text', inputmode: (q && q.tastiera) || L.tastiera || 'text', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false',
    placeholder: (q && q.esempio) || L.esempio || 'GG/MM', 'aria-label': (q && q.domanda) || 'Password del lucchetto' });
  const campi = L.domande ? L.domande.map(campo) : [campo(null)];
  const msg = h('p', { class: 'lk-msg', 'aria-live': 'polite' });
  const btn = h('button', { class: 'btn', type: 'submit' }, 'Apri');
  const form = h('form', { class: 'lk' + (L.domande ? ' lk-domande' : '') },
    h('div', { class: 'lk-icona', 'aria-hidden': 'true' }, '🔒'),
    L.spiegazione ? h('p', { class: 'lk-spiega' }, L.spiegazione) : null,
    L.domande
      ? [L.domande.map((q, i) => h('label', { class: 'lk-q' }, h('span', null, q.domanda), campi[i])), h('div', { class: 'lk-riga' }, btn)]
      : [h('p', { class: 'lk-domanda' }, L.domanda || 'Questo regalo è chiuso con un lucchetto. Inserisci la password.'), h('div', { class: 'lk-riga' }, campi[0], btn)],
    msg);
  form.addEventListener('submit', async e => {
    e.preventDefault(); if (campi.some(c => !c.value.trim()) || btn.disabled) return;
    if (!window.crypto || !crypto.subtle) { msg.textContent = 'Questo browser non riesce ad aprire il lucchetto: prova da Safari o Chrome aggiornati.'; return; }
    btn.disabled = true; msg.textContent = 'Giro la chiave…';
    try {
      await provaPassword(campi.map(c => c.value));
      form.classList.add('aperto'); form.querySelector('.lk-icona').textContent = '🔓';
      msg.textContent = L.giusta || 'Aperto! 🔓'; Suono.giusto(); vibra(15);
      setTimeout(aperto, 700);
    } catch (er) {
      Suono.errore(); vibra([30, 40, 30]); msg.textContent = L.sbagliata || 'Non è questa… riprova 😏';
      if (!RIDOTTO) form.animate(SCUOTI, { duration: 420 });
      btn.disabled = false; campi[0].select();
    }
  });
  return form;
}

/* ---------- codice da copiare (buoni regalo) ---------- */
function copiaCodice(c) {
  const fatto = () => { avviso('Codice copiato ✓'); vibra(15); Suono.tick(); };
  const vecchio = () => { const t = h('textarea', { style: { position: 'fixed', opacity: '0' } }); t.value = c; document.body.append(t); t.select(); try { document.execCommand('copy'); fatto(); } catch (e) { avviso('Tieni premuto sul codice per copiarlo'); } t.remove(); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(c).then(fatto, vecchio); else vecchio();
}
function boxCodice(c, etichetta) {
  const btn = h('button', { class: 'cod-copia', type: 'button', onclick: e => { e.stopPropagation(); copiaCodice(c); btn.textContent = 'Copiato ✓'; setTimeout(() => { btn.textContent = 'Copia'; }, 2000); } }, 'Copia');
  return h('div', { class: 'cod' }, h('small', null, etichetta || 'Codice del buono'), h('div', { class: 'cod-riga' }, h('code', { class: 'cod-testo' }, c), btn));
}

const RENDER = {
  frase(d, x) {
    const p = h('p', { class: 'frase-testo' });
    let i = 0;
    const testo = String(d.testo || '');
    const tot = testo.split(/\s+/).filter(Boolean).length;
    const passo = Math.max(22, Math.min(80, 2600 / Math.max(1, tot)));
    testo.split('\n').forEach((riga, ri) => {
      if (ri) p.append(h('br'));
      riga.split(/\s+/).filter(Boolean).forEach((parola, pi) => { if (pi) p.append(' '); p.append(h('span', { class: 'parola', style: { '--i': i++ } }, parola)); });
    });
    x.el.style.setProperty('--passo', passo + 'ms');
    x.el.append(p);
    const firma = d.firma === false ? '' : d.firma || DA;
    if (firma) x.el.append(h('p', { class: 'firma', style: { '--dopo': Math.round(i * passo + 250) + 'ms' } }, '— ' + firma));
    x.hooks.push(() => x.el.classList.add('scrivi'));
  },

  lettera(d, x) {
    const firma = d.firma === false ? '' : d.firma || DA;
    const carta = h('div', { class: 'lettera-carta' }, d.apertura ? h('p', null, d.apertura) : null,
      String(d.testo || '').split(/\n\s*\n/).map(pp => h('p', null, righe(pp.trim()))),
      firma ? h('p', { class: 'lettera-firma' }, firma) : null);
    if (memoria.ha('lette', x.chiave)) { x.el.append(carta); return; }
    const sigillo = h('button', { class: 'sigillo', type: 'button', 'aria-label': 'Apri la lettera' }, (DA[0] || '♥').toUpperCase());
    const patta = h('span', { class: 'patta' });
    const foglioL = h('span', { class: 'busta-foglio' });
    const busta = h('div', { class: 'busta' }, h('span', { class: 'busta-retro' }), foglioL, h('span', { class: 'busta-fronte' }), patta, sigillo);
    const hint = h('p', { class: 'suggerimento' }, 'Tocca il sigillo per aprire');
    carta.hidden = true;
    x.el.append(busta, hint, carta);
    sigillo.addEventListener('click', async () => {
      sigillo.disabled = true; Suono.strappo(); vibra(10);
      const t = RIDOTTO ? 0.01 : 1;
      await sigillo.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)', offset: 0.4 }, { transform: 'scale(0)', opacity: 0 }], { duration: 380 * t, fill: 'forwards' }).finished;
      hint.remove();
      const pa = patta.animate([{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(180deg)' }], { duration: 560 * t, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
      setTimeout(() => { patta.style.zIndex = 1; }, 280 * t);
      await pa.finished;
      await foglioL.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-64%)' }], { duration: 620 * t, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' }).finished;
      await busta.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(26px) scale(.96)' }], { duration: 320 * t, fill: 'forwards' }).finished;
      busta.remove(); carta.hidden = false;
      carta.animate([{ clipPath: 'inset(0 0 100% 0)', transform: 'translateY(-14px)' }, { clipPath: 'inset(0 0 0% 0)', transform: 'none' }], { duration: 900 * t, easing: 'cubic-bezier(.2,.8,.2,1)' });
      memoria.aggiungi('lette', x.chiave);
      x.fine();
    });
  },

  foto(d, x) {
    let lista = d.foto ? (Array.isArray(d.foto) ? d.foto : [d.foto]) : [{ src: d.src, didascalia: d.didascalia }];
    lista = lista.map(f => (typeof f === 'string' ? { src: f } : f));
    const pila = h('div', { class: 'pila' });
    const carte = lista.map((f, i) => {
      const rot = (i % 2 ? 1 : -1) * (1.5 + ((i * 3) % 5));
      let stampa;
      if (f.src) {
        const img = h('img', { alt: f.didascalia || 'Foto', decoding: 'async', src: f.src });
        if (f.posizione) img.style.objectPosition = f.posizione; /* inquadratura nella polaroid, es. "50% 20%" */
        img.addEventListener('error', () => img.replaceWith(h('span', { class: 'foto-vuota' }, 'Foto in arrivo')));
        stampa = img;
      } else stampa = h('span', { class: 'foto-vuota' }, 'Foto in arrivo');
      const fig = h('figure', { class: 'polaroid', style: { '--rot': rot + 'deg', zIndex: lista.length - i } }, h('div', { class: 'stampa' }, stampa), h('figcaption', null, f.didascalia || ''));
      fig.dataset.rot = rot;
      return fig;
    });
    pila.append(...carte);
    x.el.append(pila);
    if (d.testo) x.el.append(paragrafi(d.testo, 'nota'));
    x.hooks.push(() => carte[0].classList.add('sviluppa'));
    let ordine = [...carte], occ = false;
    if (d.salva) salvaFotoBottoni(lista, carte, () => ordine, x.el);
    if (lista.length < 2) return;
    x.el.insertBefore(h('p', { class: 'suggerimento' }, `Tocca la foto per vedere la prossima (${lista.length})`), pila.nextSibling);
    pila.addEventListener('click', async () => {
      if (occ) return; occ = true; Suono.tick();
      const top = ordine[0], r = +top.dataset.rot;
      const a = top.animate([{ transform: `rotate(${r}deg)` }, { transform: `translate(112%, -6%) rotate(${r + 16}deg)`, offset: 0.5 }, { transform: `rotate(${r}deg)` }], { duration: RIDOTTO ? 1 : 620, easing: 'ease-in-out' });
      setTimeout(() => { ordine = [...ordine.slice(1), top]; ordine.forEach((c, i) => { c.style.zIndex = ordine.length - i; }); ordine[0].classList.add('sviluppa'); }, RIDOTTO ? 1 : 310);
      await a.finished; occ = false;
    });
  },

  /* gratta e vinci lungo: 3 numeri uguali = 10 €, 3 spritz = uno spritz al bar */
  grattavinci(d, x) {
    const E = esitoGV(d), vince = E.premi.length > 0;
    const griglia = h('div', { class: 'gv-griglia' }, E.celle.map(v => h('div', { class: 'gv-cella' + (v === null ? ' spritz' : '') + ((v === null ? E.nSpritz >= 3 : E.tris.includes(v)) ? ' vincente' : '') },
      v === null ? h('span', { class: 'gv-spritz', html: SVG_SPRITZ, 'aria-label': 'Spritz' }) : h('span', { class: 'gv-num' }, pad(v)))));
    const area = h('div', { class: 'gv-area' }, griglia);
    const biglietto = h('div', { class: 'gv' },
      h('div', { class: 'gv-testa' },
        h('p', { class: 'gv-sopra' }, 'Gratta e vinci'),
        h('h3', { class: 'gv-marchio' }, d.nome || 'Spritz per Sempre')),
      h('div', { class: 'gv-premi' },
        h('div', null, h('span', null, '3 numeri uguali'), h('strong', null, d.vincitaNumeri || '10 €')),
        h('div', null, h('span', null, '3 ', h('i', { class: 'gv-mini', html: SVG_SPRITZ }), ' spritz'), h('strong', null, d.vincita || 'Uno spritz al bar'))),
      h('p', { class: 'gv-etichetta' }, 'I tuoi numeri'),
      area,
      h('div', { class: 'gv-piede' }, h('span', null, 'Biglietto N° ' + (x.g ? String(x.g).padStart(3, '0') : '★')), h('span', null, d.validita || 'Valido fino a Natale')));
    if (d.testo) x.el.append(paragrafi(d.testo));
    x.el.append(biglietto);
    const vinti = E.premi.map(p => p.cosa).join(' e ');
    const esito = h('div', { class: 'gv-esito' + (vince ? ' vinto' : '') },
      h('strong', null, vince ? (d.titoloVinto || 'HAI VINTO!') : (d.titoloPerso || 'Non vincente')),
      paragrafi(vince ? (d.testoVinto || `Hai vinto: ${vinti}!`) : (d.testoPerso || 'Ritenta, sarai più fortunata! 😉')),
      vince && !d.premio ? h('div', { class: 'btn-riga centro' }, h('button', { class: 'btn', type: 'button', onclick: () => { chiudiScheda(); setTimeout(apriPortafoglio, 650); } }, 'Vai al portafoglio')) : null);
    const mostra = anim => {
      x.el.append(esito);
      if (vince) {
        griglia.classList.add('vinto');
        if (anim) { const r = biglietto.getBoundingClientRect(); FX.coriandoli(r.left + r.width / 2, r.top + 40, { n: 80 }); Suono.vittoria(); }
      }
      if (anim) esito.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: RIDOTTO ? 1 : 450, easing: 'ease-out' });
      x.fine();
    };
    if (d.gratta === false || memoria.ha('grattati', x.chiave)) return mostra(false);
    const tot = E.celle.length;
    const hint = h('p', { class: 'suggerimento' }, `Gratta bene tutti i ${tot} numeri, fino all'ultimo`);
    const cv = h('canvas', { class: 'gratta', 'aria-label': 'Area da grattare' });
    area.append(cv);
    x.el.append(hint);
    const finito = () => { memoria.aggiungi('grattati', x.chiave); hint.remove(); aggiornaBadge(); setTimeout(() => mostra(true), RIDOTTO ? 1 : 520); };
    const progresso = m => { if (m) hint.textContent = m === 1 ? 'Manca ancora un numero da grattare bene' : `Mancano ancora ${m} numeri da grattare bene`; };
    x.hooks.push(() => grattaECopri(cv, area, finito, { celle: [...griglia.children], soglia: 0.92, pennello: 34, progresso }));
  },

  buono(d, x) {
    const usati = memoria.get('usati', {});
    const cslot = h('div', { class: 'buono-cslot' }), bslot = h('span', { class: 'buono-bslot' }), lslot = h('div', { class: 'buono-lslot' });
    const dataTimbro = h('small', null, usati[x.chiave] ? dataBreve(usati[x.chiave]) : '');
    const box = h('div', { class: 'buono' + (usati[x.chiave] ? ' usato' : '') },
      h('div', { class: 'buono-dentro' },
        h('p', { class: 'buono-vale' }, d.sopra || 'Vale per'),
        h('h3', { class: 'buono-titolo' }, d.cosa || 'Un regalo a sorpresa'),
        d.testo ? paragrafi(d.testo, 'buono-testo') : null,
        cslot,
        d.validita ? h('p', { class: 'buono-validita' }, d.validita) : null,
        DA && d.firma !== false ? h('p', { class: 'buono-firma' }, d.firma || DA) : null,
        h('div', { class: 'timbro', 'aria-hidden': 'true' }, 'USATO', dataTimbro)));
    x.el.append(box);
    const btn = h('button', { class: 'btn', type: 'button' }, usati[x.chiave] ? 'Buono usato' : 'Usa il buono');
    btn.disabled = !!usati[x.chiave];
    const riga = h('div', { class: 'btn-riga' }, lslot, bslot, btn);
    if (d.riscatta) bslot.after(h('a', { class: 'btn', href: d.riscatta.url, target: '_blank', rel: 'noopener' }, d.riscatta.testo || 'Riscatta il buono'));
    const riempi = () => {
      lslot.replaceChildren();
      cslot.replaceChildren(...(d.codice ? [boxCodice(d.codice, d.codiceEtichetta)] : []));
      bslot.replaceChildren(...(d.allegato ? [h('button', { class: 'btn', type: 'button', onclick: () => apriVisore(d.allegato) }, d.allegato.testo || 'Apri il buono')] : []));
    };
    if (d.riservatoX) prontoLucchetto.then(() => { if (bloccato(d)) lslot.replaceChildren(boxLucchetto(() => { riempi(); aggiornaBadge(); })); else riempi(); });
    else riempi();
    let conferma = false, timer = 0;
    btn.addEventListener('click', () => {
      if (!conferma) { conferma = true; btn.textContent = 'Tocca ancora per confermare'; timer = setTimeout(() => { conferma = false; btn.textContent = 'Usa il buono'; }, 3000); return; }
      clearTimeout(timer); conferma = false;
      const u = memoria.get('usati', {}); u[x.chiave] = new Date().toISOString(); memoria.set('usati', u);
      dataTimbro.textContent = dataBreve(u[x.chiave]);
      box.classList.add('usato'); Suono.timbro(); vibra(30);
      btn.textContent = 'Buono usato'; btn.disabled = true;
      const annulla = h('button', { class: 'btn secondario', type: 'button' }, 'Annulla');
      riga.append(annulla);
      const via = setTimeout(() => annulla.remove(), 6000);
      annulla.addEventListener('click', () => {
        clearTimeout(via);
        const u2 = memoria.get('usati', {}); delete u2[x.chiave]; memoria.set('usati', u2);
        box.classList.remove('usato'); btn.disabled = false; btn.textContent = 'Usa il buono'; annulla.remove();
      });
    });
    if (d.gratta === false || memoria.ha('grattati', x.chiave)) { x.el.append(riga); return; }
    const hint = h('p', { class: 'suggerimento' }, 'Gratta con il dito per scoprirlo');
    const cv = h('canvas', { class: 'gratta', 'aria-label': 'Area da grattare' });
    const salta = h('button', { class: 'btn-testo', type: 'button', style: { display: 'block', margin: '0 auto' } }, 'Scopri senza grattare');
    box.append(cv); riga.hidden = true;
    x.el.append(hint, salta, riga);
    const finito = () => { memoria.aggiungi('grattati', x.chiave); hint.remove(); salta.remove(); riga.hidden = false; x.fine(); };
    x.hooks.push(() => {
      const ctrl = grattaECopri(cv, box, finito);
      salta.addEventListener('click', () => ctrl.svela());
    });
  },

  uscita(d, x) {
    const voci = [['Quando', d.quando], ['Dove', d.dove], ['Ritrovo', d.ritrovo]].filter(v => v[1]);
    const corpoB = h('div', { class: 'b-corpo' },
      h('p', { class: 'b-sopra' }, d.sopra || 'Si esce insieme'),
      h('h3', { class: 'b-titolo' }, d.cosa || 'Una sorpresa'),
      voci.length ? h('dl', { class: 'b-righe' }, voci.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))) : null);
    const matrice = h('div', { class: 'b-matrice', role: 'button', tabindex: '0', 'aria-label': 'Strappa il talloncino' }, h('span', { class: 'b-num' }, 'N° ' + (x.g ? pad(x.g) : '★')), h('span', { class: 'b-strappa' }, 'Strappa'));
    const biglietto = h('div', { class: 'biglietto' }, corpoB, matrice);
    const det = h('div', { class: 'b-dettagli' });
    if (d.testo) det.append(paragrafi(d.testo));
    if (d.portare) det.append(h('p', null, h('strong', null, 'Da portare: '), d.portare));
    if (d.vestiti) det.append(h('p', null, h('strong', null, 'Come vestirsi: '), d.vestiti));
    const bt = h('div', { class: 'btn-riga' });
    if (d.inizio) bt.append(h('a', { class: 'btn', href: icsHref(d), download: 'uscita.ics' }, 'Aggiungi al calendario'));
    const luogo = d.indirizzo || (d.mappa !== false && d.dove);
    if (luogo) bt.append(h('a', { class: 'btn secondario', href: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(luogo), target: '_blank', rel: 'noopener' }, 'Apri la mappa'));
    if (bt.children.length) det.append(bt);
    x.el.append(biglietto, det);
    if (memoria.ha('strappati', x.chiave)) { matrice.remove(); biglietto.classList.add('strappato'); return; }
    det.hidden = true;
    const hint = h('p', { class: 'suggerimento' }, det.children.length ? 'Strappa il talloncino per vedere i dettagli' : 'Strappa il talloncino');
    x.el.insertBefore(hint, det);
    let fatto = false, x0 = null;
    const strappa = async () => {
      if (fatto) return; fatto = true;
      Suono.strappo(); vibra(15); hint.remove();
      matrice.style.transform = '';
      await matrice.animate([{ transform: 'none' }, { transform: 'translate(10px,4px) rotate(6deg)', offset: 0.2 }, { transform: 'translate(70px,280px) rotate(40deg)', opacity: 0 }], { duration: RIDOTTO ? 1 : 850, easing: 'cubic-bezier(.5,0,.8,.6)', fill: 'forwards' }).finished;
      matrice.remove(); biglietto.classList.add('strappato'); det.hidden = false;
      det.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 450, easing: 'ease-out' });
      memoria.aggiungi('strappati', x.chiave);
      x.fine();
    };
    matrice.addEventListener('pointerdown', e => { x0 = e.clientX; try { matrice.setPointerCapture(e.pointerId); } catch (er) { /* niente */ } });
    matrice.addEventListener('pointermove', e => {
      if (x0 == null) return;
      const dx = Math.max(0, Math.min(40, e.clientX - x0));
      matrice.style.transform = `translateX(${dx}px) rotate(${dx / 5}deg)`;
      if (dx >= 36) { x0 = null; strappa(); }
    });
    matrice.addEventListener('pointerup', () => { if (x0 != null) { x0 = null; strappa(); } });
    matrice.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); strappa(); } });
  },

  /* lotteria: trova il biglietto vincente con gli indizi; tentativi limitati e ricordati */
  lotteria(d, x) {
    const big = d.biglietti || [];
    const vin = String(d.vincente || '');
    const maxT = d.tentativi || 2;
    const tutti = memoria.get('lotteria', {});
    const st = tutti[x.chiave] || { sbagliati: [], esito: '' };
    const salva = () => { const m = memoria.get('lotteria', {}); m[x.chiave] = st; memoria.set('lotteria', m); };
    if (d.testo) x.el.append(paragrafi(d.testo, 'nota'));
    if (d.indizi && d.indizi.length) x.el.append(h('div', { class: 'lt-indizi' }, h('p', { class: 'lt-indizi-tit' }, 'Gli indizi (tutti veri per il vincente)'),
      h('ol', null, d.indizi.map(t => h('li', null, t)))));
    const info = h('p', { class: 'lt-info', 'aria-live': 'polite' });
    const griglia = h('div', { class: 'lt-griglia' });
    const controlla = h('button', { class: 'btn', type: 'button', hidden: true }, 'Controlla il biglietto');
    const esito = h('div', { class: 'lt-esito' });
    x.el.append(info, griglia, h('div', { class: 'btn-riga centro' }, controlla), esito);
    let scelto = null;
    const carte = big.map(b => {
      const el = h('button', { class: 'lt-biglietto', type: 'button', 'aria-label': `Biglietto serie ${b.serie} numero ${b.numero}` },
        h('span', { class: 'lt-matrice' }, h('span', null, 'Serie'), h('strong', null, b.serie)),
        h('span', { class: 'lt-corpo' }, h('small', null, d.nome || 'Lotteria di Natale'), h('strong', { class: 'lt-numero' }, b.numero)),
        h('span', { class: 'lt-timbro' }));
      el.addEventListener('click', () => {
        if (st.esito || el.disabled) return;
        Suono.tick();
        carte.forEach(c => c.el.classList.toggle('scelto', c.el === el));
        scelto = b; controlla.hidden = false; controlla.textContent = `Controlla il biglietto ${b.serie} ${b.numero}`;
      });
      return { b, el };
    });
    griglia.append(...carte.map(c => c.el));
    const timbra = (c, vinc) => { c.el.classList.add(vinc ? 'vincente' : 'perdente'); c.el.querySelector('.lt-timbro').textContent = vinc ? 'Vincente' : 'Non vincente'; c.el.disabled = !vinc; };
    function aggiornaInfo() {
      const r = maxT - st.sbagliati.length;
      info.textContent = st.esito === 'vinto' ? 'Biglietto vincente trovato! 🎉' : st.esito === 'perso' ? 'Tentativi finiti' : `Scegli un biglietto: ${r === 1 ? 'ti resta 1 tentativo' : `hai ${r} tentativi`}`;
    }
    function vinto(anim) {
      st.esito = 'vinto'; controlla.hidden = true;
      carte.forEach(c => { c.el.classList.remove('scelto'); if (c.b.serie === vin) timbra(c, true); else c.el.disabled = true; });
      esito.replaceChildren(h('p', { class: 'lt-titolo' }, d.titoloVinto || 'Hai trovato il biglietto vincente! 🎉'), d.testoVinto ? paragrafi(d.testoVinto) : '');
      if (anim) { const r = griglia.getBoundingClientRect(); FX.coriandoli(r.left + r.width / 2, r.top + 30, { n: 90 }); Suono.vittoria(); }
      aggiornaInfo();
      if (anim || !memoria.ha('completati', x.chiave)) x.fine(); /* riaprendo, il premio lo mostra già il motore */
    }
    function perso() {
      st.esito = 'perso'; controlla.hidden = true;
      carte.forEach(c => { c.el.classList.remove('scelto'); c.el.disabled = true; });
      esito.replaceChildren(h('p', { class: 'lt-titolo' }, d.titoloPerso || 'Tentativi finiti 😢'), paragrafi(d.testoPerso || 'Niente premio stavolta.'));
      aggiornaInfo();
    }
    controlla.addEventListener('click', () => {
      if (!scelto || st.esito) return;
      const c = carte.find(k => k.b === scelto);
      if (scelto.serie === vin) { salva(); st.esito = 'vinto'; salva(); return vinto(true); }
      st.sbagliati.push(scelto.serie); timbra(c, false); c.el.classList.remove('scelto'); c.el.animate(SCUOTI, 400); Suono.errore(); vibra(50);
      scelto = null; controlla.hidden = true;
      if (st.sbagliati.length >= maxT) { st.esito = 'perso'; salva(); return perso(); }
      salva(); aggiornaInfo();
      esito.replaceChildren(h('p', { class: 'lt-riprova' }, d.sbagliato || 'Non è questo! Rileggi bene gli indizi…'));
    });
    st.sbagliati.forEach(s => { const c = carte.find(k => k.b.serie === s); if (c) timbra(c, false); });
    if (st.esito === 'vinto' || memoria.ha('completati', x.chiave)) vinto(false);
    else if (st.esito === 'perso') perso();
    else aggiornaInfo();
  },

  /* minigioco "attraversa la strada" (stile Crossy Road) a tema Natale: un errore e si ricomincia da capo */
  attraversa(d, x) {
    const W = 9, VR = 9;
    const CORSIE = d.corsie || [
      { t: 'neve' },
      { t: 'strada', v: 2.1, len: [1.6, 1.8], gap: [2.4, 3.2] },
      { t: 'strada', v: -2.8, len: [1.6, 2.2], gap: [2.8, 3.6] },
      { t: 'neve', alberi: [1, 6] },
      { t: 'fiume', v: 1.3, len: [2.2, 2.8], gap: [1.6, 2.2] },
      { t: 'fiume', v: -1.8, len: [2.0, 2.6], gap: [1.8, 2.4] },
      { t: 'fiume', v: 1.6, len: [1.9, 2.5], gap: [1.8, 2.4] },
      { t: 'neve', alberi: [0, 3, 7] },
      { t: 'strada', v: -3.3, len: [2.2, 2.4], gap: [3.2, 4.2], slitta: true },
      { t: 'strada', v: 2.5, len: [1.6, 1.8], gap: [2.4, 3.0] },
      { t: 'strada', v: -3.7, len: [1.6, 1.8], gap: [3.2, 4.2] },
      { t: 'neve', alberi: [2, 5, 8] },
      { t: 'fiume', v: -2.0, len: [1.9, 2.4], gap: [1.8, 2.4] },
      { t: 'fiume', v: 2.4, len: [1.8, 2.2], gap: [1.8, 2.2] },
      { t: 'arrivo' }
    ];
    const R = CORSIE.length, ARRIVO = R - 1;
    if (d.testo) x.el.append(paragrafi(d.testo, 'nota'));
    const hud = h('p', { class: 'at-hud' });
    const cv = h('canvas', { class: 'at-canvas', 'aria-label': 'Minigioco: porta l\'elfo fino al regalo' });
    const tasto = (dir, etichetta, cls) => {
      const b = h('button', { class: 'at-tasto ' + (cls || ''), type: 'button', 'aria-label': etichetta }, { su: '▲', giu: '▼', sx: '◀', dx: '▶' }[dir]);
      b.addEventListener('pointerdown', e => { e.preventDefault(); muovi(dir); });
      return b;
    };
    const comandi = h('div', { class: 'at-comandi' }, h('span'), tasto('su', 'Avanti', 'grande'), h('span'), tasto('sx', 'Sinistra'), tasto('giu', 'Indietro'), tasto('dx', 'Destra'));
    const esito = h('div', { class: 'at-esito' });
    x.el.append(hud, cv, comandi, h('p', { class: 'suggerimento' }, 'Tocca ▲ (o il gioco) per avanzare, scorri o usa le frecce per spostarti'), esito);

    /* livello: sempre uguale a ogni tentativo (generatore con seme) */
    function genera() {
      let seme = 20261208;
      const rnd = () => { seme = (seme + 0x6D2B79F5) | 0; let t = Math.imul(seme ^ (seme >>> 15), 1 | seme); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const tra = ([a, b]) => a + rnd() * (b - a);
      return CORSIE.map(c => {
        if (c.t !== 'strada' && c.t !== 'fiume') return { ...c, ogg: [] };
        const ogg = []; let pos = -3 + rnd() * 2;
        while (pos < W + 3) { const len = tra(c.len); ogg.push({ x: pos, len, col: Math.floor(rnd() * 3) }); pos += len + tra(c.gap); }
        return { ...c, ogg, giro: pos + 3 };
      });
    }
    let corsie, P, cam, stato, tentativi = 0, ultimo = 0, morte = null, raf = 0, coda = null;
    const S = { get P() { return P; }, get corsie() { return corsie; }, get stato() { return stato; }, W, ARRIVO };
    function nuovo() {
      corsie = genera();
      P = { c: 4, r: 0, x: 4, salto: 0, da: null };
      cam = 0; stato = 'gioco'; morte = null; coda = null;
      tentativi++; aggiornaHud();
    }
    function aggiornaHud() { hud.textContent = `Tentativo ${tentativi} · Riga ${P.r} di ${ARRIVO}`; }
    const bloccata = (r, c) => (corsie[r].alberi || []).includes(c);
    function muovi(dir) {
      if (stato !== 'gioco') return;
      if (P.salto > 0) { coda = dir; return; }
      let r = P.r, c = Math.round(P.x);
      if (dir === 'su') r++; else if (dir === 'giu') r--; else if (dir === 'sx') c--; else c++;
      if (r < 0 || r > ARRIVO || c < 0 || c > W - 1) return;
      if (bloccata(r, c)) { Suono.tick(); return; }
      const sulFiume = corsie[r].t === 'fiume';
      const nx = (dir === 'sx' || dir === 'dx') && corsie[P.r].t === 'fiume' && sulFiume ? P.x + (dir === 'dx' ? 1 : -1) : c;
      P.da = { x: P.x, r: P.r }; P.r = r; P.x = nx; P.c = c; P.salto = 0.13;
      Suono.tick(); aggiornaHud();
    }
    function muori(tipo) {
      if (stato !== 'gioco') return;
      stato = 'morto'; morte = { tipo, t: 0 }; Suono.errore(); vibra(60);
      setTimeout(() => { if (cv.isConnected) nuovo(); }, 1300);
    }
    function vinci() {
      stato = 'vinto'; Suono.vittoria();
      const r = cv.getBoundingClientRect(); FX.coriandoli(r.left + r.width / 2, r.top + 40, { n: 90 });
      esito.replaceChildren(h('p', { class: 'at-titolo' }, d.titoloVinto || 'Ce l\'hai fatta! 🎉'),
        paragrafi(d.testoVinto || `Traversata completata al tentativo numero ${tentativi}.`));
      x.fine();
    }
    function sicuro(r, px) {
      const c = corsie[r];
      if (c.t === 'strada') return !c.ogg.some(o => px + 0.3 > o.x + 0.08 && px - 0.3 < o.x + o.len - 0.08);
      if (c.t === 'fiume') return c.ogg.some(o => px > o.x - 0.15 && px < o.x + o.len + 0.15);
      return true;
    }
    function aggiorna(dt) {
      corsie.forEach(c => c.ogg.forEach(o => {
        o.x += c.v * dt;
        if (c.v > 0 && o.x > W + 3) o.x -= c.giro;
        if (c.v < 0 && o.x + o.len < -3) o.x += c.giro;
      }));
      if (stato !== 'gioco') { if (morte) morte.t += dt; return; }
      if (P.salto > 0) {
        P.salto -= dt;
        if (P.salto <= 0) {
          P.salto = 0; P.da = null;
          if (P.r === ARRIVO) return vinci();
          if (coda) { const q = coda; coda = null; muovi(q); }
        }
        return;
      }
      const c = corsie[P.r];
      if (c.t === 'fiume') {
        const sotto = c.ogg.find(o => P.x > o.x - 0.15 && P.x < o.x + o.len + 0.15);
        if (!sotto) return muori('acqua');
        P.x += c.v * dt;
        if (P.x < -0.45 || P.x > W - 0.55) return muori('fuori');
      } else if (c.t === 'strada' && !sicuro(P.r, P.x)) return muori(c.slitta ? 'slitta' : 'auto');
    }
    /* ---- disegno ---- */
    let g, cell, Wpx, Hpx;
    function misura() {
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      Wpx = cv.clientWidth || 300; cell = Wpx / W; Hpx = cell * VR;
      cv.style.height = Hpx + 'px'; cv.width = Math.round(Wpx * dpr); cv.height = Math.round(Hpx * dpr);
      g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const rr = (x0, y0, w, hh, r) => { g.beginPath(); g.roundRect ? g.roundRect(x0, y0, w, hh, r) : g.rect(x0, y0, w, hh); };
    const yDi = r => (VR - 1 - (r - cam)) * cell;
    function albero(cx, cy, s) {
      g.fillStyle = '#6b4226'; g.fillRect(cx - s * .08, cy + s * .22, s * .16, s * .18);
      g.fillStyle = '#1f7a3a';
      [[.42, .05], [.34, -.12], [.25, -.28]].forEach(([w, oy]) => { g.beginPath(); g.moveTo(cx, cy + oy * s - s * .2); g.lineTo(cx - w * s, cy + oy * s + s * .25); g.lineTo(cx + w * s, cy + oy * s + s * .25); g.closePath(); g.fill(); });
      g.fillStyle = '#ffd43b'; g.beginPath(); g.arc(cx, cy - s * .47, s * .06, 0, 7); g.fill();
    }
    function veicolo(o, c, y) {
      const x0 = o.x * cell, w = o.len * cell, hh = cell * .7, y0 = y + cell * .15;
      if (c.slitta) {
        g.fillStyle = '#b02a2a'; rr(x0 + w * .08, y0, w * .84, hh * .78, 8); g.fill();
        g.fillStyle = '#ffd43b'; g.fillRect(x0 + w * .1, y0 + hh * .62, w * .8, 3);
        g.strokeStyle = '#d9a400'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x0, y0 + hh * .95); g.lineTo(x0 + w, y0 + hh * .95); g.stroke();
        g.fillStyle = '#7a4b2a'; rr(x0 + w * .3, y0 - hh * .15, w * .4, hh * .35, 4); g.fill();
        g.fillStyle = '#e03131'; g.beginPath(); g.arc(x0 + w * .5, y0 - hh * .2, hh * .16, 0, 7); g.fill();
        return;
      }
      const col = ['#d63939', '#2f9e44', '#1c7ed6'][o.col];
      g.fillStyle = 'rgba(0,0,0,.25)'; rr(x0 + 3, y0 + 4, w - 4, hh, 8); g.fill();
      g.fillStyle = col; rr(x0, y0, w, hh, 8); g.fill();
      g.fillStyle = 'rgba(210,235,255,.9)'; const fx = c.v > 0 ? x0 + w * .62 : x0 + w * .12; rr(fx, y0 + hh * .18, w * .26, hh * .64, 4); g.fill();
      albero(x0 + w * (c.v > 0 ? .32 : .68), y0 + hh * .32, hh * .62);
    }
    function lastra(o, y) {
      const x0 = o.x * cell, w = o.len * cell;
      g.fillStyle = '#d7f1ff'; rr(x0, y + cell * .14, w, cell * .72, 10); g.fill();
      g.fillStyle = 'rgba(255,255,255,.85)'; rr(x0 + 5, y + cell * .2, w - 10, cell * .18, 6); g.fill();
    }
    function elfo(px, py, s) {
      g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(px, py + s * .42, s * .3, s * .1, 0, 0, 7); g.fill();
      g.fillStyle = '#2b8a3e'; rr(px - s * .26, py - s * .02, s * .52, s * .42, 7); g.fill();
      g.fillStyle = '#ffd43b'; g.fillRect(px - s * .26, py + s * .14, s * .52, s * .06);
      g.fillStyle = '#f6c9a0'; g.beginPath(); g.arc(px, py - s * .14, s * .2, 0, 7); g.fill();
      g.fillStyle = '#222'; g.beginPath(); g.arc(px - s * .07, py - s * .15, s * .03, 0, 7); g.arc(px + s * .07, py - s * .15, s * .03, 0, 7); g.fill();
      g.fillStyle = '#e03131'; g.beginPath(); g.moveTo(px - s * .22, py - s * .24); g.lineTo(px + s * .22, py - s * .24); g.lineTo(px + s * .3, py - s * .62); g.closePath(); g.fill();
      g.fillStyle = '#fff'; g.fillRect(px - s * .23, py - s * .28, s * .46, s * .07); g.beginPath(); g.arc(px + s * .3, py - s * .62, s * .07, 0, 7); g.fill();
    }
    function regalo(cx, cy, s) {
      g.fillStyle = '#e03131'; rr(cx - s * .38, cy - s * .2, s * .76, s * .56, 5); g.fill();
      g.fillStyle = '#c92a2a'; g.fillRect(cx - s * .42, cy - s * .3, s * .84, s * .16);
      g.fillStyle = '#ffd43b'; g.fillRect(cx - s * .06, cy - s * .3, s * .12, s * .66);
      g.beginPath(); g.ellipse(cx - s * .14, cy - s * .38, s * .14, s * .08, -.5, 0, 7); g.ellipse(cx + s * .14, cy - s * .38, s * .14, s * .08, .5, 0, 7); g.fill();
    }
    function disegna(t) {
      const target = Math.max(0, Math.min(R - VR, P.r - 2));
      cam += (target - cam) * Math.min(1, 0.15);
      g.clearRect(0, 0, Wpx, Hpx);
      for (let r = Math.floor(cam) - 1; r <= Math.ceil(cam) + VR; r++) {
        if (r < 0 || r >= R) continue;
        const c = corsie[r], y = yDi(r);
        if (c.t === 'strada') {
          g.fillStyle = '#4a4f57'; g.fillRect(0, y, Wpx, cell);
          g.fillStyle = 'rgba(255,255,255,.55)'; for (let k = 0; k < W; k++) g.fillRect(k * cell + cell * .3, y + cell * .48, cell * .4, 2);
        } else if (c.t === 'fiume') {
          g.fillStyle = '#4dabf7'; g.fillRect(0, y, Wpx, cell);
          g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.5;
          for (let k = 0; k < W + 1; k++) { const ox = ((t * 0.0004 * c.v * cell) % cell + cell) % cell; g.beginPath(); g.arc(k * cell + ox - cell / 2, y + cell * .55, cell * .18, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
        } else {
          g.fillStyle = c.t === 'arrivo' ? '#fff4d6' : (r % 2 ? '#f4f9ff' : '#e9f3fb'); g.fillRect(0, y, Wpx, cell);
          g.fillStyle = 'rgba(160,190,215,.45)'; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(((k * 53 + r * 31) % 100) / 100 * Wpx, y + ((k * 37 + r * 17) % 100) / 100 * cell, 1.6, 0, 7); g.fill(); }
          (c.alberi || []).forEach(col => albero(col * cell + cell / 2, y + cell * .55, cell * .9));
          if (c.t === 'arrivo') for (let k = 0; k < W; k += 2) regalo(k * cell + cell / 2, y + cell * .55, cell * .8);
        }
        c.ogg.forEach(o => (c.t === 'strada' ? veicolo(o, c, y) : lastra(o, y)));
      }
      /* elfo */
      let px = P.x, pr = P.r, alza = 0;
      if (P.da && P.salto > 0) { const k = 1 - P.salto / 0.13; px = P.da.x + (P.x - P.da.x) * k; pr = P.da.r + (P.r - P.da.r) * k; alza = Math.sin(k * Math.PI) * cell * .25; }
      const ex = px * cell + cell / 2, ey = yDi(pr) + cell * .5 - alza;
      if (stato === 'morto' && morte) {
        const k = Math.min(1, morte.t / 0.4);
        if (morte.tipo === 'acqua' || morte.tipo === 'fuori') {
          g.strokeStyle = 'rgba(255,255,255,' + (1 - k) + ')'; g.lineWidth = 3; g.beginPath(); g.arc(ex, ey, cell * (.2 + k * .5), 0, 7); g.stroke();
        } else { g.save(); g.translate(ex, ey); g.scale(1 + k * .3, 1 - k * .65); elfo(0, 0, cell); g.restore(); }
        const testo = { acqua: 'Splash! Acqua gelata 🥶', fuori: 'Portata via dal ghiaccio!', auto: 'Investita da un\'auto! 🚗', slitta: 'Travolta dalla slitta! 🛷' }[morte.tipo];
        g.fillStyle = 'rgba(20,30,40,.72)'; rr(Wpx * .1, Hpx * .38, Wpx * .8, Hpx * .2, 14); g.fill();
        g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `700 ${Math.round(cell * .42)}px system-ui, sans-serif`;
        g.fillText(testo, Wpx / 2, Hpx * .47); g.font = `500 ${Math.round(cell * .3)}px system-ui, sans-serif`; g.fillText('Si ricomincia da capo…', Wpx / 2, Hpx * .53);
      } else elfo(ex, ey, cell);
      if (stato === 'vinto') {
        g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(0, 0, Wpx, Hpx);
        g.fillStyle = '#c92a2a'; g.textAlign = 'center'; g.font = `700 ${Math.round(cell * .6)}px system-ui, sans-serif`; g.fillText('Ce l\'hai fatta! 🎁', Wpx / 2, Hpx / 2);
      }
    }
    function giro(t) {
      if (!cv.isConnected) { if (raf) { document.removeEventListener('keydown', tastiera); raf = 0; } return; }
      const dt = Math.min(0.05, (t - (ultimo || t)) / 1000); ultimo = t;
      if (!document.hidden) { aggiorna(dt); disegna(t); }
      raf = requestAnimationFrame(giro);
    }
    /* comandi: frecce della tastiera, tocco e scorrimento sul gioco */
    function tastiera(e) {
      const m = { ArrowUp: 'su', ArrowDown: 'giu', ArrowLeft: 'sx', ArrowRight: 'dx' }[e.key];
      if (m && cv.isConnected) { e.preventDefault(); muovi(m); }
    }
    let p0 = null;
    cv.addEventListener('pointerdown', e => { p0 = { x: e.clientX, y: e.clientY }; });
    cv.addEventListener('pointerup', e => {
      if (!p0) return;
      const dx = e.clientX - p0.x, dy = e.clientY - p0.y; p0 = null;
      if (Math.hypot(dx, dy) < 22) return muovi('su');
      muovi(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'dx' : 'sx') : (dy < 0 ? 'su' : 'giu'));
    });
    cv.prova = { S, muovi, sicuro };
    x.hooks.push(() => {
      misura(); nuovo(); tentativi = 1; aggiornaHud();
      document.addEventListener('keydown', tastiera);
      window.addEventListener('resize', () => cv.isConnected && misura());
      raf = requestAnimationFrame(giro);
    });
  },

  /* impiccato col biscotto: a ogni errore se ne mangia un pezzo (gambe, braccia, testa) */
  impiccato(d, x) {
    const frase = String(d.frase || 'BUON NATALE').toUpperCase();
    /* ultimo morso: testa e busto insieme, del biscotto non resta niente */
    const pezziOrdine = [['gamba-s'], ['gamba-d'], ['braccio-s'], ['braccio-d'], ['testa', 'busto', 'busto-deco']];
    const maxErr = pezziOrdine.length;
    if (d.testo) x.el.append(paragrafi(d.testo, 'nota'));
    const biscotto = h('div', { class: 'ip-biscotto', html: SVG_BISCOTTO, 'aria-hidden': 'true' });
    const morsi = h('p', { class: 'ip-morsi' });
    const fraseEl = h('div', { class: 'ip-frase', 'aria-live': 'polite' });
    const tastiera = h('div', { class: 'ip-tastiera' });
    const esito = h('div', { class: 'ip-esito' });
    x.el.append(h('div', { class: 'ip-scena' }, biscotto, morsi), fraseEl, tastiera, esito);
    let trovate, errori, finita;
    const lettere = new Set([...frase].filter(c => /[A-Z]/.test(c)));
    function disegnaFrase() {
      fraseEl.replaceChildren(...frase.split(' ').map(par => h('span', { class: 'ip-parola' },
        [...par].map(c => /[A-Z]/.test(c) ? h('span', { class: 'ip-lettera' + (trovate.has(c) ? ' vista' : '') }, trovate.has(c) ? c : '') : h('span', { class: 'ip-segno' }, c)))));
    }
    function aggiornaMorsi() {
      const r = maxErr - errori;
      morsi.textContent = r === maxErr ? 'Biscotto intero: hai 5 morsi a disposizione' : r > 0 ? `Morsi rimasti: ${r}` : 'Biscotto finito!';
    }
    function mangia(n) {
      const pezzi = (pezziOrdine[n] || []).map(id => biscotto.querySelector(`[data-pezzo="${id}"]`)).filter(Boolean);
      if (!pezzi.length) return;
      pezzi.forEach((pz, k) => {
        if (RIDOTTO) { pz.classList.add('mangiato'); return; }
        pz.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(1.08) rotate(-6deg)', opacity: 1, offset: .25 }, { transform: 'scale(.4) translateY(-14px)', opacity: 0 }], { duration: 520, delay: k ? 160 : 0, easing: 'ease-in', fill: 'forwards' })
          .finished.then(() => pz.classList.add('mangiato'), () => pz.classList.add('mangiato'));
      });
      const r = pezzi[0].getBoundingClientRect();
      FX.scintille(r.left + r.width / 2, r.top + r.height / 2, 10);
      const gnam = h('span', { class: 'ip-gnam' }, 'Gnam!');
      biscotto.append(gnam); setTimeout(() => gnam.remove(), 900);
    }
    function prova(c, btn) {
      if (finita || btn.disabled) return;
      btn.disabled = true;
      if (lettere.has(c)) {
        trovate.add(c); btn.classList.add('si'); Suono.giusto(); disegnaFrase();
        if ([...lettere].every(l => trovate.has(l))) vinto();
      } else {
        btn.classList.add('no'); Suono.errore(); vibra(40); mangia(errori); errori++; aggiornaMorsi();
        if (errori >= maxErr) perso();
      }
    }
    function vinto() {
      finita = true;
      [...tastiera.children].forEach(b => { b.disabled = true; });
      const r = fraseEl.getBoundingClientRect(); FX.coriandoli(r.left + r.width / 2, r.top, { n: 70 }); Suono.vittoria();
      esito.replaceChildren(h('p', { class: 'ip-titolo' }, d.titoloVinto || 'Indovinato! 🎉'));
      if (d.testoVinto) esito.append(paragrafi(d.testoVinto));
      x.fine();
    }
    function perso() {
      finita = true;
      [...tastiera.children].forEach(b => { b.disabled = true; });
      esito.replaceChildren(h('p', { class: 'ip-titolo' }, d.titoloPerso || 'Biscotto finito! 🍪'),
        paragrafi(d.testoPerso || 'Il biscotto è stato mangiato tutto… ma in cucina ce n\'è un altro.'),
        h('div', { class: 'btn-riga centro' }, h('button', { class: 'btn', type: 'button', onclick: inizia }, 'Riprova con un biscotto nuovo')));
    }
    function inizia() {
      trovate = new Set(); errori = 0; finita = false;
      biscotto.querySelectorAll('[data-pezzo]').forEach(p => { p.classList.remove('mangiato'); p.getAnimations().forEach(a => a.cancel()); });
      tastiera.replaceChildren(...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(c => {
        const b = h('button', { class: 'ip-tasto', type: 'button', 'aria-label': 'Lettera ' + c }, c);
        b.addEventListener('click', () => prova(c, b));
        return b;
      }));
      esito.replaceChildren(); disegnaFrase(); aggiornaMorsi();
    }
    if (memoria.ha('completati', x.chiave)) {
      trovate = new Set(lettere); errori = 0; finita = true; disegnaFrase(); morsi.textContent = 'Già indovinato 🎉';
      tastiera.remove();
      return;
    }
    inizia();
  },

  /* scherzo: domande con foto, risposte da ritentare, trabocchetto con risposta extra */
  scherzo(d, x) {
    const dom = d.domande || [];
    let i = 0;
    if (d.testo) x.el.append(paragrafi(d.testo, 'nota'));
    const prog = h('div', { class: 'q-progresso' }, dom.map(() => h('span', { class: 'q-punto' })));
    const area = h('div', { class: 'q-area', 'aria-live': 'polite' });
    x.el.append(prog, area);
    function mostra() {
      const q = dom[i];
      area.replaceChildren();
      const opz = h('div', { class: 'q-opzioni' });
      const commento = h('p', { class: 'q-commento', hidden: true });
      const avanti = h('button', { class: 'btn', type: 'button', hidden: true, style: { marginTop: '1rem' } }, i < dom.length - 1 ? 'Domanda successiva' : 'Vedi il risultato');
      let errori = 0, extraMesso = false;
      const giusto = b => {
        [...opz.children].forEach(bb => { bb.disabled = true; });
        b.classList.add('giusta'); Suono.giusto();
        const r = b.getBoundingClientRect(); FX.scintille(r.right - 30, r.top + r.height / 2, 14);
        prog.children[i].classList.add('fatto');
        commento.textContent = q.commento || 'Esatto!'; commento.hidden = false; avanti.hidden = false;
      };
      const sbagliato = b => {
        errori++;
        b.disabled = true; b.classList.add('sbagliata'); Suono.errore(); vibra(40); b.animate(SCUOTI, 400);
        let msg = q.sbagliato || 'No! Riprova 😄';
        if (q.extra && !extraMesso) {
          extraMesso = true; msg = q.dopoErrore || msg;
          const e = h('button', { class: 'q-opz q-extra', type: 'button' }, q.extra);
          e.addEventListener('click', () => giusto(e));
          opz.append(e);
          e.animate([{ opacity: 0, transform: 'translateY(8px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'ease-out' });
        } else if (q.extra) msg = q.ancora || 'Ancora no! 🙈';
        commento.textContent = msg; commento.hidden = false;
        commento.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 });
      };
      (q.opzioni || []).forEach((testo, k) => {
        const b = h('button', { class: 'q-opz', type: 'button' }, testo);
        b.addEventListener('click', () => (q.giusta != null && k === q.giusta ? giusto(b) : sbagliato(b)));
        opz.append(b);
      });
      avanti.addEventListener('click', () => { i++; i < dom.length ? mostra() : finale(); });
      area.append(h('p', { class: 'q-numero' }, `Domanda ${i + 1} di ${dom.length}`),
        q.foto ? h('figure', { class: 'sc-foto' }, h('img', { src: q.foto, alt: '', decoding: 'async' })) : null,
        h('p', { class: 'q-domanda' }, q.domanda), opz, commento, avanti);
      area.animate([{ opacity: 0, transform: 'translateX(14px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'ease-out' });
      x.el.closest('.scheda-corpo')?.scrollTo({ top: 0, behavior: RIDOTTO ? 'auto' : 'smooth' });
    }
    function finale() {
      area.replaceChildren();
      const f = d.finale || {};
      area.append(h('p', { class: 'q-esito', style: { fontSize: '2rem' } }, f.titolo || 'Scherzetto!'), paragrafi(f.testo || ''));
      const r = area.getBoundingClientRect(); FX.coriandoli(r.left + r.width / 2, r.top + 30, { n: 60 }); Suono.vittoria();
      x.fine();
    }
    if (dom.length) mostra();
  },

  quiz(d, x) {
    const dom = d.domande || [];
    let i = 0, punti = 0;
    if (d.testo) x.el.append(paragrafi(d.testo, 'nota'));
    const prog = h('div', { class: 'q-progresso' }, dom.map(() => h('span', { class: 'q-punto' })));
    const area = h('div', { class: 'q-area', 'aria-live': 'polite' });
    x.el.append(prog, area);
    function mostra() {
      const q = dom[i];
      area.replaceChildren();
      const opz = h('div', { class: 'q-opzioni' });
      const commento = h('p', { class: 'q-commento', hidden: true });
      const avanti = h('button', { class: 'btn', type: 'button', hidden: true, style: { marginTop: '1rem' } }, i < dom.length - 1 ? 'Avanti' : 'Vedi il risultato');
      const giusta = q.giusta ?? 0;
      (q.opzioni || []).forEach((testo, k) => {
        const b = h('button', { class: 'q-opz', type: 'button' }, testo);
        b.addEventListener('click', () => {
          const tutti = [...opz.children];
          tutti.forEach(bb => { bb.disabled = true; });
          if (k === giusta) {
            punti++; b.classList.add('giusta'); Suono.giusto();
            const r = b.getBoundingClientRect(); FX.scintille(r.right - 30, r.top + r.height / 2, 14);
          } else {
            b.classList.add('sbagliata'); if (tutti[giusta]) tutti[giusta].classList.add('giusta');
            Suono.errore(); vibra(40); b.animate(SCUOTI, 400);
          }
          prog.children[i].classList.add(k === giusta ? 'fatto' : 'mancato');
          commento.textContent = q.commento || (k === giusta ? 'Esatto!' : 'Quasi!');
          commento.hidden = false; avanti.hidden = false;
        });
        opz.append(b);
      });
      avanti.addEventListener('click', () => { i++; i < dom.length ? mostra() : risultato(); });
      area.append(h('p', { class: 'q-numero' }, `Domanda ${i + 1} di ${dom.length}`), h('p', { class: 'q-domanda' }, q.domanda), opz, commento, avanti);
      area.animate([{ opacity: 0, transform: 'translateX(14px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'ease-out' });
    }
    function risultato() {
      area.replaceChildren();
      const tot = dom.length, e = d.esito || {};
      const frase = d.voti && d.voti[punti] != null ? d.voti[punti] /* voto per numero di risposte giuste */
        : punti === tot ? (e.tutte || 'Perfetto, tutte giuste!') : punti >= tot / 2 ? (e.buono || 'Niente male!') : (e.poche || 'Ci sei quasi!');
      area.append(tot > 1 ? h('p', { class: 'q-punteggio' }, `${punti} su ${tot}`) : null, h('p', { class: 'q-esito', style: tot > 1 ? null : { fontSize: '2rem' } }, frase));
      const soglia = d.soglia || 0;
      if (punti >= soglia) x.fine();
      else area.append(h('p', null, `Per il premio ne servono almeno ${soglia}.`), h('button', { class: 'btn', type: 'button', onclick: () => { i = 0; punti = 0; [...prog.children].forEach(p => { p.className = 'q-punto'; }); mostra(); } }, 'Riprova'));
    }
    if (dom.length) mostra();
  },

  differenze(d, x) {
    /* trova le differenze: due foto (originale e ritoccata), tocca dove cambiano */
    const diff = d.differenze || [];
    const n = diff.length;
    const rapporto = d.rapporto || 0.75; /* altezza / larghezza */
    const giaFatto = memoria.ha('completati', x.chiave);
    const trovate = new Set(giaFatto ? diff.map((_, i) => i) : []);
    let aiuti = d.aiuti == null ? 2 : d.aiuti, finito = giaFatto, errori = [], bloccato = false;
    const info = h('p', { class: 'm-info df-info' }, giaFatto ? (d.fatto || 'Tutte trovate! 🔎') : (d.testo || `Le due foto sembrano uguali, ma ci sono ${n} differenze. Toccale su una delle due foto.`));
    const conta = h('div', { class: 'df-conta', 'aria-live': 'polite' });
    const pallini = diff.map(() => h('span', { class: 'df-pallino' }));
    conta.append(...pallini);
    const crea = (src, nome) => {
      const box = h('div', { class: 'df-foto', style: { aspectRatio: `1 / ${rapporto}`, '--rapp': rapporto }, role: 'img', 'aria-label': nome });
      box.append(h('img', { src, alt: '', draggable: 'false' }), h('span', { class: 'df-etichetta' }, nome));
      return box;
    };
    const fotoA = crea(d.originale, 'Originale'), fotoB = crea(d.modificata, 'Ritoccata');
    const scatole = [fotoA, fotoB];
    const anelli = diff.map((p) => scatole.map(b => {
      const a = h('span', { class: 'df-anello', style: { left: p.x + '%', top: p.y + '%', width: (p.r * 2) + '%' } });
      b.append(a); return a;
    }));
    const aggiorna = () => {
      pallini.forEach((p, i) => p.classList.toggle('pieno', i < trovate.size));
      anelli.forEach((cop, i) => cop.forEach(a => a.classList.toggle('visto', trovate.has(i))));
    };
    const vinci = () => {
      finito = true; aggiorna(); aiuto.hidden = true;
      info.textContent = d.fatto || 'Tutte trovate! Occhio di falco 🦅';
      const r = fotoA.getBoundingClientRect(); FX.coriandoli(r.left + r.width / 2, r.top + 30, { n: 90 }); Suono.vittoria();
      memoria.aggiungi('completati', x.chiave);
      x.fine();
    };
    const tocca = (box, e) => {
      if (finito || bloccato) return;
      const r = box.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width * 100, py = (e.clientY - r.top) / r.width * 100; /* entrambe in % della larghezza */
      let migliore = -1, dist = Infinity;
      diff.forEach((p, i) => {
        const dd = Math.hypot(px - p.x, py - p.y * rapporto);
        if (dd <= p.r + (d.tolleranza == null ? 3 : d.tolleranza) && dd < dist) { dist = dd; migliore = i; }
      });
      if (migliore >= 0 && !trovate.has(migliore)) {
        trovate.add(migliore); aggiorna(); Suono.giusto(); vibra(20);
        anelli[migliore].forEach(a => a.animate([{ transform: 'translate(-50%,-50%) scale(1.8)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }], { duration: RIDOTTO ? 1 : 380, easing: 'cubic-bezier(.3,1.5,.6,1)' }));
        if (trovate.size === n) vinci();
        else info.textContent = `Trovate ${trovate.size} di ${n}`;
        return;
      }
      if (migliore >= 0) return; /* già trovata */
      const xm = h('span', { class: 'df-x', style: { left: px + '%', top: (py / rapporto) + '%' } }, '✕');
      box.append(xm); setTimeout(() => xm.remove(), 700);
      Suono.errore(); vibra([30, 40, 30]);
      const ora = Date.now(); errori = errori.filter(t => ora - t < 4000); errori.push(ora);
      if (errori.length >= 4) { /* niente tocchi a raffica */
        bloccato = true; errori = [];
        scatole.forEach(b => b.classList.add('df-ferma'));
        info.textContent = 'Piano, occhi aperti! 👀 Aspetta un attimo…';
        setTimeout(() => { bloccato = false; scatole.forEach(b => b.classList.remove('df-ferma')); info.textContent = `Trovate ${trovate.size} di ${n}`; }, 2500);
      }
    };
    scatole.forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); tocca(b, e); }));
    const aiuto = h('button', { class: 'btn-testo', type: 'button' });
    const scriviAiuto = () => { aiuto.textContent = `💡 Un aiutino (${aiuti})`; aiuto.disabled = !aiuti; };
    aiuto.addEventListener('click', () => {
      if (finito || !aiuti) return;
      const resta = diff.map((_, i) => i).filter(i => !trovate.has(i));
      const i = resta[Math.floor(Math.random() * resta.length)];
      aiuti--; scriviAiuto(); Suono.tick();
      const p = diff[i];
      const zona = h('span', { class: 'df-zona', style: { left: p.x + '%', top: p.y + '%', width: Math.max(p.r * 2 + 14, 26) + '%' } });
      fotoB.append(zona); setTimeout(() => zona.remove(), 2600);
    });
    scriviAiuto();
    aggiorna();
    x.el.append(info, conta, h('div', { class: 'df-coppia' + (d.affiancate ? ' df-affiancate' : '') }, fotoA, fotoB));
    if (!giaFatto && aiuti) x.el.append(h('div', { class: 'btn-riga centro' }, aiuto));
    if (giaFatto) aiuto.hidden = true;
  },
  puzzle(d, x) {
    /* puzzle a scambio: tocca due tessere per scambiarle */
    const col = d.colonne || 4, rig = d.righe || 4, n = col * rig;
    const rapporto = d.rapporto || (rig / col);
    const giaFatto = memoria.ha('completati', x.chiave);
    let ordine;
    if (giaFatto) ordine = [...Array(n).keys()];
    else {
      do { ordine = mescola([...Array(n).keys()]); } while (ordine.filter((v, i) => v === i).length > Math.max(1, Math.floor(n / 8)));
    }
    const info = h('p', { class: 'm-info pz-info' }, giaFatto ? 'Puzzle completato 🧩' : (d.testo || 'Tocca due tessere per scambiarle e ricomponi la foto.'));
    const griglia = h('div', { class: 'pz-griglia', style: { '--col': col, '--rig': rig, aspectRatio: `${1} / ${rapporto}` } });
    const guarda = h('button', { class: 'btn-testo', type: 'button' }, 'Sbircia la foto');
    const sbircia = h('img', { class: 'pz-sbircia', src: d.foto, alt: '' });
    let scelta = null, mosse = 0, finito = giaFatto;
    const tessere = [];
    const disegna = () => ordine.forEach((v, i) => {
      const t = tessere[i];
      const cx = v % col, cy = Math.floor(v / col);
      t.style.backgroundPosition = `${col > 1 ? cx * 100 / (col - 1) : 0}% ${rig > 1 ? cy * 100 / (rig - 1) : 0}%`;
      t.classList.toggle('pz-ok', finito || v === i);
    });
    for (let i = 0; i < n; i++) {
      const t = h('button', { class: 'pz-tessera', type: 'button', 'aria-label': `Tessera ${i + 1}`, style: { backgroundImage: `url("${d.foto}")`, backgroundSize: `${col * 100}% ${rig * 100}%` } });
      t.addEventListener('click', () => {
        if (finito) return;
        if (scelta === null) { scelta = i; t.classList.add('pz-scelta'); Suono.tick(); return; }
        const a = scelta; scelta = null; tessere[a].classList.remove('pz-scelta');
        if (a === i) return;
        [ordine[a], ordine[i]] = [ordine[i], ordine[a]]; mosse++;
        disegna();
        [tessere[a], tessere[i]].forEach(tt => tt.animate([{ transform: 'scale(.86)' }, { transform: 'scale(1)' }], { duration: RIDOTTO ? 1 : 260, easing: 'cubic-bezier(.3,1.6,.6,1)' }));
        const giuste = ordine.filter((v, k) => v === k).length;
        if ((ordine[a] === a || ordine[i] === i)) Suono.giusto(); else Suono.tick();
        if (giuste === n) {
          finito = true; disegna(); griglia.classList.add('pz-finito'); guarda.hidden = true; sbircia.hidden = true;
          info.textContent = d.fatto || `Fatto in ${mosse} mosse! 🎉`;
          const r = griglia.getBoundingClientRect(); FX.coriandoli(r.left + r.width / 2, r.top + 30, { n: 90 }); Suono.vittoria();
          x.fine();
        } else info.textContent = `Tessere al posto giusto: ${giuste} di ${n}`;
      });
      tessere.push(t); griglia.append(t);
    }
    disegna();
    if (giaFatto) griglia.classList.add('pz-finito');
    sbircia.hidden = true;
    guarda.addEventListener('click', () => { sbircia.hidden = !sbircia.hidden; guarda.textContent = sbircia.hidden ? 'Sbircia la foto' : 'Nascondi la foto'; });
    x.el.append(info, griglia);
    if (!giaFatto) x.el.append(h('div', { class: 'btn-riga' }, guarda), sbircia);
  },

  /* "Acchiappa la fortuna": tocca gli oggetti che cadono prima che tocchino terra.
     Punteggio da raggiungere entro il tempo; i "cattivi" tolgono punti. Riprove infinite. */
  acchiappa(d, x) {
    const TEMPO = d.tempo || 30, OBIETTIVO = d.obiettivo || 20;
    const OGG = d.oggetti || [
      { e: '🎟️', punti: 1, peso: 70, nome: 'biglietto' },
      { e: '🍀', punti: 3, peso: 10, nome: 'quadrifoglio' },
      { e: '🪨', punti: -2, peso: 20, nome: 'carbone' }];
    const pesoTot = OGG.reduce((a, o) => a + o.peso, 0);
    const scegli = () => { let r = Math.random() * pesoTot; for (const o of OGG) if ((r -= o.peso) < 0) return o; return OGG[0]; };
    let giaFatto = memoria.ha('completati', x.chiave), inCorso = false, punti = 0, t0 = 0, ultimo = 0, raf = 0, partite = 0;
    const lPunti = h('b', null, '0'), lTempo = h('b', null, String(TEMPO));
    const hud = h('div', { class: 'ac-hud' },
      h('div', null, h('small', null, 'Punti'), lPunti, h('small', null, ' / ' + OBIETTIVO)),
      h('div', null, h('small', null, 'Tempo'), lTempo, h('small', null, ' s')));
    const campo = h('div', { class: 'ac-campo' });
    const legenda = h('p', { class: 'ac-legenda' }, OGG.map(o => h('span', null, o.e + ' ' + (o.punti > 0 ? '+' : '') + o.punti)));
    const stato = h('p', { class: 'ac-stato', 'aria-live': 'polite' }, giaFatto ? (d.fatto || 'Fortuna acchiappata! 🎉') : (d.testo || `Tocca gli oggetti che cadono prima che arrivino giù. Fai almeno ${OBIETTIVO} punti in ${TEMPO} secondi!`));
    const btn = h('button', { class: 'btn', type: 'button' }, giaFatto ? 'Gioca ancora' : 'Inizia');
    const riga = h('div', { class: 'btn-riga centro' }, btn);
    const vivi = new Set();
    const pulisci = () => { vivi.forEach(v => v.el.remove()); vivi.clear(); };
    const spunta = (testo, cx, cy, buono) => {
      const s = h('span', { class: 'ac-punti' + (buono ? '' : ' male'), style: { left: cx + 'px', top: cy + 'px' } }, testo);
      campo.append(s); setTimeout(() => s.remove(), 700);
    };
    const nuovo = () => {
      const o = scegli(), W = campo.clientWidth;
      const el = h('button', { class: 'ac-ogg', type: 'button', 'aria-label': o.nome || 'oggetto' }, o.e);
      const v = { el, o, x: 8 + Math.random() * Math.max(10, W - 64), y: -56, vel: 0, preso: false };
      const avanzato = (performance.now() - t0) / 1000 / TEMPO;
      v.vel = (campo.clientHeight + 60) / (3.1 - 1.1 * avanzato) ;
      el.style.left = v.x + 'px';
      el.addEventListener('pointerdown', e => {
        e.preventDefault();
        if (!inCorso || v.preso) return;
        v.preso = true; vivi.delete(v);
        punti = Math.max(0, punti + o.punti); lPunti.textContent = String(punti);
        spunta((o.punti > 0 ? '+' : '') + o.punti, v.x + 20, v.y, o.punti > 0);
        if (o.punti > 0) { Suono.giusto(); vibra(10); } else { Suono.errore(); vibra([30, 30, 30]); campo.classList.remove('scossa'); void campo.offsetWidth; campo.classList.add('scossa'); }
        el.classList.add(o.punti > 0 ? 'preso' : 'brutto'); setTimeout(() => el.remove(), 260);
      });
      campo.append(el); vivi.add(v);
    };
    let prec = 0;
    const giro = now => {
      if (!campo.isConnected) { inCorso = false; return; }
      const dt = Math.min(0.05, (now - prec) / 1000); prec = now;
      const t = (now - t0) / 1000, resto = Math.max(0, TEMPO - t);
      lTempo.textContent = String(Math.ceil(resto));
      if (resto <= 0) return fine();
      const passo = 0.62 - 0.2 * (t / TEMPO);
      if (t - ultimo > passo) { ultimo = t; nuovo(); }
      const H = campo.clientHeight;
      vivi.forEach(v => { v.y += v.vel * dt; v.el.style.transform = `translateY(${v.y}px)`; if (v.y > H) { v.el.remove(); vivi.delete(v); } });
      raf = requestAnimationFrame(giro);
    };
    const inizia = () => {
      pulisci(); punti = 0; lPunti.textContent = '0'; lTempo.textContent = String(TEMPO); partite++;
      inCorso = true; riga.hidden = true; campo.classList.add('attivo');
      stato.textContent = d.via || 'Via! Acchiappa la fortuna 🍀';
      t0 = prec = performance.now(); ultimo = -1;
      raf = requestAnimationFrame(giro);
    };
    function fine() {
      inCorso = false; cancelAnimationFrame(raf); pulisci(); campo.classList.remove('attivo'); riga.hidden = false;
      if (punti >= OBIETTIVO) {
        stato.textContent = (d.fatto || `${punti} punti: fortuna acchiappata! 🎉`).replace('{punti}', punti);
        btn.textContent = 'Gioca ancora';
        const r = campo.getBoundingClientRect(); FX.coriandoli(r.left + r.width / 2, r.top + 40, { n: 90 }); Suono.vittoria();
        if (!giaFatto) { giaFatto = true; x.fine(); }
      } else {
        Suono.errore();
        const frasi = d.perso || [`${punti} punti… ne servono ${OBIETTIVO}. La fortuna è scappata, riprova!`, `${punti} punti! Ci sei quasi, occhio al carbone 🪨`, `${punti} punti. Dita più veloci e si vince 😉`];
        stato.textContent = frasi[(partite - 1) % frasi.length].replace('{punti}', punti);
        btn.textContent = 'Riprova';
      }
    }
    btn.addEventListener('click', inizia);
    x.el.append(h('div', { class: 'ac' }, hud, campo, legenda, stato, riga));
    campo.prova = { inizia, stato: () => ({ punti, inCorso, vivi: vivi.size }) };
  },

  benzina(d, x) {
    /* "Fai il pieno": tieni premuto per erogare, lascia nella zona verde.
       Il flusso accelera; troppo poco o troppo (trabocca) = si riparte. */
    const [zMin, zMax] = d.zona || [90, 98];
    const prezzo = d.prezzo || 1.799, litriPieno = d.litri || 50;
    const giaFatto = memoria.ha('completati', x.chiave);
    const fluido = h('div', { class: 'bz-fluido' });
    const zona = h('div', { class: 'bz-zona', style: { bottom: zMin + '%', height: (zMax - zMin) + '%' } }, h('span', null, 'PIENO'));
    const tanica = h('div', { class: 'bz-tanica', 'aria-hidden': 'true' }, zona, fluido, h('div', { class: 'bz-tacche' }));
    const lEuro = h('b', null, '0,00'), lLitri = h('b', null, '0,00');
    const display = h('div', { class: 'bz-display' },
      h('div', null, h('small', null, 'EURO'), lEuro), h('div', null, h('small', null, 'LITRI'), lLitri),
      h('div', { class: 'bz-prezzo' }, h('small', null, '€/L'), String(prezzo.toFixed(3)).replace('.', ',')));
    const stato = h('p', { class: 'bz-stato', 'aria-live': 'polite' }, giaFatto ? (d.fatto || 'Pieno fatto! ⛽') : (d.testo || 'Tieni premuto il bottone e lascialo quando il serbatoio arriva nella zona verde. Attenta a non farlo traboccare!'));
    const btn = h('button', { class: 'bz-btn', type: 'button' }, h('span', { class: 'bz-pistola' }, '⛽'), h('span', null, 'Tieni premuto'));
    const tentLbl = h('p', { class: 'bz-tent' });
    let livello = 0, t0 = 0, raf = 0, eroga = false, finito = giaFatto, tentativi = 0, fuori = 0;
    const mostra = () => {
      fluido.style.height = Math.min(livello, 100) + '%';
      const litri = litriPieno * Math.min(livello, 104) / 100;
      lLitri.textContent = litri.toFixed(2).replace('.', ',');
      lEuro.textContent = (litri * prezzo).toFixed(2).replace('.', ',');
      tanica.classList.toggle('bz-in', livello >= zMin && livello <= zMax);
    };
    const passo = now => {
      const t = (now - t0) / 1000;
      livello = 9 * t + 13 * t * t;           /* parte piano, poi accelera */
      mostra();
      if (Suono.tick && Math.random() < 0.18) Suono.tick();
      if (livello > 100) return stop(true);
      raf = requestAnimationFrame(passo);
    };
    const inizia = e => {
      if (finito || eroga) return;
      e.preventDefault(); eroga = true; livello = 0; t0 = performance.now();
      tanica.classList.remove('bz-trabocca'); btn.classList.add('premuto');
      stato.textContent = 'Glu glu glu…';
      raf = requestAnimationFrame(passo);
    };
    function stop(trabocca) {
      if (!eroga) return;
      eroga = false; cancelAnimationFrame(raf); btn.classList.remove('premuto'); tentativi++;
      tentLbl.textContent = `Tentativi: ${tentativi}`;
      if (trabocca) {
        livello = 104; mostra(); tanica.classList.add('bz-trabocca'); Suono.errore(); vibra([30, 40, 30]);
        stato.textContent = (d.trabocca || ['Trabocca! 💦 Hai annaffiato il benzinaio.', 'Di nuovo fuori! Piano col grilletto 😅', 'Splash! Ritenta.'])[fuori++ % 3];
        return;
      }
      if (livello >= zMin && livello <= zMax) {
        finito = true; tanica.classList.add('bz-ok'); btn.disabled = true;
        stato.textContent = d.fatto || 'Pieno perfetto! ⛽';
        const r = tanica.getBoundingClientRect(); FX.coriandoli(r.left + r.width / 2, r.top + 20, { n: 80 }); Suono.vittoria(); vibra(20);
        x.fine();
      } else {
        Suono.errore();
        stato.textContent = livello < zMin - 25 ? 'Così ci arrivi a malapena al distributore dopo 😄 Riprova.' : 'Quasi! Ancora un pelo. Si riparte da zero.';
      }
    }
    btn.addEventListener('pointerdown', e => { try { btn.setPointerCapture(e.pointerId); } catch (er) { /* niente */ } inizia(e); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => btn.addEventListener(t, () => stop(false)));
    btn.addEventListener('contextmenu', e => e.preventDefault());
    btn.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) inizia(e); });
    btn.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') stop(false); });
    if (giaFatto) { livello = (zMin + zMax) / 2; tanica.classList.add('bz-ok'); btn.disabled = true; }
    mostra();
    x.el.append(h('div', { class: 'bz' }, display, h('div', { class: 'bz-centro' }, tanica), stato, h('div', { class: 'btn-riga' }, btn), tentLbl));
  },

  regalo(d, x) {
    /* "Dov'è il regalo?": tre pacchi, il buono sotto uno, si mescolano: segui quello giusto.
       d.round = [[scambi, ms per scambio], ...] (default 3 round sempre più veloci) */
    const ROUND = d.round || [[6, 520], [9, 420], [12, 340]];
    const oggetto = d.oggetto || '🎟️';
    const giaFatto = memoria.ha('completati', x.chiave);
    const pista = h('div', { class: 'rg-pista' });
    const slot = [0, 1, 2];               /* slot[i] = posizione del pacco i */
    const pacchi = [0, 1, 2].map(i => {
      const p = h('button', { class: 'rg-pacco', type: 'button', 'aria-label': `Pacco ${i + 1}`, disabled: true },
        h('span', { class: 'rg-coperchio' }), h('span', { class: 'rg-scatola' }), h('span', { class: 'rg-fiocco' }));
      pista.append(p); return p;
    });
    const premio = h('span', { class: 'rg-oggetto', 'aria-hidden': 'true' }, oggetto);
    pista.append(premio);
    const pallini = h('div', { class: 'rg-round' }, ROUND.map(() => h('span')));
    const stato = h('p', { class: 'rg-stato', 'aria-live': 'polite' });
    const via = h('button', { class: 'btn', type: 'button' }, 'Inizia');
    const riga = h('div', { class: 'btn-riga centro' }, via);
    let r = 0, giusto = 1, bloccato = true;
    const posa = (anim) => pacchi.forEach((p, i) => { p.style.transition = anim ? '' : 'none'; p.style.left = `calc(${slot[i]} * (100% / 3))`; });
    const metti = () => { premio.style.left = `calc(${slot[giusto]} * (100% / 3))`; };
    const alza = (i, su) => pacchi[i].classList.toggle('su', su);
    const aspetta = ms => new Promise(res => setTimeout(res, RIDOTTO ? Math.min(ms, 60) : ms));
    const segna = () => [...pallini.children].forEach((s, i) => { s.className = i < r ? 'fatto' : i === r ? 'ora' : ''; });
    async function gioca() {
      riga.hidden = true; segna();
      giusto = Math.floor(Math.random() * 3); metti(); premio.hidden = false;
      stato.textContent = `Round ${r + 1} di ${ROUND.length}: guarda bene dov'è il buono…`;
      alza(giusto, true); await aspetta(1300); alza(giusto, false); await aspetta(450);
      premio.hidden = true;
      const [n, ms] = ROUND[r];
      pista.style.setProperty('--rg-ms', ms + 'ms');
      stato.textContent = 'Si mescola! Non perderlo di vista 👀';
      let ultimo = -1;
      for (let k = 0; k < n; k++) {
        let a, b; do { a = Math.floor(Math.random() * 3); b = Math.floor(Math.random() * 3); } while (a === b || a + b * 3 === ultimo);
        ultimo = a + b * 3;
        const ia = slot.indexOf(a), ib = slot.indexOf(b);
        slot[ia] = b; slot[ib] = a;
        pacchi[ia].classList.add('salta'); pacchi[ib].classList.add('passa');
        posa(true); Suono.tick();
        await aspetta(ms);
        pacchi[ia].classList.remove('salta'); pacchi[ib].classList.remove('passa');
      }
      stato.textContent = 'Dov\'è il buono? Tocca un pacco.';
      bloccato = false; pacchi.forEach(p => { p.disabled = false; });
    }
    pacchi.forEach((p, i) => p.addEventListener('click', async () => {
      if (bloccato) return;
      bloccato = true; pacchi.forEach(q => { q.disabled = true; });
      metti(); premio.hidden = false;
      alza(i, true);
      if (i === giusto) {
        Suono.giusto(); vibra(15); r++; segna();
        if (r >= ROUND.length) {
          stato.textContent = d.fatto || 'Tutti i round superati! Che occhio 🎉';
          const rr = pista.getBoundingClientRect(); FX.coriandoli(rr.left + rr.width / 2, rr.top + 20, { n: 90 }); Suono.vittoria();
          x.fine(); return;
        }
        stato.textContent = r === ROUND.length - 1 ? (d.ultimo || 'Trovato! Ultimo round: ora si va veloci ⚡') : (['Bravissima, era proprio lì! 🎉', 'Trovato! Ora si fa sul serio 😏', 'Ancora giusto! Che concentrazione 🔥'][r - 1] || 'Trovato!');
        via.textContent = 'Round successivo'; await aspetta(900); alza(i, false); riga.hidden = false;
      } else {
        Suono.errore(); vibra([30, 40, 30]);
        await aspetta(500); alza(giusto, true);
        if (d.retrocedi && r > 0) { r--; segna(); stato.textContent = `Era nell'altro pacco! Si torna al round ${r + 1} 😬`; }
        else stato.textContent = d.sbagliato || 'Era nell\'altro pacco! Niente paura: rifai questo round.';
        via.textContent = 'Riprova'; await aspetta(1100); alza(i, false); alza(giusto, false); riga.hidden = false;
      }
    }));
    via.addEventListener('click', () => { pacchi.forEach((p, i) => alza(i, false)); gioca(); });
    posa(false); metti(); premio.hidden = true;
    if (giaFatto) { r = ROUND.length; segna(); stato.textContent = d.fatto || 'Tutti i round superati! Che occhio 🎉'; riga.hidden = true; giusto = 1; metti(); premio.hidden = false; alza(1, true); }
    else { segna(); stato.textContent = d.testo || 'Il buono è nascosto sotto uno dei tre pacchi. Guarda bene, seguilo mentre si mescolano e poi toccalo. Round sempre più veloci!'; }
    x.el.append(h('div', { class: 'rg' }, pallini, pista, stato, riga));
  },

  /* "La notte più lunga" (solstizio d'inverno): la scena è al buio, si trascina una lanterna
     col dito e si TOCCANO gli oggetti della lista quando sono nella luce. In giro ci sono
     anche oggetti intrusi: toccarne uno consuma la candela. Trovati tutti, arriva l'alba.
     d.oggetti [{e, nome, x, y}] (x, y in %), d.intrusi [emoji], d.tempo (s), d.penalita (s). */
  lanterna(d, x) {
    const TEMPO = d.tempo || 90, MULTA = d.penalita ?? 6;
    const OGG = (d.oggetti || [
      { e: '⭐', nome: 'la stella', x: 20, y: 18 }, { e: '🎁', nome: 'il regalo', x: 72, y: 70 },
      { e: '🔔', nome: 'la campanella', x: 45, y: 40 }]).map(o => ({ ...o, preso: false }));
    const SCENA = d.scena || [
      { e: '🌙', x: 85, y: 6, s: 30, luna: 1 }, { e: '✦', x: 10, y: 5, s: 12 }, { e: '✦', x: 33, y: 9, s: 9 }, { e: '✦', x: 58, y: 4, s: 11 },
      { e: '✦', x: 70, y: 16, s: 8 }, { e: '✦', x: 48, y: 14, s: 7 }, { e: '✦', x: 92, y: 22, s: 9 }, { e: '✦', x: 20, y: 20, s: 8 },
      { e: '🌲', x: 6, y: 40, s: 44 }, { e: '🌲', x: 16, y: 45, s: 34 }, { e: '🏠', x: 31, y: 43, s: 42 }, { e: '🌲', x: 47, y: 40, s: 30 },
      { e: '⛪', x: 58, y: 41, s: 40 }, { e: '🏡', x: 76, y: 44, s: 38 }, { e: '🌲', x: 92, y: 41, s: 46 },
      { e: '⛄', x: 80, y: 64, s: 34 }, { e: '🦌', x: 14, y: 70, s: 32 }, { e: '🛷', x: 48, y: 90, s: 28 }, { e: '🎄', x: 57, y: 60, s: 30 },
      { e: '🌲', x: 94, y: 86, s: 32 }, { e: '🌲', x: 4, y: 92, s: 30 }, { e: '🏘️', x: 30, y: 58, s: 34 }];
    /* intrusi in posizioni fisse (stesse a ogni partita), lontani dagli oggetti veri */
    let seme = [...String(x.chiave)].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7) >>> 0;
    const caso = () => ((seme = (seme * 1664525 + 1013904223) >>> 0) / 4294967296);
    const occupati = OGG.map(o => [o.x, o.y]).concat(SCENA.filter(s => (s.s || 30) > 20).map(s => [s.x, s.y]));
    const INTR = [];
    for (const e of (d.intrusi || [])) {
      for (let prova = 0; prova < 200; prova++) {
        const p = [6 + caso() * 88, 10 + caso() * 84];
        if (occupati.every(q => Math.hypot(q[0] - p[0], (q[1] - p[1]) * 1.5) > 9)) { occupati.push(p); INTR.push({ e, x: p[0], y: p[1] }); break; }
      }
    }
    let giaFatto = memoria.ha('completati', x.chiave), gioca = false, raf = 0, prec = 0, t = 0, partite = 0, sbagli = 0;
    let lx = 0, ly = 0, mx = 0, my = 0, R = 60, giu = null;
    const cielo = h('div', { class: 'ln-cielo' }), alba = h('div', { class: 'ln-alba' }), sole = h('div', { class: 'ln-sole' });
    const colle = h('div', { class: 'ln-colle' });
    const decori = SCENA.map(s => h('span', { class: 'ln-decoro' + (s.luna ? ' ln-luna' : ''), 'aria-hidden': 'true', style: { left: s.x + '%', top: s.y + '%', fontSize: (s.s || 30) + 'px' } }, s.e));
    OGG.forEach(o => { o.el = h('span', { class: 'ln-ogg', 'aria-hidden': 'true', style: { left: o.x + '%', top: o.y + '%' } }, o.e); });
    INTR.forEach(o => { o.el = h('span', { class: 'ln-ogg ln-intruso', 'aria-hidden': 'true', style: { left: o.x + '%', top: o.y + '%' } }, o.e); });
    const btn = h('button', { class: 'btn', type: 'button' }, 'Accendi la lanterna');
    const cartTesto = h('p', null);
    const riga = h('div', { class: 'ln-cartello' }, cartTesto, btn);
    const buio = h('div', { class: 'ln-buio' });
    const lume = h('span', { class: 'ln-lume', 'aria-hidden': 'true' }, '🏮');
    const lConta = h('b', null, '0'), barraI = h('i');
    const hud = h('div', { class: 'ln-hud' }, h('span', null, '🕯️'), h('div', { class: 'ln-barra' }, barraI), h('span', { class: 'ln-conta' }, lConta, ' / ' + OGG.length));
    const avvisoEl = h('div', { class: 'ln-avviso', 'aria-hidden': 'true' });
    const campo = h('div', { class: 'ln-campo', tabindex: '0', 'aria-label': 'Scena al buio: trascina la lanterna con il dito, tocca gli oggetti illuminati. Con la tastiera: frecce e Invio' },
      cielo, alba, sole, colle, decori, INTR.map(o => o.el), OGG.map(o => o.el), buio, lume, hud, avvisoEl, riga);
    const elenco = h('ul', { class: 'ln-elenco' }, OGG.map(o => { o.voce = h('li', { title: o.nome }, h('span', null, o.e), h('small', null, o.nome)); return o.voce; }));
    const stato = h('p', { class: 'ln-stato', 'aria-live': 'polite' });
    const quanti = () => OGG.filter(o => o.preso).length;
    const disegnaBuio = () => {
      buio.style.background = `radial-gradient(circle at ${lx}px ${ly}px, rgba(255,196,110,.14) 0, rgba(255,196,110,.04) ${R * .55}px, rgba(3,5,16,.6) ${R}px, rgba(3,5,16,.99) ${R * 1.35}px)`;
      lume.style.transform = `translate(${lx}px, ${ly + R * .8}px)`;
    };
    const segna = () => {
      OGG.forEach(o => { o.el.classList.toggle('preso', o.preso); o.voce.classList.toggle('preso', o.preso); });
      barraI.style.width = Math.max(0, 100 - t / TEMPO * 100) + '%'; lConta.textContent = quanti();
    };
    const avvisa = (testo, male) => {
      avvisoEl.textContent = testo; avvisoEl.className = 'ln-avviso ' + (male ? 'male' : 'bene');
      void avvisoEl.offsetWidth; avvisoEl.classList.add('via');
    };
    const punto = e => { const r = campo.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const porta = (px, py, su) => { mx = Math.min(campo.clientWidth, Math.max(0, px)); my = Math.min(campo.clientHeight, Math.max(0, py - su)); };
    /* tocco: cerca l'oggetto più vicino al punto toccato, purché sia nella luce */
    const tocca = (px, py) => {
      const W = campo.clientWidth, H = campo.clientHeight;
      let mig = null, dm = 1e9;
      for (const o of OGG.concat(INTR)) {
        if (o.preso) continue;
        const ox = o.x / 100 * W, oy = o.y / 100 * H, dd = Math.hypot(ox - px, oy - py);
        if (dd < 30 && dd < dm && Math.hypot(ox - lx, oy - ly) < R * 0.95) { mig = o; dm = dd; }
      }
      if (!mig) return;
      if (OGG.includes(mig)) trova(mig); else sbaglia(mig);
    };
    campo.addEventListener('pointerdown', e => {
      if (!gioca) return; e.preventDefault(); try { campo.setPointerCapture(e.pointerId); } catch (er) { /* niente */ }
      const [px, py] = punto(e); giu = { px, py, t: performance.now(), mosso: false, mouse: e.pointerType === 'mouse' };
      if (giu.mouse) porta(px, py, 0);
    });
    campo.addEventListener('pointermove', e => {
      if (!gioca) return;
      const [px, py] = punto(e);
      if (e.pointerType === 'mouse') { porta(px, py, 0); if (giu) giu.mosso = giu.mosso || Math.hypot(px - giu.px, py - giu.py) > 8; return; }
      if (!giu) return;
      if (!giu.mosso && Math.hypot(px - giu.px, py - giu.py) > 10) giu.mosso = true;
      if (giu.mosso) porta(px, py, 64);
    });
    const su = e => {
      if (!gioca || !giu) return;
      const [px, py] = punto(e);
      if (!giu.mosso && performance.now() - giu.t < 450) tocca(px, py);
      giu = null;
    };
    campo.addEventListener('pointerup', su);
    campo.addEventListener('pointercancel', () => { giu = null; });
    campo.addEventListener('keydown', e => {
      if (!gioca) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); return tocca(lx, ly); }
      const p = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[e.key];
      if (!p) return; e.preventDefault(); porta(mx + p[0], my + p[1], 0);
    });
    function trova(o) {
      o.preso = true; segna(); Suono.giusto(); vibra(15);
      const r = campo.getBoundingClientRect(); FX.coriandoli(r.left + o.x / 100 * r.width, r.top + o.y / 100 * r.height, { n: 16 });
      const n = quanti();
      if (n === OGG.length) return albeggia(true);
      avvisa('✓ ' + o.nome, false);
      stato.textContent = (d.trovato || 'Trovato {cosa}! Ne mancano {resto}.').replace('{cosa}', o.nome).replace('{resto}', OGG.length - n);
    }
    function sbaglia(o) {
      sbagli++; t = Math.min(TEMPO, t + MULTA); Suono.errore(); vibra([30, 30, 30]);
      o.el.classList.remove('no'); void o.el.offsetWidth; o.el.classList.add('no');
      campo.classList.remove('scossa'); void campo.offsetWidth; campo.classList.add('scossa');
      avvisa(`−${MULTA} s`, true);
      const frasi = d.sbagliato || ['Quello non c\'entra niente! La candela si consuma 🕯️', 'Intruso! Guarda bene la lista 👀', 'Nooo, non era quello. Occhio agli impostori!'];
      stato.textContent = frasi[(sbagli - 1) % frasi.length];
    }
    const giro = now => {
      if (!campo.isConnected) { gioca = false; return; }
      const dt = Math.min(0.05, (now - prec) / 1000); prec = now; t += dt;
      const k = 1 - Math.pow(0.0005, dt); lx += (mx - lx) * k; ly += (my - ly) * k;
      R = Math.max(40, Math.min(64, campo.clientWidth * 0.16) * (1 - 0.3 * t / TEMPO));
      disegnaBuio(); segna();
      if (t >= TEMPO) return spenta();
      raf = requestAnimationFrame(giro);
    };
    const inizia = () => {
      OGG.forEach(o => { o.preso = false; }); t = 0; sbagli = 0; partite++; giu = null;
      campo.classList.remove('giorno'); segna();
      lx = mx = campo.clientWidth / 2; ly = my = campo.clientHeight * 0.45; R = 60; disegnaBuio();
      gioca = true; riga.hidden = true; campo.classList.add('attivo'); campo.focus({ preventScroll: true });
      try { campo.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (er) { /* niente */ }
      stato.textContent = d.via || 'Trascina la lanterna col dito. Quando un oggetto della lista è nella luce, toccalo. Attenta agli intrusi!';
      prec = performance.now(); raf = requestAnimationFrame(giro);
    };
    function spenta() {
      gioca = false; cancelAnimationFrame(raf); campo.classList.remove('attivo'); Suono.errore(); vibra([40, 40, 40]);
      buio.style.background = 'rgba(3,5,16,.99)';
      const frasi = d.perso || ['La candela si è spenta… ne hai trovati {n} su {tot}. Riaccendila e riprova!', 'Buio pesto! {n} su {tot}. Ormai sai dove cercare 😉', '{n} su {tot}. Meno intrusi e ce la fai!'];
      stato.textContent = frasi[(partite - 1) % frasi.length].replace('{n}', quanti()).replace('{tot}', OGG.length);
      cartTesto.textContent = stato.textContent;
      btn.textContent = 'Riaccendi la lanterna'; riga.hidden = false;
    }
    function albeggia(festa) {
      gioca = false; cancelAnimationFrame(raf); campo.classList.remove('attivo');
      OGG.forEach(o => { o.preso = true; }); segna();
      campo.classList.add('giorno');
      stato.textContent = d.fatto || 'Li hai trovati tutti: ecco l\'alba! ☀️';
      btn.textContent = 'Gioca ancora'; cartTesto.textContent = ''; riga.classList.add('giu');
      if (festa) {
        Suono.vittoria();
        setTimeout(() => { const r = campo.getBoundingClientRect(); FX.coriandoli(r.left + r.width / 2, r.top + r.height * 0.35, { n: 80 }); }, 1600);
        setTimeout(() => { riga.hidden = false; if (!giaFatto) { giaFatto = true; x.fine(); } }, 2600);
      } else riga.hidden = false;
    }
    btn.addEventListener('click', inizia);
    if (giaFatto) albeggia(false);
    else cartTesto.textContent = d.testo || 'È la notte più lunga dell\'anno: accendi la lanterna e ritrova gli oggetti nascosti nel buio.';
    segna();
    x.el.append(h('div', { class: 'ln' }, elenco, campo, stato));
    campo.prova = { inizia, tocca, stato: () => ({ gioca, t, R, lx, ly, trovati: quanti(), intrusi: INTR.length, oggetti: OGG.map(o => ({ x: o.x, y: o.y, preso: o.preso })), finti: INTR.map(o => ({ x: o.x, y: o.y })) }), porta: (a, b) => porta(a, b, 0) };
  },

  /* "La tombola di Natale": una cartella, i numeri escono uno alla volta col loro nome della
     smorfia. Si toccano sulla cartella prima che qualcun altro in famiglia faccia tombola.
     d.cartella = 3 righe da 5 numeri, d.ultimo = numero della cartella che esce per ultimo,
     d.nomi {numero: nome}, d.avversari [nomi], d.ritmo (s tra un numero e l'altro),
     d.vuoti = quanti numeri estranei escono, d.margine = numeri in più prima di perdere. */
  tombola(d, x) {
    const NOMI = { 1: 'l\'Italia', 2: 'la bambina', 3: 'la gatta', 4: 'il maiale', 5: 'la mano', 7: 'il vaso', 9: 'la figliolanza', 10: 'i fagioli', 11: 'i topolini', 12: 'i soldati', 13: 'Sant\'Antonio', 14: 'l\'ubriaco', 15: 'il ragazzo', 17: 'la disgrazia', 19: 'la risata', 20: 'la festa', 22: 'il pazzo', 23: 'lo scemo', 24: 'le guardie', 25: 'Natale', 31: 'il padrone di casa', 32: 'il capitone', 33: 'gli anni di Cristo', 34: 'la testa', 35: 'l\'uccellino', 37: 'il monaco', 41: 'il coltello', 42: 'il caffè', 43: 'la donna al balcone', 45: 'il vino buono', 46: 'i soldi', 48: 'il morto che parla', 50: 'il pane', 51: 'il giardino', 52: 'la mamma', 53: 'il vecchio', 54: 'il cappello', 55: 'la musica', 56: 'la caduta', 57: 'il gobbo', 58: 'il pacco', 63: 'la sposa', 65: 'il pianto', 68: 'la zuppa cotta', 70: 'il palazzo', 72: 'lo stupore', 74: 'la grotta', 75: 'Pulcinella', 76: 'la fontana', 77: 'le gambe delle donne', 79: 'il ladro', 80: 'la bocca', 81: 'i fiori', 82: 'la tavola imbandita', 83: 'il maltempo', 84: 'la chiesa', 88: 'i caciocavalli', 89: 'la vecchia', 90: 'la paura', ...(d.nomi || {}) };
    const RIGHE = d.cartella || [[1, 10, 22, 42, 82], [14, 25, 33, 52, 77], [5, 45, 58, 63, 90]];
    const MIEI = RIGHE.flat(), ULTIMO = d.ultimo || 52, RITMO = (d.ritmo || 2.7) * 1000, VUOTI = d.vuoti ?? 13, MARGINE = d.margine ?? 3;
    const RIVALI = d.avversari || ['Toni', 'Thomas', 'Samuel'];
    const FIGURE = [null, null, 'Ambo', 'Terna', 'Quaterna', 'Cinquina'];
    let giaFatto = memoria.ha('completati', x.chiave), gioca = false, timer = 0, ordine = [], n = 0, partite = 0, meglio = 1, segnati = new Set(), usciti = new Set(), mancano = [];
    const palla = h('div', { class: 'tb-palla' }, '🎄'), nome = h('div', { class: 'tb-nome', 'aria-live': 'assertive' }, 'Pronti?');
    const storia = h('div', { class: 'tb-storia', 'aria-hidden': 'true' });
    const rivali = h('div', { class: 'tb-rivali' });
    const celle = new Map();
    const colonna = v => Math.min(8, Math.floor(v / 10));
    const cartella = h('div', { class: 'tb-cartella' }, RIGHE.map(r => Array.from({ length: 9 }, (_, c) => {
      const v = r.find(k => colonna(k) === c);
      if (v == null) return h('span', { class: 'tb-vuota', 'aria-hidden': 'true' });
      const b = h('button', { class: 'tb-num', type: 'button', disabled: true, 'aria-pressed': 'false' }, String(v));
      b.addEventListener('click', () => tocca(v)); celle.set(v, b); return b;
    })));
    const stato = h('p', { class: 'tb-stato', 'aria-live': 'polite' });
    const btn = h('button', { class: 'btn', type: 'button' }, giaFatto ? 'Gioca ancora' : 'Inizia la tombola');
    const riga = h('div', { class: 'btn-riga centro' }, btn);
    const segna = () => {
      celle.forEach((b, v) => { b.classList.toggle('segnata', segnati.has(v)); b.setAttribute('aria-pressed', String(segnati.has(v))); });
      rivali.replaceChildren(...RIVALI.map((nm, i) => h('span', { class: mancano[i] <= 2 ? 'caldo' : '' }, nm, ' ', h('b', null, '−' + mancano[i]))));
    };
    const prepara = () => {
      const altri = mescola(Object.keys(NOMI).map(Number).filter(v => !MIEI.includes(v))).slice(0, VUOTI + MARGINE);
      ordine = mescola(MIEI.filter(v => v !== ULTIMO).concat(altri.slice(0, VUOTI))).concat(ULTIMO, altri.slice(VUOTI));
      n = 0; meglio = 1; segnati = new Set(); usciti = new Set(); mancano = RIVALI.map(() => 15);
    };
    function tocca(v) {
      if (!gioca || segnati.has(v)) return;
      const b = celle.get(v);
      if (!usciti.has(v)) {
        Suono.errore(); vibra([20, 30, 20]); if (!RIDOTTO) b.animate(SCUOTI, { duration: 350 });
        stato.textContent = `Il ${v} non è ancora uscito. Non si bara! 😄`; return;
      }
      segnati.add(v); segna(); Suono.giusto(); vibra(12);
      if (segnati.size === MIEI.length) return vinta(true);
      const q = Math.max(...RIGHE.map(r => r.filter(k => segnati.has(k)).length));
      if (q > meglio) {
        meglio = q; stato.textContent = `${FIGURE[q]}! 🎉 Te ne mancano ${MIEI.length - segnati.size}.`;
        const r = b.getBoundingClientRect(); FX.coriandoli(r.left + r.width / 2, r.top, { n: 14 + q * 5 });
      } else stato.textContent = `Segnato! Te ne mancano ${MIEI.length - segnati.size}.`;
    }
    const estrai = () => {
      if (!palla.isConnected) { gioca = false; return; }
      if (!gioca) return;
      if (n >= ordine.length) return persa();
      const v = ordine[n++]; usciti.add(v);
      palla.textContent = v; nome.textContent = NOMI[v] || ''; Suono.tick();
      if (!RIDOTTO) palla.animate([{ transform: 'translateY(-26px) rotate(-120deg) scale(.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
      if (n > 1) { storia.prepend(h('span', null, String(ordine[n - 2]))); while (storia.children.length > 6) storia.lastChild.remove(); }
      /* i rivali si avvicinano, ma arrivano a zero solo alla fine del sacchetto */
      const quota = n / ordine.length;
      mancano = RIVALI.map((_, i) => Math.max(1 + (i + partite) % RIVALI.length, Math.min(mancano[i], Math.round(15 * (1 - quota)) + (i + partite) % RIVALI.length)));
      segna(); timer = setTimeout(estrai, RITMO);
    };
    const inizia = () => {
      clearTimeout(timer); prepara(); segna(); storia.replaceChildren(); gioca = true; riga.hidden = true;
      celle.forEach(b => { b.disabled = false; });
      palla.textContent = '…'; nome.textContent = 'Si mescola il sacchetto';
      stato.textContent = d.via || 'Quando esce un tuo numero, toccalo sulla cartella!';
      timer = setTimeout(estrai, 1100);
    };
    const ferma = () => { gioca = false; clearTimeout(timer); celle.forEach(b => { b.disabled = true; }); riga.hidden = false; };
    function persa() {
      ferma(); const chi = RIVALI.findIndex((_, i) => (i + partite) % RIVALI.length === 0); mancano[chi] = 0; partite++; segna();
      Suono.errore(); palla.textContent = '😱'; nome.textContent = `Tombola di ${RIVALI[chi]}!`;
      const persi = MIEI.filter(v => !segnati.has(v));
      stato.textContent = `Te ne ${persi.length === 1 ? 'mancava uno' : 'mancavano ' + persi.length}: ${persi.join(', ')}. Rivincita?`;
      btn.textContent = 'Rivincita';
    }
    function vinta(festa) {
      ferma(); segnati = new Set(MIEI); segna(); palla.textContent = '🏆'; nome.textContent = 'TOMBOLA!';
      stato.textContent = d.fatto || 'Cartella piena: hai battuto tutti!'; btn.textContent = 'Gioca ancora';
      if (!festa) return;
      const r = cartella.getBoundingClientRect(); FX.coriandoli(r.left + r.width / 2, r.top, { n: 100 }); Suono.vittoria(); vibra([20, 40, 20, 40, 60]);
      if (!giaFatto) { giaFatto = true; setTimeout(() => x.fine(), 1300); }
    }
    btn.addEventListener('click', inizia);
    prepara(); segna();
    if (giaFatto) vinta(false);
    else stato.textContent = d.testo || 'I numeri escono uno alla volta: tocca i tuoi sulla cartella e riempila prima degli altri.';
    x.el.append(h('div', { class: 'tb' }, h('div', { class: 'tb-banco' }, palla, h('div', { class: 'tb-detto' }, nome, storia)), rivali, cartella, stato, riga));
  },

  /* "L'albero dei 24 giorni" (Vigilia): ogni pallina è una casella già aperta. Si toccano tutte,
     ognuna si accende e racconta il suo giorno; poi si accende la stella e arriva il premio.
     d.palline [{ e, testo }] in ordine di giorno, d.testo, d.stella (invito), d.fatto. */
  albero(d, x) {
    const PALLE = d.palline || [], N_P = PALLE.length;
    let giaFatto = memoria.ha('completati', x.chiave), finito = giaFatto;
    const accese = new Set(giaFatto ? PALLE.map((_, i) => i) : []);
    /* righe sempre più larghe dall'alto: 2,3,4,4,5,5 = 23 */
    const FILE = d.file || [2, 3, 4, 4, 5, 5], POSTI = [];
    FILE.forEach((q, r) => { const y = 21 + r * (64 / (FILE.length - 1)), largo = 9 + r * 6.4; for (let i = 0; i < q; i++) POSTI.push([50 + (i / (q - 1) - 0.5) * 2 * largo, y + (Math.abs(i / (q - 1) - 0.5) < 0.3 ? 1.6 : 0)]); });
    const COL = ['#d3343c', '#e0a52e', '#2f7fb8', '#b5477f', '#e8772e'];
    const ordine = POSTI.map((_, i) => i); /* giorni sparsi sull'albero, sempre allo stesso modo */
    for (let i = ordine.length - 1, s = 11; i > 0; i--) { s = (s * 73 + 41) % 1009; const j = s % (i + 1); [ordine[i], ordine[j]] = [ordine[j], ordine[i]]; }
    const conta = h('b', null, '0');
    const stella = h('button', { class: 'al-stella', type: 'button', 'aria-label': 'La stella in cima', disabled: true, html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.6l3 6.9 7.4.6-5.6 4.9 1.7 7.3L12 17.4l-6.5 3.9 1.7-7.3L1.6 9.1 9 8.5z" fill="currentColor"/></svg>' });
    const palle = PALLE.map((p, i) => {
      const [px, py] = POSTI[ordine[i]] || [50, 50];
      const b = h('button', { class: 'al-palla', type: 'button', 'aria-label': `Pallina del ${i + 1}`, style: { left: px + '%', top: py + '%' } }, h('span', { class: 'al-n' }, String(i + 1)), h('span', { class: 'al-e' }, p.e));
      b.style.setProperty('--c', COL[i % COL.length]);
      b.addEventListener('click', () => accendi(i)); return b;
    });
    const scena = h('div', { class: 'al-scena' },
      h('div', { class: 'al-alone' }),
      h('div', { class: 'al-pianta', 'aria-hidden': 'true', html: '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><rect x="45" y="90" width="10" height="10" fill="#6b4226"/><path d="M50 7 L70 33 H62 L82 60 H73 L96 92 H4 L27 60 H18 L38 33 H30 Z" fill="#1f6b48"/><path d="M50 7 L70 33 H62 L82 60 H73 L96 92 H50 Z" fill="#185539"/></svg>' }),
      stella, palle);
    const testa = h('p', { class: 'al-giorno' }), frase = h('p', { class: 'al-frase' });
    const carta = h('div', { class: 'al-carta', 'aria-live': 'polite' }, testa, frase);
    const segna = () => {
      conta.textContent = accese.size; palle.forEach((b, i) => b.classList.toggle('accesa', accese.has(i)));
      const tutte = accese.size === N_P; stella.disabled = !tutte || finito; stella.classList.toggle('chiama', tutte && !finito);
      scena.classList.toggle('finito', finito); scena.style.setProperty('--luce-al', String(accese.size / Math.max(1, N_P)));
    };
    const scrivi = (t, f) => { testa.textContent = t; frase.textContent = f; if (!RIDOTTO) carta.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260 }); };
    function accendi(i) {
      const nuova = !accese.has(i); accese.add(i); palle.forEach((b, k) => b.classList.toggle('scelta', k === i));
      scrivi(`${i + 1} dicembre`, PALLE[i].testo);
      if (nuova) { Suono.giusto(); vibra(10); const r = palle[i].getBoundingClientRect(); FX.scintille(r.left + r.width / 2, r.top + r.height / 2, 10); } else Suono.tick();
      segna();
      if (nuova && accese.size === N_P) setTimeout(() => { if (!finito) { frase.textContent = PALLE[i].testo + '\n' + (d.stella || 'Manca solo la stella: toccala ⭐'); } }, 700);
    }
    stella.addEventListener('click', () => {
      if (finito || accese.size < N_P) return;
      finito = true; palle.forEach(b => b.classList.remove('scelta')); segna(); scrivi('24 dicembre', d.fatto || 'Buon Natale! 🎄');
      const r = stella.getBoundingClientRect(); FX.scintille(r.left + r.width / 2, r.top + r.height / 2, 40); FX.coriandoli(r.left + r.width / 2, r.top + 20, { n: 100 });
      Suono.vittoria(); vibra([20, 40, 20, 40, 60]);
      if (!giaFatto) { giaFatto = true; setTimeout(() => x.fine(), 2600); }
    });
    segna();
    if (finito) scrivi('24 dicembre', d.fatto || 'Buon Natale! 🎄'); else scrivi('Vigilia di Natale', d.testo || 'Ogni pallina è un giorno di questo calendario. Toccale tutte per accendere l\'albero.');
    x.el.append(h('div', { class: 'al' }, scena, h('p', { class: 'al-conta' }, conta, ` / ${N_P} luci accese`), carta));
  },

  memory(d, x) {
    const simboli = (d.coppie && d.coppie.length ? d.coppie : ['🎄', '⛄', '🎁', '⭐', '🦌', '🔔']).slice(0, 8);
    const mazzo = mescola([...simboli, ...simboli]);
    const col = simboli.length === 3 ? 3 : simboli.length === 5 ? 5 : 4;
    const griglia = h('div', { class: 'm-griglia', style: { '--col': col } });
    const info = h('p', { class: 'm-info' }, d.testo || 'Trova tutte le coppie.');
    let girate = [], trovate = 0, mosse = 0, blocco = false;
    const immagine = s => /\.(jpe?g|png|webp|gif|avif)$/i.test(s) || /^https?:|^data:image/.test(s);
    mazzo.forEach(s => {
      const b = h('button', { class: 'm-carta', type: 'button', 'aria-label': 'Carta coperta' },
        h('span', { class: 'm-giro' }, h('span', { class: 'm-faccia m-dorso' }), h('span', { class: 'm-faccia m-fronte' }, immagine(s) ? h('img', { src: s, alt: '' }) : s)));
      b.addEventListener('click', () => {
        if (blocco || b.classList.contains('girata') || b.classList.contains('trovata')) return;
        b.classList.add('girata'); b.setAttribute('aria-label', immagine(s) ? 'Foto' : s); Suono.tick();
        girate.push([b, s]);
        if (girate.length < 2) return;
        mosse++; blocco = true;
        const [[b1, s1], [b2, s2]] = girate;
        if (s1 === s2) {
          setTimeout(() => {
            b1.classList.add('trovata'); b2.classList.add('trovata'); Suono.giusto();
            const r = b2.getBoundingClientRect(); FX.scintille(r.left + r.width / 2, r.top + r.height / 2, 12);
            trovate++; girate = []; blocco = false;
            info.textContent = `Coppie trovate: ${trovate} di ${simboli.length}`;
            if (trovate === simboli.length) { info.textContent = `Fatto in ${mosse} mosse!`; x.fine(); }
          }, 380);
        } else {
          setTimeout(() => { [b1, b2].forEach(bb => { bb.classList.remove('girata'); bb.setAttribute('aria-label', 'Carta coperta'); }); girate = []; blocco = false; }, 900);
        }
      });
      griglia.append(b);
    });
    x.el.append(info, griglia);
  },

  indovinello(d, x) {
    const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const risposte = (d.risposte || [d.risposta]).filter(Boolean);
    const giuste = risposte.map(norm);
    const input = h('input', { class: 'i-input', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'La tua risposta', 'aria-label': 'La tua risposta', enterkeyhint: 'done' });
    const prova = h('button', { class: 'btn', type: 'submit' }, 'Prova');
    const form = h('form', { class: 'i-riga' }, input, prova);
    const esito = h('p', { class: 'i-esito', 'aria-live': 'polite' });
    const indizi = d.indizi || [];
    const lista = h('ol', { class: 'i-indizi' });
    const aiuto = h('button', { class: 'btn-testo', type: 'button' }, indizi.length ? 'Mi serve un indizio' : 'Mi arrendo');
    const ERRORI = ['Non è questa, riprova!', 'Fuochino… ma no.', 'Ancora no. Vuoi un indizio?'];
    let n = 0, tentativi = 0, risolto = false;
    const chiudi = (testo) => { risolto = true; esito.textContent = testo; esito.className = 'i-esito ok'; input.disabled = prova.disabled = true; aiuto.remove(); x.fine(); };
    aiuto.addEventListener('click', () => {
      if (risolto) return;
      if (n < indizi.length) { lista.append(h('li', null, indizi[n++])); Suono.tick(); if (n >= indizi.length) aiuto.textContent = 'Mi arrendo'; }
      else chiudi(`La risposta era: ${risposte[0]}`);
    });
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (risolto) return;
      const v = norm(input.value);
      if (!v) return;
      tentativi++;
      if (giuste.some(g => v === g || (g.length > 3 && (` ${v} `).includes(` ${g} `)))) { Suono.giusto(); chiudi(d.bravo || 'Esatto!'); }
      else { esito.textContent = ERRORI[(tentativi - 1) % ERRORI.length]; esito.className = 'i-esito no'; form.animate(SCUOTI, 400); Suono.errore(); vibra(40); input.select(); }
    });
    x.el.append(h('p', { class: 'i-domanda' }, righe(d.domanda)), form, esito, lista, aiuto);
  },

  /* Pianoforte con tutorial: il tasto da suonare si illumina, nota per nota.
     d.note: ["mi 1 Jin", "mi 1 gle", ..., "/", ...]  (nota, durata in battiti, sillaba; "/" va a capo)
     note: do re mi fa sol la si do2 e diesis do# re# fa# sol# la#. d.tempo (bpm), d.intro, d.fatto. */
  piano(d, x) {
    const FREQ = { 'do': 261.63, 'do#': 277.18, 're': 293.66, 're#': 311.13, 'mi': 329.63, 'fa': 349.23, 'fa#': 369.99, 'sol': 392, 'sol#': 415.3, 'la': 440, 'la#': 466.16, 'si': 493.88, 'do2': 523.25 };
    const NOME = n => ({ 'do2': 'Do' }[n] || n[0].toUpperCase() + n.slice(1));
    const brano = [], righe = [[]];
    (d.note || []).forEach(t => {
      if (t === '/') return righe.push([]);
      const [n, dur, ...s] = String(t).trim().split(/\s+/);
      const nota = { n: n.toLowerCase(), dur: +dur || 1, s: s.join(' ') || NOME(n), i: brano.length };
      brano.push(nota); righe[righe.length - 1].push(nota);
    });
    const beat = 60 / (d.tempo || 160);
    let idx = 0, fatto = false, demo = null;
    const sill = [];
    const spartito = h('div', { class: 'pn-spartito' }, righe.filter(r => r.length).map(r => h('p', { class: 'pn-riga' },
      r.map(nt => { const el = h('span', { class: 'pn-s' }, h('i', null, nt.s), h('b', null, NOME(nt.n))); sill[nt.i] = el; return el; }))));
    const guida = h('p', { class: 'pn-guida', 'aria-live': 'polite' });
    const barra = h('div', { class: 'pn-barra' }, h('span'));
    const tasti = {};
    const bianchi = ['do', 're', 'mi', 'fa', 'sol', 'la', 'si', 'do2'], neri = { 'do#': 1, 're#': 2, 'fa#': 4, 'sol#': 5, 'la#': 6 };
    const tastiera = h('div', { class: 'pn-tastiera' });
    const premi = n => e => { e.preventDefault(); suona(n); };
    bianchi.forEach(n => { tasti[n] = h('button', { class: 'pn-b', type: 'button', 'aria-label': NOME(n), onpointerdown: premi(n), onclick: e => { if (e.detail === 0) suona(n); } }, h('span', null, NOME(n))); tastiera.append(tasti[n]); });
    Object.entries(neri).forEach(([n, k]) => { tasti[n] = h('button', { class: 'pn-n', type: 'button', 'aria-label': NOME(n), style: { '--k': k }, onpointerdown: premi(n), onclick: e => { if (e.detail === 0) suona(n); } }); tastiera.append(tasti[n]); });
    const bAscolta = h('button', { class: 'btn secondario', type: 'button', onclick: () => (demo ? ferma() : ascolta()) }, '▶ Ascolta');
    const bDaccapo = h('button', { class: 'btn secondario', type: 'button', onclick: () => { ferma(); idx = 0; aggiorna(); } }, '↺ Da capo');
    function accendi(n, ms = 220) { const t = tasti[n]; if (!t) return; t.classList.add('giu'); setTimeout(() => t.classList.remove('giu'), ms); }
    function aggiorna() {
      Object.values(tasti).forEach(t => t.classList.remove('prossimo'));
      sill.forEach((s, i) => { s.classList.toggle('fatta', i < idx); s.classList.toggle('ora', i === idx && !fatto); });
      barra.firstChild.style.width = (brano.length ? (idx / brano.length) * 100 : 0) + '%';
      if (fatto) { guida.replaceChildren(h('b', null, d.fatto || 'Bravissima! 🎹🎄'), h('br'), h('small', null, 'Ora puoi suonarla da sola, o riascoltarla.')); return; }
      const nt = brano[idx]; if (!nt) return;
      tasti[nt.n]?.classList.add('prossimo');
      guida.replaceChildren('Suona ', h('b', null, NOME(nt.n)), ` · “${nt.s}”`);
      const s = sill[idx]; if (s && idx && !RIDOTTO) s.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    function suona(n) {
      Suono.nota(FREQ[n]); accendi(n); vibra(5);
      if (demo || fatto) return;
      const nt = brano[idx]; if (!nt) return;
      if (nt.n === n) {
        idx++;
        if (idx >= brano.length) return vinto(true);
        aggiorna();
      } else {
        guida.animate(SCUOTI, 350);
        const t = tasti[nt.n]; t && t.animate([{ filter: 'brightness(1.4)' }, { filter: 'none' }], { duration: 500 });
      }
    }
    function ascolta() {
      const da = fatto ? 0 : idx;
      bAscolta.textContent = '■ Ferma';
      let t = 0; const timer = [];
      brano.slice(da).forEach(nt => {
        timer.push(setTimeout(() => {
          if (!tastiera.isConnected) return ferma();
          Suono.nota(FREQ[nt.n], 0, Math.max(0.35, nt.dur * beat * 1.4)); accendi(nt.n, Math.min(400, nt.dur * beat * 900));
          sill.forEach(s => s.classList.remove('demo')); sill[nt.i]?.classList.add('demo');
        }, t * 1000));
        t += nt.dur * beat;
      });
      timer.push(setTimeout(ferma, t * 1000 + 300));
      demo = timer;
    }
    function ferma() { if (demo) demo.forEach(clearTimeout); demo = null; bAscolta.textContent = '▶ Ascolta'; sill.forEach(s => s.classList.remove('demo')); }
    function vinto(festa) {
      fatto = true; idx = brano.length; aggiorna();
      if (festa) { Suono.vittoria(); const r = guida.getBoundingClientRect(); FX.coriandoli(r.left + r.width / 2, r.top, { n: 60 }); }
      x.fine();
    }
    x.el.append(...[d.testo ? paragrafi(d.testo, 'nota') : null,
      h('div', { class: 'pn' }, d.intro ? h('p', { class: 'pn-intro' }, d.intro) : null, spartito, barra, guida, tastiera,
        h('div', { class: 'btn-riga pn-com' }, bAscolta, bDaccapo))].filter(Boolean));
    if (memoria.ha('completati', x.chiave)) vinto(false); else aggiorna();
  },

  audio(d, x) {
    if (d.testo) x.el.append(paragrafi(d.testo, 'nota'));
    let a;
    if (audioAuto && audioAuto.dataset.src === d.src) { a = audioAuto; audioAuto = null; }
    else a = h('audio', { src: d.src, preload: 'metadata' });
    const play = h('button', { class: 'a-play', type: 'button', 'aria-label': 'Riproduci', html: SVG.play });
    const onde = h('div', { class: 'a-onde', 'aria-hidden': 'true' }, Array.from({ length: 26 }, (_, k) => h('i', { style: { '--h': 25 + Math.round(Math.abs(Math.sin(k * 1.7)) * 70), '--k': k } })));
    const barra = h('div', { class: 'a-barra' }, h('span'));
    const tempo = h('span', { class: 'a-tempo' }, '0:00');
    const player = h('div', { class: 'a-player' }, play, h('div', { class: 'a-destra' }, onde, h('div', { class: 'a-sotto' }, barra, tempo)));
    const mmss = s => `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;
    play.addEventListener('click', () => (a.paused ? a.play().catch(() => avviso('Audio non disponibile')) : a.pause()));
    a.addEventListener('play', () => { player.classList.add('suona'); play.innerHTML = SVG.pausa; play.setAttribute('aria-label', 'Pausa'); });
    a.addEventListener('pause', () => { player.classList.remove('suona'); play.innerHTML = SVG.play; play.setAttribute('aria-label', 'Riproduci'); });
    a.addEventListener('timeupdate', () => { barra.firstChild.style.width = (a.currentTime / (a.duration || 1)) * 100 + '%'; tempo.textContent = mmss(a.currentTime); });
    a.addEventListener('ended', () => x.fine());
    barra.addEventListener('click', e => { const r = barra.getBoundingClientRect(); if (a.duration) a.currentTime = ((e.clientX - r.left) / r.width) * a.duration; });
    const manca = () => player.replaceWith(h('p', { class: 'nota' }, 'L’audio sta arrivando: riapri la casella tra poco.'));
    a.addEventListener('error', manca);
    x.el.append(player, a);
    if (a.error) manca();
    else if (!a.paused) { player.classList.add('suona'); play.innerHTML = SVG.pausa; play.setAttribute('aria-label', 'Pausa'); }
  },

  video(d, x) {
    if (d.testo) x.el.append(paragrafi(d.testo, 'nota'));
    if (d.youtube) {
      const m = String(d.youtube).match(/(?:youtu\.be\/|v=|shorts\/|embed\/)([\w-]{11})/);
      const id = m ? m[1] : d.youtube;
      x.el.append(h('div', { class: 'v-cornice' }, h('iframe', { src: `https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1`, title: 'Video', allow: 'autoplay; encrypted-media; picture-in-picture', allowfullscreen: true, loading: 'lazy' })));
    } else {
      let v;
      if (videoAuto && videoAuto.dataset.src === d.src) {
        v = videoAuto; videoAuto = null;
        v.controls = true; if (d.copertina) v.poster = d.copertina;
      } else v = h('video', { src: d.src, controls: true, playsinline: true, preload: d.autoplay ? 'auto' : 'metadata', poster: d.copertina });
      const cornice = h('div', { class: 'v-cornice' + (d.verticale ? ' verticale' : '') }, v);
      /* la cornice prende le proporzioni vere del video (anche verticale) */
      const adatta = () => {
        if (!v.videoWidth || !v.videoHeight) return;
        cornice.style.aspectRatio = `${v.videoWidth} / ${v.videoHeight}`;
        cornice.classList.toggle('verticale', v.videoHeight > v.videoWidth);
      };
      v.addEventListener('loadedmetadata', adatta);
      if (v.readyState >= 1) adatta();
      v.addEventListener('ended', () => x.fine());
      x.el.append(cornice);
      if (d.autoplay) x.hooks.push(() => avviaVideo(v, cornice));
    }
    if (d.didascalia) x.el.append(h('p', { class: 'v-didascalia' }, d.didascalia));
  },

  musica(d, x) {
    if (d.testo) x.el.append(paragrafi(d.testo, 'nota'));
    const m = String(d.spotify || '').match(/open\.spotify\.com\/(?:intl-\w+\/)?(track|album|playlist|episode)\/([A-Za-z0-9]+)/);
    if (m) x.el.append(h('iframe', { class: 'spotify', src: `https://open.spotify.com/embed/${m[1]}/${m[2]}`, title: 'Spotify', allow: 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture', loading: 'lazy' }));
    if (d.src) RENDER.audio({ src: d.src }, x);
  }
};

/* ---------- salva le foto in galleria ----------
   iPhone/iPad: foglio di condivisione ("Salva immagine" → Foto).
   Android e computer: download (finisce in galleria, album Download). */
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function salvaFotoBottoni(lista, carte, ordine, el) {
  const valide = lista.map((f, i) => ({ f, i })).filter(o => o.f.src);
  if (!valide.length) return;
  const nomeDi = (f, i) => f.nome || (String(f.src).startsWith('data:') ? `foto-${i + 1}.jpg` : String(f.src).split('/').pop());
  /* i file si preparano subito: il foglio di condivisione va aperto appena si tocca */
  const pronti = new Map();
  const prepara = o => {
    if (!pronti.has(o.i)) pronti.set(o.i, fetch(o.f.src).then(r => r.blob()).then(b => new File([b], nomeDi(o.f, o.i), { type: b.type || 'image/jpeg' })));
    return pronti.get(o.i);
  };
  valide.forEach(o => prepara(o).catch(() => pronti.delete(o.i)));
  const scarica = file => {
    const url = URL.createObjectURL(file);
    const a = h('a', { href: url, download: file.name, style: { display: 'none' } });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  async function salva(scelte, btn) {
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      const files = await Promise.all(scelte.map(prepara));
      if (IOS && navigator.canShare && navigator.canShare({ files })) {
        await navigator.share({ files });
      } else {
        for (const [k, file] of files.entries()) { if (k) await new Promise(r => setTimeout(r, 400)); scarica(file); }
        avviso(files.length > 1 ? 'Foto salvate' : 'Foto salvata');
      }
      Suono.tick();
    } catch (e) {
      if (!e || e.name !== 'AbortError') avviso(e && e.name === 'NotAllowedError' ? 'Tocca di nuovo per salvare' : 'Non riesco: tieni premuta la foto e scegli Salva', 4000);
    } finally { btn.disabled = false; }
  }
  const btnUna = h('button', { class: 'btn', type: 'button' }, valide.length > 1 ? 'Salva questa foto' : 'Salva in galleria');
  btnUna.addEventListener('click', () => {
    const i = carte.indexOf(ordine()[0]);
    const o = valide.find(v => v.i === i) || valide[0];
    salva([o], btnUna);
  });
  const riga = h('div', { class: 'btn-riga centro' }, btnUna);
  if (valide.length > 1) {
    const btnTutte = h('button', { class: 'btn secondario', type: 'button' }, `Salva tutte (${valide.length})`);
    btnTutte.addEventListener('click', () => salva(valide, btnTutte));
    riga.append(btnTutte);
  }
  el.append(riga);
}

function grattaECopri(cv, box, fatto, opz = {}) {
  const r = box.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.scale(dpr, dpr);
  const g = c.createLinearGradient(0, 0, r.width, r.height);
  [[0, 'oro-3'], [0.32, 'oro-1'], [0.5, 'oro-2'], [0.7, 'oro-1'], [1, 'oro-3']].forEach(([o, v]) => g.addColorStop(o, varCss(v)));
  c.fillStyle = g; c.fillRect(0, 0, r.width, r.height);
  c.fillStyle = 'rgba(255,255,255,.22)';
  for (let y = 9, k = 0; y < r.height; y += 20, k++) for (let xx = (k % 2) * 10 + 6; xx < r.width; xx += 20) { c.beginPath(); c.arc(xx, y, 1.6, 0, 6.283); c.fill(); }
  const fs = Math.min(30, r.width / 9);
  c.font = `400 ${fs}px "Yeseva One", Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = 'rgba(0,0,0,.25)'; c.fillText('Gratta qui', r.width / 2, r.height / 2 + 1.5);
  c.fillStyle = 'rgba(255,255,255,.9)'; c.fillText('Gratta qui', r.width / 2, r.height / 2);
  c.globalCompositeOperation = 'destination-out'; c.lineCap = c.lineJoin = 'round'; c.lineWidth = opz.pennello || 40;
  let giu = false, ultimo = null, contatore = 0, finito = false;
  const pos = e => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  function svela() {
    if (finito) return; finito = true;
    cv.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: 'forwards' }).finished.then(() => cv.remove());
    const b = box.getBoundingClientRect(); FX.scintille(b.left + b.width / 2, b.top + b.height / 2, 26);
    Suono.campanella(); vibra(15); fatto();
  }
  function controlla() {
    if (finito) return;
    const dati = c.getImageData(0, 0, cv.width, cv.height).data;
    let vuoti = 0, tot = 0;
    for (let i = 3; i < dati.length; i += 4 * 23) { tot++; if (dati[i] < 30) vuoti++; }
    if (!opz.celle) { if (vuoti / tot > 0.52) svela(); return; }
    /* modalità "totale": ogni casella va grattata quasi per intero */
    const b = cv.getBoundingClientRect(), sx = cv.width / b.width, sy = cv.height / b.height;
    let mancanti = 0;
    opz.celle.forEach(el => {
      const q = el.getBoundingClientRect();
      const x0 = Math.max(0, Math.floor((q.left - b.left) * sx)), x1 = Math.min(cv.width, Math.ceil((q.right - b.left) * sx));
      const y0 = Math.max(0, Math.floor((q.top - b.top) * sy)), y1 = Math.min(cv.height, Math.ceil((q.bottom - b.top) * sy));
      let v = 0, t = 0;
      for (let y = y0; y < y1; y += 5) for (let x = x0; x < x1; x += 5) { t++; if (dati[(y * cv.width + x) * 4 + 3] < 30) v++; }
      if (!t || v / t < (opz.soglia || 0.92)) mancanti++;
    });
    if (opz.progresso) opz.progresso(mancanti);
    if (!mancanti && vuoti / tot > 0.8) svela();
  }
  function gratta(a, b) { c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); if (++contatore % 7 === 0) { Suono.grattino(); controlla(); } }
  cv.addEventListener('pointerdown', e => { giu = true; ultimo = pos(e); try { cv.setPointerCapture(e.pointerId); } catch (er) { /* niente */ } gratta(ultimo, [ultimo[0] + 0.1, ultimo[1]]); });
  cv.addEventListener('pointermove', e => { if (!giu) return; const p = pos(e); gratta(ultimo, p); ultimo = p; });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => cv.addEventListener(t, () => { if (giu) { giu = false; controlla(); } }));
  return { svela };
}

function icsHref(d) {
  const ini = parseData(d.inizio), fin = d.fine ? parseData(d.fine) : new Date(ini.getTime() + 2 * 3600e3);
  const f = dt => dt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = s => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const luogo = d.indirizzo || d.dove;
  const txt = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Calendario Avvento//IT', 'BEGIN:VEVENT', `UID:${ini.getTime()}-${ID.replace(/\W/g, '')}@avvento`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(ini)}`, `DTEND:${f(fin)}`, `SUMMARY:${esc(d.cosa || d.titolo || 'Uscita')}`, luogo ? `LOCATION:${esc(luogo)}` : '', d.testo ? `DESCRIPTION:${esc(d.testo)}` : '', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(txt);
}

/* ---------- fogli dal basso ---------- */
function apriFoglio(...contenuti) {
  foglio.replaceChildren(...contenuti);
  foglio.classList.add('aperto'); velo.classList.add('attivo');
  try { history.pushState({ avvento: 'foglio' }, ''); } catch (e) { /* niente */ }
}
function chiudiFoglio(daStoria) {
  if (!foglio.classList.contains('aperto')) return;
  foglio.classList.remove('aperto'); velo.classList.remove('attivo');
  if (!daStoria && history.state && history.state.avvento) history.back();
}

/* ---------- gratta e vinci: esito ---------- */
function esitoGV(d) {
  const celle = (d.numeri || []).map(v => String(v).toLowerCase() === 'spritz' ? null : Number(v));
  const conta = {};
  celle.forEach(v => { if (v !== null) conta[v] = (conta[v] || 0) + 1; });
  const tris = Object.keys(conta).filter(k => conta[k] >= 3).map(Number);
  const nSpritz = celle.filter(v => v === null).length;
  const premi = [];
  if (tris.length) premi.push({ k: 'numeri', icona: '💶', cosa: d.vincitaNumeri || '10 €' });
  if (nSpritz >= 3) premi.push({ k: 'spritz', icona: '🍹', cosa: d.vincita || 'Uno spritz al bar' });
  return { celle, tris, nSpritz, premi };
}

/* ---------- portafoglio: tutti i buoni e i biglietti trovati ---------- */
function vociPortafoglio() {
  const voci = [];
  const visita = (d, chiave, g) => {
    if (!d) return;
    if (Array.isArray(d)) d = { blocchi: d };
    if (d.blocchi) { d.blocchi.forEach((b, i) => visita(b, `${chiave}.${i}`, g)); return; }
    const t = d.tipo || 'frase';
    const scoperto = d.gratta === false || memoria.ha('grattati', chiave);
    if (t === 'buono' && scoperto) voci.push({ id: chiave, g, icona: d.icona || '🎟️', sopra: d.sopra || 'Vale per', cosa: d.cosa || 'Un regalo a sorpresa', nota: d.quando || '', allegato: d.allegato, codice: d.codice, d });
    if (t === 'uscita') voci.push({ id: chiave, g, icona: d.icona || '📍', sopra: d.sopra || 'Si esce insieme', cosa: d.cosa || 'Una sorpresa', nota: d.quando || '' });
    if (t === 'grattavinci' && scoperto && !d.premio) esitoGV(d).premi.forEach(p => voci.push({ id: chiave + '#' + p.k, g, icona: p.icona, sopra: 'Biglietto vincente · ' + (d.nome || 'Gratta e vinci'), cosa: p.cosa, nota: '' }));
    if (d.premio && (memoria.ha('completati', chiave) || (!GIOCHI.has(t) && !['buono', 'uscita', 'lettera'].includes(t)))) visita(d.premio, chiave + ':p', g);
  };
  Object.keys(C.giorni || {}).map(Number).sort((a, b) => a - b).forEach(g => { if (aperti.has(g)) visita(C.giorni[g], 'g' + g, g); });
  memoria.get('codici', []).filter(k => CODICI[k]).forEach(k => visita(CODICI[k], 'c:' + k, null));
  return voci;
}
function aggiornaBadge() {
  const usati = memoria.get('usati', {});
  const n = vociPortafoglio().filter(v => !usati[v.id]).length;
  badgePf.textContent = n; badgePf.hidden = !n;
}
function apriPortafoglio() {
  Suono.tick();
  const disegna = () => {
    const usati = memoria.get('usati', {});
    const voci = vociPortafoglio();
    const daUsare = voci.filter(v => !usati[v.id]), usate = voci.filter(v => usati[v.id]);
    const carta = v => {
      const u = usati[v.id];
      const azioni = h('div', { class: 'pf-azioni' });
      if (v.d && bloccato(v.d)) { const sb = h('button', { class: 'btn secondario', type: 'button' }, '🔒 Sblocca'); sb.addEventListener('click', () => { azioni.replaceChildren(h('div', { class: 'pf-lk' }, boxLucchetto(() => disegna()))); }); azioni.append(sb); }
      if (v.codice) azioni.append(h('button', { class: 'btn secondario', type: 'button', onclick: () => copiaCodice(v.codice) }, 'Copia codice'));
      if (v.allegato) azioni.append(h('button', { class: 'btn secondario', type: 'button', onclick: () => apriVisore(v.allegato) }, 'Apri'));
      if (!u) {
        const usa = h('button', { class: 'btn', type: 'button' }, 'Usa');
        let conferma = false, timer = 0;
        usa.addEventListener('click', () => {
          if (!conferma) { conferma = true; usa.textContent = 'Confermi?'; timer = setTimeout(() => { conferma = false; usa.textContent = 'Usa'; }, 3000); return; }
          clearTimeout(timer);
          const m = memoria.get('usati', {}); m[v.id] = new Date().toISOString(); memoria.set('usati', m);
          Suono.timbro(); vibra(30); avviso('Buono usato: goditelo!'); aggiornaBadge(); disegna();
        });
        azioni.append(usa);
      } else {
        azioni.append(h('span', { class: 'pf-timbro' }, 'Usato il ' + dataBreve(u)),
          h('button', { class: 'btn-testo pf-ripristina', type: 'button', onclick: () => { const m = memoria.get('usati', {}); delete m[v.id]; memoria.set('usati', m); aggiornaBadge(); disegna(); } }, 'Ripristina'));
      }
      const apri = v.g ? h('button', { class: 'btn-testo', type: 'button', onclick: () => { chiudiFoglio(); setTimeout(() => apriScheda({ g: v.g, d: C.giorni[v.g], da: porte[v.g] ? porte[v.g].querySelector('.vano') : btnPortafoglio }), 380); } }, 'Casella ' + v.g) : h('span', null, 'Codice segreto');
      return h('li', { class: 'pf-ticket' + (u ? ' usato' : '') },
        h('span', { class: 'pf-icona', 'aria-hidden': 'true' }, v.icona),
        h('div', { class: 'pf-testo' }, h('small', null, v.sopra), h('strong', null, v.cosa), h('span', { class: 'pf-nota' }, v.nota ? v.nota + ' · ' : '', apri)),
        azioni);
    };
    foglio.replaceChildren(...[
      h('h2', null, 'Il tuo portafoglio'),
      h('p', null, voci.length ? 'Qui trovi tutti i buoni e i biglietti delle caselle. Usali quando vuoi: tocca "Usa" e poi conferma.' : 'Ancora vuoto: aprendo le caselle, i buoni e i biglietti vincenti finiscono qui.'),
      daUsare.length ? h('ul', { class: 'pf-lista' }, daUsare.map(carta)) : (voci.length ? h('p', { class: 'nota' }, 'Hai usato tutti i buoni. Altri in arrivo! 🎁') : null),
      usate.length ? h('p', { class: 'pf-sezione' }, 'Già usati') : null,
      usate.length ? h('ul', { class: 'pf-lista' }, usate.map(carta)) : null,
      h('div', { class: 'btn-riga' }, h('button', { class: 'btn secondario', type: 'button', onclick: () => chiudiFoglio() }, 'Chiudi'))].filter(Boolean));
  };
  disegna();
  apriFoglio(...foglio.childNodes);
}
btnPortafoglio.addEventListener('click', apriPortafoglio);

const normCodice = s => String(s).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/g, '');
function apriCodici() {
  Suono.tick();
  const input = h('input', { class: 'i-input', type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'Scrivi il codice', 'aria-label': 'Codice segreto' });
  const form = h('form', { class: 'i-riga' }, input, h('button', { class: 'btn', type: 'submit' }, 'Apri'));
  const esito = h('p', { class: 'i-esito no', 'aria-live': 'polite' });
  const scoperti = memoria.get('codici', []).filter(k => CODICI[k]);
  const lista = scoperti.length ? [h('p', { style: { margin: '1rem 0 0', fontWeight: 600 } }, 'Già scoperti'), h('ul', { class: 'scoperti' }, scoperti.map(k => h('li', null, h('button', { type: 'button', onclick: () => apri(k, false) }, CODICI[k].titolo || k))))] : [];
  function apri(k, nuovo) {
    chiudiFoglio();
    setTimeout(() => apriScheda({ codice: k, d: CODICI[k], da: btnCodici, nuovo }), 380);
  }
  form.addEventListener('submit', e => {
    e.preventDefault();
    const v = normCodice(input.value);
    if (!v) return;
    const k = Object.keys(CODICI).find(c => normCodice(c) === v);
    if (k) { memoria.aggiungi('codici', k); Suono.campanella(); vibra(20); input.blur(); apri(k, true); }
    else { esito.textContent = 'Codice non valido. Controlla e riprova.'; form.animate(SCUOTI, 400); Suono.errore(); vibra(40); }
  });
  apriFoglio(h('h2', null, 'Hai un codice segreto?'), h('p', null, C.testoCodici || 'Ogni tanto potresti trovarne uno: in un messaggio, su un bigliettino, detto a voce. Scrivilo qui.'), form, esito, ...lista,
    h('div', { class: 'btn-riga' }, h('button', { class: 'btn secondario', type: 'button', onclick: () => chiudiFoglio() }, 'Chiudi')));
  setTimeout(() => input.focus({ preventScroll: true }), 450);
}
if (btnCodici) btnCodici.addEventListener('click', apriCodici);

/* ---------- installazione come app ---------- */
let promptAndroid = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); promptAndroid = e; btnInstalla.hidden = false; });
if (!standalone && isIOS) btnInstalla.hidden = false;
function apriInstalla() {
  const titolo = h('h2', null, 'Mettilo nella schermata Home');
  const intro = h('p', null, 'Così lo apri come un’app, a tutto schermo, con un tocco.');
  let corpoI;
  if (isIOS) corpoI = h('ol', { class: 'passi' },
    h('li', null, 'Tocca ', h('span', { class: 'ico-inline', html: SVG.condividi }), ' Condividi (in Safari è nella barra in basso)'),
    h('li', null, 'Scorri e scegli “Aggiungi alla schermata Home”'),
    h('li', null, 'Tocca “Aggiungi” in alto a destra'));
  else if (promptAndroid) corpoI = h('div', { class: 'btn-riga' }, h('button', { class: 'btn', type: 'button', onclick: async () => { promptAndroid.prompt(); try { await promptAndroid.userChoice; } catch (e) { /* niente */ } promptAndroid = null; btnInstalla.hidden = true; chiudiFoglio(); } }, 'Installa'));
  else corpoI = h('ol', { class: 'passi' }, h('li', null, 'Apri il menu ⋮ del browser'), h('li', null, 'Scegli “Installa app” oppure “Aggiungi a schermata Home”'));
  apriFoglio(titolo, intro, corpoI, h('div', { class: 'btn-riga' }, h('button', { class: 'btn secondario', type: 'button', onclick: () => { memoria.set('install', true); chiudiFoglio(); } }, 'Più tardi')));
}
btnInstalla.addEventListener('click', apriInstalla);
function proponiInstallazione() {
  if (standalone || ANTEPRIMA || memoria.get('install', false) || schedaAperta) return;
  if (isIOS || promptAndroid) apriInstalla();
}

/* ---------- incarto iniziale: nastro, fiocco e cartellino ---------- */
let incarto = null, incartoAttivo = false;
const contoEl = h('span', { class: 'c-conto' });
const azioneEl = h('span', { class: 'c-azione' });

function creaIncarto() {
  const el = h('div', { class: 'incarto', role: 'button', tabindex: '0', 'aria-label': 'Apri il calendario' },
    h('span', { class: 'incarto-velo' }),
    h('span', { class: 'banda o sx' }), h('span', { class: 'banda o dx' }), h('span', { class: 'banda v su' }), h('span', { class: 'banda v giu' }),
    h('span', { class: 'fiocco', html: SVG.fiocco }),
    h('span', { class: 'cartellino' }, h('span', { class: 'spago' }),
      h('span', { class: 'cartellino-carta' }, h('span', { class: 'c-per' }, 'Per'), h('span', { class: 'c-nome' }, PER || 'te'), azioneEl, contoEl)));
  el.addEventListener('click', toccaIncarto);
  el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toccaIncarto(); } });
  return el;
}

function conto(ms) {
  if (ms <= 0) return '';
  const s = Math.floor(ms / 1000), gg = Math.floor(s / 86400);
  if (gg >= 2) return `tra ${gg} giorni`;
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}
function aggiornaCartellino() {
  if (!incarto) return;
  if (prelancio()) { azioneEl.textContent = 'Si apre il 1° dicembre'; contoEl.textContent = conto(new Date(ANNO, 11, 1) - adesso()); contoEl.hidden = false; }
  else { azioneEl.textContent = 'Tocca per aprire'; contoEl.hidden = true; }
}
function impostaIncarto() {
  const serve = prelancio() || !memoria.get('intro', false);
  if (!serve) { if (incarto && !incarto.dataset.via) { incarto.remove(); incarto = null; } incartoAttivo = false; return; }
  if (!incarto) { incarto = creaIncarto(); wrap.append(incarto); }
  incartoAttivo = true;
  aggiornaCartellino();
}
function toccaIncarto() {
  if (!incarto || incarto.dataset.via) return;
  if (prelancio()) {
    Suono.bussa(); vibra([20, 30, 20]);
    incarto.querySelector('.fiocco').animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-8deg) scale(1.06)' }, { transform: 'rotate(6deg)' }, { transform: 'rotate(-3deg)' }, { transform: 'none' }], { duration: 600 });
    avviso('Ancora un po’ di pazienza!');
    return;
  }
  apriIncarto();
}
async function apriIncarto() {
  const el = incarto;
  el.dataset.via = '1';
  Suono.forbici(); vibra(20);
  const t = RIDOTTO ? 0.01 : 1;
  const q = s => el.querySelector(s);
  const wr = el.getBoundingClientRect();
  const cx = wr.left + wr.width * 0.5, cy = wr.top + wr.height * 0.31;
  q('.fiocco').animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-14px) scale(1.25) rotate(-8deg)', opacity: 1, offset: 0.35 }, { transform: 'translateY(-90px) scale(.5) rotate(28deg)', opacity: 0 }], { duration: 700 * t, easing: 'ease-in', fill: 'forwards' });
  const cart = q('.cartellino'); cart.style.animation = 'none';
  cart.animate([{ transform: 'none' }, { transform: 'translateY(14px) rotate(-14deg)', offset: 0.22 }, { transform: 'translateY(115vh) rotate(48deg)' }], { duration: 1150 * t, easing: 'cubic-bezier(.5,0,.9,.5)', fill: 'forwards' });
  q('.incarto-velo').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700 * t, delay: 200 * t, fill: 'forwards' });
  const bande = { '.banda.o.sx': 'translateX(-106%) rotate(-3deg)', '.banda.o.dx': 'translateX(106%) rotate(3deg)', '.banda.v.su': 'translateY(-106%)', '.banda.v.giu': 'translateY(106%)' };
  const anims = Object.entries(bande).map(([s, tr]) => q(s).animate([{ transform: 'none' }, { transform: tr }], { duration: 780 * t, delay: 170 * t, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' }));
  setTimeout(() => { FX.coriandoli(cx, cy, { n: 90, ampiezza: 300, forza: 10 }); Suono.campanella(); }, 220 * t);
  Object.values(porte).forEach(p => {
    const r = p.getBoundingClientRect();
    const dist = Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy);
    p.animate([{ transform: 'none' }, { transform: 'translateY(-4px) scale(1.06)', offset: 0.4 }, { transform: 'none' }], { duration: 520 * t, delay: (300 + dist * 0.9) * t, easing: 'ease-out' });
  });
  await Promise.all(anims.map(a => a.finished));
  await attesa(250 * t);
  el.remove(); if (incarto === el) incarto = null;
  incartoAttivo = false;
  memoria.set('intro', true);
  setTimeout(salutaOggi, 500 * t);
  setTimeout(() => { mostraNovita(); proponiInstallazione(); }, 1700 * t);
}

function salutaOggi() {
  const g = giornoOggi();
  if (g && porte[g] && !aperti.has(g) && apribile(g) && !occupato) scuotiAnta(porte[g], [0, 9, 2, 7, 1, 4, 0], 700);
}

/* ---------- novità dopo un aggiornamento ---------- */
function mostraNovita() {
  const v = C.versione || 1;
  const vista = memoria.get('versione', null);
  memoria.set('versione', v);
  if (vista !== null && v > vista && C.novita) avviso('Novità: ' + C.novita, 5000);
}

/* ---------- barra di anteprima (solo per chi prepara il calendario) ---------- */
function barraAnteprima() {
  if (!dataSim) dataSim = new Date();
  document.body.classList.add('con-barra');
  const etichetta = h('span', { class: 'g' });
  const btnTutto = h('button', { type: 'button', 'aria-pressed': String(tuttoAperto) }, 'Tutto aperto');
  const scriviG = () => { const d = dataSim; etichetta.textContent = `${d.getDate()} ${MESI[d.getMonth()].slice(0, 3)}`; };
  const sposta = n => {
    const d = new Date(dataSim); d.setDate(d.getDate() + n); d.setHours(12, 0, 0, 0);
    const min = new Date(ANNO, 10, 30, 12), max = new Date(ANNO, 11, 26, 12);
    dataSim = d < min ? min : d > max ? max : d;
    if (tuttoAperto) { tuttoAperto = false; btnTutto.setAttribute('aria-pressed', 'false'); }
    scriviG(); aggiornaTutto();
  };
  btnTutto.addEventListener('click', () => { tuttoAperto = !tuttoAperto; btnTutto.setAttribute('aria-pressed', String(tuttoAperto)); aggiornaTutto(); });
  const rifai = h('button', { type: 'button', 'aria-label': 'Ricomincia da capo' }, '↺');
  rifai.addEventListener('click', () => { memoria.svuota(); aperti = new Set(); if (incarto) { incarto.remove(); incarto = null; } aggiornaTutto(); avviso('Ricominciato da capo'); });
  document.body.append(h('div', { class: 'barra-anteprima', 'aria-label': 'Anteprima' },
    h('button', { type: 'button', 'aria-label': 'Giorno precedente', onclick: () => sposta(-1) }, '‹'), etichetta,
    h('button', { type: 'button', 'aria-label': 'Giorno successivo', onclick: () => sposta(1) }, '›'), btnTutto, rifai));
  scriviG();
}

/* ---------- avvio ---------- */
function aggiornaTutto() { aggiornaPorte(); aggiornaStato(); impostaIncarto(); aggiornaBadge(); }

let ultimoGiorno = giornoOggi();
setInterval(() => {
  if (incarto && prelancio()) aggiornaCartellino();
  const g = giornoOggi();
  if (g !== ultimoGiorno || (incarto && !prelancio() && contoEl.hidden === false)) { ultimoGiorno = g; aggiornaTutto(); }
}, 1000);

addEventListener('resize', () => { FX.dim(); Neve.dim(); });
document.addEventListener('visibilitychange', () => { Neve.pausa(document.hidden); if (!document.hidden) { aggiornaTutto(); sincronizzaOra(); } });
setInterval(sincronizzaOra, 10 * 60 * 1000);

const meta = document.querySelector('meta[name="theme-color"]') || document.head.appendChild(h('meta', { name: 'theme-color' }));
meta.setAttribute('content', varCss('fondo-2'));

FX.dim();
Neve.avvia();
if (ANTEPRIMA) barraAnteprima();
aggiornaTutto();
sincronizzaOra();
if (!incarto) {
  setTimeout(salutaOggi, 700);
  setTimeout(() => { mostraNovita(); proponiInstallazione(); }, 1800);
}

if ('serviceWorker' in navigator && !window.AVVENTO_SINGOLO && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register(window.AVVENTO_SW || '../sw.js', { scope: window.AVVENTO_SCOPE || '../' }).catch(() => { /* niente */ });
}
})();
