# Jeux de société

Jeux de plateau jouables dans le navigateur, en HTML, CSS et JavaScript, sans dépendance ni étape de compilation.

## Fanorona

Le plateau classique (Fanorona Tsivy, 9 x 5 points) est dans `fanorona/` :

- les captures par approche et par retrait, avec le choix quand un coup permet les deux ;
- la capture obligatoire ;
- les chaînes de captures (pas de retour sur un point déjà visité, pas deux fois de suite la même direction, arrêt possible à tout moment) ;
- l'annulation, la sauvegarde automatique dans le navigateur, et une nouvelle partie ;
- le jeu à distance : on saisit le coup reçu (`g2-f2-g3`, ou `b2-b3r` pour forcer un retrait) et on copie la position ou un lien vers elle.

Le moteur (`fanorona/engine.js`) est indépendant de l'interface et peut être testé avec Node.

## À venir

- Variantes du fanorona (fanoron-telo, fanoron-dimy) et la règle du vela
- Page de mode d'emploi détaillée
- Échecs

## Publication

Le site est publié avec GitHub Pages (branche `main`, dossier racine).

## Licence

MIT, voir le fichier `LICENSE`.
