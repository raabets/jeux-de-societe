# Jeux de société

**Jouer en ligne : https://raabets.github.io/jeux-de-societe/**

Jeux de plateau jouables dans le navigateur, en HTML, CSS et JavaScript, sans étape de compilation. Ouvre `index.html` pour choisir un jeu.

Commun à tous les jeux : avatars des joueurs (`js/avatar.js`), bouton Quitter avec ou sans enregistrement et reprise de la partie au retour (`js/session.js`), thème minimaliste bleu avec mode jour, nuit ou automatique (`js/theme.js`), mode d'emploi complet (`regles.html`), bouton **Indice** (le coup que jouerait l'IA avancée) et **bilan contre l'IA** par jeu et par niveau (`js/stats.js`), barre de navigation entre les pages, et comptes joueurs facultatifs (voir plus bas).

## Fanorona (`fanorona/`)

La page `fanorona/index.html` propose trois variantes :

- **Fanoron-tsivy** (`tsivy.html`, 9 x 5 points, 22 pions chacun) : captures par approche et par retrait, avec le choix quand un coup permet les deux ; capture obligatoire ; chaînes de captures (pas de retour sur un point déjà visité, pas deux fois de suite la même direction, arrêt possible) ; et le **vela** : après une défaite, le perdant peut demander une partie de revanche où il commence et prend un pion par tour, tandis que le gagnant se déplace sans capturer jusqu'à ce qu'il ne lui reste que 5 pions.
- **Fanoron-dimy** (`dimy.html`, 5 x 5 points, 12 pions chacun) : les mêmes règles de capture sur un plus petit plateau.
- **Fanoron-telo** (`telo.html`, 3 x 3 points, 3 pions chacun) : on pose ses pions, puis on les déplace pour en aligner trois.

Pour chaque variante :

- trois façons de jouer un coup : glisser le pion, cliquer le pion puis la destination, ou saisir le chemin (aperçu en direct pour tsivy et dimy) ;
- une IA à trois niveaux (facile, intermédiaire, avancée) qui peut jouer les Blancs ou les Noirs, ou le mode deux joueurs ;
- l'annulation et la sauvegarde automatique dans le navigateur ;
- la partie nulle quand la même position revient trois fois.

Le moteur (`engine.js`, plateaux 9 x 5 et 5 x 5), l'IA (`ai.js`) et le fanoron-telo (`telo.js`) peuvent être testés avec Node.

## Échecs (`echecs/`)

- Tous les coups légaux, y compris roque, prise en passant et promotion (choix de la pièce).
- Échec, échec et mat, pat, et nulles (triple répétition, 50 coups, matériel insuffisant).
- Glisser-déposer, clic-clic ou saisie (`e2-e4`, `e4`, `Cf3` en notation française ou `Nf3` en anglaise).
- IA à trois niveaux : facile (souvent au hasard), intermédiaire (2 demi-coups), avancée (recherche alpha-bêta avec approfondissement progressif et prolongement sur les captures, environ 2 secondes par coup).
- Liste des coups en notation française, pièces prises et avantage matériel, échiquier retournable, copie de la partie au format PGN.

La génération des coups légaux utilise [chess.js](https://github.com/jhlywa/chess.js) 0.10.3 (licence BSD, voir `echecs/chess.js-LICENSE.txt`), avec un petit accès rapide ajouté pour l'IA.

## Domino (`domino/`)

- Double-six (28 dominos), de 2 à 4 joueurs : chaque place est un ami sur le même appareil (la main est cachée entre deux tours) ou une IA à trois niveaux.
- Jeu bloqué ou avec pioche, 5 ou 7 dominos par joueur, partie en manches jusqu'à 90, 120, 160 ou 180 points.
- Le joueur au double le plus fort commence, avec le domino de son choix. Celui qui vide sa main marque les points restant chez les autres ; en jeu bloqué, le plus petit total gagne (personne ne marque en cas d'égalité).
- En fin de manche : manche suivante, revoir la manche pas à pas, enregistrer et quitter, ou quitter.
- Moteur et IA dans `domino/domino.js`, testables avec Node.

## Application (téléphone et ordinateur)

- **Installer depuis le navigateur** (PWA) : sur la page d'accueil, bouton *Installer l'application*, ou menu du navigateur > *Installer* / *Ajouter à l'écran d'accueil*. Le site s'ouvre alors en plein écran avec son icône, et les jeux déjà ouverts une fois restent jouables hors ligne (`manifest.webmanifest`, `sw.js`).
- **Application Android** (usage personnel) : [jeux-de-societe.apk](https://github.com/raabets/jeux-de-societe/releases/latest/download/jeux-de-societe.apk). Le dossier `android/` contient une petite application Java qui ouvre le site en plein écran ; GitHub Actions la compile et la publie dans les *Releases* à chaque modification de `android/` (`.github/workflows/android.yml`). Les jeux se mettent à jour avec le site, sans réinstaller l'APK. Les liens d'invitation peuvent s'ouvrir directement dans l'application.
- L'APK est signé avec une clé de développement fixe (`android/debug.keystore`, mots de passe Android standard) pour que chaque nouvelle version s'installe par-dessus la précédente. Elle convient à un usage personnel, pas à une publication sur le Play Store.

## Comptes joueurs (facultatif)

Sans compte, tout fonctionne avec les sauvegardes du navigateur. Avec un compte (page **Mon compte**) :

- les parties enregistrées et le bilan contre l'IA suivent le joueur d'un appareil à l'autre ; une partie plus récente dans le compte est proposée à la reprise ;
- les parties commencées avant la connexion sont ajoutées au compte ;
- le pseudo remplace « Toi » dans les jeux ;
- **jeu à distance** au fanorona et aux échecs : on crée une invitation, on envoie le lien à un ami, et chacun joue sur son appareil (coups reçus en temps réel) ; abandon, revanche, liste des parties dans Mon compte ;
- à la déconnexion, on peut effacer les parties et le bilan de l'appareil (appareil partagé).

Les comptes reposent sur [Supabase](https://supabase.com) (authentification et base PostgreSQL). Chaque table est protégée par des règles RLS : un joueur ne lit et ne modifie que ses propres données. Au jeu à distance, les coups passent par des fonctions PostgreSQL qui vérifient le joueur, son tour et la version de la partie. La clé `anon` présente dans `js/config.js` est publique par conception ; la clé `service_role` n'apparaît jamais dans le dépôt.

Pour héberger sa propre copie :

1. Créer un projet Supabase gratuit.
2. Dans **SQL Editor**, exécuter `supabase/schema.sql` (tables `profiles`, `saved_games`, `player_stats` et `rooms`, règles RLS, fonctions du jeu à distance et temps réel).
3. Dans **Authentication > URL Configuration**, mettre l'adresse du site dans *Site URL* et *Redirect URLs*.
4. Copier l'URL du projet et la clé `anon` (**Project Settings > API**) dans `js/config.js`. Si `js/config.js` est vide, le site fonctionne sans comptes.

Fichiers : `js/account.js` (comptes et synchronisation), `js/online.js` (jeu à distance), `compte.html` et `js/compte.js` (page Mon compte), `js/vendor/supabase.js` (supabase-js 2.119.0, licence MIT).

## Licence

MIT, voir le fichier `LICENSE`.
