# Interview Prep

- [BACKEND_PRODUCTIONIZATION.md](./BACKEND_PRODUCTIONIZATION.md) — what changed in the
  backend hardening pass, why, and how to defend each decision under follow-up questions.
- [HOW_IT_WORKS.md](./HOW_IT_WORKS.md) — frontend↔backend data flow, deploy mechanics
  (Vercel/Render), and the env-var/CORS gotchas that caused earlier bugs. Written before the
  `/v1` versioning and CORS fix — those two now supersede the unversioned `/analyze` paths
  and `allow_origins: "*"` mentioned in there.
