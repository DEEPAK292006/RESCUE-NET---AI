# RescueNet AI — Deployment Guide

## 1. Environment Configuration

Copy `.env.example` to `.env` and populate secrets exclusively in server/CI environments. **Never** place `SUPABASE_SERVICE_ROLE_KEY` or `JWT_SECRET_KEY` into `NEXT_PUBLIC_*` or `EXPO_PUBLIC_*`.

## 2. Database Setup (Supabase PostgreSQL)

Apply the ordered SQL migrations in `supabase/migrations/`:
1. `0001_initial_schema.sql` — creates enums, 16 tables, indexes, and constraints.
2. `0002_rls_policies.sql` — enables Row Level Security and creates per-role policies.
3. Optional Demo Mode seed: `supabase/seed/0001_demo_seed.sql` (or let FastAPI seed demo accounts on first startup when `DEMO_MODE=true`).

## 3. Backend & AI Engine Deployment (Render / Railway / Docker)

```bash
# 1. Install AI Engine & API
pip install -e services/ai-engine
pip install -e services/api

# 2. Train & persist reproducible model artifact
python -m rescuenet_ai.train

# 3. Start FastAPI server
cd services/api
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

## 4. Web Platform Deployment (Vercel)

- Root directory: `apps/web`
- Build command: `npm run build`
- Required public env vars:
  - `NEXT_PUBLIC_API_URL`
  - `NEXT_PUBLIC_WS_URL`
  - `NEXT_PUBLIC_DEMO_MODE` (`true` for hackathon demos)

## 5. Mobile Development Builds (Expo EAS)

```bash
cd apps/mobile
npx expo prebuild
npx expo run:android   # or npx expo run:ios
# Production / preview builds via EAS:
eas build --platform all --profile preview
```

> **Note:** Foreground 20 Hz sensor monitoring runs in standard Expo dev builds; high-frequency (`>= 100 Hz`) Android background capture requires a custom native Expo Module build.
