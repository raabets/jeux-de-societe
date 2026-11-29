/* Une phrase par niveau d'IA, mise à jour quand on change d'adversaire.
   Les comparaisons viennent de parties jouées entre les niveaux. */
(function () {
  'use strict';
  var TXT = {
    '': { all: 'Deux joueurs sur le même appareil, chacun son tour.' },
    facile: { all: 'IA facile : joue souvent au hasard. Idéale pour apprendre les règles.' },
    intermediaire: { all: 'IA intermédiaire : regarde ta réponse avant de jouer et évite les pièges simples.' },
    avance: {
      all: 'IA avancée : calcule plusieurs coups d’avance. Dans nos essais, elle bat nettement les niveaux inférieurs.',
      echecs: 'IA avancée : calcule plusieurs coups d’avance et réfléchit environ 2 secondes par coup. Dans nos essais, elle bat nettement les niveaux inférieurs.',
      telo: 'IA avancée : calcule la partie presque jusqu’au bout. Avec les Blancs, elle ne perd pas.'
    }
  };
  function update() {
    var sel = document.getElementById('opponent'), out = document.getElementById('levelHint');
    if (!sel || !out) return;
    var t = TXT[sel.value] || TXT[''];
    out.textContent = t[out.dataset.game] || t.all;
  }
  document.addEventListener('DOMContentLoaded', function () {
    var sel = document.getElementById('opponent');
    if (!sel) return;
    sel.addEventListener('change', update);
    // Les jeux règlent la liste au chargement et à chaque nouvelle partie : on suit ces changements.
    setTimeout(update, 0);
    document.addEventListener('click', function () { setTimeout(update, 0); });
  });
})();
