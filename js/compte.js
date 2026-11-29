/* Page « Mon compte » : connexion, inscription, mot de passe, parties enregistrées. */
(function () {
  'use strict';
  var el = function (id) { return document.getElementById(id); };
  var recovering = false;

  function show(id) {
    ['notConfigured', 'loading', 'loggedOut', 'recovery', 'loggedIn'].forEach(function (k) { el(k).hidden = k !== id; });
  }
  function msg(id, text, ok) { var m = el(id); m.textContent = text; m.hidden = !text; m.className = 'form-msg' + (ok ? ' ok' : text ? ' bad' : ''); }
  function busy(form, on) { form.querySelectorAll('button, input').forEach(function (x) { x.disabled = on; }); }
  function tab(name) {
    document.querySelectorAll('.auth-form[data-panel]').forEach(function (f) { f.hidden = f.dataset.panel !== name; });
    document.querySelectorAll('.tabs [data-tab]').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.tab === name ? 'true' : 'false'); });
    msg('authMsg', '');
  }
  function when(ts) {
    var d = new Date(ts), pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' à ' + pad(d.getHours()) + 'h' + pad(d.getMinutes());
  }

  function render() {
    if (!Account.configured()) { show('notConfigured'); return; }
    if (recovering) { show('recovery'); return; }
    var u = Account.user();
    if (!u) { show('loggedOut'); return; }
    show('loggedIn');
    el('hello').textContent = 'Bonjour ' + Account.pseudo();
    el('profEmail').textContent = u.email;
    el('profAvatar').innerHTML = window.Avatar ? Avatar.svg('human', 0, null, 48) : '';
    el('pseudoForm').pseudo.value = Account.pseudo();
    loadGames();
  }

  function loadGames() {
    var box = el('games');
    box.innerHTML = '<p class="muted">Chargement…</p>';
    Account.listGames().then(function (rows) {
      if (!rows.length) { box.innerHTML = '<p class="muted">Aucune partie enregistrée pour l’instant. Lance un jeu : tes parties en cours s’enregistrent automatiquement.</p>'; return; }
      box.innerHTML = '';
      rows.forEach(function (r) {
        var g = Account.GAMES[r.game] || { name: r.game, url: 'index.html' };
        var row = document.createElement('div');
        row.className = 'saved-row';
        row.innerHTML = '<div><strong></strong><p class="muted"></p></div><div class="row"><button class="btn primary" data-a="resume">Reprendre</button><button class="btn danger" data-a="del">Supprimer</button></div>';
        row.querySelector('strong').textContent = g.name;
        row.querySelector('p').textContent = (r.summary ? r.summary + ' · ' : '') + 'enregistrée le ' + when(r.updated_at);
        row.querySelector('[data-a=resume]').addEventListener('click', function () { resume(r.game, g.url); });
        var del = row.querySelector('[data-a=del]');
        del.addEventListener('click', function () {
          if (!del.dataset.confirm) { del.dataset.confirm = '1'; del.textContent = 'Confirmer'; return; }
          Account.deleteGame(r.game).then(loadGames, function (e) { msg('profMsg', Account.error(e)); });
        });
        box.appendChild(row);
      });
    }, function (e) { box.innerHTML = ''; var p = document.createElement('p'); p.className = 'form-msg bad'; p.textContent = Account.error(e); box.appendChild(p); });
  }

  /* Reprendre : la partie du compte remplace la sauvegarde de ce navigateur, puis on ouvre le jeu. */
  function resume(game, url) {
    Account.loadGame(game).then(function (r) {
      if (!r) return;
      try {
        localStorage.setItem(game, JSON.stringify(r.data));
        localStorage.setItem(game + ':meta', JSON.stringify({ at: new Date(r.updated_at).getTime(), summary: r.summary || '' }));
      } catch (e) { }
      location.href = url;
    }, function (e) { msg('profMsg', Account.error(e)); });
  }

  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('.tabs [data-tab]').forEach(function (b) { b.addEventListener('click', function () { tab(b.dataset.tab); }); });
    el('toForgot').addEventListener('click', function () { tab('forgot'); });
    document.querySelector('[data-back]').addEventListener('click', function () { tab('login'); });

    el('loginForm').addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target; busy(f, true); msg('authMsg', '');
      Account.signIn(f.email.value.trim(), f.password.value).then(function () { busy(f, false); render(); },
        function (er) { busy(f, false); msg('authMsg', Account.error(er)); });
    });
    el('signupForm').addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target;
      if (f.password.value !== f.password2.value) { msg('authMsg', 'Les deux mots de passe ne sont pas identiques.'); return; }
      busy(f, true); msg('authMsg', '');
      Account.signUp(f.email.value.trim(), f.password.value, f.pseudo.value.trim()).then(function (d) {
        busy(f, false);
        if (d && d.session) { render(); return; }
        f.reset(); tab('login');
        msg('authMsg', 'Compte créé ! Ouvre le lien reçu par e-mail pour confirmer ton adresse, puis connecte-toi.', true);
      }, function (er) { busy(f, false); msg('authMsg', Account.error(er)); });
    });
    el('forgotForm').addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target; busy(f, true);
      Account.resetPassword(f.email.value.trim()).then(function () {
        busy(f, false); msg('authMsg', 'Si un compte existe avec cet e-mail, un lien vient d’être envoyé.', true);
      }, function (er) { busy(f, false); msg('authMsg', Account.error(er)); });
    });
    el('newPwForm').addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target; busy(f, true);
      Account.setPassword(f.password.value).then(function () {
        busy(f, false); recovering = false; render(); msg('profMsg', 'Mot de passe changé.', true);
      }, function (er) { busy(f, false); msg('recMsg', Account.error(er)); });
    });
    el('pseudoForm').addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target, v = f.pseudo.value.trim();
      if (v.length < 2) return;
      Account.setPseudo(v).then(function () { msg('profMsg', 'Pseudo enregistré.', true); render(); }, function (er) { msg('profMsg', Account.error(er)); });
    });
    el('btnLogout').addEventListener('click', function () { el('logoutBox').hidden = false; });
    el('btnLogoutCancel').addEventListener('click', function () { el('logoutBox').hidden = true; });
    el('btnLogoutKeep').addEventListener('click', function () { el('logoutBox').hidden = true; Account.signOut(false).then(render); });
    el('btnLogoutClear').addEventListener('click', function () { el('logoutBox').hidden = true; Account.signOut(true).then(render); });

    window.addEventListener('jeux-password-recovery', function () { recovering = true; render(); });
    Account.onChange(function () { render(); });
    Account.ready(render);
  });
})();
