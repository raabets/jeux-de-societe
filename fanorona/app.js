(function () {
  'use strict';
  /* Variante choisie par la page : 'tsivy' (9 x 5) ou 'dimy' (5 x 5). */
  var VARIANT = window.FANORONA_VARIANT || 'tsivy';
  var F = VARIANT === 'dimy' ? window.Fanorona.create(5, 5) : window.Fanorona;
  var SAVE_KEY = VARIANT === 'dimy' ? 'fanorona-dimy-v1' : 'fanorona-partie-v1';
  var VELA_OK = VARIANT === 'tsivy';
  var GAME_ID = 'fanorona-' + VARIANT;
  var M = 50, S = 60; // marge et espacement du plateau SVG
  var NS = 'http://www.w3.org/2000/svg';

  var AI = window.FanoronaAI;
  var LEVEL_NAMES = { facile: 'facile', intermediaire: 'intermédiaire', avance: 'avancée' };

  function freshGame(ai) {
    var s = F.newState(F.initialBoard(), 'w');
    s.ai = ai === undefined ? { color: 'b', level: 'intermediaire' } : ai;
    s.gameId = Date.now();
    return s;
  }
  function over() { return !!(state && (state.winner || state.draw)); }
  function aiTurn() { return !!(state && ((state.ai && state.turn === state.ai.color && !over()) || online() && Online.waiting())); }
  function online() { return !!(window.Online && Online.active()); }
  function busyMsg() { return online() ? Online.waitText() : "C'est au tour de l'IA."; }

  /* Nulle quand la même position (même joueur au trait) revient pour la troisième fois. */
  function checkRepetition() {
    if (over() || state.chain) return;
    var key = state.board.join(',') + state.turn, n = 1;
    history.forEach(function (h) { if (h && h.gameId === state.gameId && !h.chain && h.turn === state.turn && h.board.join(',') + h.turn === key) n++; });
    if (n >= 3) state.draw = true;
  }

  var state, history = [], selected = -1, pending = null, lastCaptured = [], preview = null, replayView = null, replayCaptured = [];
  var el = function (id) { return document.getElementById(id); };

  function X(i) { return M + F.col(i) * S; }
  function Y(i) { return M + (F.ROWS - 1 - F.row(i)) * S; }

  function save() {
    if (online()) return; // partie à distance : la sauvegarde de l'appareil reste intacte
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({ state: state, history: history.slice(-200) })); } catch (e) { }
    if (window.Session) Session.stamp(SAVE_KEY, (state.ai ? "contre l'IA " + LEVEL_NAMES[state.ai.level] : 'à deux') + ', Blancs ' + F.count(state.board, 'w') + ' pions, Noirs ' + F.count(state.board, 'b'));
  }
  function load() {
    if (window.Online && Online.param()) { history = []; return freshGame(null); }
    var fromHash = readHash();
    if (fromHash) return fromHash;
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        var d = JSON.parse(raw); history = d.history || [];
        if (d.state && /Claude/.test(d.state.label || '')) d.state.label = '';
        return d.state;
      }
    } catch (e) { }
    return freshGame();
  }
  function readHash() {
    var h = decodeURIComponent(location.hash.replace(/^#/, ''));
    if (!/Blancs/i.test(h)) return null;
    var s = F.importText(h);
    if (s) history = [];
    return s;
  }

  function push() { history.push(F.cloneState(state)); }

  /* ---------- Dessin du plateau ---------- */
  function svgEl(tag, attrs, parent) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  function drawBoard() {
    var view = replayView || (preview ? (preview.state || preview.partial || state) : state);
    var RS = replayView || state;
    var svg = el('board');
    svg.innerHTML = '';
    var W = M * 2 + (F.COLS - 1) * S, H = M * 2 + (F.ROWS - 1) * S;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svgEl('rect', { x: 8, y: 8, width: W - 16, height: H - 16, rx: 14, class: 'plank' }, svg);
    var lines = svgEl('g', { class: 'lines' }, svg);
    for (var r = 0; r < F.ROWS; r++) svgEl('line', { x1: M, y1: M + r * S, x2: M + (F.COLS - 1) * S, y2: M + r * S }, lines);
    for (var c = 0; c < F.COLS; c++) svgEl('line', { x1: M + c * S, y1: M, x2: M + c * S, y2: M + (F.ROWS - 1) * S }, lines);
    for (c = 0; c < F.COLS - 1; c++) for (r = 0; r < F.ROWS - 1; r++) {
      var a = F.idx(c, r), b = F.idx(c + 1, r + 1), d = F.idx(c + 1, r), e = F.idx(c, r + 1);
      if (F.strong(c, r)) svgEl('line', { x1: X(a), y1: Y(a), x2: X(b), y2: Y(b) }, lines);
      else svgEl('line', { x1: X(d), y1: Y(d), x2: X(e), y2: Y(e) }, lines);
    }
    var labels = svgEl('g', { class: 'labels' }, svg);
    for (c = 0; c < F.COLS; c++) svgEl('text', { x: M + c * S, y: H - 14, 'text-anchor': 'middle' }, labels).textContent = F.LETTERS[c];
    for (r = 0; r < F.ROWS; r++) svgEl('text', { x: 22, y: M + (F.ROWS - 1 - r) * S + 5, 'text-anchor': 'middle' }, labels).textContent = r + 1;

    var legal = (over() || preview || replayView) ? [] : F.legalMoves(state);
    var movable = {};
    legal.forEach(function (m) { movable[m.from] = true; });
    if (state.chain && !preview && !replayView) selected = state.chain.piece;

    var fx = svgEl('g', {}, svg);
    // Tracé : aperçu de la saisie, chaîne en cours, ou dernier coup
    var path = null, pathCls = 'path';
    if (replayView) { if (RS.curPath) path = RS.curPath; else if (RS.lastPath) path = RS.lastPath; }
    else if (preview && preview.path && preview.path.length) { path = preview.path; pathCls = 'path preview' + (preview.ok === false && !preview.incomplete ? ' bad' : ''); }
    else if (state.curPath) path = state.curPath;
    else if (state.lastPath) { path = state.lastPath; pathCls = 'path last'; }
    if (path) {
      if (path.length > 1) svgEl('polyline', { points: path.map(function (i) { return X(i) + ',' + Y(i); }).join(' '), class: pathCls }, fx);
      path.forEach(function (i, k) {
        svgEl('circle', { cx: X(i), cy: Y(i), r: k === 0 ? 7 : 5, class: 'step ' + pathCls }, fx);
      });
    }
    // Pions capturés (aperçu ou dernier coup)
    (replayView ? replayCaptured : preview ? (preview.captured || []) : lastCaptured).forEach(function (i) {
      svgEl('circle', { cx: X(i), cy: Y(i), r: 17, class: 'ghost' }, fx);
      svgEl('path', { d: 'M' + (X(i) - 8) + ' ' + (Y(i) - 8) + 'l16 16M' + (X(i) + 8) + ' ' + (Y(i) - 8) + 'l-16 16', class: 'cross' }, fx);
    });

    var groupsA = pending ? pending.approach : [], groupsR = pending ? pending.withdrawal : [];

    var pieces = svgEl('g', {}, svg);
    view.board.forEach(function (p, i) {
      if (!p) return;
      var cls = 'piece ' + (p === 'w' ? 'white' : 'black');
      if (movable[i] && !pending) cls += ' movable';
      if (i === selected && !preview) cls += ' selected';
      if (groupsA.indexOf(i) >= 0) cls += ' choiceA';
      if (groupsR.indexOf(i) >= 0) cls += ' choiceR';
      var g = svgEl('circle', { cx: X(i), cy: Y(i), r: 19, class: cls, 'data-i': i }, pieces);
      g.addEventListener('pointerdown', function (e) { startDrag(e, i); });
    });

    // Destinations possibles du pion sélectionné
    if (selected >= 0 && !pending && !preview) {
      legal.filter(function (m) { return m.from === selected; }).forEach(function (m) {
        var t = svgEl('circle', { cx: X(m.to), cy: Y(m.to), r: F.isCapture(m) ? 13 : 9, class: 'target' + (F.isCapture(m) ? ' capture' : '') }, svg);
        t.addEventListener('click', function () { onTarget(m); });
      });
    }
  }

  /* ---------- Glisser-déposer (souris ou doigt) ---------- */
  var drag = null;
  function svgPoint(e) {
    var svg = el('board'), pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }
  function nearestPoint(p) {
    var c = Math.round((p.x - M) / S), r = F.ROWS - 1 - Math.round((p.y - M) / S);
    if (c < 0 || c >= F.COLS || r < 0 || r >= F.ROWS) return -1;
    var i = F.idx(c, r);
    return Math.hypot(p.x - X(i), p.y - Y(i)) <= S * 0.45 ? i : -1;
  }
  function startDrag(e, i) {
    if (e.button !== undefined && e.button !== 0) return;
    if (replayView) return;
    if (aiTurn()) { flash(busyMsg()); return; }
    if (preview) { el('moveInput').value = ''; preview = null; }
    if (pending || over()) return;
    var canMove = F.legalMoves(state).some(function (m) { return m.from === i; });
    if (!canMove) { onPiece(i); return; }
    e.preventDefault();
    var wasSelected = selected === i;
    selected = i;
    render();
    var svg = el('board');
    var circle = svg.querySelector('circle.piece[data-i="' + i + '"]');
    if (!circle) return;
    svg.appendChild(circle); // passe au premier plan
    circle.classList.add('dragging');
    drag = { i: i, circle: circle, start: svgPoint(e), moved: false, wasSelected: wasSelected };
    try { svg.setPointerCapture(e.pointerId); } catch (err) { }
  }
  function moveDrag(e) {
    if (!drag) return;
    var p = svgPoint(e);
    if (!drag.moved && Math.hypot(p.x - drag.start.x, p.y - drag.start.y) > 6) drag.moved = true;
    if (drag.moved) { drag.circle.setAttribute('cx', p.x); drag.circle.setAttribute('cy', p.y); }
  }
  function endDrag(e) {
    if (!drag) return;
    var d = drag; drag = null;
    if (!d.moved) {
      // Simple clic : sélectionne ou désélectionne, puis on clique la destination.
      if (d.wasSelected && !state.chain) selected = -1;
      render();
      return;
    }
    var to = nearestPoint(svgPoint(e));
    var m = F.legalMoves(state).filter(function (x) { return x.from === d.i && x.to === to; })[0];
    if (m) onTarget(m);
    else {
      if (to >= 0 && to !== d.i) flash(F.name(d.i) + '-' + F.name(to) + " n'est pas un coup légal.");
      if (!state.chain) selected = -1;
      render();
    }
  }

  /* ---------- Interactions ---------- */
  function onPiece(i) {
    if (aiTurn() || replayView) return;
    if (preview) { el('moveInput').value = ''; preview = null; }
    if (pending || over()) return;
    if (state.chain) return;
    var can = F.legalMoves(state).some(function (m) { return m.from === i; });
    if (!can) {
      if (state.board[i] === state.turn) flash(F.legalMoves(state).some(F.isCapture) ? 'Capture obligatoire : choisis un pion qui peut prendre.' : 'Ce pion ne peut pas bouger.');
      return;
    }
    selected = (selected === i) ? -1 : i;
    render();
  }

  function onTarget(m) {
    if (aiTurn() || replayView) return;
    var ambiguous = m.approach.length && m.withdrawal.length;
    if (ambiguous) { pending = m; render(); return; }
    doPlay(m, null);
  }

  function doPlay(m, kind) {
    push();
    var r = F.play(state, m, kind);
    state = r.state;
    lastCaptured = r.captured;
    pending = null;
    selected = state.chain ? state.chain.piece : -1;
    after();
  }

  function choose(kind) {
    if (!pending) return;
    doPlay(pending, kind);
    if (queued && queued.length && state.chain) {
      var rest = queued; queued = null;
      el('moveInput').value = F.name(state.chain.piece) + '-' + rest.join('-');
      playTyped();
    } else queued = null;
  }

  function stopChain() {
    if (!state.chain) return;
    push();
    state = F.endTurn(state);
    selected = -1; lastCaptured = [];
    after();
  }

  function undo() {
    if (!history.length) return;
    aiToken++; aiBusy = false;
    var ai = state.ai; // le choix d'adversaire actuel est conservé
    state = history.pop(); state.ai = ai;
    while (ai && state.turn === ai.color && !state.chain && history.length) { state = history.pop(); state.ai = ai; }
    pending = null; selected = state.chain ? state.chain.piece : -1; lastCaptured = [];
    after();
  }

  function after() { checkRepetition(); recordIfOver(); if (window.Online) Online.changed(); save(); render(); checkEnd(); maybeAI(); }

  /* ---------- Fin de partie et relecture ---------- */
  function resultText() {
    if (state.draw) return 'Partie nulle : la même position est revenue trois fois.';
    if (state.vela && state.winner !== state.vela.winner) return 'Vela réussi : le perdant est quitte (afa-bela).';
    if (state.ai) return state.winner === state.ai.color ? "L'IA a gagné." : 'Bravo, tu as gagné !';
    if (online()) return state.winner === Online.myColor() ? 'Bravo, tu as gagné !' : 'Ton adversaire a gagné.';
    return (state.winner === 'w' ? 'Les Blancs' : 'Les Noirs') + ' ont gagné.';
  }
  function checkEnd() {
    if (!over() || state.endShown || replayView || !window.Session) return;
    state.endShown = true; save();
    var extra = [];
    var canVela = VELA_OK && !!state.winner && (!state.vela || state.winner === state.vela.winner);
    if (canVela) extra.push({ label: el('btnVela').textContent, action: function () { el('btnVela').click(); } });
    Session.endDialog({
      key: online() ? null : SAVE_KEY, home: 'index.html', title: 'Partie terminée', text: resultText(), save: save,
      newLabel: online() ? 'Revanche' : null,
      onNew: function () { if (online()) Online.rematch(); else (state.ai ? el('btnNewAI') : el('btnNew')).click(); },
      onReplay: openReplay, extra: extra
    });
  }
  function openReplay() {
    if (!window.Replay) return;
    var list = history.filter(function (h) { return h && h.gameId === state.gameId; }).concat([state]);
    var capt = function (a, b) {
      var out = []; if (!a) return out;
      a.board.forEach(function (p, i) { if (p && p !== a.turn && !b.board[i]) out.push(i); });
      return out;
    };
    var label = function (k) {
      var L = list[k];
      if (k === 0) return 'position de départ';
      if (L.current) return (L.turn === 'w' ? 'Blancs ' : 'Noirs ') + L.current.join('-') + ' …';
      var last = L.log[L.log.length - 1];
      return last ? (last.player === 'w' ? 'Blancs ' : 'Noirs ') + last.text : '';
    };
    Replay.open({
      anchor: el('board'), count: list.length, start: 0, label: label,
      show: function (k) { replayView = list[k]; replayCaptured = capt(list[k - 1], list[k]); selected = -1; preview = null; render(); },
      close: function () { replayView = null; replayCaptured = []; render(); }
    });
  }

  /* Bilan contre l'IA : chaque partie terminée est comptée une fois. */
  function recordIfOver() {
    if (!state.ai || !over() || state.recorded || !window.Bilan) return;
    var res = state.draw ? 'draw' : (state.winner === state.ai.color ? 'loss' : 'win');
    Bilan.record(GAME_ID, state.ai.level, res);
    state.recorded = true;
    Bilan.render(el('stats'), GAME_ID);
  }

  /* Indice : montre le tour que l'IA avancée jouerait à la place du joueur. */
  var hintTimer;
  function showHint() {
    if (over() || aiTurn() || pending) return;
    flash('Recherche du meilleur coup…');
    setTimeout(function () {
      var next = AI.choose(state, 'avance', F);
      if (!next) return;
      var me = state.turn, opp = me === 'w' ? 'b' : 'w', cap = [];
      state.board.forEach(function (p, i) { if (p === opp && next.board[i] !== opp) cap.push(i); });
      var txt = next.log.length > state.log.length ? next.log[next.log.length - 1].text : '';
      el('moveInput').value = '';
      preview = { hint: true, ok: true, path: next.lastPath || [], captured: cap, partial: state, text: txt };
      selected = -1;
      render();
      flash('Indice : ' + txt);
      clearTimeout(hintTimer);
      hintTimer = setTimeout(function () { if (preview && preview.hint) { preview = null; render(); } }, 6000);
    }, 30);
  }

  /* ---------- Tour de l'IA ---------- */
  var aiBusy = false, aiToken = 0;
  function maybeAI() {
    if (!state.ai || !aiTurn() || aiBusy || state.chain || pending) return;
    aiBusy = true;
    var token = ++aiToken;
    render();
    setTimeout(function () {
      if (token !== aiToken) return;
      var before = state;
      var next = AI.choose(before, before.ai.level, F);
      aiBusy = false;
      if (!next || token !== aiToken) { render(); return; }
      history.push(F.cloneState(before));
      var me = before.turn, opp = me === 'w' ? 'b' : 'w';
      lastCaptured = [];
      before.board.forEach(function (p, i) { if (p === opp && next.board[i] !== opp) lastCaptured.push(i); });
      next.ai = before.ai;
      state = next; selected = -1; pending = null;
      checkRepetition(); recordIfOver(); save(); render(); checkEnd(); maybeAI();
    }, 450);
  }

  function resetTo(s, msg) {
    if (state) push();
    state = s; pending = null; selected = -1; lastCaptured = [];
    after(); if (msg) flash(msg);
  }

  var flashTimer;
  function flash(msg) {
    var f = el('flash'); f.textContent = msg; f.hidden = false;
    clearTimeout(flashTimer); flashTimer = setTimeout(function () { f.hidden = true; }, 3500);
  }

  function copy(text, okMsg) {
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); flash(okMsg); } catch (e) { flash('Copie impossible, sélectionne le texte à la main.'); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { flash(okMsg); }, fallback);
    else fallback();
  }

  /* ---------- Affichage ---------- */
  function render() {
    drawBoard();
    if (window.Avatar) Avatar.strip(el('players'), Avatar.duel(state.ai), (replayView || state).turn);
    var w = F.count(state.board, 'w'), b = F.count(state.board, 'b');
    el('scoreW').textContent = w; el('scoreB').textContent = b;
    el('label').textContent = state.ai
      ? ((window.Account && Account.pseudo && Account.pseudo()) || 'Toi') + ' (' + (state.ai.color === 'b' ? 'Blancs' : 'Noirs') + ") contre l'IA " + LEVEL_NAMES[state.ai.level]
      : (online() ? 'Partie à distance' : state.label || 'Deux joueurs');
    if (state.vela) el('label').textContent += ' · vela';
    el('opponent').value = state.ai ? state.ai.level : '';
    el('aiColor').value = state.ai ? state.ai.color : 'b';
    el('aiColor').disabled = !state.ai;
    var status;
    var velaDone = state.winner && state.vela;
    if (replayView) status = 'Relecture : ' + (replayView.turn === 'w' ? 'aux Blancs' : 'aux Noirs') + ' de jouer · Blancs ' + F.count(replayView.board, 'w') + ', Noirs ' + F.count(replayView.board, 'b') + '.';
    else if (state.draw) status = 'Partie nulle : la même position est revenue trois fois.';
    else
    if (velaDone && state.winner !== state.vela.winner) status = 'Vela réussi : ' + (state.ai && state.winner === state.ai.color ? "l'IA est quitte" : (state.ai ? 'tu es quitte' : (state.winner === 'w' ? 'les Blancs sont quittes' : 'les Noirs sont quittes'))) + ' (afa-bela). Place à une partie normale.';
    else if (velaDone) status = 'Le vela est perdu : ' + (state.winner === 'w' ? 'les Blancs' : 'les Noirs') + ' gardent leur avance. Le perdant peut redemander le vela.';
    else if (state.winner) status = state.ai ? (state.winner === state.ai.color ? "L'IA a gagné. Annuler ou Nouvelle partie pour ta revanche." : 'Bravo, tu as gagné !') : (state.winner === 'w' ? 'Les Blancs' : 'Les Noirs') + ' ont gagné.';
    else if (preview) status = previewStatus();
    else if (pending) status = 'Approche ou retrait ? Choisis le groupe à capturer.';
    else if (state.chain) status = 'Chaîne en cours : continue avec ' + F.name(state.chain.piece) + ' ou arrête-toi.';
    else if (aiTurn()) status = state.ai ? "L'IA réfléchit…" : Online.waitText();
    else if (F.velaActive(state)) status = (state.turn === 'w' ? 'Blancs' : 'Noirs') + (state.turn === state.vela.winner
      ? ' : déplace un pion sans capturer, en laissant une prise.'
      : ' : prends exactement un pion.');
    else status = (online() ? 'À toi de jouer (' + (state.turn === 'w' ? 'Blancs' : 'Noirs') + ')' : 'Au tour des ' + (state.turn === 'w' ? 'Blancs' : 'Noirs')) + (F.legalMoves(state).some(F.isCapture) ? ' (capture obligatoire)' : '') + '.';
    el('status').textContent = status;
    el('status').className = preview && preview.ok === false && !preview.incomplete ? 'bad' : '';
    el('turnDot').className = 'dot ' + (state.turn === 'w' ? 'white' : 'black');

    el('choice').hidden = !pending;
    if (pending) {
      el('btnA').textContent = 'Approche (' + pending.approach.length + ')';
      el('btnR').textContent = 'Retrait (' + pending.withdrawal.length + ')';
    }
    el('btnStop').hidden = !state.chain || !!pending;
    // Vela : proposé après une partie normale, ou après un vela que le perdant n'a pas réussi.
    var canVela = VELA_OK && !!state.winner && (!state.vela || state.winner === state.vela.winner);
    el('btnVela').hidden = !canVela;
    if (canVela) {
      var loser = state.winner === 'w' ? 'b' : 'w';
      el('btnVela').textContent = state.ai
        ? (loser === state.ai.color ? "L'IA demande le vela" : 'Demander le vela')
        : 'Vela pour les ' + (loser === 'w' ? 'Blancs' : 'Noirs');
    }
    var vi = el('velaInfo');
    if (state.vela) {
      var taken = F.INITIAL - F.count(state.board, state.vela.winner);
      vi.hidden = false;
      vi.textContent = state.vela.phase === 1
        ? 'Vela, 1re phase : ' + Math.min(taken, 17) + ' / 17 pions pris au gagnant.'
        : 'Vela, 2e phase : règles normales.';
    } else vi.hidden = true;
    el('btnUndo').disabled = history.length === 0;
    el('btnHint').disabled = over() || aiTurn() || !!pending;
    el('btnReview').hidden = !state.log.length;

    var log = el('log'); log.innerHTML = '';
    var items = state.log.slice();
    if (state.current) items.push({ player: state.turn, text: state.current.join('-') + ' …' });
    items.forEach(function (it, k) {
      var li = document.createElement('li');
      li.innerHTML = '<span class="dot ' + (it.player === 'w' ? 'white' : 'black') + '"></span>' + it.text;
      log.appendChild(li);
    });
    log.scrollTop = log.scrollHeight;
    el('exportBox').value = F.exportText(state);
  }

  /* ---------- Coup saisi au clavier ---------- */
  var queued = null;

  /* Aperçu en direct : le plateau suit le chemin tapé, étape par étape. */
  function updatePreview() {
    var txt = el('moveInput').value;
    if (!/[a-i][1-5]/i.test(txt) || pending || over()) { preview = null; render(); return; }
    preview = F.playNotation(state, txt);
    render();
  }
  function previewStatus() {
    var p = preview;
    if (p.hint) return 'Indice : ' + p.text + (p.captured.length ? ' (' + p.captured.length + ' pion' + (p.captured.length > 1 ? 's' : '') + ' pris)' : '') + '.';
    if (p.incomplete) return 'Aperçu : ' + F.name(p.path[0]) + ' sélectionné, indique la destination.';
    if (p.ok === false) return p.error;
    if (p.pendingChoice) return 'Ce pas peut capturer par approche ou par retrait : ajoute a ou r (ex. ' + F.name(p.pendingChoice.from) + '-' + F.name(p.pendingChoice.to) + 'r).';
    var n = (p.captured || []).length;
    return 'Aperçu : ' + (n ? n + ' pion' + (n > 1 ? 's' : '') + ' capturé' + (n > 1 ? 's' : '') : 'aucune capture') +
      (p.canContinue ? ', la chaîne peut continuer' : '') + '. Entrée pour jouer, Échap pour effacer.';
  }
  function playTyped() {
    if (replayView) return;
    var txt = el('moveInput').value;
    if (!txt.trim()) return;
    if (aiTurn()) { flash(busyMsg()); return; }
    var before = F.cloneState(state);
    var r = F.playNotation(state, txt);
    if (!r.ok) { flash(r.error); return; }
    history.push(before);
    state = r.state; lastCaptured = r.captured || [];
    preview = null;
    if (r.pendingChoice) { pending = r.pendingChoice; queued = r.rest; }
    el('moveInput').value = '';
    selected = -1;
    after();
  }

  /* ---------- Démarrage ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    state = load();
    el('board').addEventListener('pointermove', moveDrag);
    el('board').addEventListener('pointerup', endDrag);
    el('board').addEventListener('pointercancel', function () { if (drag) { drag = null; render(); } });
    el('btnA').addEventListener('click', function () { choose('A'); });
    el('btnR').addEventListener('click', function () { choose('R'); });
    el('btnStop').addEventListener('click', stopChain);
    el('btnVela').addEventListener('click', function () {
      if (!state.winner) return;
      aiToken++; aiBusy = false;
      var v = F.newVela(state.winner);
      v.ai = state.ai; v.gameId = Date.now();
      var loser = v.turn === 'w' ? 'Blancs' : 'Noirs';
      resetTo(v, 'Vela : les ' + loser + ' commencent et prennent un pion par tour.');
    });
    el('btnUndo').addEventListener('click', undo);
    el('btnHint').addEventListener('click', showHint);
    el('btnReview').addEventListener('click', openReplay);
    el('btnNew').addEventListener('click', function () {
      aiToken++; aiBusy = false;
      resetTo(freshGame(null), 'Nouvelle partie à deux joueurs. Annuler ramène la partie précédente.');
    });
    el('btnNewAI').addEventListener('click', function () {
      aiToken++; aiBusy = false;
      var lvl = el('opponent').value || 'intermediaire', color = el('aiColor').value || 'b';
      resetTo(freshGame({ color: color, level: lvl }),
        "Nouvelle partie contre l'IA " + LEVEL_NAMES[lvl] + '. Tu joues les ' + (color === 'b' ? 'Blancs' : 'Noirs') + '.');
    });
    function setOpponent() {
      var lvl = el('opponent').value;
      aiToken++; aiBusy = false;
      state = F.cloneState(state);
      state.ai = lvl ? { color: el('aiColor').value, level: lvl } : null;
      flash(lvl ? "L'IA " + LEVEL_NAMES[lvl] + ' joue les ' + (state.ai.color === 'b' ? 'Noirs' : 'Blancs') + '.' : 'Mode deux joueurs.');
      after();
    }
    el('opponent').addEventListener('change', setOpponent);
    el('aiColor').addEventListener('change', setOpponent);
    el('btnCopy').addEventListener('click', function () { copy(F.exportText(state), 'Position copiée. Colle-la dans la conversation.'); });
    el('btnPlay').addEventListener('click', playTyped);
    el('moveInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') playTyped();
      if (e.key === 'Escape') { el('moveInput').value = ''; updatePreview(); }
    });
    el('moveInput').addEventListener('input', updatePreview);
    el('btnImport').addEventListener('click', function () {
      var s = F.importText(el('exportBox').value);
      if (!s) { flash('Position illisible. Format : Trait : Blancs | Blancs : a1 b2 | Noirs : c4 d5'); return; }
      s.gameId = Date.now(); s.ai = state.ai;
      resetTo(s, 'Position chargée.');
    });
    window.addEventListener('hashchange', function () { var s = readHash(); if (s) resetTo(s, 'Position chargée depuis le lien.'); });
    if (location.hash) history_clearHash();
    if (window.Bilan) Bilan.render(el('stats'), GAME_ID);
    window.addEventListener('jeux-account', function () { if (state) render(); });
    render();
    function inProgress() { return !online() && !!state && !over() && (state.log.length > 0 || !!state.current); }
    if (window.Online) Online.init({
      game: GAME_ID, title: 'fanorona', home: 'index.html', flash: flash, render: render,
      turn: function () { return state.turn; }, over: over,
      snapshot: function () { var s = JSON.parse(JSON.stringify(state)); delete s.endShown; delete s.recorded; s.ai = null; return s; },
      fresh: function () { return freshGame(null); },
      restore: function (snap) {
        var before = state, s = JSON.parse(JSON.stringify(snap));
        s.ai = null;
        if (before && before.gameId === s.gameId) {
          history.push(F.cloneState(before));
          var opp = before.turn === 'w' ? 'b' : 'w';
          lastCaptured = []; before.board.forEach(function (p, i) { if (p === opp && s.board[i] !== opp) lastCaptured.push(i); });
        } else lastCaptured = [];
        state = s; selected = state.chain && !Online.waiting() ? state.chain.piece : -1; pending = null; preview = null;
        render(); checkEnd();
      }
    });
    function startNew() { (state.ai ? el('btnNewAI') : el('btnNew')).click(); }
    if (window.Session) {
      if (!online()) Session.offerResume({ key: SAVE_KEY, inProgress: inProgress(), onNew: startNew });
      Session.bindQuit({ key: SAVE_KEY, button: el('btnQuit'), home: 'index.html', save: save, inProgress: inProgress, beforeDiscard: function () { aiToken++; aiBusy = true; } });
    }
    maybeAI();
  });

  function history_clearHash() {
    try { window.history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
    save();
  }
})();
