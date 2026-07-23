# Backend Productionization — Interview Notes

Talking points for "walk me through a project you improved" / system design / code review
interview questions. Covers: what the backend looked like before, what I changed, why, and
how I'd defend each decision under follow-up questions.

---

## 30-Second Summary (lead with this)

DSBuddy is a FastAPI + Polars + scikit-learn + Claude backend that profiles an uploaded
dataset, trains baseline models, and streams AI-generated insights back over SSE. It was
already a working MVP — JWT auth, structured error envelope, leak-free cross-validation,
Redis-backed chat sessions. I ran a staff-level architecture audit against a production
checklist (reliability, security, extensibility, observability) and closed the gaps that
mattered, while explicitly rejecting scope that would've been over-engineering for the
current traffic level (no job queues, no billing, no multi-tenant plugin system — yet).

---

## Starting State — What Was Already Good

Worth saying out loud in an interview: I don't lead with "everything was broken." The
codebase (~2,450 lines of Python) already had:

- JWT auth verified locally against Supabase's signing secret (no network round-trip per request)
- A single structured error envelope (`{error, code, where}`) across all exception handlers
- Leak-free cross-validation — imputation/encoding wrapped in an sklearn `Pipeline` so
  preprocessing fits only on the training fold, not the full dataset
- SSE streaming for both the analysis pipeline and chat
- Redis-backed rate/session counters with an in-memory fallback when Redis is unreachable
- Request-ID middleware for tracing

This matters for the interview narrative: the task wasn't "rescue a mess," it was "take a
solid MVP and close the gap to production-grade." That's a more realistic senior-engineer
story than a rewrite.

---

## The Audit — How I Found the Gaps

I read every file in `backend/app` (all ~15 modules) before writing anything, and mapped
findings against a production checklist: architecture/dedup, pipeline observability, API
contract, performance, reliability, AI-provider extensibility, dev experience. That surfaced:

**Real bugs:**
- `CORSMiddleware(allow_origins=["*"], allow_credentials=True)` — browsers reject wildcard
  origins once credentials are involved, so this was silently broken security theater, not
  a working policy
- `NUMERIC_DTYPES` frozenset duplicated identically in three files (`profiler.py`,
  `model_trainer.py`, `graph_builder.py`) — classic copy-paste drift risk
- The Anthropic SDK client was constructed with no `timeout` or `max_retries` — a hung
  upstream call would hang the request indefinitely
- Dead code: `save_analysis()` (superseded by `save_analysis_with_meta`, never called),
  `NotebookRequest`/`NotebookResponse` Pydantic models (no route ever used them), an unused
  `PUBLIC_PATHS` frozenset in `auth.py` that nothing referenced

**Real gaps against the spec:**
- SSE pipeline events carried only `{step, message}` — no status, no timestamps, no duration,
  no per-stage error — so a frontend couldn't render a real animated pipeline, only a log
- No API versioning — routes were mounted at bare `/analyze`, `/chat/stream`, etc.
- No rate limiting on the two expensive endpoints (`/analyze` runs 3 sklearn models +
  2 Claude calls per request)
- `/health` returned a static `{"status": "ok"}` regardless of whether Redis, Supabase, or
  the Anthropic key were actually reachable/configured — not a real readiness signal
- The LLM provider was hardcoded to Anthropic in three separate files
  (`semantic_scanner.py`, `llm_client.py`, `chat_client.py`) — swapping or adding a provider
  meant touching all three

---

## Scoping the Fix — Tier 1 vs. the Full Wishlist

The original ask was a sweeping "audit everything, add job queues, billing, plugins,
distributed workers, model switching." I explicitly pushed back on scope before writing
code: I proposed a tiered plan (Tier 1 = contained high-leverage fixes; Tier 2 = + tests;
Tier 3 = + caching) and asked the user to pick, rather than assuming the biggest scope was
correct by default.

**Why this matters for an interview:** it demonstrates judgment, not just execution. A
junior engineer takes "add job queues and billing" literally. A senior engineer asks "at
what traffic level does that complexity pay for itself?" — and for a single-instance
FastAPI service with no evidence of queueing pressure, distributed workers are premature
optimization that adds operational surface area for no measured benefit.

---

## What I Actually Built (Tier 1)

### 1. Provider-agnostic LLM interface

**Problem:** `semantic_scanner.py`, `llm_client.py`, and `chat_client.py` each imported
`anthropic` directly and called `.messages.create()` / `.messages.stream()` inline. Adding
a second provider (or swapping models for a benchmark) meant editing three files and
re-deriving three slightly different prompt-caching patterns.

**What I built:** `app/services/llm/` —
- `base.py`: an abstract `LLMProvider` with `complete()` and `stream()`, plus a
  `PromptBlock(text, cacheable: bool)` dataclass so callers describe *what's cacheable*
  without knowing *how* caching works for a given provider
- `anthropic_provider.py`: the only file that imports `anthropic`. Translates
  `anthropic.RateLimitError` / `APIConnectionError` / `APIStatusError` into provider-neutral
  `LLMRateLimitError` / `LLMConnectionError` / `LLMStatusError`
- `factory.py`: `get_provider()` resolves `settings.llm_provider` to a concrete instance via
  a registry dict — adding OpenAI later is "implement the interface, register it," zero
  changes to the three call sites

**Why this is the right abstraction boundary:** I didn't abstract away prompt caching
entirely (that would've thrown away a real cost optimization). Instead I abstracted the
*policy* (which blocks are cacheable) from the *mechanism* (Anthropic's `cache_control:
ephemeral` blocks). A provider without caching support just ignores the flag — no crash, no
special-casing at call sites.

**Follow-up I'd expect:** *"Why not just use LangChain?"* — Because this app makes exactly
three kinds of calls (one-shot JSON completion, one-shot text completion, streaming text)
against one property (Claude's prompt caching), and LangChain's abstraction cost (dependency
weight, indirection, harder-to-debug error paths) wasn't worth it for three call sites. A
50-line interface I fully understand beats a framework I have to fight when it doesn't fit.

### 2. Structured pipeline stage tracking

**Problem:** the `/analyze` SSE stream emitted string pairs like `{"step": "scanning_done",
"message": "Column labels ready"}`. No timestamps, no duration, no structured status, no way
to show *why* a stage failed vs. just that the whole pipeline died.

**What I built:** `app/services/pipeline.py` — a `StageTracker` per pipeline stage
(scanning, profiling, graph, training, reasoning) with `.start(message)`, `.done(message,
metadata)`, `.error(message, error)`. Each emits a JSON event with `step`, `status`
(`running`/`done`/`error`), `started_at`, `finished_at`, `duration_ms`, and optional
`metadata` (e.g. `{"columns_labeled": 12}` for scanning, `{"edges": 8, "clusters": 2}` for
the graph stage).

I also made the reasoning stage's failure *non-fatal and visible*: previously a rate-limited
or malformed LLM response was swallowed with a `logger.warning` and the frontend never knew
reasoning had failed — it just silently got no insights. Now it gets an explicit
`status: "error"` event for that stage while the rest of the pipeline (profile, graph, model
scores) still completes and streams back. That's the "graceful degradation" pattern applied
somewhere it was previously just silent failure.

**Why additive, not a rewrite of the SSE contract:** the terminal `done`/`error` events (the
ones carrying the full result payload) were left untouched byte-for-byte. Only the five
per-stage events gained fields. I checked the frontend's consumption pattern
(`SSE_STEP_MAP` in `upload/page.tsx`) before touching this — it already bucketed
`"scanning"` and `"scanning_done"` into the same UI state, so collapsing to a single `step`
name with a `status` field was backward-compatible with existing frontend logic, not a
breaking change I had to force through.

### 3. API versioning

Routes moved from bare `/analyze` to `/v1/analyze` (and siblings), mounted via
`app.include_router(router, prefix=settings.api_prefix)`. `/health` and `/health/ready`
stay unversioned — that's the standard convention for infra probes (load balancers, k8s
liveness checks) that shouldn't need to track API version bumps.

**Why now, not later:** versioning is nearly free to add before you have external
consumers, and nearly impossible to retrofit gracefully once you do (you end up either
breaking existing clients or running parallel unversioned + versioned routes forever). This
is a "pay a small cost now to avoid a large cost later" call.

### 4. Rate limiting

**What I built:** `app/core/rate_limit.py` — a fixed-window counter (`ratelimit:{scope}:
{user_id}:{minute_bucket}`), Redis `INCR` + `EXPIRE(60)`, with the same in-memory fallback
pattern the codebase already used for chat message counts. Wired as a FastAPI dependency:
`rate_limit("analyze", 5)`, `rate_limit("chat", 20)` — 5/min on `/analyze` (it runs 3 sklearn
models with 3-fold CV plus 2 Claude calls — genuinely expensive), 20/min on chat.

**Why fixed-window, not sliding-window or token-bucket:** fixed-window has a known edge case
(a client can send 2x the limit across a window boundary — e.g. 5 requests at 0:59 and 5 more
at 1:01). I accepted that tradeoff explicitly: implementing sliding-window correctly needs a
sorted-set or Lua script in Redis, meaningfully more code, for a boundary case that costs at
most 2x burst on a low-stakes endpoint. If this were a payments API I'd make the opposite
call. Naming the tradeoff instead of hiding it is the point.

**Why keyed on `user_id`, not IP:** the dependency chain requires `get_current_user` to run
first, so every rate-limited endpoint is already authenticated — keying on the real user ID
instead of IP avoids the classic NAT/shared-IP false-positive problem (an office of 50
people behind one IP wouldn't share a rate-limit bucket).

### 5. Real readiness checks

`/health` stays a static liveness probe — fast, no side effects, always `200` if the process
is up (that's the correct k8s/Render convention: liveness answers "is the process alive,"
not "is it useful"). `/health/ready` is new and actually checks dependencies:

- Redis unreachable → **non-fatal**, `status: "degraded"` — the app has an in-memory
  fallback for rate limits and chat counts, so it still functions, just with per-process
  (not cluster-wide) limits
- Missing Anthropic API key or Supabase credentials → **fatal**, `503` — the service
  genuinely can't do its job without these

**Why I split fatal vs. non-fatal instead of one boolean:** a naive readiness check that
fails on any missing dependency would take the whole service out of a load balancer's
rotation because Redis hiccuped, even though the app degrades gracefully. Modeling
"degraded but serving" as distinct from "not ready" is what lets an orchestrator make the
right call (keep serving vs. stop routing traffic).

### 6. Fixed the Redis connection pattern (found while building the rate limiter)

While writing the rate limiter I noticed I was about to duplicate `chat_client.py`'s
`_get_redis()` — which opened a **brand-new TCP connection on every single call** (every
chat message, now every rate-limit check too). That's a real production performance bug,
not just a style nit — under load it's a new handshake per request instead of connection
reuse.

**What I built:** `app/core/redis_client.py` — one `ConnectionPool` per process
(`lru_cache`-memoized), both `chat_client.py` and `rate_limit.py` now pull from it. This is
the kind of thing that's easy to miss because each individual call site looks fine in
isolation — it only became visible because I was about to write the same pattern a second
time.

### 7. CORS fix + config hardening

`allow_origins=["*"]` with `allow_credentials=True` is not a working permissive policy — modern
browsers refuse to honor `*` once credentials (cookies/auth headers) are in play, per the
Fetch spec. So this wasn't "insecure but working," it was "silently broken in a way that
happened not to matter yet because the frontend and backend origins probably matched in
whatever environment it was tested in." Fixed with an explicit `CORS_ORIGINS` env var
(comma-separated), parsed via a `cors_origins_list` property on `Settings`. Also added
`ANTHROPIC_TIMEOUT_SECONDS` / `ANTHROPIC_MAX_RETRIES` (passed straight into the SDK client
constructor — the SDK already supports both, they just weren't set) and `LLM_PROVIDER` for
the factory.

**Production deploy detail I caught:** `render.yaml` didn't have a `CORS_ORIGINS` entry.
Without adding it, my own CORS fix would have shipped a backend that silently rejects the
real deployed frontend (default falls back to `localhost:3000`) — I'd have fixed one bug by
introducing a worse one in production. Added it as a `sync: false` var (paste-in-dashboard,
same pattern as the Anthropic key) so it's a deploy-time decision, not a hardcoded guess.

---

## Verification — What I Actually Checked, Not Just Claimed

- Imported the FastAPI app directly (`from app.main import app`) to catch import-time
  failures, not just syntax errors
- `py_compile` on every changed `.py` file
- Printed the live route table to confirm `/v1/*` prefixing landed correctly and `/health`
  stayed unversioned
- `tsc --noEmit` on the frontend after touching `api.ts`/`types.ts` — clean, no type errors
- Grepped for leftover `import anthropic` outside the provider module, leftover inline
  `NUMERIC_DTYPES` definitions, and stale unversioned fetch paths in the frontend — all clean

I did not spin up a live server against real Redis/Supabase/Anthropic credentials in this
pass — that's the honest gap in "verified," worth naming rather than glossing over if asked.

---

## What I Deliberately Did Not Do (and why)

- **No job queue / distributed workers.** `/analyze` already runs its blocking work via
  `asyncio.to_thread`, which is correct for a single-instance service. A queue earns its
  complexity when you have queueing pressure to relieve — I have no evidence of that here.
- **No caching layer for repeated analyses.** Real win (skip recompute on a re-uploaded file
  via content-hash keying) but it's a Tier 2/3 item — didn't want to ship it half-verified
  in the same pass as everything else.
- **No test suite in this pass.** Named explicitly as the honest gap. If asked "how do you
  know this doesn't regress," the answer is: import/compile checks, manual route
  verification, and this being a natural next PR — not "I wrote exhaustive tests."
- **Didn't over-generalize the LLM provider interface.** I built exactly the three
  primitives the three call sites needed (`complete`, `stream`, cacheable prompt blocks) —
  not a generic "any LLM feature" abstraction with tool-calling, vision, structured outputs,
  etc. bolted on speculatively. YAGNI applied on purpose.

---

## Anticipated Interview Questions

**"Why didn't you just add `slowapi` for rate limiting instead of hand-rolling it?"**
The codebase already had a Redis-with-in-memory-fallback pattern (from `chat_client.py`).
Adding a new dependency for ~40 lines of fixed-window counting that reuses existing
infrastructure was a worse trade than writing it directly — fewer moving parts, one fewer
thing to version/patch, and it matches the codebase's existing idiom instead of introducing
a second way of doing the same thing.

**"How would this change if you had 100x the traffic?"**
Fixed-window rate limiting would need to move to sliding-window or a token bucket (Redis
Lua script) to close the boundary-burst gap. The in-memory Redis fallback would need to go
— at that scale you can't tolerate per-process rate limits diverging across workers, so
Redis becomes a hard dependency, not a soft one. The `/analyze` endpoint's synchronous
`asyncio.to_thread` model would need to become a real queue (Celery/RQ) so a burst of
uploads doesn't hold N threads training sklearn models simultaneously per instance.

**"What was the riskiest change?"**
The LLM provider abstraction — it touches three files that were previously independently
correct, and a mistake in exception translation (Anthropic's `RateLimitError` not correctly
becoming `LLMRateLimitError`) would silently break the 429 response the frontend depends on
to show "you're being rate limited" instead of a generic error. I mitigated this by keeping
the translation in one place (`anthropic_provider.py`) and updating every catch site
(`core/errors.py`'s global handler, `analyze.py`'s per-stage catch) to the new exception
types in the same pass, rather than leaving old and new exception types both partially
handled.

**"What would you do differently if starting over?"**
Build the `LLMProvider` interface and `StageTracker` on day one instead of retrofitting them
— both were clearly going to be needed once there was more than one LLM call site and more
than a "log a string" progress model. Retrofitting was straightforward here because the
codebase was small (~2,450 lines) and well-factored to begin with; at 10x the size this
would've been a much larger, riskier change.
