/* Bilan des parties contre l'IA, par jeu et par niveau, gardé dans le navigateur. */
(function (root) {
  'use strict';
  var KEY = 'jeux-bilan-v1';
  var LEVELS = [['facile', 'Facile'], ['intermediaire', 'Intermédiaire'], ['avance', 'Avancée']];
  function read() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
  function write(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { } }

  /* result : 'win' (le joueur gagne), 'loss' ou 'draw'. */
  function record(game, level, result) {
    var d = read();
    d[game] = d[game] || {};
    var s = d[game][level] = d[game][level] || { win: 0, loss: 0, draw: 0 };
    s[result] = (s[result] || 0) + 1;
    write(d);
    if (root.Account) Account.syncStats();
  }

  var last = null;
  root.addEventListener('jeux-stats', function () { if (last) render(last[0], last[1]); });
  function render(container, game) {
    if (!container) return;
    last = [container, game];
    var d = read()[game] || {}, rows = '', any = false;
    LEVELS.forEach(function (l) {
      var s = d[l[0]] || { win: 0, loss: 0, draw: 0 };
      if (s.win + s.loss + s.draw) any = true;
      rows += '<tr><td>' + l[1] + '</td><td>' + s.win + '</td><td>' + s.draw + '</td><td>' + s.loss + '</td></tr>';
    });
    container.innerHTML = any
      ? '<table class="stats"><thead><tr><th>Niveau</th><th>Victoires</th><th>Nulles</th><th>Défaites</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<button type="button" class="linkbtn" data-reset>Remettre à zéro</button>'
      : '<p class="hint">Aucune partie terminée contre l’IA pour l’instant.</p>';
    var btn = container.querySelector('[data-reset]');
    if (btn) btn.addEventListener('click', function () {
      if (btn.dataset.confirm) { var all = read(); delete all[game]; write(all); render(container, game); }
      else { btn.dataset.confirm = '1'; btn.textContent = 'Confirmer la remise à zéro'; }
    });
  }

  root.Bilan = { record: record, render: render };
})(this);
