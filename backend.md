You are building the backend for Data Science Buddy. Read BACKEND_BRIEF_V2.md in full before doing anything else.

Once read, confirm in 5 bullet points that you understand:
1. The tech stack (FastAPI, Polars, scikit-learn, Anthropic SDK)
2. The agentic architecture (Claude as brain, Python functions as tools)
3. The cost constraints (Haiku for orchestration, Sonnet for deep reasoning, prompt caching always on)
4. Hard constraints (no raw data to LLM, max_tokens caps, JSON validation)
5. The data flow from upload → semantic scan → profile → graph → agentic reasoning → response

BUILD STRATEGY — vertical slices, never horizontal layers.

Build in this exact order. After each slice, stop and tell me it's working before moving on:

SLICE 1 — Project skeleton
- Create the full folder structure exactly as defined in the brief
- Add main.py with /health endpoint only
- Set up Docker Compose
- Install dependencies (FastAPI, Polars, scikit-learn, anthropic, pydantic v2, loguru, redis, supabase-py, python-jose, passlib)
- Verify /health returns {"status": "ok"} via curl
- STOP and confirm

SLICE 2 — File upload pipe
- POST /analyze accepts multipart form (file, target_column, problem_type, optional domain)
- Validate file format (csv, xlsx, parquet only)
- Reject files over 100MB with clear error
- Reject if column count > 200
- Return basic file info: filename, size, row count, column count
- Add Pydantic models for the request/response
- STOP and confirm

SLICE 3 — Profiler service
- Implement profiler.py using POLARS (not pandas)
- Sample to 100k rows if dataset is larger
- Compute per-column: dtype, mean, std, missing %, skew
- Top 10 Pearson correlations with target
- Mutual information scores via scikit-learn
- Class distribution + imbalance flag
- IQR outlier detection
- Wire it into /analyze, return the full profile JSON
- STOP and confirm

SLICE 4 — Graph builder
- Implement graph_builder.py
- Nodes = all features, edges = correlations > 0.3 or MI above threshold
- Cap at 15 edges max (highest weight)
- Detect multicollinearity clusters
- Wire into /analyze response
- STOP and confirm

SLICE 5 — Semantic scanner (Haiku micro-call)
- Implement semantic_scanner.py
- Send only column names + first 3 rows to Haiku
- max_tokens = 200, always Haiku
- Returns {column: semantic_label} dict
- Wire into /analyze BEFORE the profiler step
- STOP and confirm

SLICE 6 — Agentic reasoning core
- Implement llm_client.py with native Anthropic SDK tool use
- Define tools as Python functions: get_column_stats, get_correlation, check_leakage, get_distribution, check_outliers, check_missingness_pattern, validate_data_types, propose_interaction
- Claude orchestrates with Haiku for small datasets, Sonnet for complex
- Cap total tool calls per session at 10
- Prompt caching enabled on system prompt always
- max_tokens = 1000
- Temperature = 0
- Parse final JSON output strictly with Pydantic
- On JSON parse fail: retry ONCE with Haiku, then return 422
- Wire into /analyze as final step
- STOP and confirm

SLICE 7 — Chat endpoint
- Implement chat_client.py
- POST /chat takes question + context (summary + insights) + session_id
- Always Haiku, max_tokens = 300
- Hard limit 3 messages per session (track in Redis or in-memory)
- Returns plain text answer + messages_remaining count
- STOP and confirm

SLICE 8 — Notebook export
- Implement notebook_generator.py
- POST /generate-notebook takes insights + summary
- Sonnet, max_tokens = 1500
- Returns valid .ipynb JSON string
- STOP and confirm

SLICE 9 — Error handling + logging hardening
- loguru on every service: entry, exit, errors
- Standard error response format: { error, code, where }
- Graceful handling: unsupported format, missing target column, empty file, parse failures, rate limits
- Add request ID middleware for tracing
- STOP and confirm

SLICE 10 — Supabase integration + database setup
- Add supabase-py client to project (init in services/supabase_client.py)
- Add SUPABASE_URL and SUPABASE_SERVICE_KEY to .env
- Create the following tables in Supabase dashboard:

  analyses:
    - id (uuid, primary key, default gen_random_uuid())
    - user_id (uuid, references auth.users)
    - filename (text)
    - target_column (text)
    - problem_type (text)
    - domain (text, nullable)
    - row_count (integer)
    - column_count (integer)
    - quality_score (text)
    - summary (text)
    - full_insights (jsonb)
    - graph (jsonb)
    - created_at (timestamptz, default now())

  chat_messages:
    - id (uuid, primary key)
    - analysis_id (uuid, references analyses)
    - user_id (uuid, references auth.users)
    - role (text — 'user' or 'assistant')
    - content (text)
    - created_at (timestamptz, default now())

- Enable Row Level Security (RLS) on both tables
- Add RLS policy: users can only read/write their own rows
  (policy: user_id = auth.uid())
- STOP and confirm

SLICE 11 — Auth middleware + protected routes
- Add auth middleware in main.py
- Every endpoint except /health requires a valid Supabase JWT token in Authorization header
- Extract user_id from JWT on every request
- Add get_current_user() dependency to inject user_id into route handlers
- Return 401 with clear error if token missing or invalid
- STOP and confirm

SLICE 12 — Save analysis to Supabase
- After /analyze completes successfully, auto-save to analyses table
- Save: user_id, filename, target_column, problem_type, domain, row_count, column_count, quality_score, summary, full_insights, graph
- Return analysis_id in /analyze response so frontend can reference it
- STOP and confirm

SLICE 13 — Save chat messages to Supabase
- After every /chat call, save both the user message and assistant response to chat_messages table
- Link to analysis_id + user_id
- On GET /analyses/{analysis_id}/chat — return full chat history for that analysis
- STOP and confirm

SLICE 14 — History endpoints
- GET /analyses — return all analyses for the current user, ordered by created_at desc
  - Return: id, filename, target_column, quality_score, summary, row_count, column_count, created_at
  - Do NOT return full_insights or graph here (too heavy for list view)
- GET /analyses/{analysis_id} — return full analysis including full_insights + graph + chat history
- STOP and confirm

RULES FOR EVERY SLICE:
- Use Pydantic v2 for all data models
- Type-hint every function fully
- Add docstrings explaining what each function does and why
- Never write code I'd need to refactor later — clean from the start
- One responsibility per function
- If you find yourself writing the same logic twice, extract a helper
- No bare except clauses — catch specific exceptions
- Log every external call (file read, LLM call, Redis call, Supabase call)
- Validate inputs at boundaries (Pydantic on API, asserts on internal services)
- Every protected endpoint must verify user JWT before doing any work
- Never expose one user's data to another — always filter by user_id

DO NOT:
- Skip ahead to later slices
- Write tests yet (we'll add them after slice 14)
- Add features not in the brief
- Use pandas anywhere — Polars only
- Use LangChain or LlamaIndex — native Anthropic SDK only
- Train any model or use AutoML
- Send raw dataset rows to the LLM, ever
- Store raw uploaded files in Supabase — temp disk only, deleted after analysis
- Return full_insights/graph in list endpoints — only in single analysis fetch

When done with each slice, give me:
- A one-line summary of what works now
- The curl command to test it
- Anything ambiguous you had to decide