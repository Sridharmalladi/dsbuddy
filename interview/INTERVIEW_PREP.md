# DSBuddy — Interview Cheat Sheet

Condensed from `ENGINEERING_HANDOFF.md`. This is the stuff you'll actually
get asked. Read this in 15 min before a call; use the full doc only if you
need to dig deeper on something.

---

## 30-Second Pitch

Upload a CSV/XLSX/Parquet + target column → backend runs a streamed
5-stage pipeline: semantic column labeling (Claude Haiku), statistical
profiling (Polars — missingness, skew, outliers, correlations, mutual
info, class balance), feature relationship graph (correlation edges +
multicollinearity clusters via Union-Find), leak-free cross-validated
baseline models (3 sklearn models, sklearn `Pipeline` so preprocessing
fits per-fold not on full data), and an LLM narrative pass (Claude, single
JSON completion over pre-computed stats — never raw rows) that writes a
summary, ranked insights, and leakage flags. Auth/history via Supabase.
Two separate deployed services: Next.js/Vercel frontend, FastAPI/Render
backend, talking over SSE.

**Core trust argument (say this if asked "why should I trust the AI
output"):** the LLM never computes a single statistic. Polars/sklearn
compute every number deterministically first; the model only narrates
and prioritizes numbers that are already correct. Pydantic hard-validates
the model's JSON before it ever reaches a user.

---

## AI System — know this cold

**Two models, cost-routed, not fixed:** Haiku (`claude-haiku-4-5`) for
cheap tasks — column labeling, chat, JSON repair, small-dataset reasoning.
Sonnet (`claude-sonnet-4-6`) only kicks in when `rows > 50k` or
`cols > 50`. `temperature=0` everywhere (structured extraction, not
creative writing).

**It is NOT an agentic tool-use loop**, despite the original spec calling
for one (10 tool calls: `get_column_stats`, `check_leakage`, etc). Shipped
version: profiler/graph/scanner run first and produce a complete text
summary → **one single-shot JSON completion** → done. No re-derivation, no
tool calls. **Why this is the right call, not a shortfall:** the profiler
already deterministically answers everything a tool call would investigate
— a loop would just add latency/cost/failure surface to re-derive facts
that are already correct. Say this proactively if you sense the
interviewer read "agentic" anywhere.

**Data exposure boundary (the one hard rule):** only the semantic scanner
ever sees actual values — 6 truncated (30-char) sample rows, purely to
label columns (`date`, `identifier`, `monetary_amount`...). Reasoning and
chat calls see **only aggregated stats** — never a single raw row. This
was an explicit "DO NOT" in the build brief, not incidental.

**Reliability stack for LLM output** (three layers, cite all three):
1. Pydantic hard-validates the JSON shape (`AgenticInsights(**data)`) —
   malformed output never reaches the client.
2. On parse failure: one repair retry via Haiku — send it the **broken
   JSON + schema hint + original context**, ask it to fix, not regenerate
   (lower hallucination risk than a fresh attempt).
3. If that also fails: the reasoning **stage** reports an error over SSE,
   but profile/graph/model-score results — which never depended on the
   LLM — still complete and reach the user. AI failure degrades the
   response, never breaks the request.

**Provider abstraction:** `LLMProvider` ABC (`complete`/`stream`),
`PromptBlock(text, cacheable)`. Only `anthropic_provider.py` imports the
`anthropic` SDK; it translates SDK exceptions to provider-neutral ones
(`LLMRateLimitError` etc.) so the global 429 handler works regardless of
provider. Adding OpenAI = implement the interface + register in the
factory, zero call-site changes. **Why not LangChain:** 3 known call
shapes against 1 provider capability (prompt caching) didn't justify
framework weight — a 50-line interface fully understood beats a
framework fought.

**Cost controls, layered:** cheap-model default + complexity-gated
expensive model, Anthropic prompt caching (`cache_control: ephemeral`) on
system prompt + reusable dataset-summary blocks, hard `max_tokens` per
call type (200 labeling / 2000 reasoning / 600 chat), 10-message hard cap
per chat session, 5/min and 20/min per-user rate limits on the two
LLM-calling endpoints.

---

## DS/ML Pipeline Internals

**Leak-free CV (the headline ML-engineering decision):** imputer +
encoder wrapped inside `sklearn.pipeline.Pipeline`, passed whole to
`cross_validate` — preprocessing fits only on train folds, never on full
data before splitting. **Independently validated**, not just claimed:
`notebooks/pipeline_validation.ipynb` reruns naive vs. pipeline CV on the
real UCI Adult Income dataset (48,842 rows) and reports the delta
directly (was small on this dataset — be honest that leakage bites harder
on high-cardinality/small-N data than it happened to here; the fix is
structurally correct regardless of the size of any one dataset's leak).
Cite this notebook by name — it's your strongest "I verified this" proof.

**Problem type auto-resolution:** non-numeric target → classification;
numeric target with ≤20 uniques → classification; else regression.
Resolved **once** centrally, threaded through profiler/graph/trainer so
they can't disagree — this was an explicit anti-pattern fix, not the
original design.

**Correlation + mutual information, both, on purpose:** Pearson only
catches linear relationships; sklearn `mutual_info_classif/regression`
catches non-linear dependence too. Both ranked and surfaced to the LLM.

**Multicollinearity clusters:** Union-Find over pairwise |r| ≥ 0.8
(transitive: A~B, B~C → {A,B,C} one cluster). Correlation matrix computed
**once**, shared by both edge-list construction and cluster detection —
not recomputed per consumer (explicit perf fix: was up to ~2×N² separate
queries before).

**Model choices & scale limits:** LogReg/RF/GBM (classification) or
Ridge/RF/GBM (regression), plus a Dummy baseline (majority-class / mean)
always included so a raw score has something honest to be compared
against — 4 fits total. Single 80/20 `train_test_split` (stratified for
classification, falls back to a plain split if a class is too small to
stratify) — not k-fold, one fit per model, not several. Capped at 10k
training rows. All 4 trained **concurrently** (`ThreadPoolExecutor`,
sklearn/numpy release the GIL during fit), each on its own **cloned**
preprocessor (`sklearn.base.clone` — sharing one `ColumnTransformer`
instance across concurrently-fitting threads was a real bug: `Pipeline`
doesn't clone its steps, so every thread was mutating the same object's
fitted state, and models would randomly come back with `.error` set for
no data-related reason). 12s per-model timeout, never raises — a bad
model returns a partial result with `.error` set, doesn't kill the
others. Why a single split / 10k cap: this runs **synchronously inside an
HTTP request the user is watching stream** — interactive-latency budget,
not an offline sweep.

**Imbalance:** flagged (ratio < 0.35 or minority < 10 samples), not
auto-corrected (no SMOTE) — deliberate scope boundary, product triages,
doesn't remediate.

---

## Design Decisions Worth Defending

| Decision | One-line why |
|---|---|
| No agent tool loop | Profiler already answers everything a tool call would — loop = pure overhead |
| Pipeline-wrapped CV | Structurally prevents leakage regardless of dataset; empirically validated |
| No LangChain | 3 call shapes, 1 provider property — framework cost > benefit here |
| Local JWT verify (no Supabase round-trip) | Perf + backend auth doesn't depend on Supabase uptime per-request |
| Fixed-window rate limit (not sliding) | Reuses existing Redis+fallback idiom; accepts known 2× burst at window boundary, named explicitly |
| RLS + explicit `user_id` filter (belt-and-suspenders) | Service-role key bypasses RLS — real boundary is the manual filter; RLS is fallback if anon key ever misused |
| Server-derived quality_score, not LLM-assigned | Deterministic severity→score mapping; model doesn't grade its own output |
| Reasoning-stage failure is non-fatal | User still gets profile/graph/model results if only the LLM step fails |

---

## Known Gaps (say these before you're asked — it reads as self-awareness, not weakness)

- **No automated test suite.** The honest #1 answer to "what would you
  improve." Verification during hardening was import/compile checks +
  manual route checks, not tests.
- **No shared schema** between backend Pydantic models and
  `frontend/lib/types.ts` — hand-kept in sync, no codegen link.
- **In-memory rate-limit/chat-count fallback is per-process** — fine at
  one instance, would diverge across workers if Redis dropped at scale.
- **`domain` field is collected + persisted but not used in any prompt** —
  half-wired input, found by grep, not documented anywhere else.
- **No cache for repeated analyses of the same file** — content-hash-keyed
  cache is a real, named, unbuilt win.
- **No job queue** — `/analyze` blocks a thread via `asyncio.to_thread`
  for the full pipeline duration; fine at current scale, first thing to
  change at high concurrent traffic (Celery/RQ + async status endpoint
  instead of long-lived SSE).
- **Notebook export was built then fully removed** (`ec65fdd Remove
  notebook export feature entirely`) — good evidence of scope discipline
  if you want a concrete "what did you cut" story.

---

## Non-Obvious Gotchas (things a careful reviewer would catch)

- SSE errors mid-stream can't change HTTP status — once streaming starts,
  failures are `{"step":"error"}` payloads inside a 200 response, not
  4xx/5xx. A naive client checking only `response.status` misses pipeline
  failures.
- Rate limiting depends on `get_current_user` running first — unauth
  requests 401 before ever reaching the limiter. It's authenticated-user-
  only by construction, not a general anti-abuse control.
- Whole file is read into memory (`await file.read()`) before any SSE
  event is emitted — "streaming" describes the pipeline stages, not the
  upload itself.
- Semantic scanner samples 3 head rows + 3 random rows, not just head —
  a column can look unambiguous in row 1-3 (e.g. sequential IDs) and be
  ambiguous on a broader sample.
- Dev auth bypass exists in `core/auth.py` (fixed all-zero UUID), gated by
  a two-condition check (no Supabase config AND `DEBUG=true`) that's false
  in every committed deploy config — present but unreachable in prod as
  shipped.

---

## Rapid-Fire Q&A

**"Is this agentic AI?"** → No — single-shot JSON completion over
pre-computed stats, not a tool-use loop. Explain why that's the right
call (see AI System section above).

**"How do you prevent leakage?"** → Pipeline-wrapped preprocessing fit
per-fold, validated against real 48K-row UCI data in a notebook.

**"Why Haiku vs Sonnet?"** → Cost-routed by dataset complexity
(row/col thresholds), not a fixed choice.

**"What happens if Claude fails or rate-limits?"** → Reasoning stage
reports an SSE error; rest of pipeline (which never depended on the LLM)
still completes and streams back.

**"What's the biggest gap right now?"** → No test suite. Say it before
they ask.

**"What would change at 100x traffic?"** → Real job queue instead of
blocking-thread SSE; Redis becomes a hard dependency (no in-memory
fallback); sliding-window rate limiting; content-hash caching.

**"What's the product's core value / PM angle?"** → Collapses the first
30-60 min of any tabular DS project (load, inspect, correlate, baseline,
write-up) into one upload + streamed wait. Trust argument: AI narrates
already-correct numbers, doesn't compute anything itself.

**"What did you cut and why?"** → Notebook export, built then removed.
Also explicitly rejected a "sweeping" production wishlist (job queues,
billing, plugin system) for a tiered plan — argued complexity should
match measured traffic pressure, not hypothetical scale.
