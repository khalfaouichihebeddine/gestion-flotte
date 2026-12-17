# Gestion de flotte

L’application utilise PostgreSQL local via un serveur Node.js. Le navigateur ne se connecte jamais directement à la base de données.

## Prérequis

- Node.js 18 ou ultérieur.
- PostgreSQL installé et démarré.
- Une base de données PostgreSQL vide, par exemple `car_fleet`.

Créez la base avec pgAdmin ou avec la commande PostgreSQL `createdb car_fleet`.

## Installation et lancement

Dans PowerShell, depuis le dossier du projet :

```powershell
Copy-Item .env.example .env
npm install
```

Modifiez `.env` et renseignez :

- `DATABASE_URL` : URL de connexion PostgreSQL avec le nom de la base et le mot de passe du serveur.
- `ADMIN_EMAIL` et `ADMIN_PASSWORD` : identifiants de connexion à l’application.
- `SESSION_SECRET` : secret aléatoire d’au moins 32 caractères. Vous pouvez en générer un avec `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

Puis initialisez le schéma et démarrez l’application :

```powershell
npm run db:init
npm start
```

Ouvrez [http://127.0.0.1:3000](http://127.0.0.1:3000) et connectez-vous avec les valeurs `ADMIN_EMAIL` et `ADMIN_PASSWORD`. Le serveur écoute uniquement sur l’ordinateur local. Gardez `.env` privé et ne publiez pas le serveur tel quel sur Internet.

## Récupérer les données Supabase existantes

Avant de remplacer l’ancienne version, ouvrez son onglet **Sauvegarde**, cliquez sur **Afficher la sauvegarde**, puis copiez le JSON affiché. Une fois la version locale démarrée et connectée, collez ce JSON dans le même onglet et cliquez sur **Restaurer depuis le texte**.

L’import ajoute les chauffeurs, véhicules, réparations et données carburant dans PostgreSQL. Il associe les véhicules par matricule et évite de dupliquer les réparations déjà importées.

## Fichiers

- `server.js` : serveur local, authentification par session et API PostgreSQL.
- `schema.sql` : tables et relations PostgreSQL.
- `db-init.js` : initialise le schéma dans la base configurée.
- `.env.example` : exemple de configuration locale ; copiez-le vers `.env`.
- `script.js`, `style.css`, `index.html` : interface de gestion de flotte.
