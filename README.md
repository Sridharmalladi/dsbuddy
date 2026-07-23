# dsbuddy

Drop a CSV. Get back something worth reading.

dsbuddy is an AI-powered data analysis tool that turns raw datasets into clear, actionable insights — no code, no setup, no fluff.

**Live:** [dsbuddy.vercel.app](https://dsbuddy.vercel.app) · **API:** [dsbuddy.onrender.com](https://dsbuddy.onrender.com)

---

## What it does

Upload any CSV, XLSX, or Parquet file, name your target column, and dsbuddy runs a full automated pipeline:

- **200+ statistics** — missing values, skewness, outliers, correlations, class distributions, duplicate rows, constant columns
- **Semantic column labeling** — understands that `dob` is a date and `amt_usd` is a monetary value
- **Feature relationship graph** — maps which columns are connected, where multicollinearity lives
- **Real model training** — fits Logistic Regression, Random Forest, and Gradient Boosting with 3-fold cross-validation and returns actual scores
- **AI reasoning** — Claude Sonnet reads the full profile and writes a plain-English summary with ranked recommendations and leakage risk flags
- **Streaming progress** — every step streams live so you see exactly what's happening
- **Chat** — ask up to 10 follow-up questions about your dataset; answers stream token by token
- **Auth** — sign up / sign in with email or Google OAuth (Supabase)
- **History** — every analysis is saved; reopen any past dataset from the history page

---

## Stack

| Layer | Tech |
|---|---|
| Frontend | Next.js 14 (App Router), TypeScript, Tailwind CSS, shadcn/ui, Zustand, Space Grotesk |
| Backend | FastAPI, Python 3.12, Polars, scikit-learn |
| AI | Anthropic Claude (Haiku for labeling + chat, Sonnet for reasoning) |
| Auth + DB | Supabase (Postgres + Auth + RLS) |
| Infra | Vercel (frontend) · Render (backend) · Redis (optional, session store) |

---

## Project structure

```
dsbuddy/
├── frontend/               # Next.js app
│   ├── app/
│   │   ├── upload/         # Landing + upload page
│   │   ├── dashboard/      # Analysis results
│   │   ├── history/        # Past analyses list
│   │   ├── login/          # Sign in page
│   │   └── signup/         # Create account page
│   ├── components/
│   │   ├── dashboard/      # Charts, panels, chat drawer
│   │   ├── upload/         # Drop zone, progress stepper
│   │   ├── Logo.tsx        # Sparkline SVG + wordmark
│   │   └── UserNav.tsx     # Auth dropdown
│   ├── lib/
│   │   ├── api.ts          # Fetch + SSE streaming client
│   │   ├── store.ts        # Zustand global state
│   │   ├── supabase.ts     # Supabase browser client
│   │   └── types.ts        # TypeScript interfaces
│   └── middleware.ts       # Auth route protection
│
└── backend/                # FastAPI service
    └── app/
        ├── api/routes/     # analyze.py · chat.py · analyses.py
        ├── services/       # profiler · scanner · graph_builder · model_trainer · llm_client · chat_client · supabase_client · analyses_repo
        ├── models/         # Pydantic request/response models
        └── core/           # Config · logging · error handlers · auth
```

---

## Running locally

### Backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env
# Fill in ANTHROPIC_API_KEY and optionally Supabase vars

uvicorn app.main:app --reload
# API at http://localhost:8000
```

### Frontend

```bash
cd frontend
npm install

cp .env.example .env.local
# Fill in NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY (optional for local dev)
# Set NEXT_PUBLIC_API_URL=http://localhost:8000

npm run dev
# App at http://localhost:3000
```

> Auth and history features require Supabase. The app runs without it — auth pages and history won't work but upload + dashboard work fine.

---

## Environment variables

### Backend (`backend/.env`)

| Variable | Required | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | Anthropic API key — [console.anthropic.com](https://console.anthropic.com) |
| `SUPABASE_URL` | For auth/history | Your Supabase project URL |
| `SUPABASE_SERVICE_KEY` | For auth/history | Supabase service role key |
| `JWT_SECRET` | For auth/history | Supabase JWT secret (from project settings) |
| `REDIS_URL` | No | Falls back to in-memory if not set |
| `DEBUG` | No | `true` for verbose logging |

### Frontend (`frontend/.env.local`)

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Yes in prod | Backend URL, e.g. `https://dsbuddy.onrender.com` |
| `NEXT_PUBLIC_SUPABASE_URL` | For auth | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | For auth | Supabase anon/public key |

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
2. Run the SQL migrations in `backend/migrations/` (if present) to create `analyses` and `chat_messages` tables
3. Enable Google OAuth under Authentication → Providers
4. Copy URL + keys into both backend and frontend env vars

---

## Sample datasets

| Dataset | Rows | Target | Task |
|---|---|---|---|
| Spotify Tracks 2024 | 480 | `hit` | Classification |
| NBA Player Stats 2023–24 | 350 | `salary_millions` | Regression |
| Mental Health in Tech | 520 | `treatment` | Classification |

---

## Analysis pipeline

```
Upload file
    │
    ├── Semantic scanner    (Claude Haiku)   → column type labels
    ├── Statistical profiler (Polars)        → 200+ metrics per column
    ├── Feature graph builder                → correlation clusters, MI scores
    ├── Model trainer       (scikit-learn)   → 3-fold CV scores for 3 models
    └── LLM reasoning       (Claude Sonnet)  → summary, recommendations, leakage flags
                                                        │
                                               Streamed to browser via SSE
                                               Saved to Supabase on completion
```

---

## License

MIT
