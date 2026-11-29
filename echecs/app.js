(function () {
  'use strict';
  var SAVE_KEY = 'echecs-partie-v1';
  var LEVEL_NAMES = { facile: 'facile', intermediaire: 'intermédiaire', avance: 'avancée' };
  var GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
  var FR = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };
  var FILES = 'abcdefgh';

  var game = new Chess(), ai = { color: 'b', level: 'intermediaire' }, flipped = false;
  var selected = null, drag = null, promoPending = null, aiBusy = false, aiToken = 0, recorded = false, hint = null, hintTimer, endShown = false, replay = null;
  var el = function (id) { return document.getElementById(id); };

  function save() {
    if (online()) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        moves: game.history({ verbose: true }).map(function (m) { return { from: m.from, to: m.to, promotion: m.promotion }; }),
        ai: ai, flipped: flipped, recorded: recorded, endShown: endShown
      }));
    } catch (e) { }
    if (window.Session) Session.stamp(SAVE_KEY, (ai ? "contre l'IA " + LEVEL_NAMES[ai.level] : 'à deux') + ', ' + Math.ceil(game.history().length / 2) + ' coups joués');
  }
  function load() {
    if (window.Online && Online.param()) { ai = null; return; }
    try {
      var d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (!d) return;
      ai = d.ai === undefined ? ai : d.ai;
      flipped = !!d.flipped; recorded = !!d.recorded; endShown = !!d.endShown;
      (d.moves || []).forEach(function (m) { game.move(m); });
    } catch (e) { game = new Chess(); }
  }

  function aiTurn() { return !!((ai && game.turn() === ai.color && !game.game_over()) || online() && Online.waiting()); }
  function online() { return !!(window.Online && Online.active()); }
  function busyMsg() { return online() ? Online.waitText() : "C'est au tour de l'IA."; }
  var gameId = Date.now(), flipSet = false;
  function toFrench(san) { return san.replace(/[KQRBN]/g, function (c) { return FR[c]; }); }

  var flashTimer;
  function flash(msg) {
    var f = el('flash'); f.textContent = msg; f.hidden = false;
    clearTimeout(flashTimer); flashTimer = setTimeout(function () { f.hidden = true; }, 3500);
  }

  /* ---------- Échiquier ---------- */
  function squares() {
    var list = [];
    for (var r = 0; r < 8; r++) for (var c = 0; c < 8; c++) {
      var rank = flipped ? r + 1 : 8 - r, file = flipped ? 7 - c : c;
      list.push(FILES[file] + rank);
    }
    return list;
  }

  function render() {
    var G = replay ? replay.game : game;
    if (!flipSet && online() && Online.myColor()) { flipped = Online.myColor() === 'b'; flipSet = true; }
    if (window.Avatar) Avatar.strip(el('players'), Avatar.duel(ai), G.turn());
    var board = el('cboard');
    board.innerHTML = '';
    var hist = game.history({ verbose: true }), last = replay ? replay.last : hist[hist.length - 1];
    var targets = {};
    if (selected && !replay) game.moves({ square: selected, verbose: true }).forEach(function (m) { targets[m.to] = m.captured ? 'cap' : 'move'; });
    var checkSq = null;
    if (G.in_check()) squares().forEach(function (s) { var p = G.get(s); if (p && p.type === 'k' && p.color === G.turn()) checkSq = s; });

    squares().forEach(function (sq, k) {
      var d = document.createElement('div');
      var light = (FILES.indexOf(sq[0]) + +sq[1]) % 2 === 0;
      d.className = 'sq ' + (light ? 'light' : 'dark');
      if (last && (sq === last.from || sq === last.to)) d.className += ' last';
      if (sq === selected) d.className += ' sel';
      if (sq === checkSq) d.className += ' check';
      if (targets[sq]) d.className += ' tgt ' + targets[sq];
      if (hint && (sq === hint.from || sq === hint.to)) d.className += ' hint';
      d.dataset.sq = sq;
      var p = G.get(sq);
      if (p) {
        var s = document.createElement('span');
        s.className = 'pc ' + (p.color === 'w' ? 'pw' : 'pb');
        s.textContent = GLYPH[p.type] + '︎';
        d.appendChild(s);
      }
      // Coordonnées sur le bord
      if (k % 8 === 0) { var rl = document.createElement('i'); rl.className = 'rk'; rl.textContent = sq[1]; d.appendChild(rl); }
      if (k >= 56) { var fl = document.createElement('i'); fl.className = 'fl'; fl.textContent = sq[0]; d.appendChild(fl); }
      board.appendChild(d);
    });

    // Statut
    var turnName = game.turn() === 'w' ? 'Blancs' : 'Noirs', status;
    if (game.in_checkmate()) {
      var winner = game.turn() === 'w' ? 'b' : 'w';
      status = 'Échec et mat. ' + (online() ? (winner === Online.myColor() ? 'Bravo, tu as gagné !' : 'Ton adversaire gagne.') : ai ? (winner === ai.color ? "L'IA gagne." : 'Bravo, tu as gagné !') : 'Les ' + (winner === 'w' ? 'Blancs' : 'Noirs') + ' gagnent.');
    } else if (game.in_stalemate()) status = 'Pat : partie nulle.';
    else if (game.in_threefold_repetition()) status = 'Nulle par triple répétition.';
    else if (game.insufficient_material()) status = 'Nulle : matériel insuffisant.';
    else if (game.in_draw()) status = 'Nulle (règle des 50 coups).';
    else if (aiTurn()) status = ai ? "L'IA réfléchit…" : Online.waitText();
    else status = (online() ? 'À toi de jouer (' + turnName + ')' : 'Aux ' + turnName + ' de jouer') + (game.in_check() ? ' : échec !' : '.');
    if (replay) status = 'Relecture : aux ' + (G.turn() === 'w' ? 'Blancs' : 'Noirs') + ' de jouer' + (G.in_check() ? ', échec' : '') + '.';
    el('status').textContent = status;
    el('turnDot').className = 'dot ' + (game.turn() === 'w' ? 'white' : 'black');

    el('label').textContent = ai ? ((window.Account && Account.pseudo && Account.pseudo()) || 'Toi') + ' (' + (ai.color === 'b' ? 'Blancs' : 'Noirs') + ") contre l'IA " + LEVEL_NAMES[ai.level] : (online() ? 'Partie à distance' : 'Deux joueurs');
    el('opponent').value = ai ? ai.level : '';
    el('aiColor').value = ai ? ai.color : 'b';
    el('aiColor').disabled = !ai;
    el('btnUndo').disabled = hist.length === 0;
    el('btnHint').disabled = game.game_over() || aiTurn();
    el('btnReview').hidden = !game.history().length;
    el('promo').hidden = !promoPending;

    // Coups joués, par paire
    var log = el('log'); log.innerHTML = '';
    var sans = game.history();
    for (var i = 0; i < sans.length; i += 2) {
      var li = document.createElement('li');
      li.textContent = toFrench(sans[i]) + (sans[i + 1] ? '   ' + toFrench(sans[i + 1]) : '');
      log.appendChild(li);
    }
    log.scrollTop = log.scrollHeight;

    // Pièces prises
    var start = { p: 8, n: 2, b: 2, r: 2, q: 1 }, have = { w: {}, b: {} }, mat = { w: 0, b: 0 }, V = { p: 1, n: 3, b: 3, r: 5, q: 9 };
    squares().forEach(function (s) { var p = G.get(s); if (p) { have[p.color][p.type] = (have[p.color][p.type] || 0) + 1; if (V[p.type]) mat[p.color] += V[p.type]; } });
    function takenBy(color) { // pièces adverses prises par color
      var opp = color === 'w' ? 'b' : 'w', out = '';
      ['q', 'r', 'b', 'n', 'p'].forEach(function (t) { for (var k = (have[opp][t] || 0); k < start[t]; k++) out += GLYPH[t] + '︎'; });
      var diff = mat[color] - mat[opp];
      return '<span class="' + (opp === 'w' ? 'pw' : 'pb') + '">' + out + '</span>' + (diff > 0 ? ' <b>+' + diff + '</b>' : '');
    }
    var bottom = flipped ? 'b' : 'w';
    el('takenBottom').innerHTML = takenBy(bottom);
    el('takenTop').innerHTML = takenBy(bottom === 'w' ? 'b' : 'w');
  }

  /* ---------- Jouer un coup ---------- */
  function tryMove(from, to) {
    var cands = game.moves({ square: from, verbose: true }).filter(function (m) { return m.to === to; });
    if (!cands.length) return false;
    if (cands.some(function (m) { return m.promotion; })) { promoPending = { from: from, to: to }; selected = null; render(); return true; }
    commit({ from: from, to: to });
    return true;
  }
  function commit(mv) {
    var r = game.move(mv);
    if (!r) { flash('Coup illégal.'); return; }
    selected = null; promoPending = null;
    after();
  }
  function after() { hint = null; if (!game.game_over()) endShown = false; recordIfOver(); if (window.Online) Online.changed(); save(); render(); checkEnd(); maybeAI(); }

  /* ---------- Fin de partie et relecture ---------- */
  function resultText() {
    if (game.in_checkmate()) {
      var winner = game.turn() === 'w' ? 'b' : 'w';
      return 'Échec et mat. ' + (online() ? (winner === Online.myColor() ? 'Bravo, tu as gagné !' : 'Ton adversaire gagne.') : ai ? (winner === ai.color ? "L'IA gagne." : 'Bravo, tu as gagné !') : 'Les ' + (winner === 'w' ? 'Blancs' : 'Noirs') + ' gagnent.');
    }
    if (game.in_stalemate()) return 'Pat : partie nulle.';
    if (game.in_threefold_repetition()) return 'Nulle par triple répétition.';
    if (game.insufficient_material()) return 'Nulle : matériel insuffisant.';
    return 'Partie nulle (règle des 50 coups).';
  }
  function checkEnd() {
    if (!game.game_over() || endShown || replay || !window.Session) return;
    endShown = true; save();
    Session.endDialog({ key: online() ? null : SAVE_KEY, home: '../index.html', title: 'Partie terminée', text: resultText(), save: save,
      newLabel: online() ? 'Revanche' : null,
      onNew: function () { if (online()) Online.rematch(); else el(ai ? 'btnNewAI' : 'btnNew').click(); }, onReplay: openReplay });
  }
  function openReplay() {
    if (!window.Replay) return;
    var g = new Chess(), list = [{ fen: g.fen(), last: null, san: '' }];
    game.history({ verbose: true }).forEach(function (m) { g.move(m); list.push({ fen: g.fen(), last: m, san: toFrench(m.san) }); });
    selected = null; hint = null;
    Replay.open({
      anchor: el('takenBottom'), count: list.length, start: 0,
      label: function (k) { return k === 0 ? 'position de départ' : Math.ceil(k / 2) + (k % 2 ? '. ' : '… ') + list[k].san; },
      show: function (k) { replay = { game: new Chess(list[k].fen), last: list[k].last }; render(); },
      close: function () { replay = null; render(); }
    });
  }

  /* Bilan contre l'IA : une fois par partie terminée. */
  function recordIfOver() {
    if (!ai || !game.game_over() || recorded || !window.Bilan) return;
    var res = game.in_checkmate() ? (game.turn() === ai.color ? 'win' : 'loss') : 'draw';
    Bilan.record('echecs', ai.level, res);
    recorded = true;
    Bilan.render(el('stats'), 'echecs');
  }

  /* Indice : le coup que l'IA avancée jouerait. */
  function showHint() {
    if (game.game_over() || aiTurn()) return;
    flash('Recherche du meilleur coup…');
    setTimeout(function () {
      var mv = ChessAI.choose(game.fen(), 'avance');
      if (!mv) return;
      var copy = new Chess(game.fen()), r = copy.move(mv);
      hint = { from: mv.from, to: mv.to };
      selected = null; render();
      flash('Indice : ' + (r ? toFrench(r.san) : mv.from + '-' + mv.to));
      clearTimeout(hintTimer); hintTimer = setTimeout(function () { hint = null; render(); }, 6000);
    }, 30);
  }

  function copyText(text, okMsg) {
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); flash(okMsg); } catch (e) { flash('Copie impossible.'); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { flash(okMsg); }, fallback);
    else fallback();
  }

  function maybeAI() {
    if (!ai || !aiTurn() || aiBusy) return;
    aiBusy = true; var token = ++aiToken;
    render();
    setTimeout(function () {
      if (token !== aiToken) return;
      var mv = ChessAI.choose(game.fen(), ai.level);
      aiBusy = false;
      if (token !== aiToken || !mv) { render(); return; }
      game.move(mv);
      hint = null; recordIfOver(); save(); render(); checkEnd(); maybeAI();
    }, 300);
  }

  /* ---------- Souris et doigt : glisser ou cliquer ---------- */
  function sqAt(x, y) {
    var t = document.elementFromPoint(x, y);
    while (t && !(t.dataset && t.dataset.sq)) t = t.parentElement;
    return t ? t.dataset.sq : null;
  }
  function onDown(e) {
    if (replay) return;
    if (e.button !== undefined && e.button !== 0) return;
    var sq = sqAt(e.clientX, e.clientY);
    if (!sq || promoPending) return;
    if (game.game_over()) return;
    if (aiTurn()) { flash(busyMsg()); return; }
    var p = game.get(sq);
    if (selected && sq !== selected && (!p || p.color !== game.turn())) {
      if (!tryMove(selected, sq)) { selected = null; render(); }
      return;
    }
    if (!p || p.color !== game.turn()) { selected = null; render(); return; }
    if (!game.moves({ square: sq }).length) { flash('Cette pièce ne peut pas bouger.'); return; }
    e.preventDefault();
    var was = selected === sq;
    selected = sq; render();
    var cell = el('cboard').querySelector('[data-sq="' + sq + '"] .pc');
    var ghost = cell.cloneNode(true);
    ghost.className += ' ghost-piece';
    var size = cell.parentElement.getBoundingClientRect().width;
    ghost.style.fontSize = getComputedStyle(cell).fontSize;
    ghost.style.width = ghost.style.height = size + 'px';
    document.body.appendChild(ghost);
    cell.style.opacity = '.35';
    drag = { sq: sq, ghost: ghost, x: e.clientX, y: e.clientY, moved: false, was: was, size: size };
    moveGhost(e);
    try { el('cboard').setPointerCapture(e.pointerId); } catch (err) { }
  }
  function moveGhost(e) {
    if (!drag) return;
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) drag.moved = true;
    drag.ghost.style.left = (e.clientX - drag.size / 2) + 'px';
    drag.ghost.style.top = (e.clientY - drag.size / 2) + 'px';
    drag.ghost.style.visibility = drag.moved ? 'visible' : 'hidden';
  }
  function onUp(e) {
    if (!drag) return;
    var d = drag; drag = null;
    d.ghost.remove();
    if (!d.moved) { if (d.was) selected = null; render(); return; }
    var to = sqAt(e.clientX, e.clientY);
    if (!to || to === d.sq || !tryMove(d.sq, to)) {
      if (to && to !== d.sq) flash(d.sq + '-' + to + " n'est pas un coup légal.");
      selected = null; render();
    }
  }

  /* ---------- Saisie au clavier ---------- */
  function playTyped() {
    if (replay) return;
    if (aiTurn()) { flash(busyMsg()); return; }
    var txt = el('moveInput').value.trim();
    if (!txt) return;
    var m = txt.toLowerCase().match(/^([a-h][1-8])\s*[-x ]?\s*([a-h][1-8])\s*=?([qrbndtfc])?$/);
    var ok = false;
    if (m) {
      var promo = m[3] ? ({ d: 'q', t: 'r', f: 'b', c: 'n' }[m[3]] || m[3]) : 'q';
      var cands = game.moves({ square: m[1], verbose: true }).filter(function (x) { return x.to === m[2]; });
      if (cands.length) { game.move({ from: m[1], to: m[2], promotion: promo }); ok = true; }
    } else {
      var clean = txt.replace(/[+#!?]/g, '').replace(/^0-0-0$/, 'O-O-O').replace(/^0-0$/, 'O-O');
      var tries = [clean, clean.replace(/^[DTFCR]/, function (c) { return { D: 'Q', T: 'R', F: 'B', C: 'N', R: 'K' }[c]; })
        .replace(/=([DTFC])/, function (a, c) { return '=' + { D: 'Q', T: 'R', F: 'B', C: 'N' }[c]; })];
      for (var i = 0; i < tries.length && !ok; i++) ok = !!game.move(tries[i], { sloppy: true });
    }
    if (!ok) { flash('« ' + txt + " » n'est pas un coup légal ici."); return; }
    el('moveInput').value = ''; selected = null;
    after();
  }

  /* ---------- Démarrage ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    load();
    var b = el('cboard');
    b.addEventListener('pointerdown', onDown);
    b.addEventListener('pointermove', moveGhost);
    b.addEventListener('pointerup', onUp);
    b.addEventListener('pointercancel', function () { if (drag) { drag.ghost.remove(); drag = null; render(); } });
    el('promo').addEventListener('click', function (e) {
      var p = e.target.dataset ? e.target.dataset.p : undefined;
      if (p === undefined || !promoPending) return;
      if (!p) { promoPending = null; render(); return; }
      commit({ from: promoPending.from, to: promoPending.to, promotion: p });
    });
    el('btnPlay').addEventListener('click', playTyped);
    el('moveInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') playTyped(); });
    el('btnUndo').addEventListener('click', function () {
      aiToken++; aiBusy = false; promoPending = null; selected = null;
      game.undo();
      while (ai && game.turn() === ai.color && game.history().length) game.undo();
      if (!game.game_over()) recorded = false;
      after();
    });
    function newGame(withAI) {
      aiToken++; aiBusy = false; promoPending = null; selected = null;
      game = new Chess(); recorded = false; endShown = false;
      ai = withAI ? { color: el('aiColor').value || 'b', level: el('opponent').value || 'intermediaire' } : null;
      flipped = !!(ai && ai.color === 'w');
      flash(ai ? "Nouvelle partie contre l'IA " + LEVEL_NAMES[ai.level] + '.' : 'Nouvelle partie à deux joueurs.');
      after();
    }
    el('btnNewAI').addEventListener('click', function () { newGame(true); });
    el('btnNew').addEventListener('click', function () { newGame(false); });
    el('btnFlip').addEventListener('click', function () { flipped = !flipped; save(); render(); });
    el('btnHint').addEventListener('click', showHint);
    el('btnReview').addEventListener('click', openReplay);
    el('btnPgn').addEventListener('click', function () {
      if (!game.history().length) { flash('Aucun coup joué pour l\u2019instant.'); return; }
      var d = new Date(), pad = function (n) { return (n < 10 ? '0' : '') + n; };
      game.header('Event', 'Partie amicale', 'Site', 'Jeux de société', 'Date', d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()),
        'White', ai && ai.color === 'w' ? 'IA ' + LEVEL_NAMES[ai.level] : 'Joueur', 'Black', ai && ai.color === 'b' ? 'IA ' + LEVEL_NAMES[ai.level] : 'Joueur');
      copyText(game.pgn(), 'Partie copiée au format PGN.');
    });
    function setOpponent() {
      aiToken++; aiBusy = false;
      var lvl = el('opponent').value;
      ai = lvl ? { color: el('aiColor').value, level: lvl } : null;
      if (ai) flipped = ai.color === 'w';
      after();
    }
    el('opponent').addEventListener('change', setOpponent);
    el('aiColor').addEventListener('change', setOpponent);
    if (window.Bilan) Bilan.render(el('stats'), 'echecs');
    window.addEventListener('jeux-account', function () { render(); });
    render();
    function inProgress() { return !online() && !game.game_over() && game.history().length > 0; }
    function moveList() { return game.history({ verbose: true }).map(function (m) { return { from: m.from, to: m.to, promotion: m.promotion }; }); }
    if (window.Online) Online.init({
      game: 'echecs', title: 'échecs', home: '../index.html', flash: flash, render: render,
      turn: function () { return game.turn(); }, over: function () { return game.game_over(); },
      snapshot: function () { return { g: gameId, moves: moveList() }; },
      fresh: function () { return { g: Date.now(), moves: [] }; },
      restore: function (snap) {
        var g = new Chess();
        (snap.moves || []).forEach(function (m) { g.move(m); });
        if (snap.g !== gameId) endShown = false;
        gameId = snap.g; game = g; ai = null; aiToken++; aiBusy = false; selected = null; promoPending = null; hint = null;
        if (!game.game_over()) endShown = false;
        render(); checkEnd();
      }
    });
    if (window.Session) {
      if (!online()) Session.offerResume({ key: SAVE_KEY, inProgress: inProgress(), onNew: function () { newGame(!!ai); } });
      Session.bindQuit({ key: SAVE_KEY, button: el('btnQuit'), home: '../index.html', save: save, inProgress: inProgress, beforeDiscard: function () { aiToken++; aiBusy = true; } });
    }
    maybeAI();
  });
})();
