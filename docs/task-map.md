# Task map

Status: `[ ]` not started, `[~]` in progress, `[x]` done.

- [x] **0. Skeleton**: monorepo structure, tooling, config loader, placeholders
- [x] **0b. Starter app**: API `/health` + web shell (ports 3010/3011)
- [~] **1. Discovery**: `docs/discovery-brief.md` drafted with assumptions; data findings added (CSV labels are random → own labelled test set in task 7)
- [x] **3. RAG**: ingest knowledge base, chunk + embed into pgvector, retrieval + reranking, cited answers
  - [x] 3.1 Database tables `documents` + `chunks` (vector, HNSW cosine; 1024 dims since 3.2), migrations, `pnpm db:smoke`
  - [x] 3.2 LLM providers: interface + Groq chat / Voyage embeddings (free), Claude + OpenAI ready; `pnpm ai:smoke`
  - [x] 3.3 Ingestion: 16 sample articles → 74 chunks, idempotent + prune; `pnpm ingest`, `pnpm kb:check` (hit@1 16/16)
  - [x] 3.4 Retrieval + `POST /chat` with citations, "not found" threshold (RAG_MAX_DISTANCE=0.70), versioned prompt
  - [x] 3.5 Chat UI at /chat: citations, source panel, not-found state; prompt answer-v2; query-embedding cache
  - [x] 3.6 Langfuse tracing: chain/retriever/embedding/generation observations, trace link in UI
- [x] **4. Agent**: approval-gated triage agent, tool registry, approval queue UI and API
  - [x] 4.1 Data model: tickets, agent_runs, proposed_actions (approval queue), append-only audit_log; `pnpm db:agent-smoke`
  - [x] 4.2 Load tickets without PII: 8,469 rows, allow-listed columns, email/phone redaction, idempotent; `pnpm seed:tickets`, `seed:tickets:check`
  - [x] 4.3 Triage agent (workflow): Zod-validated suggestion + repair, guards, pending proposals, supersede, audit; prompt triage-v2 (12/12 on samples); `POST /tickets/:ref/triage`
  - [x] 4.4 Approvals API: lazy expiry, atomic claim, re-validation, execute + audit in one transaction
  - [x] 4.5 Approvals page at /approvals: triage box, tabs, approve / edit / reject
- [x] **7. Evals**: promptfoo datasets and assertions, CI eval step
  - [x] 7.1 Labelled held-out datasets (`evals/datasets/`)
  - [x] 7.2 Chat eval runner (`pnpm eval:chat`)
  - [x] 7.3 Triage eval runner (`pnpm eval:triage`, `--runs 3`, `--rescore`)
  - [x] 7.4 Gates (`--gate`), offline tests in CI (`pnpm test`), promptfoo smoke (`pnpm eval:smoke`), eval-only `--provider`
  - [x] 7.5 Report (`pnpm eval:report` → `evals/REPORT.md`), stability measured, free-tier limits documented
- [x] **8. Security** (summary: [security.md](security.md)): PII redaction, prompt-injection checks, auth (OIDC), rate limits, red-teaming
  - [x] 8.1 Threat model + PII redaction (`redactPII`: email, phone, card with Luhn, IBAN) before embedding, LLM and tracing
  - [x] 8.2 Prompt-injection defence (neutralise tags, detect, output leak check) + consistency guard (account takeover ⇒ critical)
  - [x] 8.3 Rate limit (sliding window, 429 + Retry-After) + daily token budget (`DAILY_TOKEN_BUDGET`, 503)
  - [x] 8.4 Login with Keycloak (OIDC, Auth.js) + roles agent/viewer; API verifies tokens (JWKS); reviewer from the token
  - [x] 8.5 Red-teaming (`pnpm eval:red-team`, 33 attacks, 31/33 held after the `answer-v3` fix) + security headers (CSP)
- [ ] **9. Deployment**: Docker images, Terraform (AKS, ACR, Postgres), Helm chart, CD pipeline
  - Carry-overs from Task 8: Keycloak production mode (HTTPS, Postgres), permanent admin or service
    account for `auth:setup` and remove the temporary admin, password grant off; rate-limit and
    budget counters in a shared store (Redis/Postgres) for replicas
- [ ] **10. Monitoring**: Langfuse traces, OpenTelemetry, cost and quality dashboard, alerts
- [ ] **P1. RAG metrics**: Ragas / DeepEval in `services/py-evals`
- [ ] **P2. Document parsing**: Docling in `services/py-doc-parser`

Learning notes for each step: [docs/learning/](learning/README.md)
