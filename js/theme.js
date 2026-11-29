/* Mode jour / nuit / automatique, commun à toutes les pages.
   Chargé dans <head> pour appliquer le thème avant l'affichage. */
(function () {
  'use strict';
  var KEY = 'jeux-theme';
  function get() { try { return localStorage.getItem(KEY) || 'auto'; } catch (e) { return 'auto'; } }
  function apply(mode) {
    if (mode === 'light' || mode === 'dark') document.documentElement.setAttribute('data-mode', mode);
    else document.documentElement.removeAttribute('data-mode');
  }
  apply(get());
  /* Racine du site, déduite de l'adresse de ce script (js/theme.js ou ../js/theme.js). */
  var me = document.currentScript && document.currentScript.getAttribute('src') || 'js/theme.js';
  var ROOT = me.replace(/js\/theme\.js.*$/, '');

  document.addEventListener('DOMContentLoaded', function () {
    var header = document.querySelector('header.top');
    if (!header) return;
    // Barre de navigation entre les pages
    var here = location.pathname.replace(/\\/g, '/');
    var links = [['index.html', 'Accueil', /\/(index\.html)?$/], ['fanorona/index.html', 'Fanorona', /\/fanorona\//],
      ['echecs/index.html', 'Échecs', /\/echecs\//], ['domino/index.html', 'Domino', /\/domino\//], ['regles.html', 'Règles', /regles\.html$/]];
    var nav = document.createElement('nav');
    nav.className = 'sitenav'; nav.setAttribute('aria-label', 'Navigation');
    var current = -1;
    links.forEach(function (l, i) { if (current < 0 && i > 0 && l[2].test(here)) current = i; });
    if (current < 0 && links[0][2].test(here.replace(/\/(fanorona|echecs|domino)\/.*$/, '/x'))) current = 0;
    links.forEach(function (l, i) {
      var a = document.createElement('a');
      a.href = ROOT + l[0]; a.textContent = l[1];
      if (i === current) a.setAttribute('aria-current', 'page');
      nav.appendChild(a);
    });
    header.appendChild(nav);
    var box = document.createElement('div');
    box.className = 'theme';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Thème');
    [['light', '☀ Jour'], ['auto', 'Auto'], ['dark', '☾ Nuit']].forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button'; b.dataset.mode = o[0]; b.textContent = o[1];
      b.title = o[0] === 'auto' ? 'Suit le réglage de ton appareil' : (o[0] === 'dark' ? 'Mode nuit' : 'Mode jour');
      b.addEventListener('click', function () {
        try { localStorage.setItem(KEY, o[0]); } catch (e) { }
        apply(o[0]); sync();
      });
      box.appendChild(b);
    });
    function sync() {
      var m = get();
      box.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.mode === m ? 'true' : 'false'); });
    }
    sync();
    header.appendChild(box);
  });
})();
