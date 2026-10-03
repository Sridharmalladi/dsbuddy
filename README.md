<div align="center">

# dsbuddy

**From a dataset to a clear, evidence-backed analysis.**

[Open dsbuddy](https://www.dsbuddy.com/) · [API](https://dsbuddy.onrender.com/)

</div>

dsbuddy profiles a curated dataset, trains baseline and machine-learning models, and turns the results into plain-language findings. Ask a follow-up or run a what-if change to recompute the analysis.

## What you get

- Data quality, distributions, correlations, and leakage checks
- Logistic regression, random forest, and gradient boosting compared with a simple baseline
- A held-out test set, with the results shown alongside the analysis
- AI-written findings and recommendations grounded in the computed profile
- What-if reruns and session history in the web app

Datasets are selected from a curated set so results are reproducible.

## Run locally

Requires Python 3.12+, Node.js, and an Anthropic API key. Supabase is optional for local persistence.

```bash
# Backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env  # add ANTHROPIC_API_KEY
uvicorn app.main:app --reload

# In another terminal, frontend
cd frontend
npm install
cp .env.example .env.local  # set NEXT_PUBLIC_API_URL=http://localhost:8000
npm run dev
```

The frontend runs at `http://localhost:3000`; the API runs at `http://localhost:8000`. Without Supabase, analysis works but history is not saved.
