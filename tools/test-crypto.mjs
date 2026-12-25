#!/usr/bin/env node
/* Prüft data/kobs.enc.json: Entschlüsselung mit Demo-Passwort "demo"
 * muss klappen, ein falsches Passwort muss abgelehnt werden.
 * Nach dem Ersetzen der Demo-Datei ggf. Passwort hier anpassen bzw.
 * KOBS_PASSWORT setzen. Aufruf: node tools/test-crypto.mjs */
import { readFileSync } from 'node:fs';
import { decryptEntries } from './encrypt.mjs';

const password = process.env.KOBS_PASSWORT || 'demo';
const fileData = JSON.parse(readFileSync(new URL('../data/kobs.enc.json', import.meta.url), 'utf8'));

for (const field of ['version', 'kdf', 'iterations', 'salt', 'iv', 'ciphertext']) {
  if (!(field in fileData)) throw new Error(`Feld fehlt in kobs.enc.json: ${field}`);
}
if (fileData.iterations < 310000) throw new Error('Zu wenige PBKDF2-Iterationen.');

const entries = await decryptEntries(fileData, password);
if (!Array.isArray(entries) || entries.length === 0) throw new Error('Keine Einträge entschlüsselt.');
console.log(`Entschlüsselung OK: ${entries.length} Einträge, Antworten: ${entries.map((e) => e.antwort).join(', ')}`);

let wrongFailed = false;
try { await decryptEntries(fileData, password + '-falsch'); } catch { wrongFailed = true; }
if (!wrongFailed) throw new Error('Falsches Passwort wurde nicht abgelehnt!');
console.log('Falsches Passwort wird korrekt abgelehnt.');
