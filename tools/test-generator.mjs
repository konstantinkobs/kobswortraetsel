#!/usr/bin/env node
/* Generator- und Wortlisten-Test.
 * Aufruf: node tools/test-generator.mjs [Anzahl, Standard 200]
 * Erzeugt Rätsel (normal + mit Demo-Kobs-Fragen), prüft jedes mit
 * validatePuzzle und gibt Erfolgsquote, Wortanzahl und Laufzeit aus. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { generatePuzzle, validatePuzzle } = require('../generator.js');

const woerter = JSON.parse(readFileSync(new URL('../data/woerter.json', import.meta.url), 'utf8'));
const kobsDemo = JSON.parse(readFileSync(new URL('../kobs-fragen.beispiel.json', import.meta.url), 'utf8'));

/* --- Wortliste validieren --- */
const seen = new Set();
const lengthDist = {};
let maxHint = 0;
for (const e of woerter) {
  if (!/^[A-Z]{3,8}$/.test(e.antwort)) throw new Error(`Ungültige Antwort: ${e.antwort}`);
  if (seen.has(e.antwort)) throw new Error(`Duplikat: ${e.antwort}`);
  seen.add(e.antwort);
  if (!e.hinweis || e.hinweis.length > 45) throw new Error(`Hinweis zu lang/fehlt: ${e.antwort}`);
  maxHint = Math.max(maxHint, e.hinweis.length);
  lengthDist[e.antwort.length] = (lengthDist[e.antwort.length] || 0) + 1;
}
console.log(`Wortliste: ${woerter.length} Einträge, Längen ${JSON.stringify(lengthDist)}, längster Hinweis ${maxHint} Zeichen`);

/* --- Rätsel generieren --- */
const runs = Number(process.argv[2] || 200);
function runBatch(label, familyEntries) {
  const dist = {};
  let ok = 0, familyOk = 0, invalid = 0;
  const start = performance.now();
  for (let i = 0; i < runs; i++) {
    const puzzle = generatePuzzle(woerter, {
      cols: 9, rows: 8, targetWords: 11, minWords: 9,
      familyEntries, minFamily: 2, seed: 1000 + i
    });
    if (!puzzle) continue;
    const errors = validatePuzzle(puzzle);
    if (errors.length) {
      invalid++;
      if (invalid <= 3) console.error('Ungültiges Rätsel:', errors);
      continue;
    }
    dist[puzzle.words.length] = (dist[puzzle.words.length] || 0) + 1;
    if (puzzle.words.length >= 9) ok++;
    if (puzzle.words.filter((w) => w.family).length >= 2) familyOk++;
  }
  const ms = performance.now() - start;
  console.log(`${label}: ${runs} Läufe, gültig+>=9 Wörter: ${ok} (${(ok / runs * 100).toFixed(1)}%), ` +
    `ungültig: ${invalid}, Wortanzahl ${JSON.stringify(dist)}, ` +
    (familyEntries.length ? `mit >=2 Familienfragen: ${familyOk}, ` : '') +
    `gesamt ${ms.toFixed(0)} ms, Ø ${(ms / runs).toFixed(1)} ms/Rätsel`);
  return ok;
}

/* --- Determinismus: gleicher Seed -> gleiches Rätsel (für Spielstand) --- */
const p1 = generatePuzzle(woerter, { cols: 9, rows: 8, targetWords: 11, familyEntries: kobsDemo, minFamily: 2, seed: 424242 });
const p2 = generatePuzzle(woerter, { cols: 9, rows: 8, targetWords: 11, familyEntries: kobsDemo, minFamily: 2, seed: 424242 });
if (JSON.stringify(p1.words) !== JSON.stringify(p2.words)) throw new Error('Seed-Determinismus verletzt!');
console.log('Seed-Determinismus OK (Spielstand-Wiederherstellung möglich).');

const okNormal = runBatch('Normal   ', []);
const okKobs = runBatch('Kobs-Modus', kobsDemo);
if (okNormal < runs * 0.98 || okKobs < runs * 0.98) {
  console.error('FEHLER: Erfolgsquote unter 98 %.');
  process.exit(1);
}
console.log('Generator-Test OK.');
