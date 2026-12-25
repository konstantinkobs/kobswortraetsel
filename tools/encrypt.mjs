#!/usr/bin/env node
/*
 * Verschlüsselt die Kobs-Fragen (Klartext-JSON) nach data/kobs.enc.json.
 *
 * Aufruf (im Repo-Ordner):
 *   KOBS_PASSWORT='dein langes Passwort' node tools/encrypt.mjs
 *   node tools/encrypt.mjs --in kobs-fragen.json --out data/kobs.enc.json
 *   node tools/encrypt.mjs --test     (Roundtrip-Test ohne Dateien)
 *
 * Ohne Umgebungsvariable wird das Passwort interaktiv abgefragt.
 * Die Klartext-Datei (Standard: kobs-fragen.json) steht in .gitignore
 * und darf NIE committet werden – nur data/kobs.enc.json kommt ins Repo.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { webcrypto } from 'node:crypto';

const subtle = webcrypto.subtle;
const ITERATIONS = 310000;

const b64encode = (buf) => Buffer.from(buf).toString('base64');
const b64decode = (str) => new Uint8Array(Buffer.from(str, 'base64'));

async function deriveKey(password, salt, iterations) {
  const base = await subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptEntries(entries, password) {
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, ITERATIONS);
  const plaintext = new TextEncoder().encode(JSON.stringify(entries));
  const ciphertext = await subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return {
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: ITERATIONS,
    salt: b64encode(salt),
    iv: b64encode(iv),
    ciphertext: b64encode(ciphertext)
  };
}

export async function decryptEntries(fileData, password) {
  const key = await deriveKey(password, b64decode(fileData.salt), fileData.iterations);
  const plaintext = await subtle.decrypt(
    { name: 'AES-GCM', iv: b64decode(fileData.iv) }, key, b64decode(fileData.ciphertext));
  return JSON.parse(new TextDecoder().decode(plaintext));
}

function normalizeAnswer(value) {
  return String(value ?? '').toUpperCase()
    .replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE')
    .replace(/ß/g, 'SS').replace(/[^A-Z]/g, '');
}

function validateEntries(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error('Klartext-Datei muss ein nicht-leeres JSON-Array sein.');
  }
  const seen = new Set();
  entries.forEach((e, i) => {
    const antwort = normalizeAnswer(e?.antwort);
    if (!e || typeof e.hinweis !== 'string' || !e.hinweis.trim()) {
      throw new Error(`Eintrag ${i + 1}: "hinweis" fehlt.`);
    }
    if (antwort.length < 3 || antwort.length > 8) {
      throw new Error(`Eintrag ${i + 1} ("${e.antwort}"): Antwort muss 3–8 Buchstaben haben (nach Ä→AE usw.), hat ${antwort.length}.`);
    }
    if (seen.has(antwort)) throw new Error(`Doppelte Antwort: ${antwort}`);
    seen.add(antwort);
    if (e.hinweis.trim().length > 60) {
      console.warn(`Warnung: Hinweis zu "${antwort}" ist lang (${e.hinweis.trim().length} Zeichen) – im Feld wird er klein.`);
    }
  });
}

async function askPassword() {
  if (process.env.KOBS_PASSWORT) return process.env.KOBS_PASSWORT;
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const pw = await new Promise((resolve) =>
    rl.question('Passwort für den Kobs-Modus: ', (answer) => { rl.close(); resolve(answer); }));
  if (!pw) throw new Error('Kein Passwort angegeben.');
  return pw;
}

async function selfTest() {
  const demo = [
    { antwort: 'THEA', hinweis: 'Beispiel: erste Tochter (Demo)' },
    { antwort: 'GARTEN', hinweis: 'Beispiel: Ort mit Blumen (Demo)' }
  ];
  const encrypted = await encryptEntries(demo, 'test-passwort-123');
  const decrypted = await decryptEntries(encrypted, 'test-passwort-123');
  if (JSON.stringify(decrypted) !== JSON.stringify(demo)) {
    throw new Error('Roundtrip fehlgeschlagen: entschlüsselte Daten weichen ab.');
  }
  let wrongFailed = false;
  try { await decryptEntries(encrypted, 'falsches-passwort'); }
  catch { wrongFailed = true; }
  if (!wrongFailed) throw new Error('Falsches Passwort wurde nicht abgelehnt!');
  console.log('Crypto-Test OK: Roundtrip stimmt, falsches Passwort wird abgelehnt.');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--test')) { await selfTest(); return; }
  const inIdx = args.indexOf('--in');
  const outIdx = args.indexOf('--out');
  const inFile = inIdx >= 0 ? args[inIdx + 1] : 'kobs-fragen.json';
  const outFile = outIdx >= 0 ? args[outIdx + 1] : 'data/kobs.enc.json';

  let raw;
  try { raw = readFileSync(inFile, 'utf8'); }
  catch {
    console.error(`Klartext-Datei "${inFile}" nicht gefunden.`);
    console.error('Lege sie nach dem Vorbild von kobs-fragen.beispiel.json an (sie wird per .gitignore nicht committet).');
    process.exit(1);
  }
  const entries = JSON.parse(raw);
  validateEntries(entries);
  const password = await askPassword();
  if (password.length < 10) {
    console.warn('Warnung: Kurzes Passwort. Die Datei liegt öffentlich im Repo – nimm besser einen langen Satz als Passwort.');
  }
  const encrypted = await encryptEntries(entries, password);
  writeFileSync(outFile, JSON.stringify(encrypted, null, 2) + '\n');
  console.log(`${entries.length} Einträge verschlüsselt -> ${outFile}`);
  console.log('Nur diese Datei committen, die Klartext-Datei bleibt lokal.');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => { console.error('Fehler:', err.message); process.exit(1); });
}
