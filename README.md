# Easy Notes

Prise de notes rapide, par sessions d'écriture. Chaque note commence par un tag de type, et l'application les range à l'enregistrement.

L'application fonctionne hors ligne : les notes sont d'abord écrites dans le navigateur (PC ou iPhone), puis synchronisées avec le PC dès qu'il est joignable.

## Écrire une session

| Tag  | Type                    | Vue          |
|------|-------------------------|--------------|
| `#r` | Compte-rendu de réunion | Réunions     |
| `#i` | Idée                    | Idées        |
| `#p` | Rappel                  | Rappels      |
| `#t` | Tâche                   | Todo         |

```
#r Point projet Alpha #alpha
- **Budget** validé
#t Envoyer le devis à Paul
---
#i Proposer un atelier en janvier
```

- La ligne du tag donne le titre ; les lignes suivantes forment le corps, en Markdown.
- Un `#t` écrit dans une réunion crée une tâche liée à cette réunion, qui reprend ses tags.
- Les autres `#mots` sont des tags libres, utilisables comme filtre.
- `---` termine une note.
- Tout texte doit appartenir à une note. Un texte écrit avant le premier tag, ou après un `---` sans nouveau tag, n'est pas enregistré : les notes taguées de la session le sont, et ce texte reste seul dans la zone de saisie, avec un message, pour qu'on lui ajoute un tag. Sans aucune note taguée, rien n'est enregistré.
- `Ctrl+Entrée` enregistre la session.

### En dictée

La dictée du clavier (le micro 🎤 sur iPhone) ne sait pas écrire `#r`, mais elle écrit « Réunion : » quand on dit « réunion deux points ». Ces mots, **en début de ligne et suivis de deux-points**, marchent donc comme les tags :

| Dire | Équivaut à |
|---|---|
| « Réunion deux points … » ou « Compte rendu deux points … » | `#r …` |
| « Idée deux points … » | `#i …` |
| « Rappel deux points … » | `#p …` |
| « Tâche deux points … » ou « À faire deux points … » | `#t …` |
| « Fin de réunion », ou « tiret tiret tiret » (seul sur sa ligne) | `---` |
| « tiret mot » en début de ligne | une puce `- mot` |

- Dites « à la ligne » avant chaque mot-clé : il n'est reconnu qu'en début de ligne.
- La dictée écrit des tirets moyens (`–––`, `–mot`) et colle le mot au tiret : l'app les convertit en `---` et en puces Markdown `- mot`, à l'enregistrement d'une session comme d'une modification de note.
- Le point final ajouté par la dictée est retiré du titre, et sa première lettre mise en majuscule.
- Les autres mots suivis de deux-points (« Remarque : … ») restent du texte normal.
- Dans une réunion, « Tâche deux points … » crée une tâche liée, comme `#t`.

Une fois enregistrée, une note s'ouvre en édition d'un clic. On peut y changer son titre, son corps, ses tags ou sa catégorie.

## Prioriser les notes

Dans **Réunions**, **Idées**, **Rappels** et **Todo**, chaque note a une poignée ⠿ à gauche de son titre. Glissez-la vers le haut ou le bas, à la souris ou au doigt : le nouvel ordre est enregistré dès que vous relâchez, puis synchronisé.

- Une nouvelle note arrive en haut de sa catégorie, jusqu'à ce que vous la placiez.
- Près du haut ou du bas de la liste, elle défile toute seule pendant le glissement.
- `Échap` annule un glissement en cours.
- Avec un filtre actif, la note se place entre les notes visibles autour d'elle.
- La page **Recherche** mélange les catégories : on n'y change pas l'ordre.

## Architecture

```
iPhone / PC (navigateur)           PC (Docker)
┌──────────────────────┐  HTTPS    ┌─────────────────────────────┐
│ PWA + PouchDB        │ ────────▶ │ Caddy :8082 ──▶ CouchDB     │
│ (IndexedDB, hors     │ Tailscale │ /     fichiers de public/   │
│  ligne d'abord)      │           │ /db   base easy_notes       │
└──────────────────────┘           └─────────────────────────────┘
```

- **PouchDB** garde toutes les notes dans le navigateur. L'application n'a jamais besoin du réseau pour lire ou écrire.
- **CouchDB** tourne sur le PC et sert de point de rendez-vous entre les appareils.
- **Caddy** sert l'application et relaie `/db` vers CouchDB. Il ajoute lui-même les identifiants CouchDB, que le navigateur ne voit jamais. Il refuse aussi toute suppression de la base ou modification de ses droits.
- **Tailscale** rend le PC joignable depuis l'iPhone, en HTTPS, sans rien ouvrir sur Internet ni sur le réseau local.

Le port 8082 n'écoute que sur `127.0.0.1`. Seul `tailscale serve` le rend joignable, et seulement par les appareils de votre tailnet.

## Installation sur le PC

Prérequis : Docker Desktop et Node.js 22 ou plus.

```powershell
npm install
```

```powershell
npm run setup
```

`npm run setup` crée `.env` avec un mot de passe CouchDB aléatoire et copie les bibliothèques dans `public/vendor`. Le fichier `.env` n'est pas versionné ; ne le commitez pas.

```powershell
npm start
```

L'application est sur http://localhost:8082.

Autres commandes : `npm stop`, `npm run logs`, `npm test`.

## Accès depuis l'iPhone avec Tailscale

1. Installez Tailscale sur le PC (https://tailscale.com/download) et connectez-vous.
2. Installez l'app Tailscale sur l'iPhone et connectez-vous avec le même compte.
3. Dans la console d'administration Tailscale, onglet **DNS** : vérifiez que **MagicDNS** est activé, puis activez **HTTPS Certificates**.
4. Sur le PC, publiez l'application dans le tailnet :

   ```powershell
   tailscale serve --bg 8082
   ```

   La commande affiche l'adresse, de la forme `https://nom-du-pc.votre-tailnet.ts.net`. Ce réglage survit aux redémarrages. Pour le retirer : `tailscale serve --https=443 off`.

5. Sur l'iPhone, PC allumé et Tailscale connecté, ouvrez cette adresse dans **Safari**.
6. Touchez **Partager**, puis **Sur l'écran d'accueil**.

Ouvrez l'application une fois depuis l'écran d'accueil pendant que le PC est joignable. Elle se met alors en cache et récupère les notes existantes. Ensuite, elle démarre sans réseau.

## Synchronisation

L'indicateur en haut de l'écran donne l'état :

- **Synchronisé · 14:32** : tout est sur le PC, dernière synchro à 14:32.
- **Synchronisation…** : des modifications sont en cours d'envoi.
- **PC injoignable · 3 modif. en attente** : les notes sont enregistrées sur l'appareil et partiront à la prochaine connexion.

Un clic sur l'indicateur relance la synchronisation.

Bon à savoir :

- **PC éteint** : chaque appareil continue à fonctionner seul. Les notes se rejoignent quand le PC revient.
- **iOS ne synchronise pas en arrière-plan.** La synchro reprend quand l'application revient au premier plan. Ouvrez-la un instant après avoir écrit hors ligne, une fois le PC rallumé.
- **Conflits** : si une même note est modifiée sur deux appareils avant qu'ils se soient synchronisés, la modification la plus récente gagne. Elle remplace la note entière, sans fusion des deux versions. Une suppression plus récente qu'une modification supprime la note ; une modification plus récente qu'une suppression la conserve.
- **Ordre des notes** : il est enregistré à part, une liste par catégorie. Déplacer une note ne modifie jamais la note elle-même : un déplacement sur le PC et une modification de la même note sur l'iPhone sont tous deux conservés. Si la même catégorie est réordonnée sur les deux appareils avant une synchronisation, le dernier ordre gagne.
- Les horloges des appareils servent à décider de la plus récente : gardez-les à l'heure (réglage automatique).

## Sauvegarde et restauration

La référence est la base CouchDB, dans le volume Docker `easy_notes_couchdb_data`. La synchronisation n'est pas une sauvegarde : une note supprimée par erreur disparaît de tous les appareils. Les sauvegardes, elles, gardent l'état des 30 derniers jours.

Les sauvegardes vont dans le dossier `BACKUP_DIR` du fichier `.env` : de préférence un dossier OneDrive, pour qu'elles quittent le PC. Sans réglage, elles vont dans `backups/` (ignoré par Git).

### Sauvegarde quotidienne

```powershell
npm run schedule-backup
```

Cette commande installe la tâche planifiée Windows « Easy Notes - sauvegarde quotidienne ». Elle essaie toutes les heures de 9 h à 22 h, tant que la session Windows est ouverte. Le premier essai qui trouve Docker démarré fait la sauvegarde du jour ; les suivants ne font rien. Elle ne demande pas de droits administrateur et n'ouvre pas de fenêtre.

- Les sauvegardes de plus de 30 jours sont supprimées, mais les 10 plus récentes sont toujours gardées.
- Le journal `sauvegardes.log`, dans le dossier de sauvegarde, note chaque sauvegarde et chaque échec.
- Pour retirer la tâche : `npm run schedule-backup -- -Remove`.

### Sauvegarde à la demande

```powershell
npm run backup
```

À lancer avant toute mise à jour qui touche aux données. Chaque fichier est relu après écriture pour vérifier qu'il est complet.

### Restaurer

```powershell
npm run restore
```

Sans argument, la commande prend la sauvegarde la plus récente et **affiche seulement** ce qu'elle ferait :

- les notes supprimées depuis, à restaurer ;
- les notes absentes de la base, à recréer ;
- les notes modifiées depuis, conservées telles quelles ;
- les notes identiques.

Les notes créées après la sauvegarde ne sont jamais touchées.

```powershell
npm run restore -- "C:\chemin\easy-notes_2026-12-03_091608.json" --apply
```

- `--apply` restaure pour de bon. L'état actuel est d'abord sauvegardé (`…_avant-restauration.json`), donc une restauration se défait elle aussi.
- `--overwrite` remet aussi les notes modifiées depuis dans leur état de la sauvegarde.
- Les appareils reçoivent les notes restaurées à leur prochaine synchronisation.

`docker compose down -v` supprime les volumes, donc toutes les notes du PC. N'utilisez pas `-v` sauf pour repartir de zéro, après une sauvegarde.

## Mettre à jour l'application

**Sur le PC**, un changement dans `public/` est servi immédiatement, sans redémarrage. Un changement dans `docker/` ou `compose.yaml` demande :

```powershell
docker compose up -d --build
```

**Sur l'iPhone et dans le navigateur du PC**, l'application vérifie s'il existe une nouvelle version à chaque retour au premier plan et toutes les 30 minutes, quand le PC est joignable. Elle la télécharge en arrière-plan, puis affiche par exemple **Version 1.2.0 disponible — Mettre à jour**, avec un lien **Nouveautés** qui liste ce qu'elle apporte.

- Toucher **Mettre à jour** recharge l'application dans la nouvelle version.
- Sans y toucher, la nouvelle version s'applique la prochaine fois que l'application est fermée puis rouverte.
- Les notes ne sont jamais touchées par une mise à jour.

La version en service est affichée en bas de la page **Nouvelle**, par exemple « Version 1.2.0 · 3 décembre 2026 ». C'est le moyen de vérifier qu'un appareil est à jour. Un clic dessus affiche les notes des dernières versions.

## Publier une version

Les versions suivent [SemVer](https://semver.org/lang/fr/) : `majeur.mineur.correctif`. Le numéro est dans `package.json`, et les notes de version dans [CHANGELOG.md](CHANGELOG.md).

```powershell
npm run release
```

La commande choisit le niveau d'après les commits depuis la version précédente :

| Commits depuis la dernière version | Niveau | Exemple |
|---|---|---|
| un changement incompatible (`feat!:` ou `BREAKING CHANGE:`), par exemple un nouveau format de données | majeur | 1.4.2 → 2.0.0 |
| au moins un `feat:` | mineur | 1.4.2 → 1.5.0 |
| seulement des `fix:` | correctif | 1.4.2 → 1.4.3 |
| rien d'autre (`docs:`, `chore:`, `test:`…) | rien à publier | — |

Elle lance ensuite les tests, puis `npm version <niveau>`, qui :

1. change le numéro dans `package.json` ;
2. ajoute l'entrée de la version à `CHANGELOG.md` et à `public/changelog.json` (lu par l'app) ;
3. inscrit le numéro dans l'app ;
4. commite (`chore(release): 1.5.0`) et pose le tag Git `v1.5.0`.

Pour imposer un niveau : `npm version minor` (ou `patch`, `major`, ou un numéro précis). Le dossier doit être propre (tout commité).

Les notes de version reprennent les titres des commits `feat:` (Nouveautés) et `fix:` (Corrections) : écrivez-les pour l'utilisateur. Les autres types n'y figurent pas.

Entre deux versions publiées, les modifications servies par le PC s'affichent avec `+dev` (« Version 1.5.0+dev · 3 décembre 2026 à 10:42 »), sans notes de version.

## Développement

```
public/           application servie telle quelle (pas de build)
  js/parser.js    découpe une session en notes
  js/store.js     lecture et écriture des notes dans PouchDB
  js/query.js     recherche et filtres
  js/conflicts.js résolution des conflits (la plus récente gagne)
  js/sync.js      synchronisation et indicateur d'état
  js/app.js       interface
  js/version.js   version de l'application (générée)
  js/releases.js  numéros de version et notes de version
  changelog.json  notes de version lues par l'app (générées)
  sw.js           service worker (cache de l'application)
docker/           Caddyfile et configuration CouchDB
scripts/          setup, version, publication, sauvegarde, restauration, icônes
.githooks/        hook Git qui refuse un commit dont la version est périmée
test/             tests (PouchDB en mémoire, jamais la vraie base)
```

- `npm test` simule un serveur, un PC et un iPhone en mémoire. Les tests ne touchent jamais la base CouchDB ni celle du navigateur.
- **Après toute modification de `public/`, lancez `npm run version`.** La commande calcule la version à partir du contenu des fichiers et l'inscrit dans `public/sw.js` : c'est ce changement qui déclenche la mise à jour sur les appareils. Elle met aussi à jour la liste des fichiers gardés hors ligne. Si on l'oublie, `npm test` échoue et le hook Git refuse le commit (installé par `npm run setup`).
- `npm run icons` régénère les icônes (Windows, PowerShell).
- `npm run vendor` recopie PouchDB, marked, DOMPurify et la police Inter dans `public/vendor`, et régénère `public/js/icons.js` (icônes Tabler, en ligne) après une mise à jour des dépendances. Pour une nouvelle icône, ajoutez son nom à la liste `ICONS` de `scripts/vendor.mjs`.

### Règles pour ne jamais perdre de notes

- Une nouvelle version lit toujours les notes écrites par les anciennes : un champ ajouté est facultatif, un champ n'est jamais renommé ni supprimé sans conversion.
- Une modification de note recopie la note entière (`{ ...note, ... }`) : les champs qu'une version ne connaît pas encore sont conservés.
- Aucun code n'efface ni ne réécrit toutes les notes d'un coup. Une conversion de données passe par un script, lancé après `npm run backup`.
- Toute nouvelle écriture en base a son test dans `test/`, sur une base en mémoire.
