# Backend (Django + Django REST Framework)

## Run locally
```bash
cd backend
python -m venv venv && source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                  # already has DJANGO_DEBUG=1 for local use
python manage.py migrate
python manage.py createsuperuser                      # your office login (Django /admin/ and the React admin panel)
python manage.py import_site_data                     # loads the 10 Hajj packages and 16 hotels from the brochure (runs once; Docker/Procfile do it for you)
python manage.py seed_demo                            # optional: [DEMO] packages to try the site; remove with --clear
python manage.py runserver                            # http://127.0.0.1:8000
python manage.py test                                 # 51 tests
```

## Public API (no login)
| Method | URL | Notes |
|---|---|---|
| GET | `/api/packages/?kind=umrah\|hajj&status=open&featured=1` | Plain array. Drafts are never returned. Hajj rows include `slug, category (shifting|non_shifting), is_exclusive (a Shifting option), duration_type (long|short), travel_period (awal|akhir, shifting only), needs_second_stay, prices {"4": 970000}`, distances, second-stay, transport, baggage and hotel text. |
| GET | `/api/hotels/?city=Makkah\|Madinah` | Plain array of published hotels. |
| GET | `/api/posts/?kind=article\|video`, `/api/posts/<slug>/` | Published blog posts (list has no body text). Videos return `youtube_id`. |
| GET | `/api/achievements/` | Published home-page achievements. |
| POST | `/api/enquiries/` | `name, phone, kind, message, email?, package?` |
| POST | `/api/appointments/` | `name, phone, kind, consultation_type, preferred_at (ISO, e.g. 2026-12-01T10:00:00+06:00), travellers 1-50, message` |
| GET | `/api/trust/` | Trust Centre: licence, policies, board, team (published only). Written in the admin panel via `/api/manage/trust-licence/`, `/trust-policies/`, `/trust-people/`. |
| GET | `/api/reviews/` | Published reviews only. Read-only: visitors cannot write reviews. |
| GET | `/healthz` | Liveness check for the host. |

Safeguards: 10 submissions/hour per IP, hidden `website` honeypot field, phone normalised to digits, appointment must be 30 min to 120 days ahead, duplicate appointment slot refused, clients cannot set `status`, `approved` or notes, JSON only. Errors come back as `{"field": ["message"]}` with HTTP 400.

## Staff API (`Authorization: Token <key>`)
`POST /api/manage/login/` returns a token (a new login invalidates the old one; expires after 12 h). Then:
`GET /api/manage/me/`, `GET /api/manage/stats/`, `POST /api/manage/logout/`
`/api/manage/packages/` and `/api/manage/hotels/` and `/api/manage/posts/`, `/api/manage/achievements/`, `/api/manage/reviews/` (admin writes every review; `approved` defaults to true): full CRUD (create, edit, hide, delete). `/api/manage/enquiries/`, `/appointments/`, `/reviews/` list, PATCH (status, `admin_note`, `approved`) and DELETE.
List filters: `?status=` `?kind=` `?search=` (and `?approved=0|1` for reviews).
CSV for Excel: `GET /api/manage/enquiries/export/` (also appointments, reviews). Needs the token header, so download it with `fetch` + blob, not a plain link. Cells that start with `= + - @` are escaped.

## Email alerts
Set `STAFF_NOTIFY_EMAILS` and the `EMAIL_*` variables. Each new enquiry and appointment emails your team. If email is down the visitor's submission is still saved.

## Deploy (Render, Railway, Fly, a VPS, anything that runs Python or Docker)
1. Provision PostgreSQL and set `DATABASE_URL`.
2. Set `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS` (your Vercel URL), `CSRF_TRUSTED_ORIGINS` (this API's https URL), plus the email variables. The app refuses to start in production without a secret key and allowed hosts.
3. Start command: see `Procfile` (migrate + collectstatic, then gunicorn), or build the `Dockerfile`.
4. Run `python manage.py createsuperuser` once.
5. Frontend: set `VITE_API_URL=https://<api-domain>/api` and add `https://<api-domain>` to `connect-src` in `frontend/vercel.json` and `frontend/public/_headers`.
6. Back up the database regularly. Enquiries contain customers' phone numbers, so keep staff accounts few and use strong passwords. `ADMIN_URL` lets you move the Django admin to a less guessable address.
