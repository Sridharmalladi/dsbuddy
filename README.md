# dsbuddy

Pick a dataset. Get back something worth reading.

dsbuddy is an AI-powered data analysis tool that turns raw datasets into clear, actionable insights — no code, no setup, no fluff.

**Live:** [www.dsbuddy.com](https://www.dsbuddy.com) · **API:** [dsbuddy.onrender.com](https://dsbuddy.onrender.com)

---

## What it does

Pick a dataset from a curated set (not arbitrary upload — every result is reproducible), name your target column, and dsbuddy runs a full automated pipeline:

- **200+ statistics** — missing values, skewness, outliers, correlations, class distributions, duplicate rows, constant columns
- **Semantic column labeling** — understands that `dob` is a date and `amt_usd` is a monetary value
- **Feature relationship graph** — maps which columns are connected, where multicollinearity lives
- **Real model training** — fits Logistic Regression, Random Forest, and Gradient Boosting, plus a majority-class/mean baseline, each scored on a held-out 20% test set they never trained on
- **AI reasoning** — Claude Sonnet reads the full profile and writes a plain-English summary with ranked recommendations and leakage risk flags
- **Live what-if reruns** — say "drop this column" in chat and the real pipeline reruns on the transformed data; the dashboard updates with real recomputed numbers, not an LLM guess
- **Streaming progress** — every step streams live so you see exactly what's happening
- **Chat** — ask up to 10 follow-up questions about your dataset; answers stream token by token
- **No login** — identity is an anonymous per-browser cookie, not an account; there's nothing to sign up for
- **History** — every analysis is saved automatically to that browser session; reopen any past dataset, or a whole what-if thread, from the history page or the session switcher

---

## Stack

| Layer | Tech |
|---|---|
| Frontend | Next.js 14 (App Router), TypeScript, Tailwind CSS, shadcn/ui, Zustand, Space Grotesk |
| Backend | FastAPI, Python 3.12, Polars, scikit-learn |
| AI | Anthropic Claude (Haiku for labeling + chat, Sonnet for reasoning) |
| DB | Supabase (Postgres) — database only, no login, no RLS |
| Infra | Vercel (frontend) · Render (backend) · Redis (optional, session store) |

---

## Project structure

```
dsbuddy/
├── frontend/                # Next.js app
│   ├── app/
│   │   ├── page.tsx         # Landing page
│   │   ├── upload/          # Pick a curated dataset
│   │   ├── pipeline/        # Live analysis progress (SSE)
│   │   ├── dashboard/       # Analysis results + chat
│   │   └── history/         # Past sessions, grouped by what-if thread
│   ├── components/
│   │   ├── dashboard/       # Charts, panels, chat drawer
│   │   ├── Logo.tsx
│   │   └── SessionSwitcher.tsx  # Nav dropdown for jumping between past sessions
│   ├── lib/
│   │   ├── api.ts           # Fetch + SSE streaming client
│   │   ├── store.ts         # Zustand global state
│   │   ├── openAnalysis.ts  # Shared "reopen a saved session" logic
│   │   └── types.ts         # TypeScript interfaces
│   └── public/samples/      # Curated sample datasets (CSV)
│
└── backend/                 # FastAPI service
    └── app/
        ├── api/routes/      # analyze.py · chat.py · analyses.py
        ├── services/        # profiler · scanner · graph_builder · leakage · model_trainer · llm_client · chat_client · supabase_client · analyses_repo
        ├── models/          # Pydantic request/response models
        └── core/            # Config · logging · error handlers · anonymous session cookie (auth.py)
```

---

## Running locally

### Backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env
# Fill in ANTHROPIC_API_KEY; Supabase vars are optional locally

uvicorn app.main:app --reload
# API at http://localhost:8000
```

### Frontend

```bash
cd frontend
npm install

cp .env.example .env.local
# Set NEXT_PUBLIC_API_URL=http://localhost:8000

npm run dev
# App at http://localhost:3000
```

> There's no login — identity is an anonymous per-browser cookie the backend sets on first visit. Supabase is optional locally: without it the app runs fine end to end, analyses just won't be saved (no history, no session switcher, no what-if lineage).

---

## Environment variables

### Backend (`backend/.env`)

| Variable | Required | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | Anthropic API key — [console.anthropic.com](https://console.anthropic.com) |
| `SUPABASE_URL` | For persistence | Your Supabase project URL |
| `SUPABASE_SERVICE_KEY` | For persistence | Supabase service role key |
| `CORS_ORIGINS` | Yes in prod | Comma-separated allowed frontend origin(s) |
| `REDIS_URL` | No | Falls back to in-memory if not set |
| `DEBUG` | No | `true` for verbose logging |

### Frontend (`frontend/.env.local`)

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Yes in prod | Backend URL, e.g. `https://dsbuddy.onrender.com` |

---

## Deploying

### Backend → Render

1. Connect repo, set root directory to `backend`
2. Build: `pip install -r requirements.txt`
3. Start: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
4. Add env vars in Render dashboard

### Frontend → Vercel

1. Connect repo, set root directory to `frontend`
2. Add env vars in Vercel dashboard
3. Deploy — zero config needed

### Supabase

1. Create a project at [supabase.com](https://supabase.com)
2. Run `supabase/schema.sql` in the SQL editor to create the `analyses` and `chat_messages` tables
3. Copy the project URL + service role key into the backend env vars — there's no auth setup here, Supabase is only the database

---

## Sample datasets

Upload is a curated picker, not arbitrary files — every result is reproducible.

| Dataset | Target | Task | Notes |
|---|---|---|---|
| Spotify Tracks 2024 | `hit` | Classification | |
| NBA Player Stats 2023–24 | `salary_millions` | Regression | |
| Mental Health in Tech | `treatment` | Classification | |
| Bank Loan Default | `default` | Classification | demonstrates baseline comparison |
| Hospital Readmission | `readmitted_30d` | Classification | demonstrates leakage detection |
| Real Estate Prices | `price_usd` | Regression | |
| Employee Attrition | `left_company` | Classification | |

---

## Analysis pipeline

```
Pick a dataset
    │
    ├── Semantic scanner    (Claude Haiku)   → column type labels
    ├── Statistical profiler (Polars)        → per-column stats, correlations, MI scores
    ├── Feature graph builder                → correlation edges, multicollinearity clusters
    ├── Leakage detector    (deterministic)  → near-perfect correlation / single-feature score / id-like columns
    ├── Model trainer       (scikit-learn)   → 4 models (3 + baseline) on an 80/20 holdout split
    └── LLM reasoning       (Claude Sonnet)  → summary, recommendations, leakage flags
                                                        │
                                               Streamed to browser via SSE
                                               Saved to Supabase on completion (if configured)

A what-if drop from chat re-enters this same pipeline on the transformed
dataset — same steps, same trust guarantees, not a shortcut.
```

---

## License

MIT
