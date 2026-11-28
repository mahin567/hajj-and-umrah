# Full setup: otwhajjumrah.com on a VPS with Docker

For a Linux VPS or cloud server (Ubuntu 22.04 or 24.04) where you have root / SSH access.
Shared hosting (cPanel, no SSH or no root) cannot run this: you need a VPS.

You will need: the server's IP address and root password (or SSH key), and access to the DNS settings of otwhajjumrah.com.

## 1. Point the domain to the server (DNS)
At the place where otwhajjumrah.com is managed (your domain registrar, or Hostaze DNS), add:

| Type | Name | Value        |
|------|------|--------------|
| A    | @    | SERVER_IP    |
| A    | www  | SERVER_IP    |

Wait 5 to 60 minutes (sometimes longer). Check from your own computer: `nslookup otwhajjumrah.com` must show SERVER_IP.
Do not start the site before this works, or the free HTTPS certificate cannot be issued.

## 2. Prepare the server
Connect (Windows PowerShell): `ssh root@SERVER_IP`, then:
```
apt update && apt upgrade -y
apt install -y unzip ufw
ufw allow OpenSSH
ufw allow 80
ufw allow 443
ufw --force enable
curl -fsSL https://get.docker.com | sh
```
If the server already runs Apache or Nginx, stop them: `systemctl disable --now apache2 nginx` (ignore "not found").

## 3. Upload the project
On your Windows computer, in the folder with the zip:
```
scp hajj-umrah-project-fixed.zip root@SERVER_IP:/root/
```
(or use WinSCP). Then on the server:
```
mkdir -p /opt/otw && cd /opt/otw
unzip -o /root/hajj-umrah-project-fixed.zip
```

## 4. Settings (.env)
```
cd /opt/otw
cp .env.example .env
docker run --rm python:3.12-slim python -c "import secrets;print(secrets.token_urlsafe(50))"
nano .env
```
Put these lines in `.env` (use the key printed above, and your own long password; letters and numbers only, no spaces):
```
DOMAIN=otwhajjumrah.com
WWW_DOMAIN=www.otwhajjumrah.com
POSTGRES_PASSWORD=PUT_A_LONG_RANDOM_PASSWORD_HERE
DJANGO_SECRET_KEY=PUT_THE_GENERATED_KEY_HERE
STAFF_NOTIFY_EMAILS=your@email.com
```
Optional, to get an email for every enquiry, add your email provider's settings: `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL`.
Save in nano with Ctrl+O, Enter, Ctrl+X. Never share this file.

## 5. Start the site
```
cd /opt/otw
docker compose -f docker-compose.server.yml up -d --build
docker compose -f docker-compose.server.yml ps
```
The first build takes a few minutes. All services should be "running" (db-restore shows "exited 0": that is normal, it only checks the database once).
Watch it start: `docker compose -f docker-compose.server.yml logs -f web backend` (Ctrl+C to leave).

## 6. Create your admin login
```
docker compose -f docker-compose.server.yml exec backend python manage.py createsuperuser
```
Open https://otwhajjumrah.com (the website) and https://otwhajjumrah.com/#/admin (admin panel).

## 7. Fill in the content before you announce the site
- Admin panel, Users: create a second full admin, and an account for each staff member.
- Trust centre: licence number, issuer, expiry, verify link, and the policy and team text.
- Umrah pricing: every price starts empty ("Price on request"). Enter flights, hotels, meals, guide, visa, the transport grid and additional tour prices.
- Packages, hotels, blog: check them.
- Send a test enquiry and a test appointment from the public site and see them in the Inbox (and in your email, if you set email up).

## 8. Backups
The database is saved automatically every 6 hours into `/opt/otw/backups` (14 days kept), and restored by itself if the database is ever emptied.
That folder is on the same server, so also copy it away now and then. From your Windows computer:
```
scp -r root@SERVER_IP:/opt/otw/backups C:\otw-backups
```
Never run `docker compose down -v` on the live server: it deletes the database volume.

## 9. Updating the site later
Upload the new zip, then:
```
cd /opt/otw
unzip -o /root/hajj-umrah-project-fixed.zip      # keeps your .env, database and backups
docker compose -f docker-compose.server.yml up -d --build
```

## 10. Forgot the admin password
Another full admin opens Users, Edit, sets a new password. Otherwise, on the server:
`docker compose -f docker-compose.server.yml exec backend python manage.py changepassword YOUR_USERNAME`
This never touches the data.

## If something goes wrong
| Problem | What to do |
|---|---|
| Browser says the connection is not private / no certificate | DNS is not pointing at the server yet, or ports 80 and 443 are blocked (also check the firewall in the Hostaze panel). Check `docker compose -f docker-compose.server.yml logs web`. |
| "port is already allocated" or "address already in use" | Another web server is using port 80 or 443: `systemctl disable --now apache2 nginx`, then start again. |
| Site opens but shows "Bad Request (400)" | `DOMAIN` in `.env` is not exactly otwhajjumrah.com. Fix it and run the start command again. |
| The site shows an error or no data | `docker compose -f docker-compose.server.yml logs backend` and send me the last lines. |
| `www` does not work | Add the DNS "A" record for `www` and set `WWW_DOMAIN` in `.env`, then start again. |
