/* Domino double-six (28 dominos) : moteur et IA.
   2 à 4 joueurs, jeu bloqué ou avec pioche, 5 ou 7 dominos par joueur,
   manches jusqu'à un score cible. */
(function (root) {
  'use strict';

  function fullSet() {
    var s = [];
    for (var a = 0; a <= 6; a++) for (var b = a; b <= 6; b++) s.push([a, b]);
    return s;
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function pips(t) { return t[0] + t[1]; }
  function handPips(h) { return h.reduce(function (s, t) { return s + pips(t); }, 0); }
  function isDouble(t) { return t[0] === t[1]; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* config : { players: [{ name, type: 'human'|'ai', level }], mode: 'bloque'|'pioche', handSize: 5|7, target } */
  function newMatch(config) {
    var s = {
      config: config, round: 0, matchWinner: null, log: [],
      players: config.players.map(function (p) { return { name: p.name, type: p.type, level: p.level || null, hand: [], score: 0, cannot: [] }; })
    };
    return newRound(s);
  }

  function newRound(prev) {
    var s = clone(prev), deck = shuffle(fullSet()), n = s.players.length;
    s.round++;
    s.players.forEach(function (p) { p.hand = deck.splice(0, s.config.handSize); p.cannot = []; });
    s.stock = s.config.mode === 'pioche' ? deck : [];
    s.asleep = s.config.mode === 'pioche' ? 0 : deck.length; // dominos écartés en jeu bloqué
    s.line = []; s.passes = 0; s.roundResult = null; s.drew = 0;
    s.log = [];
    // Celui qui a le double le plus fort commence (sinon le domino le plus fort).
    var best = -1, who = 0;
    s.players.forEach(function (p, i) {
      p.hand.forEach(function (t) {
        var v = isDouble(t) ? 100 + t[0] : pips(t) * 10 + Math.max(t[0], t[1]) - 50;
        if (v > best) { best = v; who = i; }
      });
    });
    s.turn = who;
    s.log.push({ who: -1, text: 'Manche ' + s.round + ' : ' + s.players[who].name + ' commence.' });
    return s;
  }

  function ends(s) { return s.line.length ? [s.line[0].l, s.line[s.line.length - 1].r] : null; }

  /* Coups possibles pour le joueur au trait : { i (indice dans la main), side: 'L'|'R' }. */
  function legal(s, who) {
    var p = s.players[who === undefined ? s.turn : who], e = ends(s), out = [];
    p.hand.forEach(function (t, i) {
      if (!e) { out.push({ i: i, side: 'R' }); return; }
      if (t[0] === e[0] || t[1] === e[0]) out.push({ i: i, side: 'L' });
      if ((t[0] === e[1] || t[1] === e[1]) && !(e[0] === e[1] && out.length && out[out.length - 1].i === i)) out.push({ i: i, side: 'R' });
    });
    return out;
  }

  function canDraw(s) { return s.config.mode === 'pioche' && s.stock.length > 0 && !legal(s).length && !s.roundResult; }
  function mustPass(s) { return !s.roundResult && !legal(s).length && !canDraw(s); }

  function tileText(t) { return t[0] + '|' + t[1]; }

  function play(prev, mv) {
    var s = clone(prev), p = s.players[s.turn], t = p.hand[mv.i], e = ends(s);
    p.hand.splice(mv.i, 1);
    var piece;
    if (!e) piece = { l: t[0], r: t[1] };
    else if (mv.side === 'L') piece = t[1] === e[0] ? { l: t[0], r: t[1] } : { l: t[1], r: t[0] };
    else piece = t[0] === e[1] ? { l: t[0], r: t[1] } : { l: t[1], r: t[0] };
    piece.d = piece.l === piece.r;
    if (mv.side === 'L' && e) s.line.unshift(piece); else s.line.push(piece);
    s.passes = 0; s.drew = 0;
    s.log.push({ who: s.turn, text: p.name + ' pose ' + tileText(t) + (e ? (mv.side === 'L' ? ' au début' : ' à la fin') : '') });
    if (!p.hand.length) return endRound(s, s.turn, 'domino');
    s.turn = (s.turn + 1) % s.players.length;
    return s;
  }

  function draw(prev) {
    var s = clone(prev), p = s.players[s.turn];
    p.hand.push(s.stock.pop());
    s.drew++;
    if (s.drew === 1) s.log.push({ who: s.turn, text: p.name + ' pioche' });
    else s.log[s.log.length - 1].text = p.name + ' pioche (' + s.drew + ')';
    return s;
  }

  function pass(prev) {
    var s = clone(prev), p = s.players[s.turn], e = ends(s);
    if (e) e.forEach(function (v) { if (p.cannot.indexOf(v) < 0) p.cannot.push(v); });
    s.log.push({ who: s.turn, text: p.name + ' passe' });
    s.passes++; s.drew = 0;
    if (s.passes >= s.players.length) {
      // Jeu bloqué : le plus petit total gagne.
      var min = Infinity, winners = [];
      s.players.forEach(function (q, i) { var v = handPips(q.hand); if (v < min) { min = v; winners = [i]; } else if (v === min) winners.push(i); });
      return endRound(s, winners.length === 1 ? winners[0] : -1, 'bloque');
    }
    s.turn = (s.turn + 1) % s.players.length;
    return s;
  }

  function endRound(s, winner, reason) {
    var points = 0;
    if (winner >= 0) s.players.forEach(function (q, i) { if (i !== winner) points += handPips(q.hand); });
    if (winner >= 0) s.players[winner].score += points;
    s.roundResult = { winner: winner, reason: reason, points: points };
    s.log.push({ who: -1, text: winner < 0 ? 'Jeu bloqué, égalité : personne ne marque.' :
      s.players[winner].name + (reason === 'domino' ? ' a posé tous ses dominos' : ' a le moins de points (jeu bloqué)') + ' et marque ' + points + '.' });
    var top = null;
    s.players.forEach(function (q, i) { if (q.score >= s.config.target && (top === null || q.score > s.players[top].score)) top = i; });
    if (top !== null) s.matchWinner = top;
    return s;
  }

  /* ---------- IA ---------- */
  function choose(s, level) {
    var mvs = legal(s);
    if (!mvs.length) return null;
    if (level === 'facile') return mvs[Math.floor(Math.random() * mvs.length)];
    var me = s.players[s.turn], e = ends(s), n = s.players.length, next = s.players[(s.turn + 1) % n];
    var best = -Infinity, pick = mvs[0];
    mvs.forEach(function (mv) {
      var t = me.hand[mv.i], v = pips(t) + (isDouble(t) ? 6 : 0);
      if (level === 'avance') {
        // Nouveaux bouts après le coup
        var ne;
        if (!e) ne = [t[0], t[1]];
        else if (mv.side === 'L') ne = [t[0] === e[0] ? t[1] : t[0], e[1]];
        else ne = [e[0], t[0] === e[1] ? t[1] : t[0]];
        // Garder de la souplesse : combien de mes dominos restants pourront encore se poser
        var rest = me.hand.filter(function (x, k) { return k !== mv.i; });
        var flex = rest.filter(function (x) { return x[0] === ne[0] || x[1] === ne[0] || x[0] === ne[1] || x[1] === ne[1]; }).length;
        v += flex * 3;
        // Gêner l'adversaire suivant : il a déjà passé sur ces valeurs
        if (next.cannot.indexOf(ne[0]) >= 0) v += 5;
        if (next.cannot.indexOf(ne[1]) >= 0) v += 5;
        if (next.cannot.indexOf(ne[0]) >= 0 && next.cannot.indexOf(ne[1]) >= 0) v += 10;
        // Valeurs dont je tiens beaucoup de dominos : les adversaires en ont moins
        var mine = [0, 0, 0, 0, 0, 0, 0];
        rest.forEach(function (x) { mine[x[0]]++; if (x[1] !== x[0]) mine[x[1]]++; });
        v += (mine[ne[0]] + mine[ne[1]]);
        // Fin de manche proche : se débarrasser des gros dominos
        if (rest.length <= 2) v += pips(t);
      }
      v += Math.random() * 0.5;
      if (v > best) { best = v; pick = mv; }
    });
    return pick;
  }

  var api = {
    fullSet: fullSet, newMatch: newMatch, newRound: newRound, ends: ends, legal: legal, play: play, draw: draw, pass: pass,
    canDraw: canDraw, mustPass: mustPass, choose: choose, handPips: handPips, pips: pips, tileText: tileText
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Domino = api;
})(this);
