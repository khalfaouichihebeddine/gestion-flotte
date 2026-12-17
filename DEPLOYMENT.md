# Gestion de flotte — Ubuntu LAN deployment

This guide deploys the app on Ubuntu with Node.js and nginx on the host and PostgreSQL in Docker. It assumes the server uses `192.168.50.150`, PostgreSQL is published only on `127.0.0.1:5432`, and UFW already allows only SSH/HTTP/HTTPS (22/80/443).

**No Certbot, extra firewall ports, or public Node/PostgreSQL listeners are used.** The app must remain bound to `127.0.0.1:3000`; nginx is its only network-facing proxy.

Examples use `fleet.home.arpa`. Keep it or replace it everywhere with your chosen LAN hostname. Configure the router's local DNS to resolve that hostname to `192.168.50.150`.

## 1. Back up PostgreSQL

Keep the existing nightly `pg_dump` cron entry unchanged. Before deploying migrations:

1. Confirm a recent dump exists and is readable.
2. Restore it to a disposable test database and verify the data.
3. Keep a fresh production backup before running migrations.

Use the restore instructions in [the README](README.md#restore-a-nightly-database-backup-safely). Never test a restore against the production database.

## 2. Get the code onto Ubuntu

The GitHub repository is private. Configure a **read-only SSH deploy key** for the Ubuntu deployment account; do not put a GitHub token in a clone URL or commit credentials.

Install Node.js 18 or later and nginx. Clone the pushed `main` branch into `/opt/gestion-flotte`, then create a restricted service account and install dependencies:

```bash
sudo groupadd --system gestion-flotte
sudo useradd --system --gid gestion-flotte --create-home \
  --home-dir /var/lib/gestion-flotte --shell /usr/sbin/nologin gestion-flotte
sudo install -d -o gestion-flotte -g gestion-flotte -m 0750 /opt/gestion-flotte
sudo -u gestion-flotte git clone \
  git@github.com:khalfaouichihebeddine/gestion-flotte.git /opt/gestion-flotte
cd /opt/gestion-flotte
sudo -u gestion-flotte npm ci --omit=dev
sudo chown -R root:gestion-flotte /opt/gestion-flotte
sudo chmod -R u=rwX,g=rX,o= /opt/gestion-flotte
```

If the service account does not already have the deploy key, set it up securely in `/var/lib/gestion-flotte/.ssh` with owner `gestion-flotte` and mode `0700` on the directory. Keep its private key outside the application repository.

Check the Node.js binary path with `command -v node`. If it is not `/usr/bin/node`, update `ExecStart` in the systemd unit before installing it.

## 3. Create a LAN CA and server certificate

### Recommended: mkcert on a trusted admin computer

Install [mkcert](https://github.com/FiloSottile/mkcert) on a trusted admin computer. Run these commands in a private working directory:

```text
mkcert -install
mkcert -cert-file gestion-flotte.crt -key-file gestion-flotte.key 192.168.50.150 fleet.home.arpa
mkcert -CAROOT
```

`mkcert -install` trusts the CA on that computer. The final command shows where mkcert stores `rootCA.pem`. **Never copy or share `rootCA-key.pem`.** Copy only `gestion-flotte.crt` and `gestion-flotte.key` to Ubuntu over SSH:

```bash
scp gestion-flotte.crt gestion-flotte.key <ssh-user>@192.168.50.150:/tmp/
```

Then on Ubuntu install them with restrictive key permissions:

```bash
sudo install -o root -g root -m 0644 /tmp/gestion-flotte.crt /etc/ssl/certs/gestion-flotte.crt
sudo install -o root -g root -m 0600 /tmp/gestion-flotte.key /etc/ssl/private/gestion-flotte.key
sudo rm /tmp/gestion-flotte.crt /tmp/gestion-flotte.key
```

Keep the CA private key on the trusted admin computer. Do not copy it to Ubuntu, client devices, or the repository.

### OpenSSL alternative

If mkcert is unavailable, create the CA and issue the certificate with OpenSSL. Run this on Ubuntu from a root shell. The CA key is encrypted; keep an offline secure backup, then remove it from the server after issuance.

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

Install the leaf certificate and key, then exit the root shell:

```bash
install -o root -g root -m 0644 gestion-flotte.crt /etc/ssl/certs/gestion-flotte.crt
install -o root -g root -m 0600 gestion-flotte.key /etc/ssl/private/gestion-flotte.key
exit
```

Distribute only `rootCA.crt` to client devices. After keeping an offline secure copy of the encrypted CA key, remove the CA key and temporary signing files from Ubuntu:

```bash
sudo rm /root/gestion-flotte-ca/rootCA.key \
  /root/gestion-flotte-ca/gestion-flotte.csr \
  /root/gestion-flotte-ca/gestion-flotte.ext \
  /root/gestion-flotte-ca/rootCA.srl
```

### Trust the CA on your devices

Transfer only the public CA certificate using a trusted method. For mobile devices and Windows devices other than the mkcert computer, convert PEM to DER if needed. For the OpenSSL alternative, use `rootCA.crt` as the input file:

```bash
openssl x509 -in rootCA.pem -outform DER -out gestion-flotte-root-ca.cer
```

- **Windows:** mkcert's `-install` trusts its CA on the computer where it ran. On another Windows device, open the `.cer` file, select **Install Certificate**, choose **Current User** (or **Local Machine** if appropriate), then select **Trusted Root Certification Authorities**.
- **Android:** Install the `.cer` as a **CA certificate** under **Security / Security & privacy → Encryption & credentials → Install a certificate**. Names vary by Android version. Android warns about user-installed CAs, and some apps do not trust them.
- **iPhone/iPad:** Open the `.cer` to install its profile. Then go to **Settings → General → About → Certificate Trust Settings** and enable full trust for the root CA. Menu names vary by iOS version.

Only trust this CA on devices you administer. Never distribute its private key.

## 4. Configure the app

Create `/opt/gestion-flotte/.env` with `sudoedit`; do not commit or share it. Include the required production settings:

```dotenv
DATABASE_URL=postgres://<db-user>:<url-encoded-password>@127.0.0.1:5432/<database>
ADMIN_EMAIL=<admin-email>
ADMIN_PASSWORD=<strong-bootstrap-password>
SESSION_SECRET=<random-value-at-least-32-characters>
PORT=3000
COOKIE_SECURE=true
```

URL-encode any reserved characters in the database password. Generate the session secret locally, for example with `openssl rand -hex 32`; do not paste it into chat or source control. The `.env.example` value `COOKIE_SECURE=false` is for local HTTP development only.

Protect `.env` and make the app readable, not writable, by its service account:

```bash
sudo chown root:gestion-flotte /opt/gestion-flotte/.env
sudo chmod 0640 /opt/gestion-flotte/.env
```

Take a fresh database backup, then apply migrations:

```bash
cd /opt/gestion-flotte
sudo -u gestion-flotte npm run db:init
```

The migrations add persistent PostgreSQL sessions and user roles. On an empty users table, the first app start bootstraps the admin from `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

## 5. Install systemd and nginx

Install and start the systemd service:

```bash
sudo cp /opt/gestion-flotte/deploy/systemd/gestion-flotte.service /etc/systemd/system/gestion-flotte.service
sudo systemctl daemon-reload
sudo systemctl enable --now gestion-flotte
sudo systemctl status gestion-flotte
```

The app remains bound to `127.0.0.1:3000`. Express trusts one proxy hop; nginx forwards `X-Forwarded-Proto`, allowing secure session cookies to work over HTTPS.

Install the nginx config. If using a hostname other than `fleet.home.arpa`, edit `/etc/nginx/sites-available/gestion-flotte` and replace the example hostname in both `server_name` entries and both host allowlists. The certificate SAN must match the chosen hostname and the IP.

```bash
sudo cp /opt/gestion-flotte/deploy/nginx/gestion-flotte.conf /etc/nginx/sites-available/gestion-flotte
sudo ln -s /etc/nginx/sites-available/gestion-flotte /etc/nginx/sites-enabled/gestion-flotte
sudo nginx -t
sudo systemctl reload nginx
```

The config redirects HTTP to HTTPS and proxies to `127.0.0.1:3000`. It listens only on 80/443, sets forwarded headers, enables gzip, and allows JSON requests up to 10 MB. Do not add firewall rules or router port forwards for Node or PostgreSQL.

## 6. Verify deployment

Run on Ubuntu:

```bash
sudo systemctl is-active gestion-flotte nginx
sudo nginx -t
sudo ss -ltnp
docker ps --format 'table {{.Names}}\t{{.Ports}}'
sudo ufw status
```

Confirm Node listens only on `127.0.0.1:3000`, PostgreSQL only on `127.0.0.1:5432`, and UFW still permits only 22/80/443.

From a client with the CA installed and local DNS configured:

```bash
curl -I http://192.168.50.150/
curl -fsS https://fleet.home.arpa/api/health
```

Expect an HTTP-to-HTTPS redirect and `{"status":"ok","database":"ok"}`. Use your selected hostname instead of `fleet.home.arpa`.

## 7. Functional and recovery checklist

- [ ] Sign in as admin; verify an incorrect password is rejected; sign out.
- [ ] Create a temporary viewer with `node scripts/manage-user.js create viewer-test@example.com viewer`; verify reads work and writes are denied; disable the viewer afterward.
- [ ] Create, edit, and delete a test vehicle, repair, and fuel entry.
- [ ] Export vehicle, repair, and fuel `.xlsx` files and open them.
- [ ] Download a JSON backup from **Sauvegarde**.
- [ ] Restore the nightly PostgreSQL dump into a **disposable test database**, not production. Stop the service, change only `DATABASE_URL` in `.env` to that test database, run `sudo -u gestion-flotte npm run db:init`, start the service, import the JSON backup, and verify drivers, vehicles, repairs, fuel, and history. Restore the production `DATABASE_URL` and restart the service when finished.
- [ ] Sign in on production, run `sudo systemctl restart gestion-flotte`, refresh the browser, and confirm the session survives.
- [ ] Run `npm test` from the project directory.

Keep the existing nightly `pg_dump` cron entry unchanged. For dump-format-specific restore commands, see [the README](README.md#restore-a-nightly-database-backup-safely).

For service diagnostics:

```bash
sudo journalctl -u gestion-flotte -n 100 --no-pager
sudo journalctl -u nginx -n 100 --no-pager
```
