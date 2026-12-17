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

`npm run db:init` applique, dans l’ordre, les migrations SQL numérotées présentes dans `migrations/`. Chaque migration est enregistrée dans `schema_migrations` et appliquée une seule fois, dans une transaction. Avant de mettre en service une nouvelle version, sauvegardez la base puis exécutez `npm run db:init`. Le serveur vérifie la connexion à PostgreSQL au démarrage mais ne modifie plus le schéma automatiquement.

`GET /api/health` vérifie la connexion à PostgreSQL sans nécessiter de session. Il retourne `200` lorsque la base répond et `503` si elle est indisponible.

Les sessions sont stockées dans PostgreSQL (`app_sessions`) et la table est créée par la migration `003_app_sessions.sql`. Les réponses HTTP incluent les en-têtes Helmet, avec une politique CSP compatible avec les gestionnaires d’événements en ligne existants. L’API est limitée à 600 requêtes par adresse IP toutes les 15 minutes ; la connexion est limitée à 10 tentatives sur la même période.

### Interface de saisie chauffeur

Les conducteurs utilisent l’interface séparée `/saisie/` sur le même serveur. Elle réutilise la session HttpOnly `SameSite=Strict`, permet de choisir un véhicule actif, d’enregistrer le montant et le compteur, et d’afficher les dix dernières saisies du conducteur. Un administrateur définit le prix courant par litre dans la fiche de chaque véhicule ; les saisies chauffeur enregistrent une copie de ce prix et calculent les litres sans demander cette information au conducteur. Une modification ultérieure du prix s’applique uniquement aux nouvelles saisies. Les requêtes restent sur la même origine ; aucun jeton CSRF supplémentaire n’est utilisé avec la politique de cookie actuelle.

La page `/saisie/` applique une CSP plus stricte que l’interface d’administration : scripts et styles doivent venir de la même origine, sans scripts, gestionnaires d’événements ou styles intégrés. Cette séparation conserve les gestionnaires en ligne historiques de l’administration sans les autoriser dans la nouvelle interface.

L’application est installable depuis Chrome sur Android lorsqu’elle est servie en HTTPS. Son service worker met en cache uniquement la page et les ressources statiques de l’interface, jamais les réponses API. Les saisies à envoyer et les informations minimales nécessaires au choix hors ligne des véhicules sont stockées côté application dans IndexedDB, liées à l’identifiant du conducteur, et envoyées avec le même `client_uuid` après reconnexion. Un 401 conserve la file et demande une nouvelle connexion ; se déconnecter avec des saisies en attente demande confirmation et ne supprime pas la file.

La migration `004_users.sql` crée les comptes avec les rôles `admin` et `viewer`. Au premier démarrage sans utilisateur, le compte `ADMIN_EMAIL` / `ADMIN_PASSWORD` défini dans `.env` est enregistré avec un hash bcrypt. Les lecteurs peuvent consulter les données, mais toutes les méthodes d’écriture nécessitent un administrateur. Les comptes se créent ou se désactivent depuis un terminal interactif :

```bash
node scripts/manage-user.js create lecteur@example.com viewer
node scripts/manage-user.js create admin@example.com admin
node scripts/manage-user.js disable lecteur@example.com
```

Le script demande le mot de passe sans l’afficher. Appliquez d’abord les migrations avec `npm run db:init`.

## Récupérer les données Supabase existantes

Avant de remplacer l’ancienne version, ouvrez son onglet **Sauvegarde**, cliquez sur **Afficher la sauvegarde**, puis copiez le JSON affiché. Une fois la version locale démarrée et connectée, collez ce JSON dans le même onglet et cliquez sur **Restaurer depuis le texte**.

L’import ajoute les chauffeurs, véhicules, réparations et données carburant dans PostgreSQL. Il associe les véhicules par matricule, évite de dupliquer les réparations et l’historique déjà importés, et met à jour le carburant par véhicule et période. L’import complet s’effectue dans une transaction : en cas d’erreur, aucune partie de l’import n’est conservée. Les anciennes sauvegardes sans historique restent acceptées.

Les dates de visite, d’assurance, de taxe, de carte d’exploitation et de réparation sont vérifiées côté serveur au format strict `YYYY-MM-DD`, y compris la validité du jour dans le mois. Les types acceptés sont `Camion`, `Voiture` et `Chariot élévateur` ; les filiales acceptées sont `CBK`, `CBK Distribution`, `SBE`, `SBPI` et `Avibus`.

## Déploiement Ubuntu sur le réseau local

Pour un guide de déploiement autonome, voir [DEPLOYMENT.md](DEPLOYMENT.md).

Cette configuration garde Node.js et PostgreSQL accessibles uniquement sur la boucle locale : l’application écoute sur `127.0.0.1:3000` et PostgreSQL doit être publié par Docker sur `127.0.0.1:5432`. N’ouvrez aucun nouveau port et ne modifiez pas les règles UFW existantes (22, 80 et 443). Seul nginx reçoit les connexions HTTP/HTTPS du LAN.

Les exemples ci-dessous utilisent `fleet.home.arpa` comme nom DNS local. Remplacez-le par le nom que vous choisissez dans les commandes de certificat, la configuration nginx et le DNS du routeur. Configurez ce nom dans le DNS local du routeur pour qu’il pointe sur `192.168.50.150`. Si votre routeur ne permet pas de définir de DNS local, vous pouvez accéder à l’application par son adresse IP, qui est également dans le certificat.

### Créer la CA et le certificat LAN

Le moyen recommandé est d’utiliser mkcert sur un poste d’administration de confiance, puis de copier uniquement le certificat serveur et sa clé vers Ubuntu. La clé privée de la CA ne doit jamais être transférée au serveur ni aux appareils clients.

Installez [mkcert](https://github.com/FiloSottile/mkcert) sur le poste d’administration selon les instructions du projet, puis exécutez :

```text
mkcert -install
mkcert -cert-file gestion-flotte.crt -key-file gestion-flotte.key 192.168.50.150 fleet.home.arpa
mkcert -CAROOT
```

La dernière commande indique le dossier local contenant `rootCA.pem`. Ne copiez ni ne partagez `rootCA-key.pem`. Transférez vers Ubuntu `gestion-flotte.crt` et `gestion-flotte.key`, par une connexion SSH de confiance :

```bash
scp gestion-flotte.crt gestion-flotte.key <utilisateur-ssh>@192.168.50.150:/tmp/
sudo install -o root -g root -m 0644 /tmp/gestion-flotte.crt /etc/ssl/certs/gestion-flotte.crt
sudo install -o root -g root -m 0600 /tmp/gestion-flotte.key /etc/ssl/private/gestion-flotte.key
rm gestion-flotte.crt gestion-flotte.key
sudo rm /tmp/gestion-flotte.crt /tmp/gestion-flotte.key
```

Si mkcert n’est pas disponible, OpenSSL peut créer une CA et signer le certificat sur Ubuntu. Conservez une copie chiffrée hors du serveur de la clé de CA avant de la retirer du serveur ; cette clé ne sert pas au fonctionnement quotidien de nginx.

```bash
sudo install -d -m 0700 /root/gestion-flotte-ca
sudo -i
cd /root/gestion-flotte-ca
openssl genrsa -aes256 -out rootCA.key 4096
openssl req -x509 -new -key rootCA.key -sha256 -days 3650 \
  -out rootCA.crt -subj "/CN=Gestion Flotte LAN Root CA" \
  -addext "basicConstraints=critical,CA:TRUE" \
  -addext "keyUsage=critical,keyCertSign,cRLSign" \
  -addext "subjectKeyIdentifier=hash"
openssl genrsa -out gestion-flotte.key 2048
openssl req -new -key gestion-flotte.key -out gestion-flotte.csr \
  -subj "/CN=fleet.home.arpa"
tee gestion-flotte.ext >/dev/null <<'EOF'
subjectAltName=IP:192.168.50.150,DNS:fleet.home.arpa
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
EOF
openssl x509 -req -in gestion-flotte.csr -CA rootCA.crt -CAkey rootCA.key \
  -CAcreateserial -out gestion-flotte.crt -days 825 -sha256 -extfile gestion-flotte.ext
chmod 0600 rootCA.key gestion-flotte.key
chmod 0644 rootCA.crt gestion-flotte.crt
```

Exit the root shell after certificate creation. Install `/root/gestion-flotte-ca/gestion-flotte.crt` and `gestion-flotte.key` to the nginx paths above. Distribute only `rootCA.crt` to client devices. Keep `rootCA.key` encrypted and offline in a secure backup. After verifying that backup, remove only the CA private key and temporary signing files from the server:

```bash
sudo rm /root/gestion-flotte-ca/rootCA.key \
  /root/gestion-flotte-ca/gestion-flotte.csr \
  /root/gestion-flotte-ca/gestion-flotte.ext \
  /root/gestion-flotte-ca/rootCA.srl
```

Do not copy any private key into the repository.

### Install the CA certificate on client devices

Transfer only the public CA certificate (`rootCA.pem` from mkcert or `rootCA.crt` from OpenSSL) to each device using a trusted method. To create a DER file usable on mobile devices and other Windows computers, convert the certificate if needed. For the OpenSSL CA, use `rootCA.crt` instead of `rootCA.pem` in this command:

```bash
openssl x509 -in rootCA.pem -outform DER -out gestion-flotte-root-ca.cer
```

- **Windows:** On the Windows computer where mkcert was installed, `mkcert -install` normally installs its CA automatically. On another Windows device, open the `.cer` file, choose **Install Certificate**, select **Current User** (or **Local Machine** if appropriate), then place it in **Trusted Root Certification Authorities**.
- **Android:** Copy the `.cer` file to the device. In Settings, find **Security** / **Security & privacy** → **Encryption & credentials** → **Install a certificate** → **CA certificate**. Confirm the system warning. Menu names vary by Android version. Android may show a persistent warning for user-installed CAs, and some apps do not trust user-installed CAs.
- **iPhone/iPad:** Transfer and open the `.cer` file to install its configuration profile. Then go to **Settings → General → About → Certificate Trust Settings** and enable full trust for this root certificate. Menu names can vary by iOS version.

Trust the CA only on devices you administer. A trusted CA can authenticate certificates for the devices where it is installed. Never distribute its private key.

### Configure the Ubuntu service

Copy the application into `/opt/gestion-flotte`, including `package-lock.json`, `migrations/`, and all backend/frontend files. Ensure the systemd `ExecStart` path matches the installed Node.js binary (`command -v node`):

```bash
sudo groupadd --system gestion-flotte
sudo useradd --system --gid gestion-flotte --create-home \
  --home-dir /var/lib/gestion-flotte --shell /usr/sbin/nologin gestion-flotte
sudo chown -R gestion-flotte:gestion-flotte /opt/gestion-flotte
cd /opt/gestion-flotte
sudo -u gestion-flotte npm ci --omit=dev
sudo chown -R root:gestion-flotte /opt/gestion-flotte
sudo chmod -R u=rwX,g=rX,o= /opt/gestion-flotte
```

Create `/opt/gestion-flotte/.env` with the production database URL, bootstrap admin credentials, and a random `SESSION_SECRET` of at least 32 characters. Keep all application secrets and runtime configuration in this file, not in the service unit or repository. Set `PORT=3000` and **`COOKIE_SECURE=true`**. The production database URL must use `127.0.0.1:5432`. The service starts from the app directory so `dotenv` loads this file. Protect it:

```bash
sudo chown root:gestion-flotte /opt/gestion-flotte/.env
sudo chmod 0640 /opt/gestion-flotte/.env
```

Keep the existing nightly `pg_dump` cron entry unchanged. Before migration, confirm that the scheduled dump has completed and that its backup is readable. Restore a dump into a separate test database before using it as a production recovery plan; do not restore over the live database as a test.

Run the schema migrations using the production `.env` only after taking a fresh backup:

```bash
cd /opt/gestion-flotte
sudo -u gestion-flotte npm run db:init
```

Install and start the systemd unit:

```bash
sudo cp deploy/systemd/gestion-flotte.service /etc/systemd/system/gestion-flotte.service
sudo systemctl daemon-reload
sudo systemctl enable --now gestion-flotte
sudo systemctl status gestion-flotte
```

The unit runs Node as the unprivileged `gestion-flotte` account and provides a writable state directory for the service account. Node remains bound to loopback; `trust proxy` is set to one hop and nginx supplies `X-Forwarded-Proto`, so Express recognizes HTTPS and sends the `Secure` session cookie when `COOKIE_SECURE=true`.

### Configure nginx and verify network bindings

Install the provided nginx server block, then test and reload nginx:

```bash
sudo cp deploy/nginx/gestion-flotte.conf /etc/nginx/sites-available/gestion-flotte
sudo ln -s /etc/nginx/sites-available/gestion-flotte /etc/nginx/sites-enabled/gestion-flotte
sudo nginx -t
sudo systemctl reload nginx
```

The block redirects HTTP to HTTPS, proxies only to `127.0.0.1:3000`, forwards the HTTPS scheme, enables gzip, and allows request bodies up to 10 MB for JSON backups. It listens only on ports 80 and 443. Do not add a firewall rule or router port-forward for Node or PostgreSQL. Verify the listeners and PostgreSQL Docker publication:

```bash
sudo ss -ltnp
docker ps --format 'table {{.Names}}\t{{.Ports}}'
sudo ufw status
```

Node should appear on `127.0.0.1:3000`; PostgreSQL should appear on `127.0.0.1:5432`; nginx serves the LAN on ports 80/443. Keep the existing UFW policy limited to 22/80/443.

After installing the CA on a client and configuring local DNS, verify the redirect and health endpoint:

```bash
curl -I http://192.168.50.150/
curl -fsS https://fleet.home.arpa/api/health
```

The health endpoint must return HTTP 200 and `{"status":"ok","database":"ok"}`. Use the actual hostname selected above in place of `fleet.home.arpa`.

### Restore a nightly database backup safely

Keep the existing cron schedule and dump command intact. First identify whether the saved dump is a PostgreSQL custom archive (`pg_dump -Fc`) or plain SQL. Create a disposable test database in the existing PostgreSQL container; substitute the existing container name, database role, and a unique test database name:

```bash
docker exec -i <postgres-container> createdb -U <db-role> gestion_flotte_restore_test
```

For a custom-format dump:

```bash
docker exec -i <postgres-container> pg_restore -U <db-role> \
  --no-owner -d gestion_flotte_restore_test < /path/to/nightly-backup.dump
```

For a plain SQL dump:

```bash
docker exec -i <postgres-container> psql -U <db-role> \
  -d gestion_flotte_restore_test < /path/to/nightly-backup.sql
```

If PostgreSQL requires a password, use the existing protected PostgreSQL authentication mechanism; do not put the password in the command line. To test migrations against the restored copy, temporarily set `DATABASE_URL` in the protected application `.env` to the test database, run `npm run db:init`, then restore the production value before starting/restarting the service. Never point a restore command at the production database.

### Final deployment test checklist

Run these checks from a LAN client after the CA is trusted, the local DNS name resolves, and the service is running. Use the actual hostname selected for your LAN.

- [ ] **Network and HTTPS:** `curl -I http://192.168.50.150/` returns a redirect to HTTPS. `curl -fsS https://fleet.home.arpa/api/health` returns `{"status":"ok","database":"ok"}`. In the browser, open the app with no certificate warning and confirm the session cookie is marked `Secure` and `HttpOnly`.
- [ ] **Admin login:** sign in with the bootstrap admin and sign out. Confirm an incorrect password is rejected.
- [ ] **Viewer permissions:** create a temporary viewer using `node scripts/manage-user.js create viewer-test@example.com viewer`. Confirm the viewer can read records but cannot create or modify one. Disable the temporary account afterward with `node scripts/manage-user.js disable viewer-test@example.com`.
- [ ] **Vehicle CRUD:** as admin, create a uniquely named test vehicle, edit it, confirm it appears in the dashboard, then delete it.
- [ ] **Repair CRUD:** add a repair to the test vehicle, edit it, confirm its values in the vehicle history, then delete it.
- [ ] **Fuel tracking:** add a first odometer reading, add a later fuel entry, confirm distance and consumption calculations, then remove the test entries.
- [ ] **XLSX exports:** export the vehicle list, a repair history, and fuel data. Confirm each downloaded `.xlsx` opens and contains the expected rows.
- [ ] **JSON backup and test restore:** download a JSON backup in **Sauvegarde**. Restore the nightly PostgreSQL dump to the disposable test database described above. Stop the service, change only `DATABASE_URL` in `/opt/gestion-flotte/.env` to the test database, run `sudo -u gestion-flotte npm run db:init` from `/opt/gestion-flotte`, then start the service. Sign in to the test copy, import the downloaded JSON, and verify drivers, vehicles, repairs, fuel, and history. Restore the production `DATABASE_URL` and restart the service afterward. Do not restore or import test data into the production database.
- [ ] **Session persistence:** on production, sign in, restart only Node with `sudo systemctl restart gestion-flotte`, refresh the browser, and confirm the session is still authenticated. This verifies sessions persist in PostgreSQL.
- [ ] **Services and bindings:** `sudo systemctl is-active gestion-flotte nginx` reports both active; `sudo nginx -t` succeeds. Inspect `sudo ss -ltnp`, `docker ps --format 'table {{.Names}}\t{{.Ports}}'`, and `sudo ufw status` to confirm Node and PostgreSQL are loopback-only and no firewall ports beyond 22/80/443 are open.
- [ ] **Logs:** if any check fails, inspect `sudo journalctl -u gestion-flotte -n 100 --no-pager` and `sudo journalctl -u nginx -n 100 --no-pager`; do not paste secrets from logs into public channels.

Run the automated application tests from the project directory:

```bash
npm test
```

The browser checklist exercises deployment behavior against the real Ubuntu/PostgreSQL/nginx setup; the automated tests do not replace the test-database restore check.

## Fichiers

- `server.js` : configuration Express, middleware et démarrage local.
- `routes/` : routes HTTP pour les pages, l’authentification et les données.
- `controllers/` : traitement des requêtes et réponses HTTP.
- `models/` : accès PostgreSQL, données métier et vérification des identifiants.
- `middleware/` : middleware d’authentification et de gestion des routes asynchrones.
- `validation/data-validation.js` : validation partagée pour les API et les imports.
- `scripts/manage-user.js` : crée ou désactive un compte depuis un terminal interactif.
- `index.html`, `script.js`, `style.css` : interface statique servie par le contrôleur de pages.
- `migrations/` : migrations SQL numérotées pour créer et faire évoluer le schéma PostgreSQL.
- `deploy/systemd/gestion-flotte.service` : unité systemd pour l’application Node.js.
- `deploy/nginx/gestion-flotte.conf` : serveur nginx HTTPS LAN avec redirection HTTP.
- `db-init.js` : applique les migrations en attente dans la base configurée.
- `.env.example` : exemple de configuration locale ; copiez-le vers `.env`.
