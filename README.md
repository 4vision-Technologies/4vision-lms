# 4VISION TECHNOLOGIES LMS

Learning management system for **4VISION TECHNOLOGIES** — students, interns, teachers, and admins in one monorepo.

## Apps

| Path | What it is |
|------|------------|
| `apps/mobile-flutter` | Student / Intern / Teacher mobile app (Flutter) |
| `apps/web-admin` | Admin dashboard (Next.js) |
| `apps/api` | Backend API (NestJS + Prisma + Postgres) |

## Stack

Flutter (Provider), Next.js, NestJS, Prisma, Postgres, Firebase Cloud Messaging (optional)

## Backend configuration

Every app resolves the backend from configuration — no old hosts are hardcoded.

| App | Setting | Default |
|-----|---------|---------|
| Web admin | `NEXT_PUBLIC_API_URL` (`.env.local`, Vercel env) | `https://api.4visiontechnologies.com` |
| Mobile | `--dart-define=API_BASE=...` | `https://api.4visiontechnologies.com` |
| API CORS | `CORS_ORIGIN` (comma-separated admin origins) | localhost only |

## Fresh setup (new backend, new database)

1. **Create a new Postgres database** (e.g. new Supabase project) and note its connection string.
2. **API config**
   ```bash
   cd apps/api
   cp .env.example .env
   # Fill DATABASE_URL, APP_URL, API_URL, CORS_ORIGIN, JWT_SECRET, CRON_SECRET, mail/AI keys
   openssl rand -hex 48   # use for JWT_SECRET / CRON_SECRET
   ```
3. **Migrate + seed the new admin** (seed creates roles, departments, batches, office defaults and the super admin from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`; there are no default credentials):
   ```bash
   npm install
   npx prisma generate
   npx prisma migrate deploy
   npm run db:seed
   ```
4. **Run locally**: `npm run dev` (API on `PORT`, default 4000) — health check `GET /health`.

### Deploy the API on a server (Hetzner / any VPS)

Requires Node 20+, PM2, nginx + certbot for HTTPS. `.env` lives on the server only.

```bash
git clone https://github.com/4vision-Technologies/4vision-lms.git /root/fourvisionlms-server
cd /root/fourvisionlms-server/apps/api
# create .env (see .env.example), then:
bash scripts/deploy.sh
```

- Put nginx in front of `127.0.0.1:$PORT` for the API domain (e.g. `api.4visiontechnologies.com`), with WebSocket `Upgrade` headers for Socket.IO, then `certbot --nginx -d api.4visiontechnologies.com`.
- Only expose 80/443 publicly; keep the API port internal.
- Auto-checkout cron (every 5 min):
  `*/5 * * * * curl -sf -X POST -H "Authorization: Bearer $CRON_SECRET" https://api.4visiontechnologies.com/ops/cron/auto-checkout`
- DB backup helper: `apps/api/scripts/backup-db.sh` (uses `DATABASE_URL`).
- Keep `APP_URL` / `CORS_ORIGIN` in sync with the admin dashboard origin.

### Web admin

```bash
cd apps/web-admin
cp .env.example .env.local   # NEXT_PUBLIC_API_URL=http://localhost:4000 for local API
npm install && npm run dev
```

Production: set `NEXT_PUBLIC_API_URL` in the hosting env (e.g. Vercel) and add the admin origin to API `CORS_ORIGIN`.

### Mobile

```bash
cd apps/mobile-flutter
flutter pub get
flutter run --dart-define=API_BASE=http://YOUR_LAN_IP:4000   # local API
```

Release build:

```bash
flutter build appbundle --release \
  --dart-define=API_BASE=https://api.4visiontechnologies.com
```

- New identity: Android package / iOS bundle ID `com.fourvisiontechnologies.lms`, version `2.0.0`.
- **Firebase is optional**: FCM stays disabled until a new Firebase project is configured with `--dart-define=FIREBASE_*` (see `apps/mobile-flutter/lib/core/firebase_config.dart`). The API disables push when `FIREBASE_SERVICE_ACCOUNT_JSON` is empty.
- New signing keystore + new Play Console listing steps: `apps/mobile-flutter/store/PLAY_LISTING.md`.

## CI / CD

`.github/workflows/deploy-api.yml` and `deploy-admin.yml` deploy on push to `main` over SSH.
Repository secrets: `HETZNER_HOST`, `HETZNER_USER`, `HETZNER_SSH_KEY` (optional: `HETZNER_APP_DIR`, `HETZNER_PORT`).

## Features

- Quizzes & certificates — Admin `/quizzes`, `/certificates`; public verify `/verify/FV-XXXX-XXXX-XXXX`
- AI Study Coach — Mobile Help + Admin usage; API `POST /ai/chat`
- Roles — Student, Intern, Teacher / Staff, Super Admin

## Security notes

- Never commit `.env`, keystores, `google-services.json` or service-account JSON (all gitignored).
- Credentials from older commits (old database, old Firebase project, demo passwords) must be considered leaked — use brand-new secrets for the new backend, rotate the old ones, and delete the old Firebase project/service accounts.

## Company

**4VISION TECHNOLOGIES**
