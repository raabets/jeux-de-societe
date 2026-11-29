/* Quitter une partie (avec ou sans enregistrement) et la reprendre au retour.
   Commun à tous les jeux. */
(function (root) {
  'use strict';

  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstChild; }
  function metaKey(key) { return key + ':meta'; }
  function getMeta(key) { try { return JSON.parse(localStorage.getItem(metaKey(key)) || 'null'); } catch (e) { return null; } }

  /* À appeler à chaque sauvegarde : garde la date et un court résumé. */
  function stamp(key, summary) {
    try { localStorage.setItem(metaKey(key), JSON.stringify({ at: Date.now(), summary: summary || '' })); } catch (e) { }
  }
  function discard(key) {
    try { localStorage.removeItem(key); localStorage.removeItem(metaKey(key)); } catch (e) { }
  }

  function when(ts) {
    if (!ts) return '';
    var d = new Date(ts), now = new Date(), pad = function (n) { return (n < 10 ? '0' : '') + n; };
    var day = d.toDateString() === now.toDateString() ? "aujourd'hui" : 'le ' + pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
    return day + ' à ' + pad(d.getHours()) + 'h' + pad(d.getMinutes());
  }

  function dialog(title, text, buttons) {
    var box = el('<div class="overlay session"><div class="overlay-card"><button type="button" class="xclose" aria-label="Fermer">\u00D7</button><h2></h2><p class="sess-text"></p><div class="actions"></div></div></div>');
    box.querySelector('.xclose').addEventListener('click', function () { box.remove(); });
    box.querySelector('h2').textContent = title;
    box.querySelector('.sess-text').textContent = text;
    var bar = box.querySelector('.actions');
    buttons.forEach(function (b) {
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : '');
      btn.textContent = b.label;
      btn.addEventListener('click', function () { box.remove(); if (b.action) b.action(); });
      bar.appendChild(btn);
    });
    document.body.appendChild(box);
    // Le focus va sur la fenêtre, pas sur un bouton : une touche Entrée encore
    // en cours (coup saisi au clavier) ne doit pas déclencher un choix.
    var card = box.querySelector('.overlay-card');
    card.setAttribute('tabindex', '-1'); card.focus();
    return box;
  }

  /* Au chargement : si une partie en cours est enregistrée, proposer de la reprendre.
     opts = { key, inProgress: bool, onNew: function } */
  function offerResume(opts) {
    if (!opts.inProgress) return;
    var m = getMeta(opts.key);
    var text = 'Tu as une partie enregistrée' + (m && m.at ? ' ' + when(m.at) : '') + (m && m.summary ? ' : ' + m.summary : '') + '.';
    dialog('Reprendre la partie ?', text, [
      { label: 'Reprendre la partie', primary: true },
      { label: 'Nouvelle partie', action: function () { discard(opts.key); opts.onNew(); } }
    ]);
  }

  /* Bouton Quitter : enregistrer et quitter, quitter sans enregistrer, ou rester.
     opts = { key, button, home, save: function, inProgress: function -> bool } */
  function bindQuit(opts) {
    var btn = opts.button;
    if (!btn) return;
    btn.addEventListener('click', function () {
      if (opts.inProgress && !opts.inProgress()) { location.href = opts.home; return; }
      dialog('Quitter la partie', 'Veux-tu enregistrer la partie pour la reprendre plus tard ?', [
        { label: 'Enregistrer et quitter', primary: true, action: function () { if (opts.save) opts.save(); location.href = opts.home; } },
        { label: 'Quitter sans enregistrer', danger: true, action: function () { if (opts.beforeDiscard) opts.beforeDiscard(); discard(opts.key); location.href = opts.home; } },
        { label: 'Rester' }
      ]);
    });
  }

  /* Fin de partie : choix communs à tous les jeux.
     opts = { key, home, title, text, save, onNew, onReplay, extra: [{ label, action }] } */
  function endDialog(opts) {
    var buttons = [{ label: opts.newLabel || 'Nouvelle partie', primary: true, action: opts.onNew }];
    (opts.extra || []).forEach(function (b) { buttons.push(b); });
    if (opts.onReplay) buttons.push({ label: 'Revoir la partie', action: opts.onReplay });
    // Partie finie : rien à enregistrer, on quitte simplement.
    buttons.push({ label: 'Quitter', danger: true, action: function () { discard(opts.key); location.href = opts.home; } });
    return dialog(opts.title, opts.text || '', buttons);
  }

  root.Session = { stamp: stamp, discard: discard, offerResume: offerResume, bindQuit: bindQuit, endDialog: endDialog, dialog: dialog };
})(this);
