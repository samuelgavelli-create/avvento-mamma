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
const GIOCHI = new Set(['quiz', 'memory', 'indovinello', 'impiccato']);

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
const ICONE = { impiccato: '🍪', scherzo: '🤔', grattavinci: '🎰', frase: '✨', lettera: '💌', foto: '📷', buono: '🎟️', uscita: '📍', quiz: '❓', memory: '🃏', indovinello: '🔍', audio: '🎧', video: '🎬', musica: '🎵' };
const TITOLI = { impiccato: 'Indovina la frase', scherzo: 'Chi è questa?', grattavinci: 'Gratta e vinci', frase: 'Un pensiero per te', lettera: 'Una lettera per te', foto: 'Un ricordo', buono: 'Un buono tutto per te', uscita: 'Si esce!', quiz: 'Quiz', memory: 'Memory', indovinello: 'Indovinello', audio: 'Ascolta', video: 'Guarda', musica: 'Una canzone per te' };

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
  function campana(f, dopo, vol = 0.12) { tono(f, dopo, 1.6, vol); tono(f * 2.76, dopo, 0.5, vol * 0.35); tono(f * 5.4, dopo, 0.25, vol * 0.15); }
  return {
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
      vince ? h('div', { class: 'btn-riga centro' }, h('button', { class: 'btn', type: 'button', onclick: () => { chiudiScheda(); setTimeout(apriPortafoglio, 650); } }, 'Vai al portafoglio')) : null);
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
    const dataTimbro = h('small', null, usati[x.chiave] ? dataBreve(usati[x.chiave]) : '');
    const box = h('div', { class: 'buono' + (usati[x.chiave] ? ' usato' : '') },
      h('div', { class: 'buono-dentro' },
        h('p', { class: 'buono-vale' }, d.sopra || 'Vale per'),
        h('h3', { class: 'buono-titolo' }, d.cosa || 'Un regalo a sorpresa'),
        d.testo ? paragrafi(d.testo, 'buono-testo') : null,
        d.validita ? h('p', { class: 'buono-validita' }, d.validita) : null,
        DA && d.firma !== false ? h('p', { class: 'buono-firma' }, d.firma || DA) : null,
        h('div', { class: 'timbro', 'aria-hidden': 'true' }, 'USATO', dataTimbro)));
    x.el.append(box);
    const btn = h('button', { class: 'btn', type: 'button' }, usati[x.chiave] ? 'Buono usato' : 'Usa il buono');
    btn.disabled = !!usati[x.chiave];
    const riga = h('div', { class: 'btn-riga' }, btn);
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
      const frase = punti === tot ? (e.tutte || 'Perfetto, tutte giuste!') : punti >= tot / 2 ? (e.buono || 'Niente male!') : (e.poche || 'Ci sei quasi!');
      area.append(tot > 1 ? h('p', { class: 'q-punteggio' }, `${punti} su ${tot}`) : null, h('p', { class: 'q-esito', style: tot > 1 ? null : { fontSize: '2rem' } }, frase));
      const soglia = d.soglia || 0;
      if (punti >= soglia) x.fine();
      else area.append(h('p', null, `Per il premio ne servono almeno ${soglia}.`), h('button', { class: 'btn', type: 'button', onclick: () => { i = 0; punti = 0; [...prog.children].forEach(p => { p.className = 'q-punto'; }); mostra(); } }, 'Riprova'));
    }
    if (dom.length) mostra();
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
    if (t === 'buono' && scoperto) voci.push({ id: chiave, g, icona: d.icona || '🎟️', sopra: d.sopra || 'Vale per', cosa: d.cosa || 'Un regalo a sorpresa', nota: d.quando || '' });
    if (t === 'uscita') voci.push({ id: chiave, g, icona: d.icona || '📍', sopra: d.sopra || 'Si esce insieme', cosa: d.cosa || 'Una sorpresa', nota: d.quando || '' });
    if (t === 'grattavinci' && scoperto) esitoGV(d).premi.forEach(p => voci.push({ id: chiave + '#' + p.k, g, icona: p.icona, sopra: 'Biglietto vincente · ' + (d.nome || 'Gratta e vinci'), cosa: p.cosa, nota: '' }));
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
    foglio.replaceChildren(
      h('h2', null, 'Il tuo portafoglio'),
      h('p', null, voci.length ? 'Qui trovi tutti i buoni e i biglietti delle caselle. Usali quando vuoi: tocca "Usa" e poi conferma.' : 'Ancora vuoto: aprendo le caselle, i buoni e i biglietti vincenti finiscono qui.'),
      daUsare.length ? h('ul', { class: 'pf-lista' }, daUsare.map(carta)) : (voci.length ? h('p', { class: 'nota' }, 'Hai usato tutti i buoni. Altri in arrivo! 🎁') : null),
      usate.length ? h('p', { class: 'pf-sezione' }, 'Già usati') : null,
      usate.length ? h('ul', { class: 'pf-lista' }, usate.map(carta)) : null,
      h('div', { class: 'btn-riga' }, h('button', { class: 'btn secondario', type: 'button', onclick: () => chiudiFoglio() }, 'Chiudi')));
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
