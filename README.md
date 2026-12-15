# RescueNet AI

**Every second matters. Every response counts.**

RescueNet AI is an AI-powered road accident detection and emergency response coordination platform built for the **Road Safety Innovation Challenge & Hackathon 2027 (Theme 3: Emergency Care that Saves Crash Victims)**.

> **Honesty & Safety Notice:** This is a hackathon software project. It does **not** provide certified crash detection, official ambulance dispatch, verified live hospital capacity, or medical diagnosis. All AI confidence values are probability estimates, ambulance recommendations require human coordinator confirmation, and simulated scenarios are explicitly labelled `SIMULATED`.

---

## Monorepo Architecture

```text
rescuenet-ai/
├── apps/
│   ├── mobile/                 # Expo Router + React Native (iOS-first, Android-compatible)
│   └── web/                    # Next.js App Router + Tailwind + shadcn/ui + Leaflet + Recharts
├── services/
│   ├── api/                    # Python FastAPI REST + WebSocket coordination API
│   └── ai-engine/              # Reproducible ML preprocessing, training, evaluation & inference
├── packages/
│   ├── shared-types/           # Domain & OpenAPI-synchronized TypeScript contracts
│   ├── validation/             # Zod schemas mirroring FastAPI Pydantic contracts
│   └── api-client/             # Typed REST + WebSocket client with Idempotency-Key support
├── supabase/
│   ├── migrations/             # PostgreSQL schema + Row Level Security (RLS) policies
│   └── seed/                   # Demo Mode seed dataset
├── docs/                       # Complete architecture, research, AI, security, and test docs
├── tests/                      # Cross-service integration & end-to-end tests
└── scripts/                    # OpenAPI export, demo scenario runner, verification scripts
```

## Quick Start

1. Copy `.env.example` to `.env` (and service-specific `.env` files if needed).
2. **Backend + AI Engine (Python):**
   ```powershell
   cd services/ai-engine; python -m pip install -e ".[dev]"
   cd ../api; python -m pip install -e ".[dev]"
   uvicorn app.main:app --reload --port 8000
   ```
3. **Web Platform (Next.js):**
   ```powershell
   npm install
   npm run dev --workspace=@rescuenet/web
   ```
4. **Mobile App (Expo):**
   ```powershell
   cd apps/mobile
   npx expo start
   ```

## Documentation Index

- [Project Overview](docs/PROJECT_OVERVIEW.md)
- [Repository Research](docs/REPOSITORY_RESEARCH.md)
- [Feature Mapping](docs/FEATURE_MAPPING.md)
- [System Architecture](docs/SYSTEM_ARCHITECTURE.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [API Documentation](docs/API_DOCUMENTATION.md)
- [AI Model Report](docs/AI_MODEL_REPORT.md)
- [Dataset Sources](docs/DATASET_SOURCES.md)
- [Image Credits](docs/IMAGE_CREDITS.md)
- [Security](docs/SECURITY.md)
- [Testing](docs/TESTING.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Demo Guide](docs/DEMO_GUIDE.md)
- [Known Limitations](docs/KNOWN_LIMITATIONS.md)
