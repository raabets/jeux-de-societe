/* IA de fanorona : trois niveaux (facile, intermediaire, avance).
   Dépend de engine.js (window.Fanorona ou require). */
(function (root) {
  'use strict';
  var DEFAULT = (typeof module !== 'undefined' && module.exports) ? require('./engine.js') : root.Fanorona;
  var F = DEFAULT; // moteur courant (changé par choose selon la taille du plateau)

  /* Tous les tours complets possibles (une chaîne peut s'arrêter à chaque étape). */
  function turns(s) {
    var out = [];
    (function rec(st) {
      if (st.chain) out.push(F.endTurn(st));
      F.legalMoves(st).forEach(function (m) {
        var kinds = (m.approach.length && m.withdrawal.length) ? ['A', 'R'] : [null];
        kinds.forEach(function (k) {
          var r = F.play(st, m, k);
          if (r.state.chain && r.state.turn === st.turn) rec(r.state);
          else out.push(r.state);
        });
      });
    })(s);
    return out;
  }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  /* Matériel, plus un petit bonus pour la mobilité en fin de partie. */
  function evaluate(s, me) {
    if (s.winner) return s.winner === me ? 10000 : -10000;
    var opp = me === 'w' ? 'b' : 'w';
    return (F.count(s.board, me) - F.count(s.board, opp)) * 100;
  }

  function Timeout() { }

  function search(s, depth, me, alpha, beta, deadline) {
    if (deadline && Date.now() > deadline) throw new Timeout();
    if (s.winner || depth === 0) return evaluate(s, me);
    var ts = turns(s);
    if (!ts.length) return evaluate(s, me);
    var maxing = s.turn === me, best = maxing ? -Infinity : Infinity;
    // Les tours qui capturent le plus d'abord : meilleur élagage.
    var opp = s.turn === 'w' ? 'b' : 'w';
    ts.sort(function (a, b) { return F.count(a.board, opp) - F.count(b.board, opp); });
    for (var i = 0; i < ts.length; i++) {
      var v = search(ts[i], depth - 1, me, alpha, beta, deadline);
      if (maxing) { if (v > best) best = v; if (v > alpha) alpha = v; }
      else { if (v < best) best = v; if (v < beta) beta = v; }
      if (beta <= alpha) break;
    }
    // Préférer gagner vite et perdre tard.
    if (best > 5000) best -= 1; else if (best < -5000) best += 1;
    return best;
  }

  function bestAt(s, ts, depth, me, deadline) {
    var bestV = -Infinity, best = [];
    ts.forEach(function (t) {
      var v = search(t, depth - 1, me, -Infinity, Infinity, deadline);
      if (v > bestV) { bestV = v; best = [t]; } else if (v === bestV) best.push(t);
    });
    return best[Math.floor(Math.random() * best.length)];
  }

  var LEVELS = {
    facile: { label: 'facile' },
    intermediaire: { label: 'intermédiaire' },
    avance: { label: 'avancée' }
  };

  /* Choisit le tour de l'IA. Renvoie l'état après son tour. */
  function choose(state, level, engine) {
    F = engine || DEFAULT;
    var me = state.turn;
    var ts = shuffle(turns(state));
    if (!ts.length) return null;
    if (ts.length === 1) return ts[0];
    var opp = me === 'w' ? 'b' : 'w';
    if (level === 'facile') {
      // Joue souvent au hasard, prend parfois la plus grosse capture.
      if (Math.random() < 0.5) return ts[0];
      ts.sort(function (a, b) { return F.count(a.board, opp) - F.count(b.board, opp); });
      return ts[0];
    }
    if (level === 'intermediaire') return bestAt(state, ts, 2, me, 0);
    // Avancé : approfondissement progressif (profondeurs paires) dans un budget de temps.
    var deadline = Date.now() + 1500, pick = bestAt(state, ts, 2, me, 0);
    for (var d = 4; d <= 8; d += 2) {
      try { pick = bestAt(state, ts, d, me, deadline); } catch (e) { if (e instanceof Timeout) break; throw e; }
    }
    return pick;
  }

  var api = { choose: choose, turns: turns, LEVELS: LEVELS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FanoronaAI = api;
})(this);
