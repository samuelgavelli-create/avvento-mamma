#!/usr/bin/env node
/* Trasforma un contenuti.js leggibile in una versione codificata, così chi
   apre il codice del sito non legge le sorprese in anticipo. I campi `riservato`
   (codici dei buoni) vengono CIFRATI davvero con la password del lucchetto,
   passata solo da variabile d'ambiente: LUCCHETTO_PASSWORD='risposta1|risposta2'.
   Uso: node strumenti/codifica.js [--chiaro] sorgente-leggibile.js cartella/contenuti.js
   --chiaro: scrive window.CALENDARIO in chiaro (solo per l'anteprima), con i riservati già cifrati.
   La versione leggibile va tenuta FUORI dal sito pubblicato. */
const fs = require('fs');
const vm = require('vm');
const { cifraRiservati } = require('./cifra.js');
const args = process.argv.slice(2);
const chiaro = args[0] === '--chiaro'; if (chiaro) args.shift();
const [sorgente, uscita] = args;
if (!sorgente || !uscita) { console.error('Uso: node strumenti/codifica.js [--chiaro] sorgente.js cartella/contenuti.js'); process.exit(1); }
(async () => {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(sorgente, 'utf8'), ctx);
  const dati = ctx.window.CALENDARIO;
  if (!dati) { console.error('Nel file non trovo window.CALENDARIO'); process.exit(1); }
  const n = await cifraRiservati(dati, process.env.LUCCHETTO_PASSWORD);
  if (chiaro) {
    fs.writeFileSync(uscita, 'window.CALENDARIO = ' + JSON.stringify(dati, null, 1) + ';\n');
  } else {
    const b = Buffer.from(JSON.stringify(dati), 'utf8');
    const k = 'avvento-2026';
    for (let i = 0; i < b.length; i++) b[i] ^= k.charCodeAt(i % k.length) ^ ((i * 7) & 255);
    fs.writeFileSync(uscita, '/* Contenuti codificati. Si aprono solo nel giorno giusto. */\nwindow.CALENDARIO_X = "' + b.toString('base64') + '";\n');
  }
  console.log(`Scritto ${uscita} (versione ${dati.versione || 1}, ${Object.keys(dati.giorni || {}).length} caselle, ${n} riservati cifrati)`);
})().catch(e => { console.error(e.message); process.exit(1); });
