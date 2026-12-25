/* Kobsworträtsel – Spiel-Logik (UI). Generator: generator.js */
(function () {
  'use strict';

  var COLS = 9, ROWS = 8;
  var SAVE_KEY = 'kobswortraetsel-spielstand-v2';
  // Passwort wird nach erfolgreicher Eingabe hier abgelegt, damit der
  // Kobs-Modus auf Omas iPad nur einmal freigeschaltet werden muss.
  var PASSWORD_KEY = 'kobswortraetsel-kobs-passwort';
  var DISTRACTOR_POOL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  var els = {};
  ['board', 'hinweis-text', 'meldung', 'kacheln', 'kobs-status',
   'btn-prev', 'btn-next', 'btn-neu', 'btn-hinweis', 'btn-pruefen', 'btn-loeschen',
   'btn-kobs', 'kobs-dialog', 'kobs-form', 'kobs-aktiv', 'kobs-passwort', 'kobs-fehler',
   'btn-kobs-entsperren', 'btn-kobs-abbrechen', 'btn-kobs-neu', 'btn-kobs-beenden',
   'btn-kobs-schliessen', 'info-dialog', 'info-titel', 'info-text',
   'btn-info-ja', 'btn-info-nein'].forEach(function (id) {
    els[id] = document.getElementById(id);
  });

  var wordPool = [];          // normale Einträge aus data/woerter.json
  var familyEntries = null;   // entsperrte Kobs-Einträge (nur im Arbeitsspeicher)
  var currentSeed = null;     // Seed des aktuellen Rätsels (für Spielstand)
  var puzzle = null;          // {cols, rows, words:[...]}
  var userLetters = {};       // "r,c" -> Buchstabe
  var lockedCells = {};       // "r,c" -> true (per Hinweis aufgedeckt)
  var checkMarks = {};        // "r,c" -> 'correct' | 'wrong'
  var tilesByWord = {};       // wordId -> [Buchstaben inkl. Ablenker]
  var selectedId = 0;
  var finished = false;

  function key(r, c) { return r + ',' + c; }
  function selectedWord() { return puzzle.words[selectedId]; }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function makeTiles(answer) {
    var tiles = answer.split('');
    var distractors = 3;
    for (var i = 0; i < distractors; i++) {
      tiles.push(DISTRACTOR_POOL[Math.floor(Math.random() * DISTRACTOR_POOL.length)]);
    }
    return shuffle(tiles);
  }

  /* ---------------- Spielstand speichern/laden ----------------
   * Gespeichert werden nur Seed + eingetragene Buchstaben, keine Wörter.
   * Das Rätsel wird beim Start aus dem Seed neu erzeugt (deterministisch).
   * So liegen entsperrte Familienfragen nie im Klartext im Speicher –
   * sie werden bei jedem Start frisch entschlüsselt (Passwort s. oben). */
  function answersHash(words) {
    var str = words.map(function (w) { return w.answer; }).join('|');
    var h = 0;
    for (var i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    return h;
  }

  function save() {
    if (!puzzle || currentSeed == null) return;
    var data = {
      version: 2,
      seed: currentSeed,
      hasFamily: puzzle.words.some(function (w) { return w.family; }),
      answersHash: answersHash(puzzle.words),
      userLetters: userLetters,
      lockedCells: lockedCells,
      tilesByWord: tilesByWord,
      selectedId: selectedId,
      finished: finished
    };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); }
    catch (e) { /* Speicher nicht verfügbar – Spiel läuft trotzdem */ }
  }

  function readSave() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      return (data && data.version === 2 && data.seed != null) ? data : null;
    } catch (e) { return null; }
  }

  function restoreSave(data) {
    if (!data) return false;
    if (data.hasFamily && !familyEntries) return false;
    var result = window.KobsGenerator.generatePuzzle(wordPool, {
      cols: COLS, rows: ROWS, targetWords: 11, minWords: 9,
      familyEntries: data.hasFamily ? familyEntries : [],
      minFamily: 2, seed: data.seed
    });
    if (!result || answersHash(result.words) !== data.answersHash) return false;
    puzzle = result;
    currentSeed = data.seed;
    userLetters = data.userLetters || {};
    lockedCells = data.lockedCells || {};
    tilesByWord = data.tilesByWord || {};
    selectedId = Math.min(data.selectedId || 0, puzzle.words.length - 1);
    finished = !!data.finished;
    checkMarks = {};
    puzzle.words.forEach(function (w) {
      if (!tilesByWord[w.id]) tilesByWord[w.id] = makeTiles(w.answer);
    });
    return true;
  }

  /* ---------------- Neues Spiel ---------------- */
  function newGame() {
    currentSeed = (Math.random() * 0xffffffff) >>> 0;
    var result = window.KobsGenerator.generatePuzzle(wordPool, {
      cols: COLS, rows: ROWS,
      targetWords: 11, minWords: 9,
      familyEntries: familyEntries || [],
      minFamily: 2,
      seed: currentSeed
    });
    if (!result) {
      setMessage('Das Rätsel konnte nicht gebaut werden. Bitte noch einmal versuchen.');
      return;
    }
    puzzle = result;
    userLetters = {};
    lockedCells = {};
    checkMarks = {};
    tilesByWord = {};
    finished = false;
    puzzle.words.forEach(function (w) { tilesByWord[w.id] = makeTiles(w.answer); });
    selectedId = 0;
    var familyCount = puzzle.words.filter(function (w) { return w.family; }).length;
    setMessage(familyCount
      ? 'Neues Spiel – mit ' + familyCount + ' Familienfragen!'
      : 'Neues Spiel – viel Spaß!');
    save();
    render();
  }

  function hasProgress() {
    return Object.keys(userLetters).length > 0 && !finished;
  }

  /* ---------------- Rendering ---------------- */
  var ARROW_PATHS = {
    'right':      { cls: 'pos-br', d: 'M3 12 H17 M12 6 L18 12 L12 18' },
    'down':       { cls: 'pos-br', d: 'M12 3 V17 M6 12 L12 18 L18 12' },
    'down-right': { cls: 'pos-br', d: 'M6 3 V13 H17 M12 8 L18 13 L12 18' },
    'up-right':   { cls: 'pos-tr', d: 'M6 21 V11 H17 M12 6 L18 11 L12 16' },
    'right-down': { cls: 'pos-br', d: 'M3 6 H13 V17 M8 12 L13 18 L18 12' },
    'left-down':  { cls: 'pos-bl', d: 'M21 6 H11 V17 M6 12 L11 18 L16 12' }
  };

  function arrowSvg(arrow) {
    var a = ARROW_PATHS[arrow] || ARROW_PATHS.right;
    return '<svg class="pfeil ' + a.cls + '" viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="' + a.d + '" fill="none" stroke="#191308" stroke-width="2.6" ' +
      'stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  function cellWordIds() {
    var map = {};
    puzzle.words.forEach(function (w) {
      w.cells.forEach(function (cell) {
        (map[key(cell.r, cell.c)] = map[key(cell.r, cell.c)] || []).push(w.id);
      });
    });
    return map;
  }

  function nextFreeCell(word) {
    for (var i = 0; i < word.cells.length; i++) {
      if (!userLetters[key(word.cells[i].r, word.cells[i].c)]) return word.cells[i];
    }
    return null;
  }

  function render() {
    if (!puzzle) return;
    var word = selectedWord();
    var clueByCell = {};
    puzzle.words.forEach(function (w) { clueByCell[key(w.clueCell.r, w.clueCell.c)] = w; });
    var letterWords = cellWordIds();
    var inSelected = {};
    word.cells.forEach(function (cell) { inSelected[key(cell.r, cell.c)] = true; });
    var next = nextFreeCell(word);

    var html = '';
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var k = key(r, c);
        if (clueByCell[k]) {
          var cw = clueByCell[k];
          html += '<button type="button" class="cell clue' +
            (cw.id === selectedId ? ' selected' : '') +
            (cw.family ? ' family' : '') +
            '" data-clue="' + cw.id + '" lang="de" aria-label="Hinweis: ' +
            escapeHtml(cw.hinweis) + '">' + escapeHtml(cw.hinweis) + arrowSvg(cw.arrow) + '</button>';
        } else if (letterWords[k]) {
          var letter = userLetters[k] || '';
          var cls = 'cell letter';
          if (inSelected[k]) cls += ' in-word';
          if (next && next.r === r && next.c === c) cls += ' next-cell';
          if (checkMarks[k]) cls += ' ' + checkMarks[k];
          if (lockedCells[k]) cls += ' revealed';
          html += '<button type="button" class="' + cls + '" data-cell="' + k +
            '" aria-label="Feld' + (letter ? ' ' + letter : ' leer') + '">' +
            escapeHtml(letter) + '</button>';
        } else {
          html += '<div class="cell blocked" aria-hidden="true"></div>';
        }
      }
    }
    els.board.innerHTML = html;
    els['hinweis-text'].textContent = word.hinweis;
    renderTiles();
    els['kobs-status'].hidden = !familyEntries;
  }

  function renderTiles() {
    var word = selectedWord();
    var tiles = tilesByWord[word.id] || [];
    // Kacheln, deren Buchstabe schon im Wort steht, sind "verbraucht"
    var inWord = {};
    word.cells.forEach(function (cell) {
      var letter = userLetters[key(cell.r, cell.c)];
      if (letter) inWord[letter] = (inWord[letter] || 0) + 1;
    });
    var html = '';
    tiles.forEach(function (letter, i) {
      var used = false;
      if (inWord[letter] > 0) { used = true; inWord[letter]--; }
      html += '<button type="button" class="kachel' + (used ? ' used' : '') +
        '" data-tile="' + i + '"' + (used ? ' tabindex="-1" aria-hidden="true"' : '') +
        ' aria-label="Buchstabe ' + letter + '">' + letter + '</button>';
    });
    els.kacheln.innerHTML = html;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function setMessage(text) { els.meldung.textContent = text || ''; }

  /* ---------------- Spielaktionen ---------------- */
  function selectWord(id, keepMessage) {
    selectedId = (id + puzzle.words.length) % puzzle.words.length;
    if (!keepMessage) setMessage('');
    save();
    render();
  }

  function wordIsCorrect(word) {
    return word.cells.every(function (cell, i) {
      return userLetters[key(cell.r, cell.c)] === word.answer[i];
    });
  }

  function wordIsFull(word) {
    return word.cells.every(function (cell) {
      return !!userLetters[key(cell.r, cell.c)];
    });
  }

  function afterChange(changedWord) {
    checkMarks = {};
    if (puzzle.words.every(wordIsCorrect)) {
      finished = true;
      save();
      render();
      showInfo('Geschafft! 🎉',
        'Das ganze Rätsel ist richtig. Herzlichen Glückwunsch!',
        'Neues Spiel', 'Ansehen', function () { newGame(); });
      return;
    }
    if (changedWord && wordIsFull(changedWord)) {
      if (wordIsCorrect(changedWord)) {
        setMessage('Richtig: ' + changedWord.answer + '!');
        // zum nächsten noch offenen Wort weiter
        for (var i = 1; i <= puzzle.words.length; i++) {
          var candidate = puzzle.words[(changedWord.id + i) % puzzle.words.length];
          if (!wordIsFull(candidate)) { selectedId = candidate.id; break; }
        }
      } else {
        setMessage('Das Wort ist voll, aber noch nicht ganz richtig. „Prüfen“ hilft.');
      }
    }
    save();
    render();
  }

  function placeLetter(letter) {
    if (finished) return;
    var word = selectedWord();
    var cell = nextFreeCell(word);
    if (!cell) {
      setMessage('Dieses Wort ist schon voll. Tippe auf einen Buchstaben, um ihn zu löschen.');
      return;
    }
    userLetters[key(cell.r, cell.c)] = letter;
    afterChange(word);
  }

  function clearCell(k) {
    if (lockedCells[k]) {
      setMessage('Dieser Buchstabe wurde als Hinweis aufgedeckt und bleibt stehen.');
      return;
    }
    if (!userLetters[k]) return;
    delete userLetters[k];
    finished = false;
    afterChange(null);
  }

  function deleteLast() {
    var word = selectedWord();
    for (var i = word.cells.length - 1; i >= 0; i--) {
      var k = key(word.cells[i].r, word.cells[i].c);
      if (userLetters[k] && !lockedCells[k]) { clearCell(k); return; }
    }
    setMessage('In diesem Wort steht noch kein Buchstabe, den man löschen kann.');
  }

  function revealHint() {
    var word = selectedWord();
    for (var i = 0; i < word.cells.length; i++) {
      var k = key(word.cells[i].r, word.cells[i].c);
      if (userLetters[k] !== word.answer[i]) {
        userLetters[k] = word.answer[i];
        lockedCells[k] = true;
        setMessage('Ein Buchstabe wurde aufgedeckt.');
        afterChange(word);
        return;
      }
    }
    setMessage('Dieses Wort ist schon richtig.');
  }

  function checkPuzzle() {
    checkMarks = {};
    var wrong = 0, filled = 0;
    puzzle.words.forEach(function (word) {
      word.cells.forEach(function (cell, i) {
        var k = key(cell.r, cell.c);
        if (!userLetters[k]) return;
        filled++;
        if (userLetters[k] === word.answer[i]) {
          if (checkMarks[k] !== 'wrong') checkMarks[k] = 'correct';
        } else {
          checkMarks[k] = 'wrong';
          wrong++;
        }
      });
    });
    if (!filled) setMessage('Noch keine Buchstaben eingetragen.');
    else if (!wrong) setMessage('Alles Eingetragene ist richtig. Weiter so!');
    else setMessage(wrong === 1
      ? 'Ein Buchstabe ist noch falsch (rot).'
      : wrong + ' Buchstaben sind noch falsch (rot).');
    render();
  }

  /* ---------------- Info-Dialog ---------------- */
  var infoCallback = null;
  function showInfo(title, text, yesLabel, noLabel, onYes) {
    els['info-titel'].textContent = title;
    els['info-text'].textContent = text;
    els['btn-info-ja'].textContent = yesLabel;
    els['btn-info-nein'].textContent = noLabel;
    els['btn-info-nein'].hidden = !noLabel;
    infoCallback = onYes;
    els['info-dialog'].hidden = false;
  }
  els['btn-info-ja'].addEventListener('click', function () {
    els['info-dialog'].hidden = true;
    if (infoCallback) infoCallback();
  });
  els['btn-info-nein'].addEventListener('click', function () {
    els['info-dialog'].hidden = true;
    infoCallback = null;
  });

  /* ---------------- Kobs-Modus ---------------- */
  function b64ToBytes(b64) {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function decryptKobs(fileData, password) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'])
      .then(function (baseKey) {
        return crypto.subtle.deriveKey(
          { name: 'PBKDF2', salt: b64ToBytes(fileData.salt),
            iterations: fileData.iterations, hash: 'SHA-256' },
          baseKey, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      })
      .then(function (key) {
        return crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: b64ToBytes(fileData.iv) },
          key, b64ToBytes(fileData.ciphertext));
      })
      .then(function (plain) {
        return JSON.parse(new TextDecoder().decode(plain));
      });
  }

  function openKobsDialog() {
    els['kobs-form'].hidden = !!familyEntries;
    els['kobs-aktiv'].hidden = !familyEntries;
    els['kobs-fehler'].hidden = true;
    els['kobs-passwort'].value = '';
    els['kobs-dialog'].hidden = false;
    if (!familyEntries) {
      setTimeout(function () { els['kobs-passwort'].focus(); }, 50);
    }
  }
  function closeKobsDialog() { els['kobs-dialog'].hidden = true; }

  function kobsError(text) {
    els['kobs-fehler'].textContent = text;
    els['kobs-fehler'].hidden = false;
  }

  // Lädt und entschlüsselt die Kobs-Datei.
  // Fehlerarten: 'missing' (Datei fehlt), 'network' (offline o. Ä.),
  // sonst falsches Passwort.
  function fetchAndDecrypt(password) {
    return fetch('data/kobs.enc.json', { cache: 'no-cache' })
      .then(function (res) {
        if (res.status === 404) throw new Error('missing');
        if (!res.ok) throw new Error('network');
        return res.json();
      }, function () { throw new Error('network'); })
      .then(function (fileData) { return decryptKobs(fileData, password); })
      .then(function (entries) {
        if (!Array.isArray(entries) || !entries.length) throw new Error('empty');
        return entries;
      });
  }

  function storePassword(password) {
    try { localStorage.setItem(PASSWORD_KEY, password); } catch (e) { /* egal */ }
  }
  function storedPassword() {
    try { return localStorage.getItem(PASSWORD_KEY); } catch (e) { return null; }
  }
  function forgetPassword() {
    try { localStorage.removeItem(PASSWORD_KEY); } catch (e) { /* egal */ }
  }

  function unlockKobs() {
    var password = els['kobs-passwort'].value;
    if (!password) { kobsError('Bitte ein Passwort eingeben.'); return; }
    els['btn-kobs-entsperren'].disabled = true;
    fetchAndDecrypt(password)
      .then(function (entries) {
        familyEntries = entries;
        storePassword(password); // einmal freischalten reicht (s. README)
        els['kobs-passwort'].value = '';
        closeKobsDialog();
        newGame();
      })
      .catch(function (err) {
        if (err && err.message === 'missing') {
          kobsError('Die Kobs-Datei wurde nicht gefunden. Bitte Konstantin Bescheid sagen.');
        } else if (err && err.message === 'network') {
          kobsError('Die Kobs-Datei konnte nicht geladen werden. Bitte Internet prüfen.');
        } else {
          kobsError('Das Passwort stimmt leider nicht. Bitte noch einmal versuchen.');
        }
      })
      .then(function () { els['btn-kobs-entsperren'].disabled = false; });
  }

  // Beim Start automatisch mit gespeichertem Passwort entsperren.
  // Ergebnis: 'ok' | 'none' (kein Passwort gespeichert) |
  // 'invalid' (gespeichertes Passwort passt nicht mehr) | 'network'
  function autoUnlock() {
    var password = storedPassword();
    if (!password) return Promise.resolve('none');
    return fetchAndDecrypt(password)
      .then(function (entries) {
        familyEntries = entries;
        return 'ok';
      })
      .catch(function (err) {
        if (err && err.message === 'network') return 'network';
        forgetPassword();
        return 'invalid';
      });
  }

  /* ---------------- Ereignisse ---------------- */
  els.board.addEventListener('click', function (event) {
    var clueBtn = event.target.closest('[data-clue]');
    if (clueBtn) { selectWord(+clueBtn.getAttribute('data-clue')); return; }
    var cellBtn = event.target.closest('[data-cell]');
    if (!cellBtn) return;
    var k = cellBtn.getAttribute('data-cell');
    var ids = cellWordIds()[k] || [];
    if (ids.indexOf(selectedId) >= 0 && userLetters[k]) {
      clearCell(k); // gefüllte Zelle des gewählten Worts antippen = löschen
    } else if (ids.length === 1) {
      selectWord(ids[0]);
    } else if (ids.length > 1) {
      // Kreuzung: zwischen den beiden Wörtern wechseln
      var other = ids.filter(function (id) { return id !== selectedId; })[0];
      selectWord(other != null ? other : ids[0]);
    }
  });

  els.kacheln.addEventListener('click', function (event) {
    var tile = event.target.closest('[data-tile]');
    if (!tile || tile.classList.contains('used')) return;
    placeLetter(tile.textContent.trim());
  });

  els['btn-prev'].addEventListener('click', function () { selectWord(selectedId - 1); });
  els['btn-next'].addEventListener('click', function () { selectWord(selectedId + 1); });
  els['btn-loeschen'].addEventListener('click', deleteLast);
  els['btn-hinweis'].addEventListener('click', revealHint);
  els['btn-pruefen'].addEventListener('click', checkPuzzle);
  els['btn-neu'].addEventListener('click', function () {
    if (hasProgress()) {
      showInfo('Neues Spiel?', 'Das angefangene Rätsel geht dann verloren.',
        'Ja, neues Spiel', 'Nein, weiter spielen', function () { newGame(); });
    } else {
      newGame();
    }
  });

  els['btn-kobs'].addEventListener('click', openKobsDialog);
  els['btn-kobs-abbrechen'].addEventListener('click', closeKobsDialog);
  els['btn-kobs-schliessen'].addEventListener('click', closeKobsDialog);
  els['btn-kobs-entsperren'].addEventListener('click', unlockKobs);
  els['kobs-passwort'].addEventListener('keydown', function (event) {
    if (event.key === 'Enter') unlockKobs();
  });
  els['btn-kobs-neu'].addEventListener('click', function () {
    closeKobsDialog();
    newGame();
  });
  els['btn-kobs-beenden'].addEventListener('click', function () {
    familyEntries = null;
    forgetPassword(); // gespeichertes Passwort entfernen
    closeKobsDialog();
    newGame();
    setMessage('Kobs-Modus gesperrt. Das Passwort wurde auf diesem Gerät gelöscht.');
  });

  /* ---------------- Start ---------------- */
  function start() {
    fetch('data/woerter.json')
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (entries) {
        wordPool = entries;
        return autoUnlock();
      })
      .then(function (unlockResult) {
        var saved = readSave();
        if (restoreSave(saved)) {
          setMessage(finished ? 'Dieses Rätsel ist schon gelöst.' : 'Weiter geht es!');
          render();
        } else {
          newGame();
        }
        if (unlockResult === 'invalid') {
          // Gespeichertes Passwort passt nicht mehr (z. B. neue Datei):
          // freundlich zur Neueingabe auffordern.
          openKobsDialog();
          kobsError('Das gespeicherte Passwort funktioniert nicht mehr. ' +
            'Bitte das neue Passwort eingeben – oder Abbrechen für normale Rätsel.');
        }
      })
      .catch(function () {
        els['hinweis-text'].textContent = 'Die Wörter konnten nicht geladen werden.';
        setMessage('Bitte Internetverbindung prüfen und Seite neu laden.');
      });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(function () { /* offline optional */ });
    }
  }

  start();
})();
