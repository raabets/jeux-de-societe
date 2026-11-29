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
  document.addEventListener('DOMContentLoaded', function () {
    var header = document.querySelector('header.top');
    if (!header) return;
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
