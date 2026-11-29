/* Moteur de fanorona (Fanorona Tsivy, plateau 9 x 5).
   Utilisable dans le navigateur (window.Fanorona) et dans Node (module.exports). */
(function (root) {
  'use strict';
  /* create(cols, rows) : moteur pour un plateau donné (9 x 5 fanoron-tsivy, 5 x 5 fanoron-dimy). */
  function create(COLS, ROWS) {
  var LETTERS = 'abcdefghi'.slice(0, COLS);
  var ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  var DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

  function idx(c, r) { return r * COLS + c; }
  function col(i) { return i % COLS; }
  function row(i) { return Math.floor(i / COLS); }
  function inside(c, r) { return c >= 0 && c < COLS && r >= 0 && r < ROWS; }
  /* Point fort (avec diagonales) : colonne + rangée paire (a1 = 0 + 0). */
  function strong(c, r) { return (c + r) % 2 === 0; }
  function dirsAt(c, r) { return strong(c, r) ? ORTHO.concat(DIAG) : ORTHO; }
  function name(i) { return LETTERS[col(i)] + (row(i) + 1); }
  function parseSquare(s) {
    s = String(s).trim().toLowerCase();
    var c = LETTERS.indexOf(s[0]), r = parseInt(s.slice(1), 10) - 1;
    if (c < 0 || !s[0] || !(r >= 0 && r < ROWS) || s.length !== 2) return -1;
    return idx(c, r);
  }
  function other(p) { return p === 'w' ? 'b' : 'w'; }

  function initialBoard() {
    var b = new Array(COLS * ROWS).fill(''), midRow = (ROWS - 1) / 2, center = (COLS - 1) / 2;
    for (var c = 0; c < COLS; c++) for (var r = 0; r < ROWS; r++) {
      if (r < midRow) b[idx(c, r)] = 'w';
      else if (r > midRow) b[idx(c, r)] = 'b';
      else if (c !== center) {
        var k = c < center ? c : c - center - 1;
        b[idx(c, r)] = k % 2 === 0 ? 'b' : 'w';
      }
    }
    return b;
  }

  function boardFromLists(white, black) {
    var b = new Array(COLS * ROWS).fill('');
    white.forEach(function (s) { var i = parseSquare(s); if (i >= 0) b[i] = 'w'; });
    black.forEach(function (s) { var i = parseSquare(s); if (i >= 0) b[i] = 'b'; });
    return b;
  }

  function lineOf(board, c, r, dc, dr, enemy) {
    var out = [];
    while (inside(c, r) && board[idx(c, r)] === enemy) { out.push(idx(c, r)); c += dc; r += dr; }
    return out;
  }

  /* Tous les déplacements simples d'un pion, avec ce que chacun capturerait. */
  function stepsFrom(board, from) {
    var player = board[from], enemy = other(player);
    var c = col(from), r = row(from), res = [];
    dirsAt(c, r).forEach(function (d) {
      var tc = c + d[0], tr = r + d[1];
      if (!inside(tc, tr)) return;
      var to = idx(tc, tr);
      if (board[to]) return;
      res.push({
        from: from, to: to, dc: d[0], dr: d[1],
        approach: lineOf(board, tc + d[0], tr + d[1], d[0], d[1], enemy),
        withdrawal: lineOf(board, c - d[0], r - d[1], -d[0], -d[1], enemy)
      });
    });
    return res;
  }
  function isCapture(m) { return m.approach.length > 0 || m.withdrawal.length > 0; }

  /* Coups légaux pour l'état courant.
     state = { board, turn, chain: null | { piece, visited: [indices], lastDir: [dc, dr] } } */
  /* Vela, première phase : le perdant de la partie précédente doit prendre
     exactement un pion par tour (le plus proche dans la file, sans chaîne ni paika) ;
     le gagnant (vela.winner) ne fait que se déplacer, sans capturer, et doit si possible
     laisser au perdant une prise au tour suivant. La phase dure jusqu'à ce que le gagnant
     n'ait plus que 5 pions. */
  function velaActive(state) { return !!(state.vela && state.vela.phase === 1); }

  function legalMoves(state) {
    if (velaActive(state) && !state.chain) return velaMoves(state);
    return normalMoves(state);
  }

  function velaMoves(state) {
    var b = state.board, all = [], i;
    for (i = 0; i < b.length; i++) if (b[i] === state.turn) all = all.concat(stepsFrom(b, i));
    if (state.turn !== state.vela.winner) {
      return all.filter(isCapture).map(function (m) {
        return { from: m.from, to: m.to, dc: m.dc, dr: m.dr, approach: m.approach.slice(0, 1), withdrawal: m.withdrawal.slice(0, 1) };
      });
    }
    var quiet = all.map(function (m) { return { from: m.from, to: m.to, dc: m.dc, dr: m.dr, approach: [], withdrawal: [] }; });
    var giving = quiet.filter(function (m) {
      var nb = b.slice(); nb[m.to] = nb[m.from]; nb[m.from] = '';
      var t = { board: nb, turn: other(state.turn), chain: null, vela: state.vela };
      return velaMoves(t).length > 0;
    });
    return giving.length ? giving : quiet;
  }

  function normalMoves(state) {
    var b = state.board, moves = [];
    if (state.chain) {
      var ch = state.chain;
      return stepsFrom(b, ch.piece).filter(function (m) {
        if (!isCapture(m)) return false;
        if (ch.visited.indexOf(m.to) >= 0) return false;
        if (ch.lastDir && ch.lastDir[0] === m.dc && ch.lastDir[1] === m.dr) return false;
        return true;
      });
    }
    for (var i = 0; i < b.length; i++) if (b[i] === state.turn) moves = moves.concat(stepsFrom(b, i));
    var caps = moves.filter(isCapture);
    return caps.length ? caps : moves;
  }

  function count(board, p) { return board.filter(function (x) { return x === p; }).length; }

  function cloneState(s) {
    return {
      board: s.board.slice(), turn: s.turn,
      chain: s.chain ? { piece: s.chain.piece, visited: s.chain.visited.slice(), lastDir: s.chain.lastDir.slice() } : null,
      log: s.log.slice(), current: s.current ? s.current.slice() : null,
      winner: s.winner || null, label: s.label || '',
      curPath: s.curPath ? s.curPath.slice() : null, lastPath: s.lastPath ? s.lastPath.slice() : null,
      ai: s.ai ? { color: s.ai.color, level: s.ai.level } : null,
      gameId: s.gameId,
      vela: s.vela ? { winner: s.vela.winner, phase: s.vela.phase } : null
    };
  }

  /* Joue une étape. kind : 'A' (approche), 'R' (retrait) ou null si aucune ambiguïté.
     Renvoie { state, captured: [indices], needChoice?: true } */
  function play(state, move, kind) {
    var s = cloneState(state);
    var cap = [];
    var ambiguous = move.approach.length > 0 && move.withdrawal.length > 0;
    if (ambiguous && !kind) return { state: state, captured: [], needChoice: true };
    if (move.approach.length && (kind === 'A' || !move.withdrawal.length)) { cap = move.approach; kind = 'A'; }
    else if (move.withdrawal.length) { cap = move.withdrawal; kind = 'R'; }
    else kind = null;

    s.board[move.to] = s.board[move.from];
    s.board[move.from] = '';
    cap.forEach(function (i) { s.board[i] = ''; });

    var token = name(move.to) + (ambiguous ? (kind === 'A' ? 'a' : 'r') : '');
    if (!s.current) s.current = [name(move.from)];
    s.current.push(token);
    if (!s.curPath) s.curPath = [move.from];
    s.curPath.push(move.to);

    if (cap.length && velaActive(s)) {
      if (count(s.board, other(s.turn)) === 0) s.winner = s.turn;
      return { state: endTurn(s), captured: cap };
    }
    if (cap.length) {
      var visited = s.chain ? s.chain.visited.slice() : [move.from];
      visited.push(move.to);
      s.chain = { piece: move.to, visited: visited, lastDir: [move.dc, move.dr] };
      if (count(s.board, other(s.turn)) === 0) { s.winner = s.turn; return { state: endTurn(s), captured: cap }; }
      if (legalMoves(s).length === 0) return { state: endTurn(s), captured: cap };
      return { state: s, captured: cap };
    }
    return { state: endTurn(s), captured: cap };
  }

  /* Termine le tour (fin naturelle ou arrêt volontaire d'une chaîne). */
  function endTurn(state) {
    var s = cloneState(state);
    if (s.current) s.log.push({ player: s.turn, text: s.current.join('-') });
    s.current = null;
    if (s.curPath) s.lastPath = s.curPath;
    s.curPath = null;
    s.chain = null;
    if (s.vela && s.vela.phase === 1 && count(s.board, s.vela.winner) <= 5) s.vela.phase = 2;
    s.turn = other(s.turn);
    if (!s.winner) {
      if (count(s.board, s.turn) === 0) s.winner = other(s.turn);
      else if (legalMoves(s).length === 0) s.winner = other(s.turn);
    }
    return s;
  }

  function newState(board, turn, label) {
    return { board: board, turn: turn || 'w', chain: null, log: [], current: null, winner: null, label: label || '', ai: null, vela: null };
  }

  /* Nouvelle partie de vela : winner = couleur du gagnant de la partie précédente.
     Le perdant commence. */
  function newVela(winner) {
    var s = newState(initialBoard(), other(winner));
    s.vela = { winner: winner, phase: 1 };
    return s;
  }

  /* Applique un coup écrit, par ex. "g2-f2-g3-f3" ou "b2-b3r" (a = approche, r = retrait).
     Renvoie { state, ok, error?, pendingChoice? } */
  function playNotation(state, text) {
    var tokens = String(text).toLowerCase().match(/[a-i][1-5][ar]?/g);
    if (!tokens || tokens.length < 1) return { ok: false, error: 'Coup illisible. Exemple : g2-f2-g3' };
    if (tokens.length < 2) {
      var only = parseSquare(tokens[0].slice(0, 2));
      if (state.board[only] !== state.turn) return { ok: false, error: name(only) + " n'est pas un pion du joueur qui a le trait.", path: [] };
      return { ok: false, incomplete: true, error: 'Indique la destination.', path: [only], captured: [] };
    }
    var s = state;
    var start = parseSquare(tokens[0].slice(0, 2));
    if (s.chain && s.chain.piece !== start) return { ok: false, error: 'Une chaîne est en cours avec le pion ' + name(s.chain.piece) + '.' };
    if (s.board[start] !== s.turn) return { ok: false, error: name(start) + " n'est pas un pion du joueur qui a le trait." };
    var cur = start, captured = [], path = [start];
    for (var k = 1; k < tokens.length; k++) {
      var to = parseSquare(tokens[k].slice(0, 2));
      var kind = tokens[k][2] === 'a' ? 'A' : tokens[k][2] === 'r' ? 'R' : null;
      if (k > 1 && (!s.chain || s.chain.piece !== cur || s.turn !== state.turn)) return { ok: false, error: 'La chaîne ne peut pas continuer après ' + name(cur) + '.' };
      var m = legalMoves(s).filter(function (x) { return x.from === cur && x.to === to; })[0];
      if (!m) return { ok: false, error: name(cur) + '-' + name(to) + " n'est pas un coup légal ici.", partial: s, captured: captured, path: path };
      var r = play(s, m, kind);
      if (r.needChoice) return { ok: true, state: s, pendingChoice: m, rest: tokens.slice(k + 1), captured: captured, path: path };
      s = r.state;
      captured = captured.concat(r.captured);
      path.push(to);
      cur = to;
    }
    var chainOpen = !!s.chain && s.turn === state.turn;
    if (s.chain) s = endTurn(s);
    return { ok: true, state: s, captured: captured, path: path, canContinue: chainOpen };
  }

  /* Texte de position, lisible et recopiable. */
  function exportText(state) {
    var w = [], b = [];
    state.board.forEach(function (x, i) { if (x === 'w') w.push(name(i)); if (x === 'b') b.push(name(i)); });
    var last = state.log.length ? state.log[state.log.length - 1] : null;
    return 'Fanorona | Trait : ' + (state.turn === 'w' ? 'Blancs' : 'Noirs') +
      ' | Blancs (' + w.length + ') : ' + w.join(' ') +
      ' | Noirs (' + b.length + ') : ' + b.join(' ') +
      (last ? ' | Dernier coup : ' + (last.player === 'w' ? 'Blancs ' : 'Noirs ') + last.text : '');
  }

  function importText(text) {
    var t = String(text);
    var mw = t.match(/Blancs\s*(?:\(\d+\))?\s*:\s*([a-i1-5\s]*)/i);
    var mb = t.match(/Noirs\s*(?:\(\d+\))?\s*:\s*([a-i1-5\s]*)/i);
    var mt = t.match(/Trait\s*:\s*(Blancs|Noirs)/i);
    if (!mw || !mb) return null;
    var w = mw[1].match(/[a-i][1-5]/gi) || [], b = mb[1].match(/[a-i][1-5]/gi) || [];
    return newState(boardFromLists(w, b), mt && /noirs/i.test(mt[1]) ? 'b' : 'w');
  }

  return {
    COLS: COLS, ROWS: ROWS, INITIAL: (COLS * ROWS - 1) / 2, LETTERS: LETTERS, idx: idx, col: col, row: row, strong: strong, name: name,
    parseSquare: parseSquare, initialBoard: initialBoard, boardFromLists: boardFromLists,
    legalMoves: legalMoves, play: play, endTurn: endTurn, newState: newState, cloneState: cloneState,
    playNotation: playNotation, newVela: newVela, velaActive: velaActive, exportText: exportText, importText: importText, count: count, isCapture: isCapture
  };
  }

  var api = create(9, 5);
  api.create = create;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Fanorona = api;
})(this);
