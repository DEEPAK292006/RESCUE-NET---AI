# RescueNet AI — Deployment Guide

## 1. Environment Configuration

Copy `.env.example` to `.env` and populate secrets exclusively in server/CI environments. **Never** place `SUPABASE_SERVICE_ROLE_KEY` or `JWT_SECRET_KEY` into `NEXT_PUBLIC_*` or `EXPO_PUBLIC_*`.

The backend automatically normalizes standard `postgres://` or `postgresql://` connection strings (from Render, Railway, or Supabase) into `postgresql+asyncpg://`.

---

## 2. Option A — One-Command Docker Compose (Full Stack + PostgreSQL)

```bash
docker compose up --build
```

This starts:
- **`postgres`** (`postgres:16-alpine`) initialized with `supabase/migrations/0001_initial_schema.sql`
- **`api`** (`services/api/Dockerfile`) with the trained AI model baked into the image on port `8000`
- **`web`** (`apps/web/Dockerfile`) production Next.js build on port `3000`

---

## 3. Option B — Render Blueprint (`render.yaml`)

Connect the GitHub repository in Render and select **New → Blueprint**:
- **`rescuenet-api`**: Python service installing `services/ai-engine` + `services/api`, running `python -m rescuenet_ai.train`, and serving FastAPI via `$PORT` with `/health` check.
- **`rescuenet-web`**: Node service building and serving `@rescuenet/web`.
- **`rescuenet-db`**: Managed PostgreSQL database wired automatically to `DATABASE_URL`.

Update `CORS_ORIGINS` on `rescuenet-api` and `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_WS_URL` on `rescuenet-web` to match your assigned Render or Vercel hostnames.

---

## 4. Option C — Railway (`railway.toml`) + Vercel (`apps/web/vercel.json`)

### Backend on Railway
Railway detects `railway.toml`, builds `services/api/Dockerfile` from repository root, runs `python -m rescuenet_ai.train`, and verifies `/health`.

### Web Platform on Vercel
1. Import the repository in Vercel and set **Root Directory** to `apps/web` (`apps/web/vercel.json` handles monorepo workspace install/build).
2. Set public environment variables:
   - `NEXT_PUBLIC_API_URL=https://<your-api-domain>`
   - `NEXT_PUBLIC_WS_URL=wss://<your-api-domain>`
   - `NEXT_PUBLIC_DEMO_MODE=true` (for hackathon demos)

---

## 5. Supabase Database Setup

Apply the ordered SQL migrations in `supabase/migrations/`:
1. `0001_initial_schema.sql` — creates enums, core tables (including `idempotency_records`), indexes, and constraints.
2. `0002_rls_policies.sql` — enables Row Level Security and creates per-role policies.
3. Optional Demo Mode seed: `supabase/seed/0001_demo_seed.sql` (FastAPI also seeds demo accounts automatically on startup when `DEMO_MODE=true` and the database is empty).

---

## 6. Mobile Development & Store Builds (Expo EAS)

`apps/mobile/eas.json` defines `development`, `preview`, and `production` profiles:

```bash
cd apps/mobile
eas build --platform all --profile preview
```

> **Note:** Foreground 20 Hz sensor monitoring runs in standard Expo dev builds; high-frequency (`>= 100 Hz`) Android background capture requires a custom native Expo Module build.
