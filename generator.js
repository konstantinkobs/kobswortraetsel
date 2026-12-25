/*
 * Kobsworträtsel – Rätsel-Generator (reine Logik, Browser + Node)
 *
 * Baut ein zusammenhängendes Schweden-/Kreuzworträtsel:
 * - Jedes Wort kreuzt mindestens ein bereits platziertes Wort.
 * - Jedes Wort bekommt ein eigenes Hinweis-Feld im Raster
 *   (gerade davor oder mit Knickpfeil daneben/darüber/darunter).
 * - Keine illegalen Nachbarschaften: Buchstaben verschiedener Wörter
 *   berühren sich orthogonal nur an echten Kreuzungszellen.
 * - Viele Zufalls-Versuche, das beste Ergebnis gewinnt.
 */
(function (global) {
  'use strict';

  function normalizeAnswer(value) {
    return String(value == null ? '' : value)
      .toUpperCase()
      .replace(/Ä/g, 'AE')
      .replace(/Ö/g, 'OE')
      .replace(/Ü/g, 'UE')
      .replace(/ß/g, 'SS')
      .replace(/[^A-Z]/g, '');
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, rng) {
    var arr = list.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  function prepareEntries(entries, family) {
    var seen = {};
    var out = [];
    (entries || []).forEach(function (e) {
      if (!e) return;
      var answer = normalizeAnswer(e.antwort != null ? e.antwort : e.answer);
      var hinweis = String(e.hinweis != null ? e.hinweis : (e.clue || '')).trim();
      if (answer.length < 3 || answer.length > 8 || !hinweis) return;
      if (seen[answer]) return;
      seen[answer] = true;
      out.push({ answer: answer, hinweis: hinweis, family: !!family });
    });
    return out;
  }

  var DIRS = {
    right: { dr: 0, dc: 1 },
    down: { dr: 1, dc: 0 }
  };

  // Mögliche Hinweis-Felder für ein Wort, das bei (row,col) startet.
  // arrow beschreibt den Pfeil im Hinweis-Feld.
  function clueOptions(dir, row, col) {
    if (dir === 'right') {
      return [
        { r: row, c: col - 1, arrow: 'right' },
        { r: row - 1, c: col, arrow: 'down-right' },
        { r: row + 1, c: col, arrow: 'up-right' }
      ];
    }
    return [
      { r: row - 1, c: col, arrow: 'down' },
      { r: row, c: col - 1, arrow: 'right-down' },
      { r: row, c: col + 1, arrow: 'left-down' }
    ];
  }

  function key(r, c) { return r + ',' + c; }

  function tryPlace(state, entry, dir, row, col, rng) {
    var d = DIRS[dir];
    var len = entry.answer.length;
    var cells = [];
    var crossings = 0;
    var i, r, c, k;
    for (i = 0; i < len; i++) {
      r = row + d.dr * i; c = col + d.dc * i;
      if (r < 0 || r >= state.rows || c < 0 || c >= state.cols) return null;
      k = key(r, c);
      if (state.clueCells[k]) return null;
      var existing = state.letters[k];
      if (existing) {
        if (existing.letter !== entry.answer[i]) return null;
        if (existing.dirs[dir]) return null; // gleichgerichtete Überlagerung
        crossings++;
      }
      cells.push({ r: r, c: c });
    }
    // Zellen direkt vor/nach dem Wort dürfen keine Buchstaben sein
    var before = { r: row - d.dr, c: col - d.dc };
    var after = { r: row + d.dr * len, c: col + d.dc * len };
    if (state.letters[key(before.r, before.c)]) return null;
    if (state.letters[key(after.r, after.c)]) return null;

    // Nachbarschafts-Regel
    var ownCells = {};
    cells.forEach(function (cell) { ownCells[key(cell.r, cell.c)] = true; });
    var neighbours = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (i = 0; i < cells.length; i++) {
      var cell = cells[i];
      var existingHere = state.letters[key(cell.r, cell.c)];
      for (var n = 0; n < neighbours.length; n++) {
        var nr = cell.r + neighbours[n][0];
        var nc = cell.c + neighbours[n][1];
        var nk = key(nr, nc);
        if (ownCells[nk]) continue;
        var nb = state.letters[nk];
        if (!nb) continue;
        // Erlaubt nur: Kreuzungszelle, Nachbar gehört zum gekreuzten Wort
        // (d. h. Nachbar liegt in dessen Richtung von der Kreuzung aus).
        if (existingHere) {
          var otherDir = dir === 'right' ? 'down' : 'right';
          if (existingHere.dirs[otherDir]) {
            var od = DIRS[otherDir];
            if (Math.abs(neighbours[n][0]) === od.dr && Math.abs(neighbours[n][1]) === od.dc) continue;
          }
        }
        return null;
      }
    }

    // Hinweis-Feld wählen (gerade bevorzugt, sonst zufällig unter den freien)
    var options = clueOptions(dir, row, col).filter(function (o) {
      if (o.r < 0 || o.r >= state.rows || o.c < 0 || o.c >= state.cols) return false;
      var ok = key(o.r, o.c);
      return !state.letters[ok] && !state.clueCells[ok] && !ownCells[ok];
    });
    if (!options.length) return null;
    // Hinweis-Feld so wählen, dass es möglichst wenig Platz blockiert:
    // geradeaus und am Rand ist gut, viele leere Nachbarn sind schlecht.
    var clue = null, clueScore = -Infinity;
    options.forEach(function (o) {
      var score = (o.arrow === dir ? 2 : 0) + rng() * 1.2;
      if (o.r === 0 || o.c === 0 || o.r === state.rows - 1 || o.c === state.cols - 1) score += 1;
      [[-1,0],[1,0],[0,-1],[0,1]].forEach(function (n) {
        var nk = key(o.r + n[0], o.c + n[1]);
        if (!state.letters[nk] && !state.clueCells[nk] && !ownCells[nk]) score -= 0.45;
      });
      if (score > clueScore) { clueScore = score; clue = o; }
    });

    return { entry: entry, dir: dir, row: row, col: col, cells: cells, clue: clue, crossings: crossings };
  }

  function applyPlacement(state, p) {
    var word = {
      id: state.words.length,
      answer: p.entry.answer,
      hinweis: p.entry.hinweis,
      family: !!p.entry.family,
      dir: p.dir,
      row: p.row,
      col: p.col,
      cells: p.cells,
      clueCell: { r: p.clue.r, c: p.clue.c },
      arrow: p.clue.arrow
    };
    p.cells.forEach(function (cell, i) {
      var k = key(cell.r, cell.c);
      if (!state.letters[k]) state.letters[k] = { letter: p.entry.answer[i], dirs: {}, wordIds: [] };
      state.letters[k].dirs[p.dir] = true;
      state.letters[k].wordIds.push(word.id);
    });
    state.clueCells[key(p.clue.r, p.clue.c)] = word.id;
    state.used[p.entry.answer] = true;
    state.words.push(word);
    return word;
  }

  function buildOnce(pool, familyPool, opts, rng) {
    var state = {
      cols: opts.cols, rows: opts.rows,
      letters: {}, clueCells: {}, used: {}, words: []
    };
    var target = opts.targetWords;
    var wantFamily = Math.min(opts.minFamily, familyPool.length);

    // Startwort: bevorzugt Familienwort oder mittleres Wort nahe der Mitte
    var starters = shuffle(
      (wantFamily > 0 ? familyPool : pool).filter(function (e) {
        return e.answer.length >= 4 && e.answer.length <= 6;
      }), rng);
    if (!starters.length) starters = shuffle(pool, rng);
    var placed = false;
    for (var s = 0; s < Math.min(starters.length, 30) && !placed; s++) {
      var entry = starters[s];
      var dir = rng() < 0.5 ? 'right' : 'down';
      var len = entry.answer.length;
      var row = dir === 'right'
        ? Math.floor(opts.rows / 2) + (rng() < 0.5 ? 0 : -1)
        : Math.max(1, Math.floor((opts.rows - len) / 2));
      var col = dir === 'right'
        ? Math.max(1, Math.floor((opts.cols - len) / 2))
        : Math.floor(opts.cols / 2) + (rng() < 0.5 ? 0 : -1);
      var p = tryPlace(state, entry, dir, row, col, rng);
      if (p) { applyPlacement(state, p); placed = true; }
    }
    if (!placed) return state;

    var byLetter = opts.byLetter;

    var centerR = (opts.rows - 1) / 2;
    var centerC = (opts.cols - 1) / 2;
    var stalls = 0;

    while (state.words.length < target && stalls < 60) {
      var familyPlaced = state.words.filter(function (w) { return w.family; }).length;
      var needFamily = familyPlaced < wantFamily;
      var candidates = [];
      var letterKeys = shuffle(Object.keys(state.letters), rng);

      for (var lk = 0; lk < letterKeys.length && candidates.length < 90; lk++) {
        var parts = letterKeys[lk].split(',');
        var lr = +parts[0], lc = +parts[1];
        var cellInfo = state.letters[letterKeys[lk]];
        var newDir = cellInfo.dirs.right && !cellInfo.dirs.down ? 'down'
          : cellInfo.dirs.down && !cellInfo.dirs.right ? 'right' : null;
        if (!newDir) continue; // schon Kreuzung in beiden Richtungen
        var entries = byLetter[cellInfo.letter] || [];
        // Familienwörter nach vorne, wenn noch welche fehlen;
        // sonst zufälliger Startpunkt in der Liste (statt teurem Mischen)
        var ordered = needFamily
          ? entries.filter(function (e) { return e.family; }).concat(entries.filter(function (e) { return !e.family; }))
          : entries;
        var offset = ordered.length ? Math.floor(rng() * ordered.length) : 0;
        var tried = 0;
        for (var ei0 = 0; ei0 < ordered.length && tried < 20; ei0++) {
          var cand = ordered[(offset + ei0) % ordered.length];
          if (state.used[cand.answer]) continue;
          // alle Positionen des Buchstabens im Kandidaten
          for (var pos = 0; pos < cand.answer.length; pos++) {
            if (cand.answer[pos] !== cellInfo.letter) continue;
            tried++;
            var d = DIRS[newDir];
            var startR = lr - d.dr * pos;
            var startC = lc - d.dc * pos;
            var placement = tryPlace(state, cand, newDir, startR, startC, rng);
            if (!placement || placement.crossings < 1) continue;
            var dist = Math.abs(startR + d.dr * cand.answer.length / 2 - centerR) +
                       Math.abs(startC + d.dc * cand.answer.length / 2 - centerC);
            var score = placement.crossings * 6
              + (cand.family && needFamily ? 25 : 0)
              + (cand.answer.length >= 4 && cand.answer.length <= 6 ? 2 : 0)
              + (placement.clue.arrow === newDir ? 1.5 : 0)
              - dist * 0.7
              + rng() * 3;
            candidates.push({ placement: placement, score: score });
          }
        }
      }

      if (!candidates.length) break;
      candidates.sort(function (a, b) { return b.score - a.score; });
      var topN = Math.min(candidates.length, 6);
      var pick = candidates[Math.floor(Math.pow(rng(), 1.6) * topN)];
      // Platzierung erneut prüfen (Zustand unverändert, aber sicher ist sicher)
      var check = tryPlace(state, pick.placement.entry, pick.placement.dir,
        pick.placement.row, pick.placement.col, rng);
      if (!check) { stalls++; continue; }
      applyPlacement(state, check);
      stalls = 0;
    }
    return state;
  }

  function generatePuzzle(entries, options) {
    options = options || {};
    var opts = {
      cols: options.cols || 9,
      rows: options.rows || 8,
      targetWords: options.targetWords || 11,
      minWords: options.minWords || 9,
      minFamily: options.minFamily != null ? options.minFamily : 2,
      maxAttempts: options.maxAttempts || 220
    };
    var rng = options.rng || (options.seed != null
      ? mulberry32(options.seed)
      : mulberry32((Math.random() * 0xffffffff) >>> 0));

    var familyPool = prepareEntries(options.familyEntries || [], true);
    var familyAnswers = {};
    familyPool.forEach(function (e) { familyAnswers[e.answer] = true; });
    var pool = prepareEntries(entries || [], false)
      .filter(function (e) { return !familyAnswers[e.answer]; });
    if (!pool.length && !familyPool.length) return null;

    // Index: Buchstabe -> Einträge, die ihn enthalten (einmalig)
    var byLetter = {};
    pool.concat(familyPool).forEach(function (e) {
      var seenLetter = {};
      for (var i = 0; i < e.answer.length; i++) {
        var ch = e.answer[i];
        if (seenLetter[ch]) continue;
        seenLetter[ch] = true;
        (byLetter[ch] = byLetter[ch] || []).push(e);
      }
    });

    var best = null;
    var bestScore = -Infinity;
    for (var attempt = 0; attempt < opts.maxAttempts; attempt++) {
      // Ziel leicht variieren, damit Rätsel nicht immer gleich groß sind
      var target = opts.targetWords + (attempt % 3 === 2 ? 1 : 0);
      var state = buildOnce(pool, familyPool,
        { cols: opts.cols, rows: opts.rows, targetWords: target, minFamily: opts.minFamily, byLetter: byLetter }, rng);
      var familyCount = state.words.filter(function (w) { return w.family; }).length;
      var wantFamily = Math.min(opts.minFamily, familyPool.length);
      var score = state.words.length * 10
        + Math.min(familyCount, wantFamily) * 15
        - Math.max(0, wantFamily - familyCount) * 40;
      if (score > bestScore) { bestScore = score; best = state; }
      var goodEnough = state.words.length >= opts.targetWords &&
        familyCount >= wantFamily;
      if (goodEnough) break;
      // 10 Wörter sind gut genug, wenn schon einige Versuche liefen
      if (attempt >= 12 && state.words.length >= Math.max(opts.minWords, opts.targetWords - 1) &&
          familyCount >= wantFamily) break;
    }
    if (!best || best.words.length < 3) return null;

    return {
      cols: opts.cols,
      rows: opts.rows,
      words: best.words,
      letters: best.letters,
      clueCells: best.clueCells
    };
  }

  // Unabhängige Prüfung eines erzeugten Rätsels (für Tests).
  function validatePuzzle(puzzle) {
    var errors = [];
    if (!puzzle) return ['kein Rätsel'];
    var letters = {};
    var clueUsed = {};
    puzzle.words.forEach(function (w) {
      if (w.cells.length !== w.answer.length) errors.push('Länge passt nicht: ' + w.answer);
      w.cells.forEach(function (cell, i) {
        if (cell.r < 0 || cell.r >= puzzle.rows || cell.c < 0 || cell.c >= puzzle.cols) {
          errors.push('außerhalb: ' + w.answer);
        }
        var k = key(cell.r, cell.c);
        if (letters[k] && letters[k].letter !== w.answer[i]) {
          errors.push('Kreuzungskonflikt bei ' + k);
        }
        if (!letters[k]) letters[k] = { letter: w.answer[i], wordIds: [] };
        letters[k].wordIds.push(w.id);
      });
      var ck = key(w.clueCell.r, w.clueCell.c);
      if (clueUsed[ck]) errors.push('Hinweis-Feld doppelt: ' + ck);
      clueUsed[ck] = w.id;
      if (letters[ck]) errors.push('Hinweis-Feld ist Buchstabe: ' + ck);
      // Hinweis-Feld muss eine gültige Position zum Wort haben
      var valid = clueOptions(w.dir, w.row, w.col).some(function (o) {
        return o.r === w.clueCell.r && o.c === w.clueCell.c && o.arrow === w.arrow;
      });
      if (!valid) errors.push('Hinweis-Position ungültig: ' + w.answer);
    });
    // Nachbarschaften + Zusammenhang
    var adj = {};
    puzzle.words.forEach(function (w) { adj[w.id] = {}; });
    Object.keys(letters).forEach(function (k) {
      var ids = letters[k].wordIds;
      ids.forEach(function (a) { ids.forEach(function (b) { if (a !== b) adj[a][b] = true; }); });
    });
    puzzle.words.forEach(function (w) {
      var own = {};
      w.cells.forEach(function (cell) { own[key(cell.r, cell.c)] = true; });
      w.cells.forEach(function (cell) {
        [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(function (n) {
          var nk = key(cell.r + n[0], cell.c + n[1]);
          if (own[nk] || !letters[nk]) return;
          var shared = letters[key(cell.r, cell.c)].wordIds.some(function (id) {
            return id !== w.id && letters[nk].wordIds.indexOf(id) >= 0;
          });
          if (!shared) errors.push('illegale Nachbarschaft ' + key(cell.r, cell.c) + ' / ' + nk);
        });
      });
    });
    if (puzzle.words.length > 1) {
      var seen = {}; var stack = [puzzle.words[0].id]; seen[stack[0]] = true;
      while (stack.length) {
        var cur = stack.pop();
        Object.keys(adj[cur]).forEach(function (nb) {
          if (!seen[nb]) { seen[nb] = true; stack.push(+nb); }
        });
      }
      if (Object.keys(seen).length !== puzzle.words.length) errors.push('nicht zusammenhängend');
    }
    var answers = puzzle.words.map(function (w) { return w.answer; });
    if (new Set(answers).size !== answers.length) errors.push('doppelte Antworten');
    return errors;
  }

  var api = {
    normalizeAnswer: normalizeAnswer,
    generatePuzzle: generatePuzzle,
    validatePuzzle: validatePuzzle,
    mulberry32: mulberry32
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.KobsGenerator = api;
})(typeof window !== 'undefined' ? window : globalThis);
