(function () {
  'use strict';
  var F = window.Fanorona;
  var SAVE_KEY = 'fanorona-partie-v1';
  var M = 50, S = 60; // marge et espacement du plateau SVG
  var NS = 'http://www.w3.org/2000/svg';

  /* Partie en cours avec Claude, enregistrée le 29/11/2026 (aux Blancs de jouer). */
  function claudeGame() {
    var s = F.newState(F.boardFromLists(['b2', 'e1', 'g3', 'h4'], ['a5', 'c4', 'c5', 'd5', 'e4', 'i5']), 'w',
      'Watanabe (Blancs) contre Claude (Noirs)');
    s.log = [{ player: 'b', text: 'a4-a5' }];
    return s;
  }

  var state, history = [], selected = -1, pending = null, lastCaptured = [], preview = null;
  var el = function (id) { return document.getElementById(id); };

  function X(i) { return M + F.col(i) * S; }
  function Y(i) { return M + (F.ROWS - 1 - F.row(i)) * S; }

  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({ state: state, history: history.slice(-200) })); } catch (e) { }
  }
  function load() {
    var fromHash = readHash();
    if (fromHash) return fromHash;
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (raw) { var d = JSON.parse(raw); history = d.history || []; return d.state; }
    } catch (e) { }
    return claudeGame();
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
    var view = preview ? (preview.state || preview.partial || state) : state;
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
    for (c = 0; c < F.COLS; c++) svgEl('text', { x: M + c * S, y: H - 14, 'text-anchor': 'middle' }, labels).textContent = 'abcdefghi'[c];
    for (r = 0; r < F.ROWS; r++) svgEl('text', { x: 22, y: M + (F.ROWS - 1 - r) * S + 5, 'text-anchor': 'middle' }, labels).textContent = r + 1;

    var legal = (state.winner || preview) ? [] : F.legalMoves(state);
    var movable = {};
    legal.forEach(function (m) { movable[m.from] = true; });
    if (state.chain && !preview) selected = state.chain.piece;

    var fx = svgEl('g', {}, svg);
    // Tracé : aperçu de la saisie, chaîne en cours, ou dernier coup
    var path = null, pathCls = 'path';
    if (preview && preview.path && preview.path.length) { path = preview.path; pathCls = 'path preview' + (preview.ok === false && !preview.incomplete ? ' bad' : ''); }
    else if (state.curPath) path = state.curPath;
    else if (state.lastPath) { path = state.lastPath; pathCls = 'path last'; }
    if (path) {
      if (path.length > 1) svgEl('polyline', { points: path.map(function (i) { return X(i) + ',' + Y(i); }).join(' '), class: pathCls }, fx);
      path.forEach(function (i, k) {
        svgEl('circle', { cx: X(i), cy: Y(i), r: k === 0 ? 7 : 5, class: 'step ' + pathCls }, fx);
      });
    }
    // Pions capturés (aperçu ou dernier coup)
    (preview ? (preview.captured || []) : lastCaptured).forEach(function (i) {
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
    if (preview) { el('moveInput').value = ''; preview = null; }
    if (pending || state.winner) return;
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
    if (preview) { el('moveInput').value = ''; preview = null; }
    if (pending || state.winner) return;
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
    state = history.pop();
    pending = null; selected = state.chain ? state.chain.piece : -1; lastCaptured = [];
    after();
  }

  function after() { save(); render(); }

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
    var w = F.count(state.board, 'w'), b = F.count(state.board, 'b');
    el('scoreW').textContent = w; el('scoreB').textContent = b;
    el('label').textContent = state.label || 'Partie libre';
    var status;
    if (state.winner) status = (state.winner === 'w' ? 'Les Blancs' : 'Les Noirs') + ' ont gagné.';
    else if (preview) status = previewStatus();
    else if (pending) status = 'Approche ou retrait ? Choisis le groupe à capturer.';
    else if (state.chain) status = 'Chaîne en cours : continue avec ' + F.name(state.chain.piece) + ' ou arrête-toi.';
    else status = 'Au tour des ' + (state.turn === 'w' ? 'Blancs' : 'Noirs') + (F.legalMoves(state).some(F.isCapture) ? ' (capture obligatoire)' : '') + '.';
    el('status').textContent = status;
    el('status').className = preview && preview.ok === false && !preview.incomplete ? 'bad' : '';
    el('turnDot').className = 'dot ' + (state.turn === 'w' ? 'white' : 'black');

    el('choice').hidden = !pending;
    if (pending) {
      el('btnA').textContent = 'Approche (' + pending.approach.length + ')';
      el('btnR').textContent = 'Retrait (' + pending.withdrawal.length + ')';
    }
    el('btnStop').hidden = !state.chain || !!pending;
    el('btnUndo').disabled = history.length === 0;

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

  /* ---------- Coup saisi au clavier (par ex. celui de Claude) ---------- */
  var queued = null;

  /* Aperçu en direct : le plateau suit le chemin tapé, étape par étape. */
  function updatePreview() {
    var txt = el('moveInput').value;
    if (!/[a-i][1-5]/i.test(txt) || pending || state.winner) { preview = null; render(); return; }
    preview = F.playNotation(state, txt);
    render();
  }
  function previewStatus() {
    var p = preview;
    if (p.incomplete) return 'Aperçu : ' + F.name(p.path[0]) + ' sélectionné, indique la destination.';
    if (p.ok === false) return p.error;
    if (p.pendingChoice) return 'Ce pas peut capturer par approche ou par retrait : ajoute a ou r (ex. ' + F.name(p.pendingChoice.from) + '-' + F.name(p.pendingChoice.to) + 'r).';
    var n = (p.captured || []).length;
    return 'Aperçu : ' + (n ? n + ' pion' + (n > 1 ? 's' : '') + ' capturé' + (n > 1 ? 's' : '') : 'aucune capture') +
      (p.canContinue ? ', la chaîne peut continuer' : '') + '. Entrée pour jouer, Échap pour effacer.';
  }
  function playTyped() {
    var txt = el('moveInput').value;
    if (!txt.trim()) return;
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
    el('btnUndo').addEventListener('click', undo);
    el('btnNew').addEventListener('click', function () {
      resetTo(F.newState(F.initialBoard(), 'w', 'Nouvelle partie'), 'Nouvelle partie. Annuler ramène la partie précédente.');
    });
    el('btnClaude').addEventListener('click', function () { resetTo(claudeGame(), 'Position de la partie avec Claude rechargée.'); });
    el('btnCopy').addEventListener('click', function () { copy(F.exportText(state), 'Position copiée. Colle-la dans la conversation.'); });
    el('btnLink').addEventListener('click', function () {
      copy(location.href.split('#')[0] + '#' + encodeURIComponent(F.exportText(state)), 'Lien de la position copié.');
    });
    el('btnPlay').addEventListener('click', playTyped);
    el('moveInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') playTyped();
      if (e.key === 'Escape') { el('moveInput').value = ''; updatePreview(); }
    });
    el('moveInput').addEventListener('input', updatePreview);
    el('btnImport').addEventListener('click', function () {
      var s = F.importText(el('exportBox').value);
      if (!s) { flash('Position illisible. Format : Trait : Blancs | Blancs : a1 b2 | Noirs : c4 d5'); return; }
      resetTo(s, 'Position chargée.');
    });
    window.addEventListener('hashchange', function () { var s = readHash(); if (s) resetTo(s, 'Position chargée depuis le lien.'); });
    if (location.hash) history_clearHash();
    render();
  });

  function history_clearHash() {
    try { window.history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
    save();
  }
})();
