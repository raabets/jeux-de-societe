/* Avatars des joueurs (SVG dessinés, sans photo) et bandeau des joueurs. */
(function (root) {
  'use strict';
  var HUMAN = ['#2563eb', '#0891b2', '#7c3aed', '#0d9488'];
  var AI = { facile: '#93c5fd', intermediaire: '#3b82f6', avance: '#1e3a8a' };

  /* kind : 'human' ou 'ai' ; seed : numéro du joueur (couleur) ; level : niveau de l'IA. */
  function svg(kind, seed, level, size) {
    size = size || 36;
    var bg, body;
    if (kind === 'ai') {
      bg = AI[level] || AI.intermediaire;
      // Tête de robot : antenne, visage, yeux, bouche
      body = '<line x1="20" y1="7" x2="20" y2="11" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="20" cy="6" r="2" fill="#fff"/>' +
        '<rect x="10" y="11" width="20" height="17" rx="5" fill="#fff"/>' +
        '<circle cx="15.5" cy="18.5" r="2.4" fill="' + bg + '"/><circle cx="24.5" cy="18.5" r="2.4" fill="' + bg + '"/>' +
        '<rect x="15" y="23.5" width="10" height="2" rx="1" fill="' + bg + '"/>' +
        '<rect x="7" y="16" width="3" height="6" rx="1.5" fill="#fff"/><rect x="30" y="16" width="3" height="6" rx="1.5" fill="#fff"/>';
    } else {
      bg = HUMAN[(seed || 0) % HUMAN.length];
      // Silhouette : tête et épaules
      body = '<circle cx="20" cy="15.5" r="6.5" fill="#fff"/><path d="M8 34c1.5-7 6.5-10.5 12-10.5S30.5 27 32 34" fill="#fff"/>';
    }
    return '<svg class="avatar" width="' + size + '" height="' + size + '" viewBox="0 0 40 40" aria-hidden="true">' +
      '<defs><clipPath id="av' + seed + kind + '"><circle cx="20" cy="20" r="20"/></clipPath></defs>' +
      '<g clip-path="url(#av' + seed + kind + ')"><rect width="40" height="40" fill="' + bg + '"/>' + body + '</g></svg>';
  }

  /* Bandeau de deux joueurs (jeux à deux) : players = [{ name, kind, level, color: 'w'|'b' }], active = 'w'|'b'. */
  function strip(container, players, active) {
    if (!container) return;
    container.innerHTML = players.map(function (p, i) {
      return '<div class="pchip' + (p.color === active ? ' active' : '') + '">' + svg(p.kind, i, p.level, 40) +
        '<div><div class="pname">' + esc(p.name) + '</div><div class="pside"><span class="dot ' + (p.color === 'w' ? 'white' : 'black') + '"></span>' +
        (p.color === 'w' ? 'Blancs' : 'Noirs') + '</div></div></div>';
    }).join('<span class="vs">contre</span>');
  }
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* Joueurs d'un jeu à deux selon le mode (ai = { color, level } ou null). */
  function duel(ai) {
    if (!ai && root.Online && Online.active()) return Online.duel();
    var L = { facile: 'IA facile', intermediaire: 'IA intermédiaire', avance: 'IA avancée' };
    if (!ai) return [{ name: 'Joueur 1', kind: 'human', color: 'w' }, { name: 'Joueur 2', kind: 'human', color: 'b' }];
    var me = { name: (root.Account && Account.pseudo && Account.pseudo()) || 'Toi', kind: 'human', color: ai.color === 'w' ? 'b' : 'w' };
    var bot = { name: L[ai.level] || 'IA', kind: 'ai', level: ai.level, color: ai.color };
    return me.color === 'w' ? [me, bot] : [bot, me];
  }

  root.Avatar = { svg: svg, strip: strip, duel: duel };
})(this);
