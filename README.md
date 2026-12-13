# 4VISION TECHNOLOGIES LMS

Learning management system for **4VISION TECHNOLOGIES** — students, interns, teachers, and admins in one monorepo.

## Apps

| Path | What it is |
|------|------------|
| `apps/mobile-flutter` | Student / Intern / Teacher mobile app (Flutter) |
| `apps/web-admin` | Admin dashboard (Next.js) |
| `apps/api` | Backend API (NestJS + Prisma + Postgres) |

## Stack

Flutter (Provider), Next.js, NestJS, Prisma, Postgres, Firebase Cloud Messaging

## Local setup

1. **API** — set `DATABASE_URL` in `apps/api/.env`, then:
   ```bash
   cd apps/api && npm install && npx prisma migrate deploy && npm run start:dev
   ```
2. **Web admin**
   ```bash
   cd apps/web-admin && npm install && npm run dev
   ```
3. **Mobile**
   ```bash
   cd apps/mobile-flutter && flutter pub get && flutter run
   ```
   Optional local API: `--dart-define=API_BASE=http://YOUR_LAN_IP:4000`

## Production

- Render blueprint: `apps/api/render.yaml`
- Health check: `GET /health`
- DB backup helper: `apps/api/scripts/backup-db.sh`

Required env (API):

- `DATABASE_URL`
- `JWT_SECRET`
- `FIREBASE_SERVICE_ACCOUNT_JSON`
- `APP_URL` / `API_URL` / `CORS_ORIGIN`
- `CRON_SECRET` (fee reminders + auto-checkout)
- `JWT_EXPIRES_IN` (default `12h`) + refresh tokens

Mobile release APK:

`apps/mobile-flutter/build/app/outputs/flutter-apk/app-release.apk`

## Features

- Quizzes & certificates — Admin `/quizzes`, `/certificates`; public verify `/verify/FV-XXXX-XXXX-XXXX`
- AI Study Coach — Mobile Help + Admin usage; API `POST /ai/chat`
- Roles — Student, Intern, Teacher / Staff, Super Admin

## Company

**4VISION TECHNOLOGIES**
