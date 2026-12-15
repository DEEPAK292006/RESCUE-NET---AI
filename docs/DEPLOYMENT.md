# RescueNet AI — Netlify-Only Unified Deployment Guide

RescueNet AI deploys **exclusively on Netlify** from one Git repository (`DEEPAK292006/RESCUE-NET---AI`), one monorepo codebase, and one production URL.

## 1. Unified Netlify Architecture (`netlify.toml`)

- **Frontend (`apps/web`):** Built with `npm run build --workspace=@rescuenet/web` (`publish = "apps/web/.next"`) using `@netlify/plugin-nextjs`.
- **Backend & API (`netlify/functions/api.ts`):** All REST endpoints (`/health`, `/api/v1/auth/*`, `/api/v1/ai/*`, `/api/v1/incidents/*`, `/api/v1/ambulances/*`, `/api/v1/hospitals/*`, `/api/v1/notifications/*`, `/api/v1/analytics/overview`, `/api/v1/admin/*`, `/api/v1/events`) are served through a single TypeScript Netlify Function on the same origin via forced `200` redirects in `netlify.toml`.
- **AI Inference in Serverless (`netlify/functions/ai.ts`):** Runs native TypeScript Random Forest inference over the exported 200-tree model artifact (`netlify/functions/rf_model.json`, exported from `services/ai-engine` via `python -m rescuenet_ai.export_trees`) with zero Python runtime or bundle-size issues.
- **Realtime Updates on Serverless:** `apps/web` polls same-origin `GET /api/v1/events?since=...` by default when deployed on Netlify (configurable WebSocket override via `NEXT_PUBLIC_WS_URL` only if running the standalone Python FastAPI server locally).
- **Database Persistence (`netlify/functions/store.ts`):** Connects to any PostgreSQL / Supabase database via `DATABASE_URL` (`pg.Pool`), auto-seeding demo data on an empty database when `DEMO_MODE=true`. If `DATABASE_URL` is omitted in preview/demo mode, it falls back explicitly to an in-memory seeded demo store (`database: "in_memory_demo"` on `/health`).

---

## 2. Environment Variables (Netlify Site Settings)

Configure these in **Netlify Site Configuration → Environment variables** (server-side variables are automatically excluded from Next.js browser bundles because they do not start with `NEXT_PUBLIC_`):

### Required for Production
- `JWT_SECRET_KEY`: Strong random secret (`>= 32` characters) used by `netlify/functions/auth.ts` (`HS256`).
- `DATABASE_URL`: Standard PostgreSQL connection string (e.g. Supabase `postgresql://postgres:<PASSWORD>@db.<PROJECT>.supabase.co:5432/postgres`). Omit only for ephemeral in-memory Demo Mode previews.
- `DEMO_MODE`: `true` for hackathon demos (`suppressed_demo` SMS behavior); `false` for non-demo production.

### Optional / Integration Variables
- `OSRM_BASE_URL`: Defaults to `https://router.project-osrm.org`.
- `OSRM_TIMEOUT_SECONDS`: Defaults to `4`.
- `HOSPITAL_CAPACITY_STALE_HOURS`: Defaults to `6`.
- `NEXT_PUBLIC_DEMO_MODE`: `true` to show hackathon Demo Mode labels on the web portal.
- `NEXT_PUBLIC_API_URL`: Leave **unset** (or empty) on Netlify so `apps/web` calls same-origin `/api/v1/*`.

> **Security Rule:** Never expose `DATABASE_URL`, `JWT_SECRET_KEY`, or `SUPABASE_SERVICE_ROLE_KEY` in `NEXT_PUBLIC_*` or `EXPO_PUBLIC_*`.

---

## 3. PostgreSQL / Supabase Migration Setup

Before pointing `DATABASE_URL` to a live PostgreSQL / Supabase database, apply the ordered SQL files in `supabase/migrations/`:

1. `supabase/migrations/0001_initial_schema.sql` — creates validated enums, 16 core tables, UUID primary keys, foreign keys, indexes, and constraints.
2. `supabase/migrations/0002_rls_policies.sql` — enables Row Level Security (RLS) and per-role policies.
3. Optional seed: `supabase/seed/0001_demo_seed.sql` (the Netlify Function also auto-seeds demo records when `DEMO_MODE=true` and `hospitals` is empty).

---

## 4. Deploy to Netlify (Git Integration or CLI)

### Option A — Git-Connected Continuous Deployment (Recommended)
1. Push to `https://github.com/DEEPAK292006/RESCUE-NET---AI.git` (`main` branch).
2. In Netlify Dashboard: **Add new site → Import an existing project → GitHub → `DEEPAK292006/RESCUE-NET---AI`**.
3. Keep default root settings (automatically read from `netlify.toml`):
   - **Base directory:** `.` (repository root)
   - **Build command:** `npm run build --workspace=@rescuenet/web`
   - **Publish directory:** `apps/web/.next`
   - **Functions directory:** `netlify/functions`
4. Add `JWT_SECRET_KEY`, `DATABASE_URL` (optional for demo mode), and `DEMO_MODE=true` under **Environment variables**.
5. Trigger **Deploy site** and verify `https://<your-site>.netlify.app/health`.

### Option B — Netlify CLI
```bash
npm install
npx netlify login
npx netlify link
npx netlify deploy --build --prod
```

---

## 5. Refreshing the Exported AI Artifact (Optional)

If you retrain models in `services/ai-engine`, re-export `netlify/functions/rf_model.json` before pushing:

```bash
python -m rescuenet_ai.train
python -m rescuenet_ai.export_trees
```

---

## 6. Mobile App Connection (`apps/mobile`)

In `apps/mobile`, point `EXPO_PUBLIC_API_URL` directly to your single unified Netlify URL:

```text
EXPO_PUBLIC_API_URL=https://<your-site>.netlify.app
EXPO_PUBLIC_DEMO_MODE=true
```
