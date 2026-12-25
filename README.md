# Kobsworträtsel

Ein Schwedenrätsel als statische Web-App – gebaut für ein Standard-iPad,
mit großem Raster, großer Schrift und großen Tippflächen, ohne Zoomen.
Bei jedem „Neues Spiel“ wird ein neues Rätsel aus der Wortliste zusammengebaut.
Im **Kobs-Modus** kommen zusätzlich Familienfragen dazu, die verschlüsselt
in der Datei `data/kobs.enc.json` liegen.

Kein Build-Schritt, keine Abhängigkeiten: nur HTML, CSS und JavaScript.

## Lokal ausprobieren

Im Projektordner einen kleinen Webserver starten (die App lädt JSON-Dateien,
deshalb reicht es nicht, `index.html` direkt zu öffnen):

```sh
python3 -m http.server 8000
```

Dann im Browser `http://localhost:8000` öffnen.

Tests (Node.js nötig):

```sh
node tools/test-generator.mjs   # 200 Rätsel erzeugen und prüfen
node tools/test-crypto.mjs      # Kobs-Datei entschlüsseln (Demo-Passwort)
node tools/encrypt.mjs --test   # Verschlüsselungs-Roundtrip
```

## Auf GitHub Pages veröffentlichen

1. Auf GitHub ein neues Repository anlegen: Name **`kobswortraetsel`**,
   **public** (GitHub Pages ist bei privaten Repos nur mit Bezahlplan möglich).
   Kein README/License beim Anlegen erzeugen lassen.
2. Diesen Ordner als Inhalt des Repos pushen (Branch `main`).
3. Im Repo: **Settings → Pages → Build and deployment**:
   *Source* = „Deploy from a branch“, *Branch* = `main`, Ordner = `/ (root)`, speichern.
4. Nach ein bis zwei Minuten ist die App unter
   `https://<github-name>.github.io/kobswortraetsel/` erreichbar.

Alle Pfade in der App sind relativ, sie funktioniert also auch in einem
Unterordner wie bei GitHub Pages.

## Auf dem iPad installieren

1. Die GitHub-Pages-Adresse in **Safari** auf dem iPad öffnen.
2. Auf **Teilen** tippen → **Zum Home-Bildschirm** → **Hinzufügen**.
3. Die App startet dann im Vollbild wie eine normale App und funktioniert
   dank Service Worker auch offline. Der Spielstand bleibt erhalten.

## Kobs-Fragen pflegen (wichtig!)

Die Familienfragen stehen im Klartext nur lokal in `kobs-fragen.json`.
Diese Datei ist per `.gitignore` vom Commit ausgeschlossen – **niemals
committen oder weitergeben**. Ins Repo kommt nur die verschlüsselte
Datei `data/kobs.enc.json`.

1. `kobs-fragen.json` im Projektordner anlegen, Format wie
   `kobs-fragen.beispiel.json`:

   ```json
   [
     { "antwort": "THEA", "hinweis": "Name der ersten Tochter von Alexander und Sara" },
     { "antwort": "GARTEN", "hinweis": "Wo Oma ihre Rosen pflegt" }
   ]
   ```

   Regeln: Antwort 3–8 Buchstaben (Ä→AE, Ö→OE, Ü→UE, ß→SS werden
   automatisch umgewandelt), Hinweis möglichst kurz (max. ca. 45 Zeichen,
   sonst wird er im Hinweis-Feld sehr klein). Mindestens etwa 6–10 Fragen
   sind sinnvoll, damit pro Rätsel mindestens zwei Familienfragen
   eingebaut werden können und es Abwechslung gibt.
2. Verschlüsseln (Node.js nötig). Das Passwort am besten über die
   Umgebungsvariable übergeben, damit es nicht in der Shell-History landet:

   ```sh
   KOBS_PASSWORT='ein langer, gut merkbarer Satz' node tools/encrypt.mjs
   ```

   Ohne Umgebungsvariable fragt das Skript interaktiv nach dem Passwort.
   Es schreibt `data/kobs.enc.json` (AES-GCM, Schlüssel per PBKDF2-SHA256
   mit 310.000 Iterationen aus dem Passwort).
3. Nur `data/kobs.enc.json` committen und pushen. Die App lädt die Datei
   frisch (Netzwerk vor Cache), neue Fragen wirken also ohne App-Update.
4. Auf Omas iPad einmal über den Button „Kobs-Modus“ das Passwort
   eingeben. Es wird dann auf dem Gerät gespeichert (localStorage),
   sodass der Kobs-Modus bei jedem Start automatisch aktiv ist und Oma
   sich kein Passwort merken muss. Die entschlüsselten Fragen selbst
   werden nicht gespeichert, sondern bei jedem Start frisch
   entschlüsselt. Über „Kobs-Modus“ → „Kobs-Modus sperren“ lässt sich
   das gespeicherte Passwort wieder löschen. Wird die Datei mit einem
   neuen Passwort verschlüsselt, erkennt die App das gespeicherte alte
   Passwort als ungültig, löscht es und fragt freundlich nach dem neuen.

> **Demo:** Die mitgelieferte `data/kobs.enc.json` ist eine Demo mit dem
> Passwort **`demo`** und vier neutralen Beispiel-Einträgen
> (siehe `kobs-fragen.beispiel.json`), damit der Modus testbar ist.
> Vor dem echten Einsatz unbedingt durch die eigenen Fragen mit einem
> eigenen, langen Passwort ersetzen (Schritte oben).

### Sicherheitshinweis

Die Verschlüsselung schützt die Fragen davor, im öffentlichen Repo
mitgelesen zu werden. Ihre Stärke hängt aber allein am Passwort:
Wer das Passwort kennt oder errät, kann die Datei entschlüsseln.
Weil die Datei öffentlich herunterladbar ist, sind auch Offline-Angriffe
möglich (Passwörter durchprobieren, ohne dass es jemand merkt).
Deshalb ein **langes Passwort** wählen – am besten einen ganzen Satz,
der nicht aus Familiennamen oder Geburtstagen besteht. Die 310.000
PBKDF2-Iterationen machen jeden Rateversuch absichtlich langsam,
ersetzen aber kein gutes Passwort.

Außerdem liegt das Passwort nach dem einmaligen Freischalten im
**Klartext im localStorage des iPads** (damit Oma es sich nicht merken
muss). Wer Zugriff auf das entsperrte iPad bzw. dessen Browserdaten
hat, kann es dort auslesen und damit auch die Datei aus dem Repo
entschlüsseln. Deshalb unbedingt ein **eigenes, nur für dieses Rätsel
verwendetes Passwort** nehmen – keines, das auch anderswo benutzt wird.

## Wortliste erweitern

Normale Rätselwörter stehen in `data/woerter.json`:

```json
{ "antwort": "RIGA", "hinweis": "Hauptstadt von Lettland" }
```

Regeln: Antwort nur A–Z (Umlaute als AE/OE/UE, ß als SS), 3–8 Buchstaben,
keine Duplikate, Hinweis kurz (max. 45 Zeichen) und eindeutig.
`node tools/test-generator.mjs` prüft die Liste und die Rätsel-Erzeugung.

## Dateien

| Datei | Zweck |
|---|---|
| `index.html`, `style.css`, `app.js` | Spieloberfläche und -logik |
| `generator.js` | Rätsel-Generator (Browser + Node) |
| `data/woerter.json` | Wortliste für normale Rätsel |
| `data/kobs.enc.json` | Verschlüsselte Familienfragen (Demo!) |
| `kobs-fragen.beispiel.json` | Beispiel für die Klartext-Fragen |
| `kobs-fragen.json` | Echte Fragen im Klartext – nur lokal, nie committen |
| `manifest.webmanifest`, `sw.js`, `icons/` | PWA: Installation + Offline |
| `tools/encrypt.mjs` | Fragen verschlüsseln |
| `tools/test-generator.mjs`, `tools/test-crypto.mjs` | Tests |

Bei Änderungen an `index.html`/`style.css`/`app.js`/`generator.js` die
`CACHE_VERSION` in `sw.js` erhöhen, damit installierte iPads die neue
Version bekommen.
