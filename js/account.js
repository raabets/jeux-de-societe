/* Comptes joueurs (Supabase) : inscription, connexion, parties enregistrées dans le compte.
   Sans configuration (js/config.js vide), tout reste local et ce module ne fait rien. */
(function (root) {
  'use strict';
  var cfg = root.JEUX_CONFIG || {};
  var configured = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  var me = document.currentScript && document.currentScript.getAttribute('src') || 'js/account.js';
  var ROOT = me.replace(/js\/account\.js.*$/, '');
  var client = null, user = null, pseudo = null, ready = false, waiting = [], listeners = [];

  /* Jeux connus : clé de sauvegarde locale -> nom et page. */
  var GAMES = {
    'fanorona-partie-v1': { name: 'Fanoron-tsivy', url: 'fanorona/tsivy.html' },
    'fanorona-dimy-v1': { name: 'Fanoron-dimy', url: 'fanorona/dimy.html' },
    'fanorona-telo-v1': { name: 'Fanoron-telo', url: 'fanorona/telo.html' },
    'echecs-partie-v1': { name: 'Échecs', url: 'echecs/index.html' },
    'domino-partie-v1': { name: 'Domino', url: 'domino/index.html' }
  };

  function done() { ready = true; waiting.splice(0).forEach(function (f) { f(); }); notify(); }
  function notify() {
    listeners.forEach(function (f) { try { f(user, pseudo); } catch (e) { } });
    renderChip();
    try { root.dispatchEvent(new CustomEvent('jeux-account', { detail: { user: user, pseudo: pseudo } })); } catch (e) { }
    // À chaque connexion : envoyer les parties et le bilan de cet appareil vers le compte.
    var uid = user ? user.id : null;
    if (uid && uid !== lastUid) afterLogin();
    lastUid = uid;
  }
  var lastUid = null;

  var STATS_KEY = 'jeux-bilan-v1';
  function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function afterLogin() {
    // 1) Parties commencées sur cet appareil (avant la connexion) : copiées si le compte n'a rien de plus récent.
    listGames().then(function (rows) {
      var cloud = {}; rows.forEach(function (r) { cloud[r.game] = new Date(r.updated_at).getTime(); });
      Object.keys(GAMES).forEach(function (key) {
        var data = readJSON(key), meta = readJSON(key + ':meta');
        if (!data) return;
        var at = meta && meta.at || 0;
        if (!cloud[key] || at > cloud[key] + 2000) saveGame(key, data, meta && meta.summary).catch(function () { });
      });
    }).catch(function () { });
    // 2) Bilan : on garde, pour chaque compteur, la plus grande valeur entre l'appareil et le compte.
    client.from('player_stats').select('data').maybeSingle().then(function (r) {
      var cloud = (r && r.data && r.data.data) || {}, local = readJSON(STATS_KEY) || {}, merged = {};
      [cloud, local].forEach(function (src) {
        Object.keys(src).forEach(function (g) {
          merged[g] = merged[g] || {};
          Object.keys(src[g] || {}).forEach(function (lvl) {
            var a = merged[g][lvl] || { win: 0, loss: 0, draw: 0 }, b = src[g][lvl] || {};
            merged[g][lvl] = { win: Math.max(a.win, b.win || 0), loss: Math.max(a.loss, b.loss || 0), draw: Math.max(a.draw, b.draw || 0) };
          });
        });
      });
      try { localStorage.setItem(STATS_KEY, JSON.stringify(merged)); } catch (e) { }
      syncStats();
      try { root.dispatchEvent(new CustomEvent('jeux-stats')); } catch (e) { }
    }, function () { });
  }
  function syncStats() {
    if (!client || !user) return;
    var data = readJSON(STATS_KEY) || {};
    client.from('player_stats').upsert({ user_id: user.id, data: data, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }).then(function () { }, function () { });
  }
  /* Effacer de cet appareil les parties et le bilan (appareil partagé). */
  function clearDevice() {
    try {
      Object.keys(GAMES).forEach(function (k) { localStorage.removeItem(k); localStorage.removeItem(k + ':meta'); });
      localStorage.removeItem(STATS_KEY);
    } catch (e) { }
  }
  /* Partie du compte plus récente que celle de cet appareil ? (autre appareil) */
  function cloudNewer(key) {
    return new Promise(function (resolve) {
      whenReady(function () {
        if (!user || !GAMES[key]) return resolve(null);
        var meta = readJSON(key + ':meta'), at = meta && meta.at || 0, hasLocal = !!readJSON(key);
        loadGame(key).then(function (r) {
          if (!r) return resolve(null);
          var t = new Date(r.updated_at).getTime();
          resolve((!hasLocal || t > at + 5000) ? r : null);
        }, function () { resolve(null); });
      });
    });
  }

  function start() {
    if (!configured) { done(); return; }
    var go = function () {
      try {
        client = root.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, detectSessionInUrl: true } });
      } catch (e) { configured = false; done(); return; }
      client.auth.onAuthStateChange(function (event, session) {
        user = session ? session.user : null;
        pseudo = user ? ((user.user_metadata && user.user_metadata.pseudo) || user.email.split('@')[0]) : null;
        if (event === 'PASSWORD_RECOVERY') root.dispatchEvent(new CustomEvent('jeux-password-recovery'));
        if (ready) notify();
      });
      client.auth.getSession().then(function (r) {
        var s = r && r.data && r.data.session;
        user = s ? s.user : null;
        pseudo = user ? ((user.user_metadata && user.user_metadata.pseudo) || user.email.split('@')[0]) : null;
        done();
      }, done);
    };
    if (root.supabase) go();
    else {
      var sc = document.createElement('script');
      sc.src = ROOT + 'js/vendor/supabase.js?v=2.119.0';
      sc.onload = go; sc.onerror = function () { configured = false; done(); };
      document.head.appendChild(sc);
    }
  }

  function whenReady(f) { if (ready) f(); else waiting.push(f); }
  function err(e) { return e && e.message ? traduire(e.message) : 'Erreur inconnue.'; }
  function traduire(m) {
    var T = [
      [/Invalid login credentials/i, 'E-mail ou mot de passe incorrect.'],
      [/Email not confirmed/i, 'Confirme d’abord ton adresse e-mail (lien reçu par mail).'],
      [/User already registered/i, 'Un compte existe déjà avec cet e-mail.'],
      [/Password should be at least/i, 'Le mot de passe doit contenir au moins 6 caractères.'],
      [/rate limit/i, 'Trop de tentatives, réessaie dans quelques minutes.'],
      [/valid email|invalid format/i, 'Adresse e-mail invalide.'],
      [/Failed to fetch|NetworkError/i, 'Connexion au serveur impossible. Vérifie ta connexion internet.']
    ];
    for (var i = 0; i < T.length; i++) if (T[i][0].test(m)) return T[i][1];
    return m;
  }
  function absUrl(path) { return new URL(ROOT + path, location.href).href; }

  /* ---------- Comptes ---------- */
  function signUp(email, password, name) {
    return client.auth.signUp({ email: email, password: password, options: { data: { pseudo: name }, emailRedirectTo: absUrl('compte.html') } })
      .then(function (r) { if (r.error) throw r.error; return r.data; });
  }
  function signIn(email, password) {
    return client.auth.signInWithPassword({ email: email, password: password }).then(function (r) { if (r.error) throw r.error; return r.data; });
  }
  function signOut(clear) { if (clear) clearDevice(); return client.auth.signOut(); }
  function resetPassword(email) {
    return client.auth.resetPasswordForEmail(email, { redirectTo: absUrl('compte.html') }).then(function (r) { if (r.error) throw r.error; });
  }
  function setPassword(pw) { return client.auth.updateUser({ password: pw }).then(function (r) { if (r.error) throw r.error; }); }
  function setPseudo(name) {
    return client.auth.updateUser({ data: { pseudo: name } }).then(function (r) {
      if (r.error) throw r.error;
      pseudo = name;
      return client.from('profiles').update({ pseudo: name }).eq('id', user.id);
    }).then(function () { notify(); });
  }

  /* ---------- Parties enregistrées dans le compte ---------- */
  function saveGame(game, data, summary) {
    if (!client || !user) return Promise.resolve(false);
    return client.from('saved_games').upsert({ user_id: user.id, game: game, data: data, summary: (summary || '').slice(0, 200), updated_at: new Date().toISOString() }, { onConflict: 'user_id,game' })
      .then(function (r) { if (r.error) throw r.error; return true; });
  }
  function listGames() {
    return client.from('saved_games').select('game, summary, updated_at').order('updated_at', { ascending: false })
      .then(function (r) { if (r.error) throw r.error; return r.data || []; });
  }
  function loadGame(game) {
    return client.from('saved_games').select('data, summary, updated_at').eq('game', game).maybeSingle()
      .then(function (r) { if (r.error) throw r.error; return r.data; });
  }
  function deleteGame(game) {
    if (!client || !user) return Promise.resolve(false);
    return client.from('saved_games').delete().eq('game', game).then(function (r) { if (r.error) throw r.error; return true; });
  }

  /* Synchronisation automatique : chaque sauvegarde locale part aussi dans le compte (regroupée). */
  var timers = {};
  function sync(key, summary) {
    if (!configured || !GAMES[key]) return;
    whenReady(function () {
      if (!user) return;
      clearTimeout(timers[key]);
      timers[key] = setTimeout(function () {
        var raw; try { raw = localStorage.getItem(key); } catch (e) { return; }
        if (!raw) return;
        try { saveGame(key, JSON.parse(raw), summary).catch(function () { }); } catch (e) { }
      }, 1500);
    });
  }
  function forget(key) {
    if (!configured || !GAMES[key]) return;
    whenReady(function () { clearTimeout(timers[key]); if (user) deleteGame(key).catch(function () { }); });
  }

  /* Pastille dans l'en-tête : « Se connecter » ou le pseudo. */
  function renderChip() {
    var header = document.querySelector('header.top');
    if (!header) return;
    var a = header.querySelector('.account-chip');
    if (!configured) { if (a) a.remove(); return; }
    if (!a) {
      a = document.createElement('a');
      a.className = 'account-chip';
      a.href = ROOT + 'compte.html';
      var theme = header.querySelector('.theme');
      if (theme) header.insertBefore(a, theme); else header.appendChild(a);
    }
    var av = root.Avatar ? Avatar.svg('human', 0, null, 26) : '';
    a.innerHTML = user ? av + '<span></span>' : '<span>Se connecter</span>';
    a.querySelector('span').textContent = user ? pseudo : 'Se connecter';
    a.title = user ? 'Mon compte' : 'Se connecter ou créer un compte';
  }

  document.addEventListener('DOMContentLoaded', function () { setTimeout(renderChip, 0); start(); });

  root.Account = {
    GAMES: GAMES, ROOT: ROOT,
    configured: function () { return configured; },
    ready: whenReady, onChange: function (f) { listeners.push(f); },
    client: function () { return client; },
    user: function () { return user; }, pseudo: function () { return pseudo; },
    signUp: signUp, signIn: signIn, signOut: signOut, resetPassword: resetPassword, setPassword: setPassword, setPseudo: setPseudo,
    saveGame: saveGame, listGames: listGames, loadGame: loadGame, deleteGame: deleteGame,
    sync: sync, forget: forget, error: err, syncStats: syncStats, cloudNewer: cloudNewer, clearDevice: clearDevice
  };
})(this);
