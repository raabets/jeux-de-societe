/* Barre de relecture commune : revoir une partie coup par coup sur le plateau. */
(function (root) {
  'use strict';
  var bar = null, timer = null, cfg = null, k = 0;

  function stop() { clearInterval(timer); timer = null; if (bar) bar.querySelector('[data-a=play]').textContent = 'Lecture'; }
  function go(n) {
    k = Math.max(0, Math.min(cfg.count - 1, n));
    bar.querySelector('input').value = k;
    bar.querySelector('.rb-text').textContent = 'Étape ' + (k + 1) + ' / ' + cfg.count + (cfg.label ? ' : ' + cfg.label(k) : '');
    cfg.show(k);
  }

  /* opts = { anchor: élément après lequel placer la barre, count, start, label(k), show(k), close() } */
  function open(opts) {
    close(true);
    cfg = opts;
    bar = document.createElement('div');
    bar.className = 'replay-bar';
    bar.innerHTML = '<div class="rb-head"><strong>Revoir la partie</strong><span class="rb-text"></span></div>' +
      '<input type="range" min="0" max="' + (opts.count - 1) + '" value="0" aria-label="Étape">' +
      '<div class="actions">' +
      '<button class="btn" data-a="first" aria-label="Début">⏮</button>' +
      '<button class="btn" data-a="prev" aria-label="Précédent">◀</button>' +
      '<button class="btn primary" data-a="play">Lecture</button>' +
      '<button class="btn" data-a="next" aria-label="Suivant">▶</button>' +
      '<button class="btn" data-a="last" aria-label="Fin">⏭</button>' +
      '<button class="btn quit" data-a="close">Fermer la relecture</button></div>';
    opts.anchor.parentNode.insertBefore(bar, opts.anchor.nextSibling);
    bar.addEventListener('click', function (e) {
      var a = e.target.dataset && e.target.dataset.a;
      if (!a) return;
      if (a === 'play') {
        if (timer) { stop(); return; }
        if (k >= cfg.count - 1) go(0);
        e.target.textContent = 'Pause';
        timer = setInterval(function () { if (k >= cfg.count - 1) { stop(); return; } go(k + 1); }, 900);
        return;
      }
      stop();
      if (a === 'first') go(0);
      if (a === 'prev') go(k - 1);
      if (a === 'next') go(k + 1);
      if (a === 'last') go(cfg.count - 1);
      if (a === 'close') close();
    });
    bar.querySelector('input').addEventListener('input', function (e) { stop(); go(+e.target.value); });
    document.body.classList.add('replaying');
    go(opts.start === undefined ? 0 : opts.start);
  }

  function close(silent) {
    stop();
    if (bar) { bar.remove(); bar = null; }
    document.body.classList.remove('replaying');
    if (!silent && cfg && cfg.close) cfg.close();
  }
  function active() { return !!bar; }

  root.Replay = { open: open, close: close, active: active };
})(this);
