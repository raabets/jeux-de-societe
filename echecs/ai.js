/* IA d'échecs : trois niveaux, sur la base de chess.js (génération des coups légaux). */
(function (root) {
  'use strict';
  var VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  /* Tables de position (du point de vue des Blancs, rangée 8 en premier). */
  var PST = {
    p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
      0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
      -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
      -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
    r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
    q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
      0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
    k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
      -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20]
  };

  /* Évaluation du point de vue du joueur au trait (plateau interne 0x88 de chess.js). */
  function evaluate(F) {
    var b = F.board(), score = 0;
    for (var i = 0; i < 120; i++) {
      if (i & 0x88) { i += 7; continue; }
      var p = b[i];
      if (!p) continue;
      var r = i >> 4, c = i & 15;
      var v = VAL[p.type] + PST[p.type][p.color === 'w' ? r * 8 + c : (7 - r) * 8 + c];
      score += p.color === 'w' ? v : -v;
    }
    return F.turn() === 'w' ? score : -score;
  }

  function mvv(m) { return (m.captured ? 10 * VAL[m.captured] - VAL[m.piece] + 1000 : 0) + (m.promotion ? 900 : 0); }
  function order(moves, first) {
    for (var i = 0; i < moves.length; i++) moves[i]._s = mvv(moves[i]) + (first && moves[i].from === first.from && moves[i].to === first.to && moves[i].promotion === first.promotion ? 100000 : 0);
    return moves.sort(function (a, b) { return b._s - a._s; });
  }

  var MATE = 100000, nodes = 0, deadline = 0;
  function Timeout() { }
  function tick() { if ((++nodes & 2047) === 0 && deadline && Date.now() > deadline) throw new Timeout(); }

  /* Recherche de tranquillité : on prolonge sur les captures pour éviter l'effet d'horizon. */
  function quiesce(F, alpha, beta, qd) {
    tick();
    var stand = evaluate(F);
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (qd === 0) return stand;
    var caps = order(F.moves().filter(function (m) { return m.captured || m.promotion; }));
    for (var i = 0; i < caps.length; i++) {
      F.make(caps[i]);
      var v = -quiesce(F, -beta, -alpha, qd - 1);
      F.undo();
      if (v >= beta) return v;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }

  function negamax(F, depth, alpha, beta, ply) {
    tick();
    var moves = F.moves();
    if (!moves.length) return F.inCheck() ? -MATE + ply : 0;
    if (depth === 0) return quiesce(F, alpha, beta, 6);
    order(moves);
    var best = -Infinity;
    for (var i = 0; i < moves.length; i++) {
      F.make(moves[i]);
      var v = -negamax(F, depth - 1, -beta, -alpha, ply + 1);
      F.undo();
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return best;
  }

  function searchRoot(F, depth, moves) {
    var bestV = -Infinity, best = [];
    for (var i = 0; i < moves.length; i++) {
      F.make(moves[i]);
      var v = -negamax(F, depth - 1, -Infinity, -bestV + 1, 1);
      F.undo();
      if (v > bestV) { bestV = v; best = [moves[i]]; } else if (v === bestV) best.push(moves[i]);
    }
    return { move: best[Math.floor(Math.random() * best.length)], score: bestV };
  }

  /* Renvoie un coup au format { from, to, promotion } pour la position fen donnée. */
  function choose(fen, level) {
    var Chess = root.Chess || require('./chess.js').Chess;
    var F = new Chess(fen).fast;
    var moves = F.moves();
    if (!moves.length) return null;
    moves.sort(function () { return Math.random() - 0.5; });
    nodes = 0; deadline = 0;
    var pick;
    if (level === 'facile') {
      // Souvent au hasard, sinon le meilleur coup à un demi-coup.
      pick = Math.random() < 0.5 ? moves[0] : searchRoot(F, 1, moves).move;
    } else if (level === 'intermediaire') {
      pick = searchRoot(F, 2, order(moves)).move;
    } else {
      // Avancé : approfondissement progressif dans un budget de temps.
      pick = searchRoot(F, 2, order(moves)).move;
      deadline = Date.now() + 2000;
      for (var d = 3; d <= 8; d++) {
        try {
          var r = searchRoot(F, d, order(moves, pick));
          pick = r.move;
          if (r.score > MATE / 2) break; // mat trouvé
        } catch (e) { if (e instanceof Timeout) break; throw e; }
      }
      deadline = 0;
    }
    return { from: F.algebraic(pick.from), to: F.algebraic(pick.to), promotion: pick.promotion };
  }

  var api = { choose: choose, evaluate: evaluate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ChessAI = api;
})(this);
