(function () {
  'use strict';
  var D = window.Domino;
  var SAVE_KEY = 'domino-partie-v1';
  var LEVEL_NAMES = { facile: 'facile', intermediaire: 'intermédiaire', avance: 'avancée' };
  var RANK = { facile: 1, intermediaire: 2, avance: 3 };
  var state = null, selected = -1, hintIdx = -1, shownFor = -1, aiTimer = null, drag = null;
  var replay = null, lastReplay = null, rp = { steps: [], k: 0, timer: null, back: null };
  var el = function (id) { return document.getElementById(id); };

  /* ---------- Dessin d'un domino (SVG) ---------- */
  var PIP = { tl: [10, 10], tr: [30, 10], ml: [10, 20], c: [20, 20], mr: [30, 20], bl: [10, 30], br: [30, 30] };
  var FACE = [[], ['c'], ['tl', 'br'], ['tl', 'c', 'br'], ['tl', 'tr', 'bl', 'br'], ['tl', 'tr', 'c', 'bl', 'br'], ['tl', 'tr', 'ml', 'mr', 'bl', 'br']];
  function half(v, ox, oy) {
    return FACE[v].map(function (k) { return '<circle cx="' + (ox + PIP[k][0]) + '" cy="' + (oy + PIP[k][1]) + '" r="4"/>'; }).join('');
  }
  function tileSVG(a, b, vertical, cls) {
    var w = vertical ? 40 : 80, h = vertical ? 80 : 40;
    var line = vertical ? '<line x1="6" y1="40" x2="34" y2="40"/>' : '<line x1="40" y1="6" x2="40" y2="34"/>';
    return '<svg class="tile ' + (vertical ? 'v ' : 'h ') + (cls || '') + '" viewBox="0 0 ' + w + ' ' + h + '" aria-label="' + a + '|' + b + '">' +
      '<rect x="1" y="1" width="' + (w - 2) + '" height="' + (h - 2) + '" rx="7"/>' + line +
      '<g class="pips">' + half(a, 0, 0) + half(b, vertical ? 0 : 40, vertical ? 40 : 0) + '</g></svg>';
  }
  /* Chaîne en serpentin : elle avance en ligne, et au bord elle tourne de 90°
     (un domino posé debout) puis repart dans l'autre sens sur la rangée suivante. */
  function half2(v, cx, cy) {
    return FACE[v].map(function (k) { return '<circle cx="' + (cx - 20 + PIP[k][0]) + '" cy="' + (cy - 20 + PIP[k][1]) + '" r="4"/>'; }).join('');
  }
  function piece(x, y, w, h, a, b, vertical, cls) {
    // (x, y) coin haut gauche ; a = première moitié (gauche ou haut), b = seconde.
    var out = '<g class="tile ' + (cls || '') + '"><rect x="' + (x + 1) + '" y="' + (y + 1) + '" width="' + (w - 2) + '" height="' + (h - 2) + '" rx="7"/>';
    if (vertical) out += '<line x1="' + (x + 6) + '" y1="' + (y + 40) + '" x2="' + (x + 34) + '" y2="' + (y + 40) + '"/><g class="pips">' + half2(a, x + 20, y + 20) + half2(b, x + 20, y + 60) + '</g>';
    else out += '<line x1="' + (x + 40) + '" y1="' + (y + 6) + '" x2="' + (x + 40) + '" y2="' + (y + 34) + '"/><g class="pips">' + half2(a, x + 20, y + 20) + half2(b, x + 60, y + 20) + '</g>';
    return out + '</g>';
  }
  function snake(line, maxW) {
    var parts = [], dir = 1, x = 0, rowY = 40, maxY = 0, prevBottom = 60, n = line.length;
    line.forEach(function (t, k) {
      var cls = (k === 0 ? 'endL ' : '') + (k === n - 1 ? 'endR' : ''), len = t.d ? 40 : 80;
      var fits = dir > 0 ? x + len <= maxW : x - len >= 0;
      if (!fits && k > 0 && !t.d) {
        // Virage : domino debout sous le bout de la rangée, puis on repart en sens inverse.
        var cx = dir > 0 ? x - 40 : x, top = prevBottom;
        parts.push(piece(cx, top, 40, 80, t.l, t.r, true, cls));
        rowY = top + 60; maxY = Math.max(maxY, top + 80);
        dir = -dir; x = dir > 0 ? cx + 40 : cx; prevBottom = rowY + 20;
        return;
      }
      if (!fits && k > 0) { dir = -dir; rowY = prevBottom + 60; x = dir > 0 ? 0 : maxW; }
      if (t.d) { // double posé en travers
        var dx = dir > 0 ? x : x - 40;
        parts.push(piece(dx, rowY - 40, 40, 80, t.l, t.r, true, cls));
        prevBottom = Math.max(rowY + 20, rowY + 40); maxY = Math.max(maxY, rowY + 40);
        x += dir * 40;
      } else {
        var hx = dir > 0 ? x : x - 80;
        // Vers la droite : l|r ; vers la gauche : la valeur d'arrivée est à droite.
        parts.push(dir > 0 ? piece(hx, rowY - 20, 80, 40, t.l, t.r, false, cls) : piece(hx, rowY - 20, 80, 40, t.r, t.l, false, cls));
        prevBottom = Math.max(k > 0 && line[k - 1].d ? rowY + 40 : 0, rowY + 20); maxY = Math.max(maxY, rowY + 20);
        x += dir * 80;
      }
    });
    return '<svg class="snake" viewBox="0 0 ' + maxW + ' ' + (maxY + 4) + '" width="100%" preserveAspectRatio="xMidYMin meet">' + parts.join('') + '</svg>';
  }

  function backSVG() { return '<svg class="tile v back" viewBox="0 0 40 80"><rect x="1" y="1" width="38" height="78" rx="7"/></svg>'; }

  /* ---------- Sauvegarde ---------- */
  /* Enregistre chaque étape de la manche pour pouvoir la revoir. */
  function snapshot() {
    if (!state) return;
    if (!replay || replay.round !== state.round || replay.match !== state.matchId) {
      if (replay && replay.steps.length > 1 && replay.match === state.matchId) lastReplay = replay;
      replay = { round: state.round, match: state.matchId, steps: [] };
    }
    var key = state.log.length + ':' + state.line.length + ':' + state.players.map(function (p) { return p.hand.length; }).join(',');
    var last = replay.steps[replay.steps.length - 1];
    if (last && last.key === key) return;
    replay.steps.push({
      key: key, text: state.log[state.log.length - 1].text, turn: state.turn,
      line: state.line.map(function (t) { return { l: t.l, r: t.r, d: t.d }; }),
      hands: state.players.map(function (p) { return p.hand.map(function (t) { return t.slice(); }); })
    });
  }
  function save() {
    snapshot();
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({ state: state, shownFor: shownFor, replay: replay, lastReplay: lastReplay })); } catch (e) { }
    if (window.Session && state) Session.stamp(SAVE_KEY, state.players.length + ' joueurs, manche ' + state.round + ', scores ' + state.players.map(function (p) { return p.score; }).join(' / '));
  }
  function load() {
    try { var d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (d && d.state) { state = d.state; shownFor = d.shownFor; replay = d.replay || null; lastReplay = d.lastReplay || null; } } catch (e) { }
  }

  function humans() { return state.players.filter(function (p) { return p.type === 'human'; }).length; }
  function cur() { return state.players[state.turn]; }
  /* Main affichée : celle du joueur humain au trait, sinon celle de l'unique humain. */
  function viewer() {
    if (cur().type === 'human') return state.turn;
    if (humans() === 1) for (var i = 0; i < state.players.length; i++) if (state.players[i].type === 'human') return i;
    return -1;
  }
  function needCover() { return cur().type === 'human' && humans() > 1 && shownFor !== state.turn && !state.roundResult; }

  var flashTimer;
  function flash(msg) { var f = el('flash'); f.textContent = msg; f.hidden = false; clearTimeout(flashTimer); flashTimer = setTimeout(function () { f.hidden = true; }, 3500); }

  /* ---------- Affichage ---------- */
  function render() {
    if (!state) { openSetup(); return; }
    var v = viewer(), cover = needCover(), myTurn = cur().type === 'human' && !state.roundResult && !cover;
    var legal = myTurn ? D.legal(state) : [];
    var e = D.ends(state);

    // Adversaires
    var opp = '';
    state.players.forEach(function (p, i) {
      if (i === v) return;
      opp += '<div class="opp-card' + (i === state.turn && !state.roundResult ? ' active' : '') + '">' +
        '<div class="opp-head">' + av(p, i) + '<div class="opp-name">' + esc(p.name) + '</div></div>' +
        '<div class="backs">' + p.hand.map(backSVG).join('') + '</div>' +
        '<div class="opp-meta">' + p.hand.length + ' domino' + (p.hand.length > 1 ? 's' : '') + ' · ' + p.score + ' pts</div></div>';
    });
    el('opponents').innerHTML = opp;

    // Chaîne posée
    drawLine();
    el('ends').textContent = e ? 'Bouts : ' + e[0] + ' au début, ' + e[1] + ' à la fin' : '';
    el('stockInfo').textContent = state.config.mode === 'pioche' ? 'Pioche : ' + state.stock.length : 'Jeu bloqué' + (state.asleep ? ' (' + state.asleep + ' dominos écartés)' : '');

    // Ma main
    var me = v >= 0 ? state.players[v] : null;
    el('meName').textContent = me ? (humans() > 1 ? 'Main de ' + me.name : 'Ta main') : 'Main cachée';
    el('meAvatar').innerHTML = me ? av(me, v) : '';
    el('meInfo').textContent = me ? me.hand.length + ' dominos · ' + D.handPips(me.hand) + ' points en main · ' + me.score + ' pts au score' : '';
    var playable = {};
    legal.forEach(function (m) { playable[m.i] = true; });
    el('hand').innerHTML = me && !cover ? me.hand.map(function (t, i) {
      return '<button type="button" class="tile-btn' + (playable[i] ? ' ok' : '') + (i === selected ? ' sel' : '') + (i === hintIdx ? ' hint' : '') + '" data-i="' + i + '">' + tileSVG(t[0], t[1], true) + '</button>';
    }).join('') : (me ? me.hand.map(backSVG).join('') : '');

    // Zones de pose
    var sides = selected >= 0 ? legal.filter(function (m) { return m.i === selected; }).map(function (m) { return m.side; }) : [];
    el('dropL').hidden = sides.indexOf('L') < 0 || !e;
    el('dropR').hidden = sides.indexOf('R') < 0;
    el('dropR').textContent = e ? 'Poser à la fin' : 'Poser ce domino';

    // Boutons
    el('btnDraw').hidden = !(myTurn && D.canDraw(state));
    el('btnPass').hidden = !(myTurn && D.mustPass(state));
    el('btnHint').disabled = !myTurn || !legal.length;
    el('btnReplayPrev').hidden = !(lastReplay && lastReplay.steps.length > 1 && !state.roundResult);

    // Statut
    var st;
    if (state.matchWinner !== null && state.matchWinner !== undefined) st = state.players[state.matchWinner].name + ' gagne la partie !';
    else if (state.roundResult) st = 'Manche terminée.';
    else if (cur().type === 'ai') st = cur().name + ' réfléchit…';
    else if (!legal.length) st = (humans() > 1 ? cur().name + ' : ' : '') + (D.canDraw(state) ? 'aucun domino ne se pose, pioche.' : 'aucun domino ne se pose, passe ton tour.');
    else st = (humans() > 1 ? cur().name + ', à toi' : 'À toi') + ' : choisis un domino' + (selected >= 0 ? ', puis le côté.' : '.');
    el('status').textContent = st;

    // Scores
    el('scores').innerHTML = '<thead><tr><th>Joueur</th><th>Points</th></tr></thead><tbody>' + state.players.map(function (p, i) {
      return '<tr' + (i === state.turn && !state.roundResult ? ' class="now"' : '') + '><td>' + esc(p.name) + '</td><td>' + p.score + '</td></tr>';
    }).join('') + '</tbody>';
    el('matchInfo').textContent = 'Manche ' + state.round + ' · objectif ' + state.config.target + ' points · ' + (state.config.mode === 'pioche' ? 'avec pioche' : 'jeu bloqué') + ', ' + state.config.handSize + ' dominos';

    // Déroulement
    var log = el('log'); log.innerHTML = '';
    state.log.forEach(function (it) { var li = document.createElement('li'); li.textContent = it.text; if (it.who === -1) li.className = 'sys'; log.appendChild(li); });
    log.scrollTop = log.scrollHeight;

    // Cache entre deux joueurs humains
    el('cover').hidden = !cover;
    if (cover) el('coverText').textContent = 'Au tour de ' + cur().name + '. Passe-lui l’appareil, puis touche le bouton pour voir sa main.';

    renderResult();
  }

  function drawLine() {
    var box = el('line'), px = box.clientWidth || 800;
    // 1 unité du dessin = 0,8 px : un domino couché fait 64 px de long.
    var maxW = Math.max(240, Math.floor(px / 0.8) - 8);
    box.innerHTML = state.line.length ? snake(state.line, maxW) : '<p class="muted empty">Aucun domino posé.</p>';
  }

  var resultClosed = false;
  function renderResult() {
    var r = state.roundResult;
    if (!r) resultClosed = false;
    el('result').hidden = !r || resultClosed;
    el('btnShowResult').hidden = !(r && resultClosed);
    if (!r) return;
    var over = state.matchWinner !== null && state.matchWinner !== undefined;
    el('resTitle').textContent = over ? state.players[state.matchWinner].name + ' gagne la partie !' : 'Fin de la manche ' + state.round;
    el('resText').textContent = r.winner < 0 ? 'Jeu bloqué avec égalité : personne ne marque.'
      : state.players[r.winner].name + (r.reason === 'domino' ? ' a posé tous ses dominos' : ' a le moins de points (jeu bloqué)') + ' et marque ' + r.points + ' points.';
    el('resHands').innerHTML = state.players.map(function (p) {
      return '<div class="res-row"><div><strong>' + esc(p.name) + '</strong> · ' + D.handPips(p.hand) + ' en main · total ' + p.score + '</div><div class="res-tiles">' +
        (p.hand.length ? p.hand.map(function (t) { return tileSVG(t[0], t[1], true, 'small'); }).join('') : '<span class="muted">main vide</span>') + '</div></div>';
    }).join('');
    el('btnNext').textContent = over ? 'Nouvelle partie' : 'Manche suivante';
    el('btnSaveQuit').hidden = over;
    el('btnQuitNoSave').textContent = over ? 'Quitter' : 'Quitter sans enregistrer';
  }

  function av(p, i) { return window.Avatar ? Avatar.svg(p.type === 'ai' ? 'ai' : 'human', i, p.level, 34) : ''; }
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---------- Déroulement ---------- */
  function after() {
    selected = -1; hintIdx = -1;
    recordIfOver();
    save(); render(); scheduleAI();
  }
  function scheduleAI() {
    clearTimeout(aiTimer);
    if (!state || state.roundResult || cur().type !== 'ai') return;
    aiTimer = setTimeout(function () {
      var p = cur(), mv = D.choose(state, p.level);
      if (mv) state = D.play(state, mv);
      else if (D.canDraw(state)) state = D.draw(state);
      else state = D.pass(state);
      after();
    }, state.drew ? 350 : 800);
  }

  function playSide(side) {
    if (selected < 0) return;
    var mv = D.legal(state).filter(function (m) { return m.i === selected && m.side === side; })[0];
    if (!mv) { flash('Ce domino ne se pose pas de ce côté.'); return; }
    state = D.play(state, mv);
    after();
  }
  function selectTile(i) {
    var mvs = D.legal(state).filter(function (m) { return m.i === i; });
    if (!mvs.length) { flash('Ce domino ne se pose sur aucun bout.'); selected = -1; render(); return; }
    selected = i; hintIdx = -1;
    // Un seul côté possible (ou chaîne vide) : on pose directement.
    var sides = mvs.map(function (m) { return m.side; }).filter(function (s, k, a) { return a.indexOf(s) === k; });
    var e = D.ends(state);
    if (sides.length === 1 || (e && e[0] === e[1])) { playSide(sides[0]); return; }
    render();
  }

  function recordIfOver() {
    if (state.matchWinner === null || state.matchWinner === undefined || state.recorded || !window.Bilan) return;
    var ais = state.players.filter(function (p) { return p.type === 'ai'; });
    if (humans() !== 1 || !ais.length) { state.recorded = true; return; }
    var level = ais.reduce(function (a, p) { return RANK[p.level] > RANK[a] ? p.level : a; }, 'facile');
    var win = state.players[state.matchWinner].type === 'human';
    Bilan.record('domino', level, win ? 'win' : 'loss');
    state.recorded = true;
    Bilan.render(el('stats'), 'domino');
  }

  /* ---------- Glisser un domino vers un bout ---------- */
  function onHandDown(e) {
    var b = e.target.closest('.tile-btn');
    if (!b || needCover() || cur().type !== 'human' || state.roundResult) return;
    var i = +b.dataset.i;
    drag = { i: i, x: e.clientX, y: e.clientY, moved: false, ghost: null, src: b };
  }
  function onMove(e) {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) {
      if (!D.legal(state).some(function (m) { return m.i === drag.i; })) { drag = null; return; }
      drag.moved = true; selected = drag.i; render();
      var g = document.createElement('div'); g.className = 'drag-tile';
      var t = state.players[state.turn].hand[drag.i];
      g.innerHTML = tileSVG(t[0], t[1], true);
      document.body.appendChild(g); drag.ghost = g;
    }
    if (drag.moved) {
      drag.ghost.style.left = (e.clientX - 22) + 'px'; drag.ghost.style.top = (e.clientY - 44) + 'px';
      ['dropL', 'dropR'].forEach(function (id) {
        var r = el(id).getBoundingClientRect();
        el(id).classList.toggle('over', !el(id).hidden && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom);
      });
    }
  }
  function onUp(e) {
    if (!drag) return;
    var d = drag; drag = null;
    if (!d.moved) { selectTile(d.i); return; }
    d.ghost.remove();
    var side = null;
    ['dropL', 'dropR'].forEach(function (id) {
      var r = el(id).getBoundingClientRect();
      el(id).classList.remove('over');
      if (!el(id).hidden && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) side = id === 'dropL' ? 'L' : 'R';
    });
    // Lâché sur la chaîne : choisir le bout le plus proche
    if (!side) {
      var lr = el('line').getBoundingClientRect();
      if (e.clientY >= lr.top - 20 && e.clientY <= lr.bottom + 20) {
        var sides = D.legal(state).filter(function (m) { return m.i === d.i; }).map(function (m) { return m.side; });
        side = sides.length === 1 ? sides[0] : (e.clientX < lr.left + lr.width / 2 ? 'L' : 'R');
      }
    }
    if (side) playSide(side); else render();
  }

  /* ---------- Nouvelle partie ---------- */
  function seatRow(i, val) {
    return '<label>Joueur ' + (i + 1) + (i === 0 ? ' (toi)' : '') +
      (i === 0 ? '<select disabled><option>Toi</option></select>' :
        '<select data-seat="' + i + '">' +
        '<option value="ami"' + (val === 'ami' ? ' selected' : '') + '>Ami (même appareil)</option>' +
        '<option value="facile"' + (val === 'facile' ? ' selected' : '') + '>IA facile</option>' +
        '<option value="intermediaire"' + (val === 'intermediaire' || !val ? ' selected' : '') + '>IA intermédiaire</option>' +
        '<option value="avance"' + (val === 'avance' ? ' selected' : '') + '>IA avancée</option></select>') + '</label>';
  }
  function renderSeats() {
    var n = +el('nPlayers').value, old = [];
    el('seats').querySelectorAll('select[data-seat]').forEach(function (s) { old[+s.dataset.seat] = s.value; });
    var h = '';
    for (var i = 0; i < n; i++) h += seatRow(i, old[i]);
    el('seats').innerHTML = h;
    // 4 joueurs x 7 dominos = 28 : pas de pioche possible
    var full = n * +el('handSize').value >= 28;
    el('mode').querySelector('option[value="pioche"]').disabled = full;
    if (full && el('mode').value === 'pioche') el('mode').value = 'bloque';
  }
  function openSetup() {
    if (state) {
      el('nPlayers').value = state.players.length;
      el('mode').value = state.config.mode; el('handSize').value = state.config.handSize; el('target').value = state.config.target;
    }
    renderSeats();
    if (state) state.players.forEach(function (p, i) {
      var s = el('seats').querySelector('select[data-seat="' + i + '"]');
      if (s) s.value = p.type === 'human' ? 'ami' : p.level;
    });
    el('btnCancelSetup').hidden = !state;
    el('xSetup').hidden = false;
    el('setup').hidden = false;
  }
  function startMatch(ev) {
    ev.preventDefault();
    var n = +el('nPlayers').value, seats = ['human'], types = [];
    el('seats').querySelectorAll('select[data-seat]').forEach(function (s) { types[+s.dataset.seat] = s.value; });
    var nh = 1 + types.filter(function (t) { return t === 'ami'; }).length;
    var players = [], aiN = 0, amiN = 1;
    for (var i = 0; i < n; i++) {
      if (i === 0) players.push({ name: nh > 1 ? 'Joueur 1' : ((window.Account && Account.pseudo && Account.pseudo()) || 'Toi'), type: 'human' });
      else if (types[i] === 'ami') players.push({ name: 'Joueur ' + (i + 1), type: 'human' });
      else players.push({ name: 'IA ' + (i + 1) + ' (' + LEVEL_NAMES[types[i]] + ')', type: 'ai', level: types[i] });
    }
    state = D.newMatch({ players: players, mode: el('mode').value, handSize: +el('handSize').value, target: +el('target').value });
    state.matchId = Date.now(); replay = null; lastReplay = null;
    shownFor = -1;
    el('setup').hidden = true;
    after();
  }

  /* ---------- Revoir une manche ---------- */
  function openReplay(r, back) {
    if (!r || !r.steps.length) return;
    rp.steps = r.steps; rp.k = 0; rp.back = back || null;
    el('rpTitle').textContent = 'Revoir la manche ' + r.round;
    el('rpSlider').max = rp.steps.length - 1;
    el('result').hidden = true;
    el('replay').hidden = false;
    drawReplay();
  }
  function drawReplay() {
    var st = rp.steps[rp.k];
    el('rpSlider').value = rp.k;
    el('rpText').textContent = 'Étape ' + (rp.k + 1) + ' / ' + rp.steps.length + ' : ' + st.text;
    el('rpLine').innerHTML = st.line.length ? snake(st.line, Math.max(240, Math.floor((el('rpLine').clientWidth || 560) / 0.6) - 8)) : '<p class="muted empty">Aucun domino posé.</p>';
    el('rpHands').innerHTML = state.players.map(function (p, i) {
      var hd = st.hands[i] || [];
      return '<div class="res-row' + (i === st.turn ? ' now' : '') + '"><div class="opp-head">' + av(p, i) + '<strong>' + esc(p.name) + '</strong> · ' + D.handPips(hd) + ' en main</div><div class="res-tiles">' +
        (hd.length ? hd.map(function (t) { return tileSVG(t[0], t[1], true, 'small'); }).join('') : '<span class="muted">main vide</span>') + '</div></div>';
    }).join('');
    el('rpPlay').textContent = rp.timer ? 'Pause' : 'Lecture';
  }
  function rpGo(k) { rp.k = Math.max(0, Math.min(rp.steps.length - 1, k)); drawReplay(); }
  function rpStop() { clearInterval(rp.timer); rp.timer = null; }
  function closeReplay() {
    rpStop(); el('replay').hidden = true;
    if (rp.back === 'result') renderResult();
  }

  /* ---------- Démarrage ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    load();
    el('hand').addEventListener('pointerdown', onHandDown);
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    el('dropL').addEventListener('click', function () { playSide('L'); });
    el('dropR').addEventListener('click', function () { playSide('R'); });
    el('btnDraw').addEventListener('click', function () { state = D.draw(state); selected = -1; save(); render(); });
    el('btnPass').addEventListener('click', function () { state = D.pass(state); after(); });
    el('btnHint').addEventListener('click', function () {
      var mv = D.choose(state, 'avance');
      if (!mv) return;
      hintIdx = mv.i; selected = -1; render();
      var t = cur().hand[mv.i], e = D.ends(state);
      flash('Indice : pose ' + D.tileText(t) + (e ? (mv.side === 'L' ? ' au début' : ' à la fin') : ''));
    });
    el('btnReveal').addEventListener('click', function () { shownFor = state.turn; save(); render(); });
    el('btnNext').addEventListener('click', function () {
      if (state.matchWinner !== null && state.matchWinner !== undefined) { openSetup(); return; }
      state = D.newRound(state); shownFor = -1; after();
    });
    el('btnSetup').addEventListener('click', openSetup);
    el('xResult').addEventListener('click', function () { resultClosed = true; render(); });
    el('btnShowResult').addEventListener('click', function () { resultClosed = false; render(); });
    el('xReplay').addEventListener('click', closeReplay);
    el('xSetup').addEventListener('click', function () { if (state) el('setup').hidden = true; else location.href = '../index.html'; });
    if (window.ResizeObserver) new ResizeObserver(function () { if (state) drawLine(); }).observe(el('line'));
    el('btnReview').addEventListener('click', function () { openReplay(replay, 'result'); });
    el('btnReplayPrev').addEventListener('click', function () { openReplay(lastReplay, null); });
    el('rpFirst').addEventListener('click', function () { rpStop(); rpGo(0); });
    el('rpPrev').addEventListener('click', function () { rpStop(); rpGo(rp.k - 1); });
    el('rpNext').addEventListener('click', function () { rpStop(); rpGo(rp.k + 1); });
    el('rpLast').addEventListener('click', function () { rpStop(); rpGo(rp.steps.length - 1); });
    el('rpSlider').addEventListener('input', function () { rpStop(); rpGo(+el('rpSlider').value); });
    el('rpPlay').addEventListener('click', function () {
      if (rp.timer) { rpStop(); drawReplay(); return; }
      if (rp.k >= rp.steps.length - 1) rp.k = 0;
      rp.timer = setInterval(function () { if (rp.k >= rp.steps.length - 1) { rpStop(); drawReplay(); return; } rpGo(rp.k + 1); }, 1000);
      drawReplay();
    });
    el('rpClose').addEventListener('click', closeReplay);
    el('btnSaveQuit').addEventListener('click', function () { save(); location.href = '../index.html'; });
    el('btnQuitNoSave').addEventListener('click', function () {
      clearTimeout(aiTimer); state = null;
      if (window.Session) Session.discard(SAVE_KEY); else try { localStorage.removeItem(SAVE_KEY); } catch (e) { }
      location.href = '../index.html';
    });
    el('btnCancelSetup').addEventListener('click', function () { el('setup').hidden = true; });
    el('nPlayers').addEventListener('change', renderSeats);
    el('handSize').addEventListener('change', renderSeats);
    el('setupForm').addEventListener('submit', startMatch);
    if (window.Bilan) Bilan.render(el('stats'), 'domino');
    // Connecté : ton pseudo remplace « Toi ».
    function usePseudo() {
      var ps = window.Account && Account.pseudo && Account.pseudo();
      if (ps && state && state.players[0] && state.players[0].name === 'Toi') { state.players[0].name = ps; save(); }
      if (state) render();
    }
    window.addEventListener('jeux-account', usePseudo);
    render();
    function inProgress() { return !!state && (state.matchWinner === null || state.matchWinner === undefined) && (state.round > 1 || state.line.length > 0 || state.log.length > 1); }
    if (window.Session) {
      Session.offerResume({ key: SAVE_KEY, inProgress: inProgress(), onNew: function () { clearTimeout(aiTimer); openSetup(); } });
      Session.bindQuit({ key: SAVE_KEY, button: el('btnQuit'), home: '../index.html', save: save, inProgress: inProgress, beforeDiscard: function () { clearTimeout(aiTimer); state = null; } });
    }
    if (state) scheduleAI();
  });
})();
