# Own The World – Hajj & Umrah (React + Django)

## Run everything with Docker (PostgreSQL + Django + React)
Needs Docker Desktop (Windows/Mac) or Docker Engine. From this folder:
```
docker compose up --build
docker compose exec backend python manage.py createsuperuser    # in a second terminal, once
```
Site: http://localhost:5173   API: http://localhost:8000/api/packages/   Django admin: http://localhost:8000/admin/
- The first start takes a few minutes (it downloads images and runs `npm install`). Migrations run automatically.
- Data lives in the `pgdata` Docker volume, so it survives `docker compose down`. `docker compose down -v` deletes it.
- Optional: `cp .env.example .env` and change `POSTGRES_PASSWORD` BEFORE the first start (changing it later does not change an existing database).
- Demo data: `docker compose exec backend python manage.py seed_demo`
- Tests: `docker compose exec backend python manage.py test`
- Back up: automatic, see "Automatic database backup and recovery" below. Manual copy: `docker compose exec db pg_dump -U otw otw > backup.sql`
- Production on a server: `docker-compose.prod.yml` (PostgreSQL + gunicorn, secrets from `.env`, put HTTPS in front). See the comments at the top of that file.

## Deploy on your own server with Docker only (no GitHub, Vercel or Netlify)
`docker-compose.server.yml` runs everything on one server: the website (Caddy, free automatic HTTPS), Django, PostgreSQL and the automatic backups.
1. Get a Linux server (a small VPS, 2 GB RAM is enough) and a domain whose DNS "A" record points to the server's IP. Open ports 80 and 443.
2. Install Docker on the server: `curl -fsSL https://get.docker.com | sh`
3. Copy this whole folder to the server (zip it, upload with `scp` or WinSCP, unzip). No GitHub needed.
4. In the folder: `cp .env.example .env` and set `DOMAIN`, `POSTGRES_PASSWORD`, `DJANGO_SECRET_KEY` (make one with `docker run --rm python:3.12-slim python -c "import secrets;print(secrets.token_urlsafe(50))"`), and the email settings if you want enquiry alerts.
5. Start: `docker compose -f docker-compose.server.yml up -d --build`
6. Create your login once: `docker compose -f docker-compose.server.yml exec backend python manage.py createsuperuser`
7. Open `https://your-domain` (site) and `https://your-domain/#/admin` (admin panel).
- Update later: copy the new files over the old ones and run step 5 again. Your data stays in the `pgdata` volume and in `backups/`.
- See the log: `docker compose -f docker-compose.server.yml logs -f`. Stop: `... down` (never add `-v`, that deletes the database volume; the backup would restore it, but do not rely on that).
- Test without a domain: set `DOMAIN=:80`, `ALLOWED_HOSTS=<server ip>`, `SECURE_SSL_REDIRECT=0`. The Django `/admin/` login needs https; the React admin panel works on http.
- Only ports 80 and 443 are open to the internet. Django and PostgreSQL are not reachable from outside.

## Admin users: who can sign in to the admin panel
A **full admin** opens **Users** in the admin panel menu and presses **Add user** (username, email, password). The new person can sign in at `#/admin` straight away.
- **Staff** (default): can use everything in the panel except the Users page.
- **Full admin** (tick the box): can also add, edit, disable and delete users. Only full admins see the Users page.
- Edit a person to change their email, make them a full admin, set a new password, or untick **Active** to block them. Disabling, deleting or changing a password signs them out at once.
- Safety rules: you cannot disable, delete or demote your own account, and there is always at least one active full admin.
- Your first full admin is the one made with `createsuperuser`. Give each person their own account instead of sharing one password.

## Lost the admin password
- If another **full admin** exists: they open **Users**, press **Edit** on your name and set a new password.
- Otherwise use the server (Docker): `docker compose exec backend python manage.py changepassword YOUR_USERNAME` (on the live server add `-f docker-compose.server.yml`). To see the usernames first: `docker compose exec backend python manage.py shell -c "from django.contrib.auth import get_user_model as g; print([u.username for u in g().objects.all()])"`.
- Tip: keep two full admins (for example the owner and one trusted person), so one lost password never locks you out.

## Automatic database backup and recovery
Both compose files (`docker-compose.yml` and `docker-compose.prod.yml`) now run two extra helpers. Nothing to set up.
- **db-backup** saves the whole database to the `backups/` folder next to `docker-compose.yml` every 6 hours (`otw_YYYYMMDD_HHMMSS.dump`) and keeps the newest 56 (14 days). An empty database is never saved, so a reset cannot push your good backups out.
- **db-restore** runs before the website starts, every time. If the database is empty (volume deleted, `docker compose down -v`, new server, wiped database) it restores the newest good backup by itself. If the newest file is damaged it tries the next older one. If the database has data, it does nothing. If it cannot reach the database, it restores nothing.
- Windows: if Docker says `error while creating mount source path ... backups: file exists`, close the stack (`docker compose down`), delete the `backups` folder (or file) and unzip a fresh one, or set `BACKUP_DIR=C:/Users/YourName/Documents/otw-backups` in `.env` (create that folder first). If it still fails, restart Docker Desktop.
- Settings in `.env` (all optional): `BACKUP_DIR` (folder, default `./backups`), `BACKUP_INTERVAL_HOURS` (default 6), `BACKUP_KEEP` (default 56).
- The backups folder is outside the database volume, so it survives a database reset. It does NOT protect against losing the whole computer or server: copy `backups/` to another place now and then (another disk, Google Drive/Dropbox sync, or `BACKUP_DIR` pointing to a synced folder).
- Backup now: `docker compose exec db-backup sh -c "pg_dump -Fc -f /backups/otw_manual_$(date +%Y%m%d_%H%M%S).dump"` (file names must start with `otw_` to be used for recovery).
- Recover after a reset: just start again (`docker compose up -d`). Test it: `docker compose down -v && docker compose up -d` deletes the database and it comes back from `backups/` by itself. Restoring over a database that already has data is deliberately not automatic; do it with `pg_restore --clean --if-exists -d otw file.dump`.
- Uploaded blog pictures and quotation PDFs live in the database, so they are included.

## Hajj packages: the rules in one place
```
Shifting      -> Awal or Akhir Fatra -> Exclusive (always long)  or  Zone based -> Long or Short   (two stays: a second hotel)
Non-shifting  -> Long or Short -> Zone based                                                      (one stay, no travel period)
```
- Every Hajj package has: a category, Long/Short, a travel period (Shifting only), at least one room price, and status **Open** (or Sold out) to appear on the site.
- The admin panel **refuses** to open a Hajj package that is missing one of these and tells you which. Drafts can stay incomplete.
- The starting ("from") price is always the cheapest room price. It is worked out by the server, never typed.
- Hotel distance, zone and long/short wording is written the same way on every card and page (`frontend/src/lib/utils.js`). Hotel zones live in one table (`frontend/src/lib/zones.js`); add-on prices (VIP tent, Hajj bus) in one place (`frontend/src/data.js`, `UPGRADES`).
- Umrah-only fields (nights, inclusions, return date, single hotel) are emptied on a Hajj package, and Hajj-only fields are emptied on an Umrah package, so they never show up by mistake.

## Umrah quotation PDF
The "Customize Umrah" page lets a visitor send their quotation PDF to the office. They must enter their name and phone number first.
- The PDF is saved with the enquiry: **Admin, Inbox, Enquiries, "Quotation PDF" button**. Staff also get the usual email alert (`STAFF_NOTIFY_EMAILS`).
- To also have it arrive on the **company WhatsApp number**, set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_NOTIFY_TO` (see `backend/.env.example`). This uses the WhatsApp Business Cloud API from Meta, which needs a Meta Business account; Meta only allows a free-form document to a number that messaged your business in the last 24 hours, otherwise an approved message template is needed. This forwarding is untested against Meta's live servers. Without these settings nothing is lost: the Inbox always has the PDF.

## Backend (without Docker)
Full guide, API reference and deployment steps: `backend/README.md`.
cd backend && python -m venv venv && source venv/bin/activate
pip install -r requirements.txt && cp .env.example .env   # already has DJANGO_DEBUG=1 for local use
python manage.py migrate && python manage.py createsuperuser
python manage.py runserver        # API: http://127.0.0.1:8000/api/  Admin: /admin/

## Frontend
cd frontend && npm install && npm run dev   # http://localhost:5173 (proxies /api to Django)

Hajj packages and hotels now live in the database. `import_site_data` loads the brochure's 10 packages and 16 hotels once (Docker and the Procfile run it automatically; `--update` resets them to the brochure values). Manage them in the React admin panel (`#/admin`, Packages and Hotels) or in Django `/admin/`: add, edit, hide and delete. Package status "open" shows it on the site. Reviews appear after you tick "approved".


## Things staff must fill in (frontend/src)
- `config.js`: licence number, issuing authority, valid-until date and the official verify link (https only). Until filled, the site says "being added".
- `config.js`: booking time slots, consultation types. Match your real office hours.
- `content/trust.js`: cancellation and refund policy text, Shariah board profiles, team profiles, extra success stories.
- Hotels: add the remaining hotels, distances, lat/lng and photos in the admin panel (Hotels). `content/hotels.js` and `data.js` are now only an offline fallback shown if the API cannot be reached.
- Trust Centre: the licence (number, issuer, valid until, verify link), policies, Shariah board and team are all written in the admin panel under **Trust centre** (`#/admin/trust`). Success stories are the **Reviews** section. `src/config.js` and `src/content/trust.js` are only a fallback if the server is down.
- Customize Umrah prices: every price starts at 0 (the page shows "Price on request"). Staff set them in the admin panel under **Umrah pricing** (`#/admin/umrah-pricing`): flights, hotels, meals, guide, visa, and the Saudi transport price grid (taka per vehicle, per trip), service charge and discounts.
- **Add-ons** (laundry, Saudi SIM, Zamzam, wheelchair, extra luggage) are information requests only: no price, no quantities. Visitors tick what they want to know about; it is listed under "Information you asked for" and sent to your office with the quotation request or WhatsApp message.
- **Additional tours** (Customize Umrah): Taif city tour, Jeddah city tour and Badr city tour are there to start with. In **Umrah pricing → Additional tours** staff can add, rename, price (taka per person), hide (untick **Show**) or remove tours. Visitors tick the ones they want and the price is added per traveller. With no tours in the list, the step is hidden.
- Group Umrah departures come from the admin (**Packages > Add Umrah package**, a different form from Hajj: Makkah and Madinah hotel, distance and nights, what is included, price by room size): add Package rows with kind "umrah", status "open", a departure date, price, and an `offer_deadline` for the countdown.

- Blog pictures: in the admin panel (Blog > Add post) press "Upload from your computer". Pictures are shrunk in the browser and stored in the database (served from `/api/images/...`), so they are included in database backups.

## Deploying
- `npm run build` writes `frontend/dist`. `public/_headers` sets security headers (Netlify / Cloudflare Pages). On other hosts, set the same headers on the server.
- If the API is on another domain, set `VITE_API_URL` and add that domain to `connect-src` in `_headers`.
- Hero photos: `python tools/make_hero_images.py path/to/originals` writes small WebP files.

## Deploy the frontend on Vercel
1. Push the `frontend` folder (or the whole repo) to GitHub and import it in Vercel.
2. Root Directory: `frontend`. Framework: Vite (auto). Build: `npm run build`. Output: `dist`. `vercel.json` already sets the security headers.
3. Optional: Settings > Environment Variables > `VITE_API_URL` = `https://your-backend-domain/api`, then add that domain to `connect-src` in `vercel.json` and redeploy.
4. Without a reachable backend the site falls back to the built-in brochure copy of the Hajj packages and hotels (edits made in the admin panel are not shown then). Booking and enquiry forms show an error that points to WhatsApp, and reviews and group Umrah departures stay empty.
