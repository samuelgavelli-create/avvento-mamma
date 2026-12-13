/* Usato da strumenti/codifica.js: cifra i campi `riservato` con la password del lucchetto.
   La password arriva SOLO da variabile d'ambiente LUCCHETTO_PASSWORD, mai dai contenuti. */
const { webcrypto: wc } = require('crypto');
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
async function cifraRiservati(dati, password) {
  const lista = [];
  const cerca = d => { if (!d || typeof d !== 'object') return; if (Array.isArray(d)) { d.forEach(cerca); return; } if (d.riservato) lista.push(d); Object.values(d).forEach(cerca); };
  cerca(dati.giorni);
  if (!lista.length) return 0;
  if (!password) throw new Error('Ci sono campi "riservato": imposta LUCCHETTO_PASSWORD');
  if (!dati.lucchetto || !dati.lucchetto.sale) throw new Error('Manca lucchetto.sale nei contenuti');
  const base = await wc.subtle.importKey('raw', new TextEncoder().encode(dati.lucchetto.domande ? password.split('|').map(normRisposta).join('|') : normPassword(password)), 'PBKDF2', false, ['deriveKey']);
  const k = await wc.subtle.deriveKey({ name: 'PBKDF2', salt: Buffer.from(dati.lucchetto.sale, 'base64'), iterations: dati.lucchetto.iter || 600000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  for (const d of lista) {
    const iv = wc.getRandomValues(new Uint8Array(12));
    const ct = await wc.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(d.riservato)));
    d.riservatoX = { iv: Buffer.from(iv).toString('base64'), ct: Buffer.from(ct).toString('base64') };
    delete d.riservato;
  }
  return lista.length;
}
module.exports = { cifraRiservati, normPassword, normRisposta };
