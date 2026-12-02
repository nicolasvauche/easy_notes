# Easy Notes

Prise de notes rapide, par sessions d'écriture. Chaque note commence par un tag de type, et l'application les range à l'enregistrement.

L'application fonctionne hors ligne : les notes sont d'abord écrites dans le navigateur (PC ou iPhone), puis synchronisées avec le PC dès qu'il est joignable.

## Écrire une session

| Tag  | Type                    | Vue          |
|------|-------------------------|--------------|
| `#r` | Compte-rendu de réunion | Réunions     |
| `#i` | Idée                    | Idées        |
| `#p` | Pense-bête              | Pense-bêtes  |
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
- Un texte sans tag devient une idée.
- `Ctrl+Entrée` enregistre la session.

Une fois enregistrée, une note s'ouvre en édition d'un clic. On peut y changer son titre, son corps, ses tags ou sa catégorie.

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
- Les horloges des appareils servent à décider de la plus récente : gardez-les à l'heure (réglage automatique).

## Sauvegarde

La référence est la base CouchDB, dans le volume Docker `easy_notes_couchdb_data`. Pour en garder une copie :

```powershell
docker compose exec couchdb sh -c 'curl -s -u "$COUCHDB_USER:$COUCHDB_PASSWORD" -o /tmp/sauvegarde.json "http://localhost:5984/easy_notes/_all_docs?include_docs=true"'
```

```powershell
docker compose cp couchdb:/tmp/sauvegarde.json .
```

`docker compose down -v` supprime les volumes, donc toutes les notes du PC. N'utilisez pas `-v` sauf pour repartir de zéro.

## Développement

```
public/           application servie telle quelle (pas de build)
  js/parser.js    découpe une session en notes
  js/store.js     lecture et écriture des notes dans PouchDB
  js/query.js     recherche et filtres
  js/conflicts.js résolution des conflits (la plus récente gagne)
  js/sync.js      synchronisation et indicateur d'état
  js/app.js       interface
  sw.js           service worker (cache de l'application)
docker/           Caddyfile et configuration CouchDB
scripts/          setup, copie des bibliothèques, génération des icônes
test/             tests (PouchDB en mémoire, jamais la vraie base)
```

- `npm test` simule un serveur, un PC et un iPhone en mémoire. Les tests ne touchent jamais la base CouchDB ni celle du navigateur.
- Après une modification de `public/`, augmentez `CACHE` dans `public/sw.js` (`easy-notes-v2`…) pour que les appareils installés récupèrent la nouvelle version. Elle s'applique au lancement suivant.
- `npm run icons` régénère les icônes (Windows, PowerShell).
- `npm run vendor` recopie PouchDB, marked et DOMPurify dans `public/vendor` après une mise à jour des dépendances.
