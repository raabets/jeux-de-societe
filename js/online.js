/* Jeu à distance : deux joueurs connectés, chacun sur son appareil.
   La partie vit dans une « salle » Supabase ; l'adresse ?salle=<id> sert d'invitation.
   Chaque jeu fournit un adaptateur :
   { game, snapshot(), restore(snap), turn(), over(), fresh(), render(), hide: [ids], flash(msg) } */
(function (root) {
  'use strict';

  var A = null, room = null, me = null, lastSnap = '', pushing = false, chan = null, pollTimer = null, bar = null, saidResult = '';
  var ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var NAMES = { w: 'Blancs', b: 'Noirs' };

  function param() {
    var m = location.search.match(/[?&]salle=([^&]+)/);
    var id = m ? decodeURIComponent(m[1]) : '';
    return ID_RE.test(id) ? id : null;
  }
  /* JSON à clés triées : le serveur (jsonb) peut réordonner les clés. */
  function canon(v) {
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined; }).map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  function client() { return root.Account && Account.client && Account.client(); }
  function other(c) { return c === 'w' ? 'b' : 'w'; }
  function myColor() { return room ? (me === room.host ? room.host_color : other(room.host_color)) : null; }
  function oppName() {
    if (!room) return '';
    var n = me === room.host ? room.guest_name : room.host_name;
    return n || 'ton ami';
  }
  function myName() { return (root.Account && Account.pseudo && Account.pseudo()) || 'Toi'; }
  function link() { return location.origin + location.pathname + '?salle=' + room.id; }
  function say(msg) { if (A && A.flash) A.flash(msg); }
  function traduire(e) {
    var m = (e && e.message) || String(e || '');
    if (/introuvable/.test(m)) return 'Cette invitation n’existe plus.';
    if (/complète/.test(m)) return 'Cette partie a déjà deux joueurs.';
    if (/connexion requise|JWT|not authenticated/i.test(m)) return 'Connecte-toi pour jouer à distance.';
    if (/pas ton tour/.test(m)) return 'Ce n’est pas ton tour.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Connexion au serveur impossible. Vérifie ta connexion internet.';
    return root.Account ? Account.error(e) : m;
  }

  /* ---------- État visible par le jeu ---------- */
  function active() { return !!(A && (room || param())); }
  function waiting() {
    // vrai quand le joueur local ne peut pas jouer (adversaire absent, son tour, envoi en cours)
    if (!active()) return false;
    if (!room || room.status === 'waiting' || pushing) return true;
    if (room.status === 'over') return false;
    return A.turn() !== myColor();
  }
  function waitText() {
    if (!room) return 'Connexion à la partie…';
    if (room.status === 'waiting') return 'En attente de ton ami : envoie-lui le lien d’invitation.';
    if (pushing) return 'Envoi du coup…';
    return 'Au tour de ' + oppName() + '…';
  }
  function duel() {
    var c = myColor() || 'w';
    var a = { name: myName(), kind: 'human', color: c };
    var b = { name: room && (me === room.host ? room.guest_name : room.host_name) || (room && room.status === 'waiting' ? 'En attente…' : 'Adversaire'), kind: 'human', color: other(c) };
    return c === 'w' ? [a, b] : [b, a];
  }

  /* ---------- Échanges avec le serveur ---------- */
  function apply(row) {
    if (!row) return;
    var was = room;
    var newer = !was || row.ply > was.ply || row.status !== was.status || row.guest !== was.guest;
    room = row;
    if (was && was.status === 'waiting' && row.status === 'playing') say(oppName() + ' a rejoint la partie.');
    var str = canon(row.state || {});
    if (newer && row.state && Object.keys(row.state).length) {
      lastSnap = str;
      if (str !== canon(A.snapshot())) A.restore(row.state);
    }
    if (row.result && row.result !== saidResult && row.status === 'over') {
      saidResult = row.result;
      var loser = row.result.split(':')[1];
      var txt = loser === myColor() ? 'Tu as abandonné. ' + oppName() + ' gagne la partie.' : oppName() + ' a abandonné : tu gagnes la partie !';
      say(txt);
      if (root.Session && Session.endDialog) Session.endDialog({ key: null, title: 'Partie terminée', text: txt, home: A.home || '../index.html', newLabel: 'Revanche', onNew: rematch });
    }
    draw(); A.render();
  }
  function fetchRoom() {
    var c = client(); if (!c || !room) return;
    c.from('rooms').select('*').eq('id', room.id).maybeSingle().then(function (r) { if (r && r.data) apply(r.data); }, function () { });
  }
  function listen() {
    var c = client(); if (!c || !room || chan) return;
    try {
      chan = c.channel('salle-' + room.id)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: 'id=eq.' + room.id }, function (p) { if (p && p.new) apply(p.new); })
        .subscribe();
    } catch (e) { chan = null; }
    // Filet de sécurité si le temps réel est coupé : on relit la salle régulièrement.
    clearInterval(pollTimer);
    pollTimer = setInterval(function () { if (!document.hidden) fetchRoom(); }, 4000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) fetchRoom(); });
  }
  function push(snap, str) {
    var c = client(); if (!c || !room) return;
    pushing = true; draw();
    c.rpc('push_state', { p_id: room.id, p_ply: room.ply + 1, p_state: snap, p_turn: A.turn(), p_over: !!A.over() }).then(function (r) {
      pushing = false;
      if (r.error) { say(traduire(r.error)); lastSnap = ''; fetchRoom(); return; }
      lastSnap = str; apply(r.data);
    }, function (e) { pushing = false; say(traduire(e)); lastSnap = ''; fetchRoom(); });
  }
  /* Appelé par le jeu après chaque changement : envoie la position si elle vient du joueur local. */
  function changed() {
    if (!room || pushing || room.status === 'waiting') return;
    var snap = A.snapshot(), str = canon(snap);
    if (str === lastSnap) return;
    push(snap, str);
  }
  function rematch() {
    if (!room) return;
    if (room.status !== 'over') { say('La partie n’est pas terminée.'); return; }
    var snap = A.fresh();
    A.restore(snap);
    push(snap, canon(snap));
  }
  function resign() {
    var c = client(); if (!c || !room || room.status !== 'playing') return;
    c.rpc('resign_room', { p_id: room.id }).then(function (r) { if (r.error) say(traduire(r.error)); else apply(r.data); });
  }

  function create(color) {
    var c = client();
    var snap = A.fresh();
    A.restore(snap);
    return c.rpc('create_room', { p_game: A.game, p_color: color, p_state: snap, p_turn: A.turn() }).then(function (r) {
      if (r.error) throw r.error;
      room = r.data; lastSnap = canon(room.state);
      try { root.history.replaceState(null, '', '?salle=' + room.id); } catch (e) { }
      start();
      draw(); A.render();
      share();
    });
  }

  function join(id) {
    var c = client();
    c.rpc('join_room', { p_id: id }).then(function (r) {
      if (r.error) { fail(traduire(r.error)); return; }
      room = r.data;
      start();
      lastSnap = '';
      apply(room);
      if (me !== room.host && room.status === 'playing') say('Tu joues les ' + NAMES[myColor()] + ' contre ' + oppName() + '.');
    }, function (e) { fail(traduire(e)); });
  }
  function start() {
    (A.hide || []).forEach(function (id) { var n = document.getElementById(id); if (n) n.hidden = true; });
    document.body.classList.add('online-mode');
    listen();
  }
  function fail(msg) {
    room = null;
    draw(msg);
  }
  function leave() { location.href = location.pathname; }

  /* ---------- Interface ---------- */
  function share() {
    var url = link();
    if (root.JeuxApp && JeuxApp.share) { JeuxApp.share(myName() + ' t’invite à une partie de ' + (A.title || 'jeu') + ' : ' + url); return; } // application Android
    if (navigator.share) { navigator.share({ title: 'Partie de ' + (A.title || 'jeu'), text: myName() + ' t’invite à jouer', url: url }).catch(function () { copyLink(); }); return; }
    copyLink();
  }
  function copyLink() {
    var url = link();
    function fallback() { root.prompt('Copie ce lien et envoie-le à ton ami :', url); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { say('Lien copié : envoie-le à ton ami.'); }, fallback);
    else fallback();
  }

  function draw(error) {
    if (!bar) return;
    bar.hidden = false;
    var h = '';
    if (error) {
      h = '<span class="on-dot off"></span><span class="on-text"></span><button type="button" class="btn" data-a="leave">Revenir au jeu</button>';
    } else if (!room) {
      h = '<span class="on-dot"></span><span class="on-text">Connexion à la partie…</span>';
    } else {
      var txt = room.status === 'waiting' ? 'Partie à distance : en attente de ton ami.'
        : 'À distance contre ' + oppName() + ' · tu joues les ' + NAMES[myColor()];
      h = '<span class="on-dot' + (room.status === 'waiting' ? ' wait' : '') + '"></span><span class="on-text"></span>' +
        (room.status === 'waiting' ? '<button type="button" class="btn primary" data-a="share">Envoyer l’invitation</button><button type="button" class="btn" data-a="copy">Copier le lien</button>' : '') +
        (room.status === 'playing' ? '<button type="button" class="btn danger" data-a="resign">Abandonner</button>' : '') +
        (room.status === 'over' ? '<button type="button" class="btn primary" data-a="rematch">Revanche</button>' : '') +
        '<button type="button" class="btn" data-a="leave">Quitter la salle</button>';
    }
    bar.innerHTML = h;
    var t = bar.querySelector('.on-text');
    if (t) t.textContent = error || (room ? (room.status === 'waiting' ? 'Partie à distance : en attente de ton ami.' : 'À distance contre ' + oppName() + ' · tu joues les ' + NAMES[myColor()]) : 'Connexion à la partie…');
  }
  function onBar(e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var a = b.dataset.a;
    if (a === 'share') share();
    if (a === 'copy') copyLink();
    if (a === 'leave') leave();
    if (a === 'rematch') rematch();
    if (a === 'resign') {
      if (!b.dataset.confirm) { b.dataset.confirm = '1'; b.textContent = 'Confirmer l’abandon'; return; }
      resign();
    }
    if (a === 'login') location.href = Account.ROOT + 'compte.html?retour=' + encodeURIComponent(location.pathname.split('/').slice(-2).join('/') + location.search);
  }

  /* Fenêtre « Jouer à distance » : choix de la couleur, puis création de l'invitation. */
  function openInvite() {
    var u = root.Account && Account.user && Account.user();
    var box = document.createElement('div');
    box.className = 'overlay session';
    box.innerHTML = '<div class="overlay-card"><button type="button" class="xclose" aria-label="Fermer">×</button><h2>Jouer à distance</h2>' +
      (u ? '<p class="sess-text">Crée une invitation, puis envoie le lien à ton ami. Il doit aussi avoir un compte. La partie commence dès qu’il ouvre le lien.</p>' +
        '<p class="on-pick">Tu joues : <label><input type="radio" name="oncol" value="w" checked> les Blancs</label> <label><input type="radio" name="oncol" value="b"> les Noirs</label></p>' +
        '<p class="form-msg bad on-err" hidden></p><div class="actions"><button type="button" class="btn primary" data-go>Créer l’invitation</button><button type="button" class="btn" data-no>Annuler</button></div>'
        : '<p class="sess-text">Pour jouer à distance, chaque joueur doit être connecté à son compte. C’est gratuit.</p><div class="actions"><button type="button" class="btn primary" data-login>Se connecter ou créer un compte</button><button type="button" class="btn" data-no>Annuler</button></div>') +
      '</div>';
    document.body.appendChild(box);
    var close = function () { box.remove(); };
    box.querySelector('.xclose').addEventListener('click', close);
    box.querySelector('[data-no]').addEventListener('click', close);
    var card = box.querySelector('.overlay-card'); card.setAttribute('tabindex', '-1'); card.focus();
    if (!u) { box.querySelector('[data-login]').addEventListener('click', function () { location.href = Account.ROOT + 'compte.html?retour=' + encodeURIComponent(location.pathname.split('/').slice(-2).join('/')); }); return; }
    var go = box.querySelector('[data-go]');
    go.addEventListener('click', function () {
      var color = box.querySelector('input[name=oncol]:checked').value;
      go.disabled = true; go.textContent = 'Création…';
      me = u.id;
      create(color).then(close, function (e) {
        go.disabled = false; go.textContent = 'Créer l’invitation';
        var m = box.querySelector('.on-err'); m.hidden = false; m.textContent = traduire(e);
      });
    });
  }

  /* ---------- Démarrage ---------- */
  function init(adapter) {
    A = adapter;
    if (!root.Account || !Account.configured()) return;
    bar = document.createElement('div');
    bar.className = 'online-bar'; bar.hidden = true;
    bar.addEventListener('click', onBar);
    var players = document.getElementById('players');
    if (players && players.parentNode) players.parentNode.insertBefore(bar, players);

    var id = param();
    if (!id) {
      // Bouton « Jouer à distance » à côté des autres actions.
      var quit = document.getElementById('btnQuit');
      if (quit) {
        var btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'btn'; btn.id = 'btnOnline'; btn.textContent = 'Jouer à distance';
        btn.addEventListener('click', function () { Account.ready(openInvite); });
        quit.parentNode.insertBefore(btn, quit);
      }
      return;
    }
    (A.hide || []).forEach(function (h) { var n = document.getElementById(h); if (n) n.hidden = true; });
    document.body.classList.add('online-mode');
    draw();
    Account.ready(function () {
      var u = Account.user();
      if (!u) {
        bar.hidden = false;
        bar.innerHTML = '<span class="on-dot wait"></span><span class="on-text">Invitation à une partie à distance : connecte-toi pour jouer.</span><button type="button" class="btn primary" data-a="login">Se connecter</button><button type="button" class="btn" data-a="leave">Jouer sans compte</button>';
        A.render();
        return;
      }
      me = u.id;
      join(id);
    });
  }

  root.Online = {
    param: param, init: init, active: active, waiting: waiting, waitText: waitText, duel: duel,
    changed: changed, rematch: rematch, myColor: myColor
  };
})(this);
