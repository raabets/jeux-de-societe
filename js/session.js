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
    if (root.Account) Account.sync(key, summary); // copie dans le compte si le joueur est connecté
  }
  function discard(key) {
    try { localStorage.removeItem(key); localStorage.removeItem(metaKey(key)); } catch (e) { }
    if (root.Account) Account.forget(key);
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
    if (root.Account) Account.cloudNewer(opts.key).then(function (r) {
      if (!r) return;
      var d = new Date(r.updated_at);
      dialog('Partie plus récente dans ton compte',
        'Ton compte contient une partie plus récente' + (r.summary ? ' (' + r.summary + ')' : '') + ', enregistrée ' + when(d.getTime()) + ', sans doute sur un autre appareil.', [
          { label: 'Reprendre la partie du compte', primary: true, action: function () {
            try {
              localStorage.setItem(opts.key, JSON.stringify(r.data));
              localStorage.setItem(metaKey(opts.key), JSON.stringify({ at: d.getTime(), summary: r.summary || '' }));
            } catch (e) { }
            location.reload();
          } },
          { label: 'Garder celle de cet appareil' }
        ]);
    });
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
    function leave(dest) {
      if (opts.inProgress && !opts.inProgress()) { location.href = dest; return; }
      dialog('Quitter la partie', 'Veux-tu enregistrer la partie pour la reprendre plus tard ?', [
        { label: 'Enregistrer et quitter', primary: true, action: function () { if (opts.save) opts.save(); location.href = dest; } },
        { label: 'Quitter sans enregistrer', danger: true, action: function () { if (opts.beforeDiscard) opts.beforeDiscard(); discard(opts.key); location.href = dest; } },
        { label: 'Rester' }
      ]);
    }
    if (opts.button) opts.button.addEventListener('click', function () { leave(opts.home); });

    // Menu, fil d'Ariane, compte : quitter la page pendant une partie passe par la même question.
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || a.target === '_blank') return;
      if (!a.closest('header.top, footer, .crumbs, .sitenav, .more')) return;
      var href = a.getAttribute('href');
      if (!href || href.charAt(0) === '#') return;
      if (!opts.inProgress || !opts.inProgress()) return;
      e.preventDefault();
      leave(a.href);
    }, true);

    // Même partie ouverte dans un autre onglet du navigateur : prévenir au lieu d'écraser en silence.
    var warned = false;
    window.addEventListener('storage', function (e) {
      if (e.key !== opts.key || warned) return;
      warned = true;
      dialog('Partie modifiée dans un autre onglet',
        e.newValue === null ? 'Cette partie a été supprimée dans un autre onglet.' :
          'Cette partie a été jouée dans un autre onglet. Recharge la page pour la suivre ici ; sinon, ton prochain coup remplacera la sauvegarde de l’autre onglet.', [
          { label: 'Recharger la page', primary: true, action: function () { location.reload(); } },
          { label: 'Continuer ici', action: function () { warned = false; } }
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
