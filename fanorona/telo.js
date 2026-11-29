/* Fanoron-telo (3 x 3) : moteur, IA et interface.
   Chaque joueur pose ses 3 pions à tour de rôle, puis les déplace d'un point
   le long des lignes. Le premier qui aligne ses trois pions gagne. */
(function (root) {
  'use strict';
  var N = 3, LETTERS = 'abc';
  var LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

  function col(i) { return i % N; }
  function row(i) { return Math.floor(i / N); }
  function name(i) { return LETTERS[col(i)] + (row(i) + 1); }
  function parseSquare(s) {
    var c = LETTERS.indexOf((s || '')[0]), r = parseInt((s || '').slice(1), 10) - 1;
    return c < 0 || !(r >= 0 && r < N) ? -1 : r * N + c;
  }
  function other(p) { return p === 'w' ? 'b' : 'w'; }
  /* Voisins le long des lignes : orthogonaux partout, diagonales aux points forts (coins et centre). */
  function neighbours(i) {
    var c = col(i), r = row(i), out = [];
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    if ((c + r) % 2 === 0) dirs = dirs.concat([[1, 1], [1, -1], [-1, 1], [-1, -1]]);
    dirs.forEach(function (d) {
      var nc = c + d[0], nr = r + d[1];
      if (nc >= 0 && nc < N && nr >= 0 && nr < N) out.push(nr * N + nc);
    });
    return out;
  }
  var NB = []; for (var k = 0; k < N * N; k++) NB.push(neighbours(k));

  function newState() {
    return { board: new Array(N * N).fill(''), turn: 'w', placed: { w: 0, b: 0 }, winner: null, draw: false, log: [], last: null, seen: {}, ai: null };
  }
  function clone(s) {
    var seen = {}; for (var key in s.seen) seen[key] = s.seen[key];
    return {
      board: s.board.slice(), turn: s.turn, placed: { w: s.placed.w, b: s.placed.b }, winner: s.winner, draw: s.draw,
      log: s.log.slice(), last: s.last ? { from: s.last.from, to: s.last.to } : null, seen: seen,
      ai: s.ai ? { color: s.ai.color, level: s.ai.level } : null, gameId: s.gameId
    };
  }
  function placing(s) { return s.placed[s.turn] < 3; }
  function moves(s) {
    if (s.winner || s.draw) return [];
    var out = [], i;
    if (placing(s)) { for (i = 0; i < N * N; i++) if (!s.board[i]) out.push({ from: -1, to: i }); return out; }
    for (i = 0; i < N * N; i++) if (s.board[i] === s.turn) NB[i].forEach(function (j) { if (!s.board[j]) out.push({ from: i, to: j }); });
    return out;
  }
  function aligned(board, p) {
    return LINES.some(function (l) { return board[l[0]] === p && board[l[1]] === p && board[l[2]] === p; });
  }
  function key(s) { return s.board.map(function (x) { return x || '.'; }).join('') + s.turn; }
  function apply(s, m) {
    var t = clone(s), me = s.turn;
    if (m.from < 0) { t.board[m.to] = me; t.placed[me]++; }
    else { t.board[m.to] = me; t.board[m.from] = ''; }
    t.log.push({ player: me, text: m.from < 0 ? name(m.to) : name(m.from) + '-' + name(m.to) });
    t.last = { from: m.from, to: m.to };
    t.turn = other(me);
    if (aligned(t.board, me)) { t.winner = me; return t; }
    if (!placing(t) && t.placed[me] === 3) {
      var k2 = key(t); t.seen[k2] = (t.seen[k2] || 0) + 1;
      if (t.seen[k2] >= 3) { t.draw = true; return t; }
    }
    if (!moves(t).length) t.winner = me; // l'adversaire est bloqué
    return t;
  }
  function playNotation(s, text) {
    var sq = String(text).toLowerCase().match(/[a-c][1-3]/g);
    if (!sq) return { ok: false, error: 'Coup illisible. Exemples : b2 (pose) ou a1-b2 (déplacement).' };
    var m;
    if (placing(s)) {
      if (sq.length !== 1) return { ok: false, error: 'Phase de pose : indique seulement le point, par exemple b2.' };
      m = { from: -1, to: parseSquare(sq[0]) };
    } else {
      if (sq.length !== 2) return { ok: false, error: 'Déplacement : indique départ et arrivée, par exemple a1-b2.' };
      m = { from: parseSquare(sq[0]), to: parseSquare(sq[1]) };
    }
    var ok = moves(s).some(function (x) { return x.from === m.from && x.to === m.to; });
    if (!ok) return { ok: false, error: (m.from < 0 ? name(m.to) : name(m.from) + '-' + name(m.to)) + " n'est pas un coup légal ici." };
    return { ok: true, move: m, state: apply(s, m) };
  }

  /* ---------- IA : négamax avec table de transposition ---------- */
  /* Négamax alpha-bêta ; la table de transposition garde le type de borne. */
  function solve(s, depth, ply, alpha, beta, tt) {
    if (s.winner) return s.winner === s.turn ? 1000 - ply : -(1000 - ply);
    if (s.draw || depth === 0) return 0;
    var k = key(s) + s.placed.w + s.placed.b + ':' + depth, e = tt[k], a0 = alpha;
    if (e) {
      if (e.f === 0) return e.v;
      if (e.f === 1 && e.v > alpha) alpha = e.v;
      if (e.f === 2 && e.v < beta) beta = e.v;
      if (alpha >= beta) return e.v;
    }
    var best = -Infinity, ms = moves(s);
    if (!ms.length) return -(1000 - ply);
    for (var i = 0; i < ms.length; i++) {
      var t = apply(s, ms[i]); t.seen = {};
      var v = -solve(t, depth - 1, ply + 1, -beta, -alpha, tt);
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    tt[k] = { v: best, f: best <= a0 ? 2 : best >= beta ? 1 : 0 };
    return best;
  }
  function choose(s, level) {
    var ms = moves(s);
    if (!ms.length) return null;
    var shuffled = ms.slice().sort(function () { return Math.random() - 0.5; });
    if (level === 'facile' && Math.random() < 0.6) return shuffled[0];
    var depth = level === 'facile' ? 1 : level === 'intermediaire' ? 3 : 14;
    var tt = {}, bestV = -Infinity, best = [];
    shuffled.forEach(function (m) {
      var t = apply(s, m); t.seen = {};
      var v = -solve(t, depth - 1, 1, -Infinity, Infinity, tt);
      if (v > bestV) { bestV = v; best = [m]; } else if (v === bestV) best.push(m);
    });
    return best[Math.floor(Math.random() * best.length)];
  }

  var Telo = { N: N, name: name, parseSquare: parseSquare, newState: newState, clone: clone, moves: moves, apply: apply, placing: placing, playNotation: playNotation, choose: choose, aligned: aligned };
  if (typeof module !== 'undefined' && module.exports) { module.exports = Telo; return; }
  root.Telo = Telo;

  /* ---------- Interface ---------- */
  var SAVE_KEY = 'fanorona-telo-v1', M = 70, S = 110, NS = 'http://www.w3.org/2000/svg';
  var LEVEL_NAMES = { facile: 'facile', intermediaire: 'intermédiaire', avance: 'avancée' };
  var state, history = [], selected = -1, drag = null, aiBusy = false, aiToken = 0, hint = null, hintTimer, replayView = null;
  var el = function (id) { return document.getElementById(id); };
  function X(i) { return M + col(i) * S; }
  function Y(i) { return M + (N - 1 - row(i)) * S; }
  function save() {
    if (online()) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({ state: state, history: history.slice(-100) })); } catch (e) { }
    if (root.Session) Session.stamp(SAVE_KEY, (state.ai ? "contre l'IA " + LEVEL_NAMES[state.ai.level] : 'à deux') + ', ' + state.log.length + ' coups joués');
  }
  function load() {
    if (root.Online && Online.param()) { history = []; var f = newState(); f.ai = null; f.gameId = Date.now(); return f; }
    try { var raw = localStorage.getItem(SAVE_KEY); if (raw) { var d = JSON.parse(raw); history = d.history || []; return d.state; } } catch (e) { }
    var s = newState(); s.ai = { color: 'b', level: 'intermediaire' }; s.gameId = Date.now(); return s;
  }
  function aiTurn() { return !!((state.ai && state.turn === state.ai.color && !state.winner && !state.draw) || online() && Online.waiting()); }
  function online() { return !!(root.Online && Online.active()); }
  function busyMsg() { return online() ? Online.waitText() : "C'est au tour de l'IA."; }
  function svgEl(tag, a, p) { var n = document.createElementNS(NS, tag); for (var k in a) n.setAttribute(k, a[k]); if (p) p.appendChild(n); return n; }
  var flashTimer;
  function flash(msg) { var f = el('flash'); f.textContent = msg; f.hidden = false; clearTimeout(flashTimer); flashTimer = setTimeout(function () { f.hidden = true; }, 3500); }

  function draw() {
    var V = replayView || state;
    var svg = el('board'); svg.innerHTML = '';
    var W = M * 2 + (N - 1) * S;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + W);
    svgEl('rect', { x: 8, y: 8, width: W - 16, height: W - 16, rx: 14, class: 'plank' }, svg);
    var g = svgEl('g', { class: 'lines' }, svg);
    for (var i = 0; i < N * N; i++) NB[i].forEach(function (j) { if (j > i) svgEl('line', { x1: X(i), y1: Y(i), x2: X(j), y2: Y(j) }, g); });
    var lab = svgEl('g', { class: 'labels' }, svg);
    for (var c = 0; c < N; c++) svgEl('text', { x: M + c * S, y: W - 14, 'text-anchor': 'middle' }, lab).textContent = LETTERS[c];
    for (var r = 0; r < N; r++) svgEl('text', { x: 28, y: M + (N - 1 - r) * S + 5, 'text-anchor': 'middle' }, lab).textContent = r + 1;
    if (V.last) {
      var pts = V.last.from >= 0 ? [V.last.from, V.last.to] : [V.last.to];
      if (pts.length > 1) svgEl('polyline', { points: pts.map(function (p) { return X(p) + ',' + Y(p); }).join(' '), class: 'path last' }, svg);
    }
    var win = null;
    if (V.winner) LINES.forEach(function (l) { if (l.every(function (q) { return V.board[q] === V.winner; })) win = l; });
    if (win) svgEl('line', { x1: X(win[0]), y1: Y(win[0]), x2: X(win[2]), y2: Y(win[2]), class: 'winline' }, svg);
    if (hint && !replayView) {
      if (hint.from >= 0) svgEl('polyline', { points: X(hint.from) + ',' + Y(hint.from) + ' ' + X(hint.to) + ',' + Y(hint.to), class: 'path preview' }, svg);
      svgEl('circle', { cx: X(hint.to), cy: Y(hint.to), r: 36, class: 'hintring' }, svg);
    }
    var legal = (aiTurn() || replayView) ? [] : moves(state), movable = {};
    legal.forEach(function (m) { if (m.from >= 0) movable[m.from] = true; });
    V.board.forEach(function (p, i) {
      if (!p) return;
      var cls = 'piece big ' + (p === 'w' ? 'white' : 'black') + (movable[i] ? ' movable' : '') + (i === selected ? ' selected' : '');
      var n = svgEl('circle', { cx: X(i), cy: Y(i), r: 28, class: cls, 'data-i': i }, svg);
      n.addEventListener('pointerdown', function (e) { startDrag(e, i); });
    });
    legal.filter(function (m) { return m.from < 0 ? true : m.from === selected; }).forEach(function (m) {
      var t = svgEl('circle', { cx: X(m.to), cy: Y(m.to), r: 16, class: 'target' }, svg);
      t.addEventListener('click', function () { if (!drag) doMove(m); });
    });
  }

  function render() {
    draw();
    if (root.Avatar) Avatar.strip(el('players'), Avatar.duel(state.ai), (replayView || state).turn);
    var status;
    if (replayView) status = 'Relecture de la partie.';
    else if (state.winner && online()) status = state.winner === Online.myColor() ? 'Bravo, tes trois pions sont alignés !' : 'Ton adversaire a aligné ses trois pions.';
    else if (state.winner) status = state.ai ? (state.winner === state.ai.color ? "L'IA a aligné ses trois pions." : 'Bravo, tes trois pions sont alignés !') : (state.winner === 'w' ? 'Les Blancs' : 'Les Noirs') + ' ont gagné.';
    else if (state.draw) status = 'Partie nulle : la même position est revenue trois fois.';
    else if (aiTurn()) status = state.ai ? "L'IA réfléchit…" : Online.waitText();
    else status = (online() ? 'À toi, ' : '') + (state.turn === 'w' ? 'Blancs' : 'Noirs') + (placing(state) ? ' : pose un pion (' + (3 - state.placed[state.turn]) + ' restant' + (3 - state.placed[state.turn] > 1 ? 's' : '') + ').' : ' : déplace un pion d’un point.');
    el('status').textContent = status;
    el('turnDot').className = 'dot ' + (state.turn === 'w' ? 'white' : 'black');
    el('label').textContent = state.ai ? ((window.Account && Account.pseudo && Account.pseudo()) || 'Toi') + ' (' + (state.ai.color === 'b' ? 'Blancs' : 'Noirs') + ") contre l'IA " + LEVEL_NAMES[state.ai.level] : (online() ? 'Partie à distance' : 'Deux joueurs');
    el('opponent').value = state.ai ? state.ai.level : '';
    el('aiColor').value = state.ai ? state.ai.color : 'b';
    el('aiColor').disabled = !state.ai;
    el('btnUndo').disabled = !history.length;
    el('btnHint').disabled = !!(state.winner || state.draw || aiTurn());
    el('btnReview').hidden = !state.log.length;
    var log = el('log'); log.innerHTML = '';
    state.log.forEach(function (it) {
      var li = document.createElement('li');
      var d = document.createElement('span'); d.className = 'dot ' + (it.player === 'w' ? 'white' : 'black');
      li.appendChild(d); li.appendChild(document.createTextNode(it.text)); log.appendChild(li);
    });
    log.scrollTop = log.scrollHeight;
  }

  function after() { recordIfOver(); if (root.Online) Online.changed(); save(); render(); checkEnd(); maybeAI(); }
  function checkEnd() {
    if (!(state.winner || state.draw) || state.endShown || replayView || !root.Session) return;
    state.endShown = true; save();
    var txt = state.draw ? 'Partie nulle : la même position est revenue trois fois.' :
      online() ? (state.winner === Online.myColor() ? 'Bravo, tes trois pions sont alignés !' : 'Ton adversaire a aligné ses trois pions.') :
      state.ai ? (state.winner === state.ai.color ? "L'IA a aligné ses trois pions." : 'Bravo, tes trois pions sont alignés !') : (state.winner === 'w' ? 'Les Blancs' : 'Les Noirs') + ' ont gagné.';
    Session.endDialog({ key: online() ? null : SAVE_KEY, home: 'index.html', title: 'Partie terminée', text: txt, save: save,
      newLabel: online() ? 'Revanche' : null,
      onNew: function () { if (online()) Online.rematch(); else (state.ai ? el('btnNewAI') : el('btnNew')).click(); }, onReplay: openReplay });
  }
  function openReplay() {
    if (!root.Replay) return;
    var list = history.filter(function (h) { return h && h.gameId === state.gameId; }).concat([state]);
    Replay.open({
      anchor: el('board'), count: list.length, start: 0,
      label: function (k) { var L = list[k].log; return k === 0 || !L.length ? 'plateau vide' : (L[L.length - 1].player === 'w' ? 'Blancs ' : 'Noirs ') + L[L.length - 1].text; },
      show: function (k) { replayView = list[k]; selected = -1; hint = null; render(); },
      close: function () { replayView = null; render(); }
    });
  }
  function recordIfOver() {
    if (!state.ai || !(state.winner || state.draw) || state.recorded || !root.Bilan) return;
    Bilan.record('fanorona-telo', state.ai.level, state.draw ? 'draw' : (state.winner === state.ai.color ? 'loss' : 'win'));
    state.recorded = true;
    Bilan.render(el('stats'), 'fanorona-telo');
  }
  function showHint() {
    if (state.winner || state.draw || aiTurn()) return;
    var m = choose(state, 'avance');
    if (!m) return;
    hint = m; selected = -1; render();
    flash('Indice : ' + (m.from < 0 ? 'pose en ' + name(m.to) : name(m.from) + '-' + name(m.to)));
    clearTimeout(hintTimer); hintTimer = setTimeout(function () { hint = null; render(); }, 6000);
  }
  function doMove(m) {
    if (aiTurn()) return;
    history.push(clone(state));
    state = apply(state, m); selected = -1; hint = null;
    after();
  }
  function maybeAI() {
    if (!state.ai || !aiTurn() || aiBusy) return;
    aiBusy = true; var token = ++aiToken; render();
    setTimeout(function () {
      if (token !== aiToken) return;
      var m = choose(state, state.ai.level);
      aiBusy = false;
      if (!m) { render(); return; }
      history.push(clone(state));
      var ai = state.ai; state = apply(state, m); state.ai = ai;
      recordIfOver(); save(); render(); checkEnd(); maybeAI();
    }, 450);
  }

  function svgPoint(e) { var svg = el('board'), pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); }
  function nearest(p) {
    var c = Math.round((p.x - M) / S), r = N - 1 - Math.round((p.y - M) / S);
    if (c < 0 || c >= N || r < 0 || r >= N) return -1;
    var i = r * N + c; return Math.hypot(p.x - X(i), p.y - Y(i)) <= S * 0.4 ? i : -1;
  }
  function startDrag(e, i) {
    if (replayView) return;
    if (aiTurn()) { flash(busyMsg()); return; }
    if (state.winner || state.draw || state.board[i] !== state.turn) return;
    if (placing(state)) { flash('Pose d’abord tes trois pions.'); return; }
    if (!moves(state).some(function (m) { return m.from === i; })) { flash('Ce pion ne peut pas bouger.'); return; }
    e.preventDefault();
    var was = selected === i; selected = i; render();
    var svg = el('board'), c = svg.querySelector('circle.piece[data-i="' + i + '"]');
    svg.appendChild(c); c.classList.add('dragging');
    drag = { i: i, c: c, start: svgPoint(e), moved: false, was: was };
    try { svg.setPointerCapture(e.pointerId); } catch (err) { }
  }
  function moveDrag(e) {
    if (!drag) return;
    var p = svgPoint(e);
    if (Math.hypot(p.x - drag.start.x, p.y - drag.start.y) > 6) drag.moved = true;
    if (drag.moved) { drag.c.setAttribute('cx', p.x); drag.c.setAttribute('cy', p.y); }
  }
  function endDrag(e) {
    if (!drag) return;
    var d = drag; drag = null;
    if (!d.moved) { if (d.was) selected = -1; render(); return; }
    var to = nearest(svgPoint(e));
    var m = moves(state).filter(function (x) { return x.from === d.i && x.to === to; })[0];
    if (m) doMove(m); else { if (to >= 0 && to !== d.i) flash(name(d.i) + '-' + name(to) + " n'est pas un coup légal."); selected = -1; render(); }
  }

  function playTyped() {
    if (replayView) return;
    if (aiTurn()) { flash(busyMsg()); return; }
    var r = playNotation(state, el('moveInput').value);
    if (!r.ok) { flash(r.error); return; }
    el('moveInput').value = '';
    doMove(r.move);
  }
  function setOpponent() {
    var lvl = el('opponent').value;
    aiToken++; aiBusy = false;
    state = clone(state);
    state.ai = lvl ? { color: el('aiColor').value, level: lvl } : null;
    after();
  }
  function reset(ai, msg) {
    aiToken++; aiBusy = false;
    history.push(clone(state));
    state = newState(); state.ai = ai; state.gameId = Date.now(); selected = -1;
    flash(msg); after();
  }

  document.addEventListener('DOMContentLoaded', function () {
    state = load();
    el('board').addEventListener('pointermove', moveDrag);
    el('board').addEventListener('pointerup', endDrag);
    el('board').addEventListener('pointercancel', function () { if (drag) { drag = null; render(); } });
    el('btnPlay').addEventListener('click', playTyped);
    el('btnHint').addEventListener('click', showHint);
    el('btnReview').addEventListener('click', openReplay);
    el('moveInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') playTyped(); });
    el('opponent').addEventListener('change', setOpponent);
    el('aiColor').addEventListener('change', setOpponent);
    el('btnUndo').addEventListener('click', function () {
      if (!history.length) return;
      aiToken++; aiBusy = false;
      var ai = state.ai; state = history.pop(); state.ai = ai;
      while (ai && state.turn === ai.color && history.length) { state = history.pop(); state.ai = ai; }
      selected = -1; after();
    });
    el('btnNewAI').addEventListener('click', function () {
      var lvl = el('opponent').value || 'intermediaire', color = el('aiColor').value || 'b';
      reset({ color: color, level: lvl }, "Nouvelle partie contre l'IA " + LEVEL_NAMES[lvl] + '.');
    });
    el('btnNew').addEventListener('click', function () { reset(null, 'Nouvelle partie à deux joueurs.'); });
    if (root.Bilan) Bilan.render(el('stats'), 'fanorona-telo');
    root.addEventListener('jeux-account', function () { if (state) render(); });
    render();
    function inProgress() { return !online() && !!state && !state.winner && !state.draw && state.log.length > 0; }
    if (root.Online) Online.init({
      game: 'fanorona-telo', title: 'fanoron-telo', home: 'index.html', flash: flash, render: render,
      turn: function () { return state.turn; }, over: function () { return !!(state.winner || state.draw); },
      snapshot: function () { var s = JSON.parse(JSON.stringify(state)); delete s.endShown; delete s.recorded; s.ai = null; return s; },
      fresh: function () { var f = newState(); f.ai = null; f.gameId = Date.now(); return f; },
      restore: function (snap) {
        var s = JSON.parse(JSON.stringify(snap)); s.ai = null;
        if (state && state.gameId === s.gameId) history.push(clone(state));
        state = s; selected = -1; hint = null;
        render(); checkEnd();
      }
    });
    if (root.Session) {
      if (!online()) Session.offerResume({ key: SAVE_KEY, inProgress: inProgress(), onNew: function () { (state.ai ? el('btnNewAI') : el('btnNew')).click(); } });
      Session.bindQuit({ key: SAVE_KEY, button: el('btnQuit'), home: 'index.html', save: save, inProgress: inProgress, beforeDiscard: function () { aiToken++; aiBusy = true; } });
    }
    maybeAI();
  });
})(this);
