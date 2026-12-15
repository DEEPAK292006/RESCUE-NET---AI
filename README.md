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
├── netlify/
│   └── functions/              # Unified Netlify serverless backend (/health, /api/v1/*) + exported RF model
├── services/
│   ├── api/                    # Reference Python FastAPI API (local dev & parity tests)
│   └── ai-engine/              # Reproducible ML preprocessing, training, evaluation & RF JSON export
├── packages/
│   ├── shared-types/           # Domain TypeScript contracts
│   ├── validation/             # Zod schemas shared by web, mobile, and Netlify Functions
│   └── api-client/             # Typed REST client with Idempotency-Key support
├── supabase/
│   ├── migrations/             # PostgreSQL schema + Row Level Security (RLS) policies
│   └── seed/                   # Demo Mode seed dataset
├── docs/                       # Complete architecture, research, AI, security, and test docs
├── tests/                      # Cross-service & Netlify Function integration tests
├── scripts/                    # Verification and demo scenario scripts
└── netlify.toml                # Single-platform Netlify build, plugin, and /api/v1/* routing config
```

## Quick Start (Unified Netlify Architecture)

1. Copy `.env.example` to `.env` (leave `NEXT_PUBLIC_API_URL=` empty for same-origin Netlify routing).
2. **Install & Verify Unified Web + Netlify Serverless API:**
   ```powershell
   npm install
   npm run build:web
   npm run test:functions
   npm run test:web
   ```
   Or deploy directly from Git (`main`) to Netlify using `netlify.toml` (see [Deployment](docs/DEPLOYMENT.md)).
3. **Optional — Retrain & Re-export AI Model (Python):**
   ```powershell
   python -m rescuenet_ai.train
   python -m rescuenet_ai.export_trees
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
