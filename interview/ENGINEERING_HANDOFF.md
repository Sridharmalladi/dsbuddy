# DSBuddy — Engineering Handoff (Backend / DS / AI Focus)

Prepared for interview prep (DS, AI, and PM tracks). This is a from-the-code
extraction, not a rewrite of the README. Frontend internals are covered only
at the contract level (what the backend promises, not component-by-component
React detail) per scope — see `interview/HOW_IT_WORKS.md` for the
frontend↔backend wiring narrative and `interview/BACKEND_PRODUCTIONIZATION.md`
for the hardening-pass narrative. This document cross-checks both against the
current code and fills in what neither covers: the actual DS/ML pipeline
internals and the AI system design.

---

## 1. Executive Summary

**What it is:** DSBuddy is a web app that takes an uploaded tabular dataset
(CSV/XLSX/Parquet), a target column, and a problem type, and returns —
in one streamed pass — a full statistical profile, a feature-relationship
graph, cross-validated baseline model scores for three algorithms, and an
LLM-generated narrative (summary, ranked insights, recommendations, leakage
warnings).

**Problem it solves:** the first 30–60 minutes of almost any tabular ML/DS
project is repetitive: load the file, check dtypes and missingness, look at
correlations, sanity-check class balance, fit a naive baseline, write up what
you found. DSBuddy automates that pass so the human starts from "here's what
is already true about this data" instead of a blank notebook.

**Who it's for:** individual data scientists / analysts doing quick dataset
triage, and — as a portfolio artifact — a demonstration of applied ML
engineering (leak-free CV, feature graph construction) combined with
production LLM system design (provider abstraction, prompt caching, cost-
aware model routing, graceful degradation).

**Why it exists / value proposition:** it doesn't try to replace modeling —
it removes the boilerplate *before* modeling starts, and it never lets the
LLM touch raw data, only pre-computed, already-correct statistics. That
constraint is the core trust argument for the product (see §10 and §26).

---

## 2. Product Overview

**Primary user journey:**
1. Land on upload page → drag/drop a CSV/XLSX/Parquet (or pick a bundled
   sample dataset) → enter target column + problem type (or leave "unknown"
   for auto-detection) → submit.
2. Watch a live streamed pipeline (5 stages) run against the file.
3. Land on a dashboard: dataset summary, AI insight panel, feature graph,
   correlation panel, distribution charts, multicollinearity panel, risk
   heatmap, model scores, and a chat drawer for follow-up questions
   (capped at 10 messages/session).
4. Optionally sign in (Supabase auth) to persist the analysis and revisit it
   later from a history page; chat history is saved and reloaded per
   analysis.

**Core features:** semantic column labeling, 200+ statistics, feature graph
+ multicollinearity clustering, real cross-validated model training (not
just heuristics), LLM narrative reasoning with structured leakage/insight
flags, streaming chat, auth + history.

**Feature relationships:** the profiler's output feeds both the graph
builder and the LLM reasoning call — everything downstream of profiling is
a *view* over the same statistics, not an independent computation. This is
why the pipeline is described as one linear DAG rather than parallel
features.

---

## 3. High-Level Architecture

Two independently deployed services, no shared runtime:

| | Frontend | Backend |
|---|---|---|
| Stack | Next.js 14 (App Router), TypeScript | FastAPI, Python 3.12 |
| Hosting | Vercel | Render (Docker) |
| Responsibility | UI, auth session, SSE consumption | all compute: file parsing, stats, ML, LLM calls, persistence |

The frontend never calls Claude directly and never runs Python — it POSTs a
file to the backend and consumes a Server-Sent-Events stream. All business
logic, including auth verification, lives in FastAPI.

**Auth flow:** Supabase issues a JWT on login (email/password or Google
OAuth) → frontend attaches it as a Bearer token on every backend call →
FastAPI verifies the JWT **locally** (HS256, shared secret) with no network
round-trip to Supabase → `user_id` extracted from the `sub` claim and
injected into route handlers via a dependency.

**AI request flow:** every LLM call happens from the backend, mediated by a
provider-agnostic interface (`app/services/llm/`). Two distinct call
shapes are used: one-shot JSON completion (semantic scanner, reasoning) and
streaming text (chat). The frontend only ever sees the FastAPI-shaped
response — it has no knowledge of which model, provider, or prompt was used.

**Request lifecycle for `POST /v1/analyze`:**

```mermaid
sequenceDiagram
    participant U as Browser
    participant A as FastAPI /v1/analyze
    participant P as Polars profiler
    participant G as Graph builder
    participant M as sklearn trainer
    participant C as Claude (via LLMProvider)
    participant S as Supabase

    U->>A: multipart POST (file, target_column, problem_type)
    A->>A: validate JWT, rate limit, load+validate file
    A-->>U: SSE: scanning.running
    A->>C: Haiku — column semantic labels
    A-->>U: SSE: scanning.done
    A-->>U: SSE: profiling.running
    A->>P: stats, correlations, MI, class balance
    A-->>U: SSE: profiling.done
    A-->>U: SSE: graph.running
    A->>G: correlation edges + multicollinearity clusters
    A-->>U: SSE: graph.done
    A-->>U: SSE: training.running
    A->>M: 3 models + baseline, 80/20 holdout, leak-free pipeline
    A-->>U: SSE: training.done
    A-->>U: SSE: reasoning.running
    A->>C: Sonnet/Haiku — single-shot JSON reasoning
    A-->>U: SSE: reasoning.done (or .error, non-fatal)
    A->>S: persist analysis (async, best-effort)
    A-->>U: SSE: done (full JSON payload + analysis_id)
```

Nothing in this pipeline calls the LLM with raw data rows except the
semantic scanner (6 truncated sample rows, for column labeling only — see
§10). Every other AI call operates purely on aggregated statistics.

---

## 4. Backend Folder Structure

```
backend/app/
├── main.py                    # FastAPI app, middleware, health/readiness
├── api/routes/
│   ├── analyze.py             # POST /v1/analyze (SSE pipeline orchestrator)
│   ├── chat.py                 # POST /v1/chat/stream, GET chat history
│   └── analyses.py            # GET /v1/analyses, GET /v1/analyses/{id}
├── core/
│   ├── config.py               # Settings (env-driven, pydantic-settings)
│   ├── auth.py                  # JWT verification, get_current_user dependency
│   ├── rate_limit.py            # Fixed-window limiter (Redis + in-memory fallback)
│   ├── redis_client.py          # Pooled Redis client, memoized
│   ├── errors.py                # Global exception handlers, error envelope
│   ├── dtypes.py                # Shared NUMERIC_DTYPES constant
│   └── logging.py               # Loguru sink configuration
├── models/
│   ├── requests.py              # ProblemType enum, ChatRequest
│   └── responses.py             # Every Pydantic response model (the API contract)
└── services/
    ├── file_loader.py           # CSV/XLSX/Parquet → Polars DataFrame, validation
    ├── profiler.py               # Statistical profiling (Polars + sklearn MI)
    ├── graph_builder.py          # Correlation graph + multicollinearity clusters
    ├── model_trainer.py          # Leak-free sklearn CV training
    ├── semantic_scanner.py       # Haiku column-labeling micro-call
    ├── llm_client.py             # Sonnet/Haiku reasoning call + JSON repair retry
    ├── chat_client.py            # Streaming chat, 10-message cap
    ├── pipeline.py                # StageTracker — structured SSE stage events
    ├── supabase_client.py         # Supabase service-role client singleton
    ├── analyses_repo.py           # All Supabase reads/writes, user_id-scoped
    └── llm/
        ├── base.py                # LLMProvider ABC, PromptBlock, exception types
        ├── anthropic_provider.py  # The only file that imports the `anthropic` SDK
        └── factory.py              # get_provider() registry/singleton
```

Backend is ~2,890 lines of Python across ~26 files — small enough to have
been read in full for this document, which matters for the "how confident
are you in this description" question: this isn't inferred from
architecture diagrams, it's read line-by-line.

Frontend structure (contract-level only, not deep-dived here):
`frontend/app/{page,upload,dashboard,history,login,signup,pipeline,health}`,
`frontend/components/{dashboard,upload,ui}`, `frontend/lib/{api,store,types,
normalize,supabase,hooks,assist-context}.ts`. The critical contract file is
`frontend/lib/types.ts`, which mirrors the backend Pydantic models by hand
(no codegen) — a real coupling point worth naming as technical debt (§22).

---

## 5. Technology Stack

| Layer | Choice | Why |
|---|---|---|
| API framework | FastAPI | async-native, Pydantic integration gives request/response validation for free, first-class SSE via `StreamingResponse` |
| Dataframe engine | Polars (not pandas) | explicit constraint from the original brief — faster, lazy-evaluation-capable, better memory behavior on wide/tall files; `core/dtypes.py` centralizes the numeric-dtype set so profiler/graph/trainer never disagree on what "numeric" means |
| ML | scikit-learn | `Pipeline` + `ColumnTransformer` is the mechanism that makes cross-validation leak-free (fit only on train folds) — this is the single most defensible ML-engineering decision in the codebase, and it's independently validated in `notebooks/pipeline_validation.ipynb` |
| AI | Anthropic Claude, two models | Haiku (`claude-haiku-4-5-20251001`) for cheap/fast tasks; Sonnet (`claude-sonnet-4-6`) gated behind dataset-complexity thresholds — cost-aware routing, not a fixed model choice |
| Auth + DB | Supabase (Postgres + Auth + RLS) | JWT-based auth with local verification (no per-request network hop), Postgres for structured analysis history, RLS as a second line of defense behind explicit `user_id` filtering |
| Cache/rate-limit store | Redis, with in-memory fallback | reused for two purposes (chat message counts, fixed-window rate limiting) via one connection-pool client; falls back to a per-process dict if Redis is unreachable so local dev needs no Redis |
| Backend hosting | Render (Docker) | free-tier friendly, `render.yaml` declares the service, health check path, and paste-in-dashboard secrets |
| Frontend hosting | Vercel | zero-config Next.js deploys |
| Logging | Loguru | structured, contextualized per-request via `request_id` |
| Local orchestration | docker-compose | backend + Redis with a healthcheck-gated dependency |

---

## 6. Frontend Contract Surface (not a deep dive, per scope)

The frontend's job is to render whatever the backend's Pydantic models
describe and to attach a JWT to every call. The two files worth knowing
exist: `lib/api.ts` (typed fetch/SSE client) and `lib/types.ts` (hand-mirrored
TypeScript version of every response model in §11). If asked "how do
frontend and backend stay in sync," the honest answer is: they don't
automatically — there's no shared schema/codegen step, so a backend field
rename is a manual two-repo change. That's a real, nameable gap (§22).

---

## 7. Backend Deep Dive

### `main.py`
- Registers global exception handlers **before** routers (order matters —
  otherwise unhandled exceptions in route setup wouldn't be caught
  consistently).
- `CORSMiddleware` with **explicit** `allow_origins` (never `"*"`) because
  `allow_credentials=True` makes browsers reject a wildcard origin outright
  — this was a real, previously-shipped bug (see §22).
- Custom `request_id_middleware`: generates a UUID per request, threads it
  through Loguru's `contextualize()`, and echoes it back as `X-Request-ID`
  for client-side correlation with server logs.
- `/health` (liveness — always 200 if the process is up, zero dependency
  checks, intentionally fast) vs `/health/ready` (readiness — checks Redis
  [non-fatal → `degraded`], Anthropic key + Supabase config [fatal → 503]).
  This is the correct k8s/Render convention: liveness answers "is the
  process alive," readiness answers "should traffic be routed here."

### Routes

**`POST /v1/analyze`** — `dependencies=[Depends(rate_limit("analyze", 5))]`.
Reads the uploaded file into bytes, parses with `load_dataframe` (raises
`ValueError`→422 on bad format/size/columns, `RuntimeError`→400 on parse
failure), validates the target column exists (422 if not), pre-samples to
100k rows if larger (seeded, so reproducible), then returns a
`StreamingResponse` over an async generator that runs all five pipeline
stages and yields SSE events. See §3 for the full sequence.

**`POST /v1/chat/stream`** — `dependencies=[Depends(rate_limit("chat", 20))]`.
Body: `ChatRequest {session_id, question, context_summary, context_insights,
analysis_id}`. Delegates to `chat_client.chat_stream`, which streams
`{"type":"delta","text":...}` events, then `{"type":"done","remaining":N}`,
or `{"type":"error","message":...}` if the session has already used all 10
messages.

**`GET /v1/analyses/{id}/chat`** — returns persisted chat history for one
analysis, scoped to the authenticated user.

**`GET /v1/analyses`** — lightweight history list (id, filename,
target_column, quality_score, summary, row/column count, created_at) —
`full_insights` and `graph` are deliberately excluded to keep the list
endpoint cheap.

**`GET /v1/analyses/{id}`** — full record including `full_insights`,
`graph`, and inlined chat history. 404 if the row doesn't exist *or* belongs
to a different user (indistinguishable on purpose — doesn't leak existence).

### Auth (`core/auth.py`)
- `python-jose`, HS256, verified against `settings.jwt_secret` (Supabase's
  project JWT secret) — **no network call to Supabase per request**, which
  is both a performance and an availability decision (backend auth doesn't
  degrade if Supabase Auth has a hiccup, as long as the shared secret is
  still valid).
- `user_id` extracted from the `sub` claim.
- `auto_error=False` on `HTTPBearer` so a missing header reaches
  application code rather than FastAPI's built-in 403 — this is what makes
  the dev bypass possible.
- **Dev bypass**: returns a fixed all-zero UUID *only* when Supabase is
  completely unconfigured **and** `DEBUG=true` — a two-condition guard
  specifically constructed so it cannot fire in any real deployment (both
  `docker-compose.yml` and `render.yaml` hardcode `DEBUG=false`). Worth
  knowing this exists if asked about auth edge cases.

### Rate limiting (`core/rate_limit.py`)
Fixed-window counter: `ratelimit:{scope}:{user_id}:{minute_bucket}`, Redis
`INCR` + `EXPIRE(60)`, in-memory `dict` fallback with the identical
window-bucket logic. Keyed on the **authenticated user_id**, not IP — avoids
punishing a shared office IP, and only works because `get_current_user`
already ran earlier in the dependency chain. 5/min on `/analyze` (expensive:
3 sklearn CV fits + up to 2 Claude calls), 20/min on chat. Known, accepted
tradeoff: fixed-window allows up to 2× burst across a window boundary — the
code comments explicitly name this rather than hiding it.

### Error handling (`core/errors.py`)
Every error response is `{error, code, where}`. Three global handlers:
`RequestValidationError`→422, `LLMRateLimitError`→429 (provider-neutral —
works regardless of which LLM provider is active), and a catch-all
`Exception`→500 that logs the full traceback but never leaks internals to
the client.

### `core/config.py`
`pydantic-settings`-backed `Settings`, loaded from `.env`. Key fields:
`api_prefix="/v1"`, `cors_origins` (comma-separated, parsed via the
`cors_origins_list` property), `llm_provider="anthropic"`,
`anthropic_timeout_seconds=30.0`, `anthropic_max_retries=2`,
`max_file_size_mb=100`, `max_columns=200`, `sample_rows=100_000`,
`llm_class="claude-haiku-4-5-20251001"`, `llm_reason="claude-sonnet-4-6"`,
`rate_limit_analyze_per_minute=5`, `rate_limit_chat_per_minute=20`.

---

## 8. Database

**Choice:** Supabase-managed Postgres. Two tables (`supabase/schema.sql`):

```sql
analyses(id uuid pk, user_id uuid fk→auth.users, filename, target_column,
         problem_type, domain, row_count, column_count, quality_score,
         summary, full_insights jsonb, graph jsonb, created_at)

chat_messages(id uuid pk, analysis_id uuid fk→analyses, user_id uuid fk→auth.users,
              role text check(user|assistant), content, created_at)
```

Indexes: `analyses(user_id)`, `chat_messages(analysis_id)` — matches the two
access patterns actually used (list-by-user, history-by-analysis).

**RLS:** enabled on both tables with `auth.uid() = user_id` policies — but
the backend connects with the **service-role key**, which bypasses RLS
entirely. So RLS here is defense-in-depth against a hypothetical future
where the anon key gets used client-side against these tables directly, not
the primary enforcement mechanism. The actual, load-bearing security
boundary is that every query in `analyses_repo.py` explicitly filters
`.eq("user_id", user_id)` — RLS is the belt, the manual filter is the
suspenders (schema comment says this outright).

**Write path:** `save_analysis_with_meta` inserts one row per completed
`/analyze` call — non-blocking relative to the response (the SSE `done`
event and the DB write are sequenced so a DB failure doesn't undo an
already-computed, already-streamed analysis; it just means history won't
show it). `quality_score` is **derived server-side**, not LLM-assigned:
≥2 high-severity insights → `poor`; 1 high or ≥3 medium → `moderate`;
else → `good`. Deterministic mapping — the LLM never grades its own output.

**Read path:** `list_analyses` excludes `full_insights`/`graph` for list
views; `get_analysis` returns everything plus inlined chat history.

**No raw uploaded files are ever stored** — parsed in memory, discarded
after the pipeline runs. This is explicit in the original build brief and
consistent with the code (no file-write anywhere in `file_loader.py` or
`analyze.py`).

---

## 9. Authentication

Provider: Supabase Auth (email/password + Google OAuth, on the frontend
side). Backend never issues tokens — it only verifies them. See §7 for the
verification mechanism. Every route except `/health` and `/health/ready`
requires a valid bearer JWT via the `get_current_user` FastAPI dependency.
Session refresh/expiry handling is entirely a frontend/Supabase-SDK
concern; the backend has no session state at all — every request is
independently authenticated, which is what makes horizontal scaling of the
backend trivial (no sticky sessions needed).

---

## 10. AI System — the core of the DS/AI interview story

This is almost certainly what a DS/AI interviewer will spend the most time
on. Two structurally different LLM interaction patterns exist, plus a
provider abstraction layer neither reduces to a framework.

### 10.1 Provider abstraction (`services/llm/`)
`LLMProvider` is an ABC with two methods: `complete(...)` (one-shot) and
`stream(...)` (generator of text chunks). `PromptBlock(text, cacheable)` is
the unit of prompt content — callers describe *what's stable/reusable*
without knowing *how* a given provider implements caching.
`AnthropicProvider` is the only module that imports the `anthropic` SDK; it
translates `RateLimitError` / `APIConnectionError` / `APIStatusError` into
provider-neutral `LLMRateLimitError` / `LLMConnectionError` / `LLMStatusError`
so `core/errors.py`'s global 429 handler works regardless of which provider
is configured. `factory.get_provider()` is an `lru_cache`-memoized registry
lookup keyed by `settings.llm_provider` — adding a second provider is
"implement the interface, register it," zero changes to the three call
sites (`semantic_scanner.py`, `llm_client.py`, `chat_client.py`).

**Why not LangChain?** Named explicitly in the interview notes: exactly
three call shapes (one-shot JSON, one-shot text, streaming text) against one
provider capability (Anthropic prompt caching) didn't justify the dependency
weight and debugging indirection of a framework. A ~50-line interface that's
fully understood beats a framework fought when it doesn't fit.

### 10.2 Semantic scanner — Haiku micro-call (`semantic_scanner.py`)
The **only** call in the system that sees actual data values. Payload:
column names + 6 sample rows (3 head + 3 random, seeded), each cell value
truncated to 30 characters. `max_tokens=200`, `temperature=0`, model =
Haiku always. System prompt instructs "JSON object mapping each column name
to a short semantic label ... ONLY the JSON object, no explanation." Output
labels things like `identifier`, `date`, `monetary_amount`, `category`. On
any LLM error or JSON parse failure, falls back to `{col: "unknown" for col
in df.columns}` — the pipeline never blocks on this call failing.

### 10.3 Reasoning call — the "agentic" layer (`llm_client.py`)
**Important nuance for interviews:** the original build brief
(`backend.md`, SLICE 6) speced a genuine agentic tool-use loop — Claude
calling Python functions like `get_column_stats`, `check_leakage`,
`get_distribution` up to 10 times per session, orchestrating its own
investigation. **The shipped implementation is not that.** It is a
single-shot completion: the profiler, graph builder, and semantic scanner
run first and produce a complete text summary (column stats, correlations,
mutual info, multicollinearity clusters — never raw rows), and Claude makes
exactly one call against that summary, returning structured JSON in one
shot. There is no tool loop in the current code.

This is worth being able to defend directly if asked "is this agentic?":
the honest answer is no, and that's the right call — a tool-use loop adds
latency, cost, and failure surface to *re-derive* statistics the profiler
already computed deterministically and correctly. A ReAct loop earns its
complexity when the model needs to decide *which* investigation to run
next; here, the investigation (full statistical profile) is exhaustive and
cheap to compute up front, so there's nothing left for tool calls to
discover.

**Model routing:** `_select_model` picks Sonnet
(`settings.llm_reason`) if `sample_rows > 50_000` or `columns > 50`,
otherwise Haiku (`settings.llm_class`) — cost-aware complexity gating, not a
fixed model choice.

**Prompt structure:** a system prompt (cached via Anthropic
`cache_control: ephemeral`) defines the exact JSON schema expected
(`summary`, `insights[]` with `type/severity/columns/message`,
`recommendations[]` with `category/action/columns/rationale`,
`suggested_models[]`, `leakage_risk_columns[]`). The user turn is the
`_build_dataset_summary` text block (also marked `cacheable=True`) —
per-column stats with semantic labels, top-10 correlations, top-10 mutual
info scores, multicollinearity clusters. `temperature=0`, `max_tokens=2000`.

**Failure handling:** `_parse_insights` strips markdown fences and
`json.loads`s the response into `AgenticInsights` (Pydantic — hard
validation gate). On failure, `_retry_with_haiku` sends the broken JSON +
the schema hint + the original dataset summary back to Haiku asking it to
repair the JSON (not regenerate from scratch — reduces hallucination risk
vs. asking for a fresh analysis). If that also fails, raises `ValueError`.
At the route level (`analyze.py`), a failed reasoning stage is caught and
turned into a `stage.error(...)` SSE event — **the rest of the pipeline
(profile, graph, model scores) still completes and streams back**. This is
the single most important resilience property to be able to explain: AI
failure degrades the product, it doesn't break it.

### 10.4 Chat (`chat_client.py`)
Streaming, Haiku only, `max_tokens=600`, hard cap of **10 messages per
session** tracked in Redis (`chat:count:{session_id}`, 1hr TTL) with an
in-memory dict fallback. System prompt enforces plain conversational prose
(explicitly bans markdown headers/bullets/hashtags — a UI-driven constraint,
since the chat renders as chat bubbles, not a markdown viewer) and grounds
answers in provided context only ("If the answer is not in the context, say
'I don't see that in the analysis' rather than guessing" — an explicit
anti-hallucination instruction). The dataset context block is marked
`cacheable=True` so a 10-message session doesn't re-pay full input-token
cost on every turn — only the new question is "new" content each turn.
Streaming is implemented by running the blocking Anthropic SDK stream in a
background thread that pushes chunks into a `queue.Queue`, consumed by the
async generator via `run_in_executor` — a pattern necessary because the
Anthropic SDK's `.stream()` context manager is synchronous. Both sides of
the conversation are persisted to Supabase only *after* the stream
completes (so a client disconnect mid-stream doesn't produce a
half-written turn).

### 10.5 Tradeoffs, named explicitly
- **No tool-use loop** — see §10.3. Simpler, cheaper, and arguably more
  reliable given the profiler already deterministically computed everything
  a tool call would answer.
- **No raw data to the reasoning LLM, ever.** Only the semantic scanner sees
  truncated sample values. This is a hard architectural constraint (called
  out in the original brief's "DO NOT" list), not just current behavior.
- **`temperature=0` everywhere** — this system extracts structured facts
  from statistics, not creative writing; determinism is the right default.
- **Cost-aware model routing** (Haiku default, Sonnet only for complex
  datasets) plus prompt caching plus hard `max_tokens` ceilings per call
  type — deliberate, layered cost control rather than one blunt lever.
- **JSON reliability is enforced by Pydantic, not by trusting the model** —
  the schema in the prompt is a hint; `AgenticInsights(**data)` is the real
  gate, with a one-shot repair retry before giving up gracefully.

---

## 11. APIs — Complete Reference

| Endpoint | Method | Auth | Rate limit | Purpose |
|---|---|---|---|---|
| `/health` | GET | none | none | Liveness probe, always 200 if process is up |
| `/health/ready` | GET | none | none | Readiness — Redis (soft), Anthropic key + Supabase (hard) |
| `/v1/analyze` | POST | JWT | 5/min/user | Upload file → SSE stream of the full pipeline |
| `/v1/chat/stream` | POST | JWT | 20/min/user | SSE streaming chat about an analysis |
| `/v1/analyses/{id}/chat` | GET | JWT | none | Fetch persisted chat history for one analysis |
| `/v1/analyses` | GET | JWT | none | List current user's analyses (lightweight) |
| `/v1/analyses/{id}` | GET | JWT | none | Full analysis + graph + insights + chat history |

**`POST /v1/analyze`** request: `multipart/form-data` — `file`
(csv/xlsx/parquet, ≤100MB), `target_column` (string, must exist in the
file), `problem_type` (`classification|regression|clustering|unknown`,
default `unknown` → auto-resolved), `domain` (optional string hint, stored
but not currently used in prompts per code inspection — see §22). Response:
`text/event-stream` — a sequence of `StageEvent` JSON payloads
(`step, status, message, started_at, finished_at, duration_ms, error?,
metadata?`) per stage, terminated by `{"step":"done", "data": <full
AnalyzeResponse JSON + analysis_id>}` or `{"step":"error", "message":...}`
on a fatal failure. Failure modes: 422 (bad file format/size/column count,
missing target column), 401 (bad/missing JWT), 429 (rate limit — either
this endpoint's own limiter or an upstream Anthropic 429 mid-stream, which
degrades to a stage error rather than failing the whole request), 500
(unhandled).

**`AnalyzeResponse`** shape (the full API contract):
```
file_info: {filename, size_bytes, row_count, column_count, columns[]}
semantic_labels: {column: label} | null
profile: {
  sampled, sample_rows,
  columns: [{name, dtype, missing_pct, mean?, std?, skew?, outlier_count?, top_values?}],
  top_correlations: [{column, correlation}],
  mutual_info: [{column, score}],
  class_distribution: {counts, imbalanced} | null,
  duplicate_count, duplicate_pct, constant_columns[], quasi_constant_columns[]
} | null
graph: {
  nodes[], edges: [{source, target, weight, edge_type}],
  multicollinearity_clusters: [{columns[], max_correlation}]
} | null
insights: {
  summary, insights: [{type, severity, columns[], message}],
  recommendations: [{category, action, columns[], rationale}],
  suggested_models[], leakage_risk_columns[]
} | null
model_scores: [{model_name, metrics: {metric: value}, fit_time_seconds, error?}]
preview_rows: [{column: value}]  # first 20 rows, NaN/Infinity sanitized to null
```

**`POST /v1/chat/stream`** request: `ChatRequest {session_id, question
(1-2000 chars), context_summary (≤4000 chars), context_insights? (≤4000
chars, JSON string), analysis_id}`. Response: SSE `{"type":"delta","text"}`
chunks, then `{"type":"done","remaining":N}` or `{"type":"error","message"}`
(e.g. session already used all 10 messages).

**Which frontend surfaces consume what:** `/analyze` → upload page's submit
handler, consumed by the pipeline progress UI and then the dashboard;
`/chat/stream` → the dashboard's chat drawer; `/analyses*` → the history
page and "reopen analysis" flow.

---

## 12. External Services

| Service | Purpose | Data exchanged | Failure handling |
|---|---|---|---|
| Anthropic API | Semantic labeling, reasoning, chat | Column names + truncated sample values (scanner only); aggregated stats text (reasoning, chat) — never raw rows to reasoning/chat | `LLMRateLimitError`→429 to client but pipeline continues without insights; `LLMConnectionError`/`LLMStatusError`→ same graceful degradation for the reasoning stage; hard failure only for the semantic scanner falls back to `"unknown"` labels, never raises |
| Supabase (Auth + Postgres) | User auth, analysis/chat persistence | JWTs (verified locally after issuance), analysis rows, chat rows | Auth failures are fatal (401); DB write failures on `/analyze` are logged and swallowed (analysis already streamed to the user, just won't appear in history); DB read failures return empty lists/None rather than 500s |
| Redis | Rate-limit counters, chat message counts | Integer counters keyed by scope/user/session | Fully optional — every call site falls back to an in-process dict; `/health/ready` reports this as `degraded`, not `not_ready` |

No other third-party APIs are called from the backend.

---

## 13. User Journey

Landing → upload page (public) → drop/select file, pick target column and
problem type (or a bundled sample dataset) → submit triggers `/v1/analyze`
→ SSE-driven progress UI (5 named stages) → dashboard renders the full
`AnalyzeResponse`. If unauthenticated, the analysis still runs (in-memory
only, nothing persisted — `user_id` is empty so `analyses_repo` is never
called per `analyze.py`'s `if user_id:` guard). If authenticated, the
analysis is saved and `analysis_id` is threaded into the chat requests so
messages persist too. Sign up / login are Supabase-backed forms; middleware
protects `/dashboard` and `/history`. History page lists past analyses;
opening one fetches the full record (including chat history) and re-hydrates
the dashboard. Logout clears the Supabase session client-side.

---

## 14. Important Design Decisions

| Decision | Why | Alternative considered | Tradeoff |
|---|---|---|---|
| No tool-use agent loop | Profiler already computes everything deterministically; a loop adds latency/cost/failure surface for no accuracy gain | The original brief's 10-tool ReAct loop | Less "agentic" in the marketing sense, more reliable and cheaper in practice |
| Leak-free CV via sklearn `Pipeline` | Imputation/encoding fit only on train folds — structurally prevents the classic "impute on full data then CV" leak | Fit-then-split (faster to write, wrong) | Slightly more code, empirically validated in `notebooks/pipeline_validation.ipynb` against a real 48K-row dataset |
| Provider-agnostic LLM interface, not LangChain | Three known call shapes against one provider's caching mechanism didn't justify framework overhead | LangChain / LlamaIndex | Less "batteries included" if a second provider or feature (tool calling, vision) is added later — would need to extend the interface deliberately |
| Local JWT verification, not a Supabase network call per request | Performance + availability — backend auth doesn't depend on Supabase's uptime for every request | Verify via Supabase Admin API each request | Backend and Supabase must agree on the signing secret; a secret rotation requires coordinated redeploy |
| Fixed-window (not sliding-window) rate limiting | Reuses the existing Redis-with-fallback idiom, ~40 lines vs. a Lua script | Sliding window / token bucket | Accepts up to 2× burst at a window boundary — explicitly named as acceptable at current traffic |
| RLS + explicit `user_id` filtering (belt-and-suspenders) | Service-role key bypasses RLS, so the real boundary is the manual filter; RLS is the fallback if the anon key is ever used directly | RLS-only | Requires discipline — every new query must remember the filter; nothing enforces it structurally besides code review |
| Server-derived `quality_score`, not LLM-assigned | Deterministic mapping from insight severities avoids the model inconsistently grading its own output | Ask the LLM to output a quality score directly | Slightly less nuanced than an LLM judgment call, but reproducible and cheap |
| Non-fatal reasoning stage failure | Users still get profile/graph/model results if the LLM step fails | Fail the whole `/analyze` call on any LLM error | Requires the frontend to handle a partial result (insights possibly null) |

---

## 15. Scalability

**Current architecture limits:**
- Single Render instance; `/analyze` runs its blocking work via
  `asyncio.to_thread`, which is correct for one instance but doesn't queue
  gracefully under concurrent load — a burst of uploads holds N threads
  running sklearn CV simultaneously.
- Rate limiting and chat counts fall back to per-process in-memory state —
  fine on one instance, would silently diverge across multiple workers/
  instances if Redis became unreachable at that scale.
- No caching of repeated analyses — re-uploading the same file recomputes
  everything from scratch (a content-hash-keyed cache is a named, unbuilt
  Tier 2/3 improvement).
- SSE holds one HTTP connection open for the full pipeline duration
  (potentially tens of seconds for larger datasets + 2 LLM calls) — doesn't
  scale to very high concurrent request counts on a single web-server
  process the way a queue + polling/websocket-status model would.

**What would change at materially higher traffic:** move `/analyze` to a
real job queue (Celery/RQ) so the HTTP response returns immediately and a
separate worker pool does the compute, with a job-status endpoint replacing
the long-lived SSE connection; make Redis a hard dependency (remove the
in-memory rate-limit fallback) so limits stay consistent across workers;
upgrade fixed-window rate limiting to sliding-window/token-bucket; add the
content-hash cache.

---

## 16. Security

- **Auth:** JWT (HS256) verified locally against Supabase's signing secret;
  401 on missing/invalid/expired tokens.
- **Authorization:** every data-returning query is scoped to the
  authenticated `user_id` (both via RLS and explicit filtering in
  `analyses_repo.py`).
- **Secrets:** never hardcoded — `ANTHROPIC_API_KEY`, `SUPABASE_SERVICE_KEY`,
  `JWT_SECRET` all come from environment variables; `render.yaml` marks
  secrets `sync: false` (paste-in-dashboard) rather than storing values in
  the repo.
- **CORS:** explicit origin allowlist (`CORS_ORIGINS` env var) — the earlier
  `allow_origins=["*"]` + `allow_credentials=True` combination was fixed
  because browsers silently reject wildcard origins once credentials are
  involved; that wasn't "insecure but working," it was broken.
- **Input validation:** file extension allowlist, file size cap (100MB),
  column count cap (200), empty-file rejection, target-column-exists check —
  all before any parsing or LLM call.
- **No raw file persistence** — uploaded files exist only in memory for the
  duration of the request.
- **Rate limiting** on the two expensive endpoints, keyed on authenticated
  identity.
- **Known gap:** the dev auth bypass in `core/auth.py` (§7) — safe by
  construction (double condition, both hardcoded false in every deploy
  config) but worth being able to explain if asked "what's the riskiest
  code in this file."

---

## 17. Error Handling

- **Backend → client:** every error is `{error, code, where}` via three
  global handlers (§7). SSE errors are surfaced as `{"step":"error",
  "message":...}` events rather than HTTP status codes once streaming has
  started (an HTTP status can't change mid-stream).
- **Per-stage AI failures:** caught specifically around the reasoning stage
  (rate limit, connection, status, parse-failure-after-retry) and turned
  into a stage-level error event — the rest of the pipeline still completes.
  This is the one place failure handling is deliberately asymmetric (other
  stages don't have this because they don't call external services that can
  fail independently of the input data itself).
- **Model training failures:** `model_trainer.train()` never raises — a
  broad `except Exception` at the top level returns `[]`; per-model
  failures (including a 12-second timeout) are captured individually in
  `ModelFitResult.error` so one bad model doesn't prevent the other two
  from reporting scores.
- **DB failures:** logged, swallowed, return sensible empty defaults
  (`""`, `[]`, `None`) — a Supabase outage degrades history/persistence,
  not the live analysis the user is actively watching stream in.
- **Redis failures:** transparently fall back to in-memory state everywhere
  it's used.

---

## 18. Performance

- **Correlation matrix computed once, reused** by both `graph_builder`'s
  edge list and its multicollinearity clusters — code comments explicitly
  flag that the prior approach ran up to ~2×N² separate Polars queries for
  wide datasets; the current approach batches all pairwise correlations
  into a single Polars query expression list.
- **3 sklearn models trained concurrently** via `ThreadPoolExecutor`
  (relies on scikit-learn/numpy releasing the GIL during the heavy CV
  compute), each with its own 12-second timeout so one slow/hung model
  doesn't block the other two or the whole request.
- **Row sampling** at two independent points: `/analyze` pre-samples to
  100k rows before profiling if the file is larger (seeded, reproducible),
  and `model_trainer` separately caps training data at 10k rows for CV
  speed — profiling and modeling have different scale tolerances and are
  sampled independently for that reason.
- **Redis connection pooling** — one `lru_cache`-memoized
  `ConnectionPool` for the process lifetime; fixed during the
  productionization pass after noticing `chat_client.py` originally opened
  a new TCP connection per call.
- **Prompt caching** (Anthropic `cache_control: ephemeral`) on the
  reasoning system prompt and on cacheable dataset-summary blocks in chat —
  reduces repeated input-token cost within a session.
- **`max_tokens` ceilings per call type** (200 / 2000 / 600) keep worst-case
  LLM latency and cost bounded per call.

---

## 19. Configuration Files

| File | Purpose |
|---|---|
| `backend/requirements.txt` | Pinned deps — FastAPI 0.115.5, Polars 1.17.1, scikit-learn 1.5.2, anthropic 0.40.0, pydantic 2.10.3, redis 5.2.1, supabase 2.10.0, python-jose[cryptography] 3.3.0 |
| `backend/Dockerfile` | `python:3.12-slim`, installs `build-essential` (needed for sklearn/polars native deps), installs requirements, runs `uvicorn app.main:app --host 0.0.0.0 --port 8000` |
| `docker-compose.yml` | Local full-stack: `api` + `redis` (with a healthcheck gate so the API waits for Redis to be pingable) |
| `render.yaml` | Declares the Render web service: Docker runtime, `backend/Dockerfile`, free plan, `healthCheckPath: /health`, env vars (`ANTHROPIC_API_KEY` and `CORS_ORIGINS` marked `sync: false` — pasted in dashboard, not committed) |
| `backend/.env.example` | Documents every backend env var (see §20) |
| `frontend/.env.example` | `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| `frontend/package.json` | Next.js 14.2.35, React 18, Zustand 5, TanStack Query 5, `@xyflow/react` (feature graph), Recharts 3, shadcn/ui + Radix primitives, Supabase JS + SSR helpers |
| `supabase/schema.sql` | The two-table schema + indexes + RLS policies — run manually in the Supabase SQL editor, not migration-tooled |

---

## 20. Environment Variables

**Backend (`backend/.env`):**

| Variable | Required | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | Anthropic API access — without it, `/health/ready` reports `not_ready` (503) |
| `ANTHROPIC_TIMEOUT_SECONDS` | No (default 30) | Passed to the Anthropic SDK client constructor |
| `ANTHROPIC_MAX_RETRIES` | No (default 2) | Passed to the Anthropic SDK client constructor |
| `LLM_PROVIDER` | No (default `anthropic`) | Resolved by `services/llm/factory.py` |
| `REDIS_URL` | No | Falls back to in-memory state everywhere if unset/unreachable |
| `DEBUG` | No (default false) | Verbose logging; also one half of the dev-auth-bypass condition |
| `SUPABASE_URL` / `SUPABASE_SERVICE_KEY` | For auth/persistence | Without both, `/health/ready` reports `not_ready`; also the other half of the dev-auth-bypass condition |
| `JWT_SECRET` | For auth | Supabase's project JWT signing secret — used for local HS256 verification |
| `CORS_ORIGINS` | Yes in prod | Comma-separated allowed browser origins |
| `RATE_LIMIT_ANALYZE_PER_MINUTE` / `RATE_LIMIT_CHAT_PER_MINUTE` | No (defaults 5 / 20) | Per-user rate limits |

**Frontend (`frontend/.env.local`):** `NEXT_PUBLIC_API_URL` (backend base
URL — baked in at **build time** since it's `NEXT_PUBLIC_`-prefixed, hence
Vercel needs a redeploy after changing it), `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY`.

No secret values are reproduced here.

---

## 21. Code Quality

- Every backend module has a module-level docstring explaining *why* it
  exists, not just what it does — a consistent, deliberate pattern across
  all ~26 files.
- Full type hints throughout; Pydantic v2 for every request/response shape.
- One responsibility per function is genuinely followed — e.g.
  `graph_builder.py` separates matrix computation, edge construction, and
  cluster detection into three functions that each take the pre-computed
  matrix rather than recomputing it.
- Shared constants centralized rather than duplicated post-hardening
  (`NUMERIC_DTYPES` in `core/dtypes.py`, used identically by profiler,
  graph builder, and trainer — previously copy-pasted three times per the
  productionization notes, now single-sourced).
- No bare `except:` clauses found — every catch is a specific exception
  type or an explicitly-named broad `except Exception` with a comment
  justifying why (e.g. "never raises — callers treat model_scores as
  optional enrichment").
- No TODO/FIXME/HACK/XXX comments anywhere in `backend/app` — either the
  codebase is genuinely clean of deferred work, or such markers were
  deliberately avoided in favor of the `interview/*.md` notes as the record
  of known gaps (the latter is more likely, given how explicit those notes
  are about tradeoffs).

---

## 22. Technical Debt

- **No automated test suite.** Explicitly named in
  `interview/BACKEND_PRODUCTIONIZATION.md` as the honest gap; verification
  during the hardening pass was import/compile checks and manual route
  inspection, not tests. This is the single most likely "what would you
  improve" answer to give.
- **No shared schema between backend Pydantic models and
  `frontend/lib/types.ts`.** They're hand-kept in sync. A backend field
  rename is a manual, two-repo change with no compiler-enforced link.
- **In-memory rate-limit/chat-count fallback is per-process.** Fine at one
  instance; would silently diverge across workers if Redis became
  unreachable at higher scale.
- **Fixed-window rate limiter's known boundary-burst edge case** — accepted
  tradeoff, not a bug, but worth naming unprompted if asked about the
  limiter design.
- **`domain` field is collected and persisted but not visibly used in any
  prompt** — `ChatRequest`/`analyze` accept and store it, but grep across
  `llm_client.py` and `semantic_scanner.py` shows no prompt references it.
  Likely a partially-wired feature (accepted as user input, intended to
  bias reasoning by domain context, never connected end-to-end).
- **No caching layer for repeated analyses of the same file** — real,
  named, unbuilt win (content-hash key).
- **No job queue** — acceptable at current scale, would need to change
  first at meaningfully higher traffic (§15).
- **Notebook export was built then fully removed** (`ec65fdd Remove
  notebook export feature entirely`) — a shipped feature that didn't earn
  its keep; good evidence of scope discipline if framed that way, but also
  literally dead requirement/dead effort if framed neutrally.
- **Dev auth bypass exists in production code**, guarded but present — a
  reviewer could reasonably ask why it isn't behind a build-time flag
  instead of a runtime double-condition.

---

## 23. Feature Roadmap

Nothing is documented as an explicit future-plans list (no TODO markers, no
feature-flag scaffolding, no draft branches found). What *can* be inferred
as extension points from the architecture itself:
- The `LLMProvider` interface was explicitly built to make adding a second
  model provider (e.g. OpenAI) a registration, not a rewrite —
  `interview/BACKEND_PRODUCTIONIZATION.md` names this directly as the
  intended future extension point.
- `interview/BACKEND_PRODUCTIONIZATION.md`'s "Tier 2/3" list (deferred, not
  committed): a test suite, a content-hash cache for repeated analyses, a
  real job queue, sliding-window rate limiting.

Not determinable from the repository: any committed timeline, priority, or
decision to actually build these.

---

## 24. Deployment

**Backend → Render:** Docker build from `backend/Dockerfile`
(`dockerContext: ./backend`), free plan, health check at `/health`,
`ANTHROPIC_API_KEY` and `CORS_ORIGINS` pasted directly into the Render
dashboard (not committed — `sync: false` in `render.yaml`), `REDIS_URL` left
empty in production (falls back to in-memory), `DEBUG=false`. Auto-deploys
on push to `main` if the GitHub repo is connected.

**Frontend → Vercel:** root directory set to `frontend`, env vars set in
the Vercel dashboard, zero additional build config. `NEXT_PUBLIC_API_URL`
must point at the deployed Render URL and requires a full rebuild
(redeploy) after being changed, since it's inlined into the JS bundle at
build time, not read at runtime.

**Supabase:** manual project setup — run `supabase/schema.sql` in the SQL
editor, enable Google OAuth under Authentication → Providers, copy
URL/keys into both backend and frontend env vars. No migration tooling;
schema changes are applied by hand.

---

## 25. Local Development

**Backend:**
```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # fill in ANTHROPIC_API_KEY at minimum
uvicorn app.main:app --reload   # http://localhost:8000
```
Supabase vars are optional locally — without them, the dev auth bypass
activates (if `DEBUG=true`) and auth/history features simply don't work;
upload + dashboard work fine without any Supabase config.

**Frontend:**
```bash
cd frontend
npm install
cp .env.example .env.local   # set NEXT_PUBLIC_API_URL=http://localhost:8000
npm run dev   # http://localhost:3000
```

**Full stack with Redis:** `docker-compose up` from repo root — starts the
API container and a Redis container with a healthcheck gate.

**Common issues:** forgetting `NEXT_PUBLIC_API_URL` in a deployed frontend
build (every API call silently targets `localhost:8000` and fails); CORS
origin mismatch between the deployed frontend and `CORS_ORIGINS`; missing
`ANTHROPIC_API_KEY` causing `/health/ready` to report `not_ready` while
`/health` still reports `ok` (a useful debugging distinction to know cold).

---

## 26. Interview Knowledge

### For a Data Science / Applied ML interview

**"Walk me through how you prevent data leakage in your cross-validation."**
*Why it matters:* leakage is the single most common way a portfolio ML
pipeline silently reports inflated, wrong numbers.
*Answer:* imputation and categorical encoding are wrapped inside an
`sklearn.pipeline.Pipeline` (`ColumnTransformer` for the preprocessing step)
and that whole pipeline — not just the model — is what gets passed to
`cross_validate`. This guarantees the imputer's median/mode and the
encoder's category mapping are fit **only on each training fold**, never on
data the corresponding test fold will be scored against. This was validated
empirically, not just asserted: `notebooks/pipeline_validation.ipynb` reruns
both the old ("naive," fit-before-split) and new (pipeline-wrapped)
approaches against the real UCI Adult Income dataset (48,842 rows) and
reports the accuracy delta directly — in this run it was small (≤0.08
points), which is itself worth being honest about: the fix is structurally
correct regardless of how much any *given* dataset happens to leak, and
leakage tends to bite harder on high-cardinality categoricals or small-N
data than it did on this particular benchmark.

**"How does the system decide classification vs. regression, and how do
you handle class imbalance?"**
*Answer:* `resolve_problem_type` — non-numeric target → classification;
numeric target with ≤20 unique values → classification; otherwise
regression — resolved once per request and threaded through the profiler,
graph builder, and trainer so they can never disagree. Imbalance is
*flagged*, not *corrected*: minority/majority ratio below 0.35, or fewer
than 10 minority samples, sets `imbalanced=true` and surfaces to the LLM
insight layer; `StratifiedKFold` keeps fold-level class ratios
representative during CV, but there's no SMOTE/resampling — a deliberate
scope boundary (the product's job is triage and flagging, not automatic
remediation).

**"Why both Pearson correlation and mutual information?"**
*Answer:* Pearson only captures linear relationships; scikit-learn's
`mutual_info_classif`/`mutual_info_regression` captures non-linear
dependence too. Both get computed and both get surfaced to the LLM as
ranked lists — the reasoning layer's "top predictors" narrative is grounded
in two independent signals rather than one that structurally can't see
non-linear relationships.

**"Why a single 80/20 holdout split and only 3 models, capped at 10k rows?"**
*Answer:* this runs synchronously inside an HTTP request the user is
actively watching stream, with a 12-second per-model timeout — it's an
interactive-latency budget, not an offline model-selection sweep. A single
train/test split means every model fits once, not several times over like
k-fold would; that and the 10k-row cap keep worst-case wall-clock bounded
and predictable. The three real models — plus a Dummy baseline
(majority-class / mean prediction) that's always included so a raw
accuracy number has something honest to be compared against — run
concurrently (`ThreadPoolExecutor`, relying on scikit-learn/numpy
releasing the GIL), bounding total latency to roughly the slowest single
model rather than the sum of all four.

**"Is this actually 'agentic AI'?"**
*Why it matters:* this is a real gap between the original spec and the
shipped system, and interviewers who read the repo's own docs may probe it.
*Answer:* no, and that's a defensible engineering call, not a shortfall.
The original brief speced a Claude tool-use loop (up to 10 calls to Python
functions like `check_leakage`, `get_distribution`). The shipped system
instead runs the full statistical profile deterministically first, then
makes one structured-JSON completion call over that pre-computed summary.
A tool loop would spend latency and tokens re-deriving facts the profiler
already computed correctly — there's no exploration decision left for an
agent to usefully make once the profile is exhaustive.

**"How do you keep LLM output from breaking the product?"**
*Answer:* three layers. (1) The model never sees raw data for reasoning —
only aggregated, already-validated statistics, which bounds what it can get
wrong to interpretation, not fact-fabrication about the data itself. (2)
Output is hard-gated by Pydantic (`AgenticInsights(**data)`) — malformed
JSON never reaches the client. (3) One repair retry via Haiku (given the
broken JSON + a schema hint, asked to *fix* rather than regenerate), and if
that also fails, the reasoning stage reports an error over SSE while
profiling/graph/model results — which never depended on the LLM — still
complete and reach the user. AI failure degrades the response, it never
breaks the request.

### For a PM interview

**"What's the actual job-to-be-done here?"**
*Answer:* collapse the repetitive first 30–60 minutes of any tabular DS
project — load, inspect types, check missingness/outliers/correlations,
sanity-check class balance, fit a naive baseline, write up findings — into
one upload and a streamed few-tens-of-seconds wait, so the user starts from
"here's what's already true about your data" instead of a blank notebook.

**"How do you scope what to build vs. cut?"**
*Answer:* two concrete, checkable examples in this codebase. First, a
notebook-export feature was fully built (per the original spec) and then
deliberately removed (`ec65fdd Remove notebook export feature entirely`) —
evidence of cutting a shipped feature that didn't earn its complexity.
Second, the production-hardening pass explicitly rejected a "sweeping"
initial ask (job queues, billing, plugin system, distributed workers) in
favor of a tiered plan, with the reasoning stated outright: "at what
traffic level does that complexity pay for itself?" — for a single-instance
service with no evidence of queueing pressure, distributed workers are
premature optimization that adds operational surface for no measured
benefit.

**"How do you think about trust when AI is part of the product surface?"**
*Answer:* the core trust argument is architectural, not a disclaimer: the
LLM never computes a single statistic — Polars and scikit-learn compute
every number deterministically before the model ever runs, and the model's
only job is narrating and prioritizing numbers that are already correct.
That reframes "can I trust the AI" into "can I trust arithmetic," which is
a much easier claim to defend to a user.

**"What are the free-tier / cost-control levers, and why do they matter for
a product like this?"**
*Answer:* per-user rate limits (5/min on the expensive analyze endpoint — 3
sklearn CV fits plus up to 2 Claude calls; 20/min on chat), a hard 10-message
chat cap per session, cost-aware model routing (cheap model by default,
expensive model only for large/complex datasets), and prompt caching to
avoid re-paying input tokens across a chat session. Render's free-tier cold
start (~30s after 15 minutes idle) is a real, visible product tradeoff
between infra cost and perceived latency at portfolio scale — worth naming
directly rather than pretending it doesn't exist.

**"What would you build next, and what's the actual bottleneck?"**
*Answer:* no automated test suite is the most honest first answer — it's
explicitly named as a known gap by the person who did the hardening pass,
not something to discover under questioning. Architecturally, the next real
constraint is that `/analyze` blocks a thread for its full multi-second-to-
tens-of-seconds duration; at meaningfully higher concurrent traffic that
becomes a real job queue with an async status/polling model instead of a
long-lived SSE connection per request.

---

## 27. Things That Are Not Obvious

- **The reasoning layer is single-shot, not a tool-use loop**, despite the
  original brief and some repo naming ("agentic") implying otherwise. See
  §10.3, §26. This is the single easiest-to-miss architectural fact in the
  whole codebase if you only read the docs and not `llm_client.py` itself.
- **`domain` is accepted and persisted but not used in any prompt** —
  a half-wired input (§22).
- **Problem type is resolved exactly once**, in the route handler, and
  passed down — the profiler, graph builder, and trainer never
  independently re-detect it. This was an explicit anti-pattern fix (the
  code comments in `model_trainer.py` literally enumerate "fix #6:
  Problem type taken from caller — no duplicate detection here").
- **The correlation matrix is computed exactly once** and shared between
  edge-list construction and multicollinearity cluster detection in
  `graph_builder.py` — not recomputed per consumer.
- **Quality score is a deterministic server-side mapping from insight
  severities, not an LLM-assigned number** (§8) — easy to assume the LLM
  grades the dataset directly; it doesn't.
- **The dev auth bypass** in `core/auth.py` returns a fixed all-zero UUID,
  guarded by a two-condition check that's false in every committed deploy
  config — present in the code, never reachable in production as shipped.
- **SSE errors mid-stream can't change the HTTP status code** — once
  `StreamingResponse` starts, failures are communicated as
  `{"step":"error",...}` payloads within the 200 response, not as HTTP 4xx/
  5xx. A naive client checking only `response.status` would miss pipeline
  failures entirely; it has to parse the stream.
- **Semantic scanner samples 3 head rows + 3 random rows**, not just the
  first 3 — specifically because a column that looks unambiguous in its
  first few rows (e.g. sequential IDs) can be genuinely ambiguous without a
  broader sample.
- **Rate limiting depends on `get_current_user` running first** — meaning
  an unauthenticated request never reaches the rate limiter at all (it 401s
  first at the auth dependency). Rate limiting is authenticated-user-only by
  construction, not a separate anonymous-traffic control.
- **File content is read fully into memory (`await file.read()`) before any
  streaming begins** — the SSE response only starts after the entire file
  is already parsed into a Polars DataFrame and the target column validated;
  "streaming" describes the pipeline stages, not the upload itself.

---

## 28. Repository Statistics

- **Backend:** ~2,890 lines of Python across ~26 files under `backend/app`
  (measured directly via `wc -l`, excluding `__pycache__`).
- **Frontend:** ~14 page routes, ~19 non-shadcn components, plus 11 shadcn
  UI primitives under `components/ui/`.
- **Largest/most consequential backend modules:** `model_trainer.py`
  (leak-free CV pipeline, ~313 lines — the most algorithmically dense file),
  `llm_client.py` (reasoning + retry logic, ~273 lines), `profiler.py`
  (~295 lines), `graph_builder.py` (~198 lines).
- **Major dependencies:** FastAPI, Polars, scikit-learn, `anthropic`,
  Pydantic v2, Redis, Supabase (Python + JS SDKs), Next.js 14, Zustand,
  TanStack Query, `@xyflow/react`, Recharts, shadcn/ui.
- **Key entry points:** `backend/app/main.py` (ASGI app), `backend/app/
  api/routes/analyze.py` (the core pipeline orchestrator — the single most
  important file to read to understand the whole system), `frontend/app/
  upload/page.tsx` and `frontend/app/dashboard/page.tsx` (the two primary
  frontend surfaces).
- **Independent validation artifact:** `notebooks/pipeline_validation.ipynb`
  — a 25-cell notebook that reruns the leak-free CV pipeline against the
  real UCI Adult Income dataset (48,842 rows, 15 columns) and quantifies
  the leakage-fix delta directly. Worth citing by name in an interview as
  evidence of verification, not just claimed correctness.
