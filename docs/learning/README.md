# Learning journal

This folder explains **every step** of building `support-triage-ai`: what we built, why we built it
that way, the problems we hit, how we fixed them, and what an interviewer might ask about it.

Read the steps in order. Each step file has the same sections:

1. **Goal**: what this step is for
2. **What we built**: files and pieces
3. **Why this way**: the design reasons (the most important part for interviews)
4. **How it works**: the flow, step by step
5. **Try it yourself**: commands to run
6. **Problems we faced**: symptom, cause, fix, lesson
7. **Interview questions**: short answers you can say out loud
8. **Key takeaways**

## Steps

| #   | Step                                                                              | Status  |
| --- | --------------------------------------------------------------------------------- | ------- |
| 00  | [Project skeleton (monorepo, TypeScript, lint)](00-project-skeleton.md)           | Done    |
| 01  | [Configuration and secrets (.env + Zod)](01-configuration-and-env.md)             | Done    |
| 02  | [Local infrastructure: Docker, Postgres, MinIO](02-docker-postgres-minio.md)      | Done    |
| 03  | [Observability: Langfuse Cloud vs self-hosted](03-observability-langfuse.md)      | Done    |
| 04  | [Starter app: API + web shell](04-starter-app.md)                                 | Done    |
| 05  | [Task 1: Discovery brief](05-discovery-brief.md)                                  | Draft   |
| 06  | [Task 3.1: RAG database tables (pgvector)](06-rag-database-schema.md)             | Done    |
| 07  | [Task 3.2: LLM providers (chat + embeddings)](07-llm-providers.md)                | Done    |
| 08  | [Task 3.3: Ingestion (chunk, embed, store)](08-rag-ingestion.md)                  | Done    |
| 09  | [Task 3.4: Retrieval + /chat API with citations](09-rag-chat-api.md)              | Done    |
| 10  | [Task 3.5: Chat UI](10-chat-ui.md)                                                | Done    |
| 11  | [Task 3.6: Langfuse tracing](11-langfuse-tracing.md)                              | Done    |
| 12  | [Task 4.1: Agent data model (tickets, approvals, audit)](12-agent-data-model.md)  | Done    |
| 13  | [Task 4.2: Load tickets without PII](13-load-tickets.md)                          | Done    |
| 14  | [Task 4.3: Triage agent](14-triage-agent.md)                                      | Done    |
| 15  | [Tasks 4.4 + 4.5: Approvals API and page](15-approvals.md)                        | Done    |
| 16  | [Task 7.1: Labelled eval datasets](16-eval-datasets.md)                           | Done    |
| 17  | [Task 7.2: Chat eval runner](17-eval-chat.md)                                     | Done    |
| 18  | [Task 7.3: Triage eval runner](18-eval-triage.md)                                 | Done    |
| 19  | [Task 7.4: Eval gates, CI and promptfoo](19-eval-gates-ci.md)                     | Done    |
| 20  | [Task 7.5: Eval report and free-tier limits](20-eval-report.md)                   | Done    |
| 21  | [Task 8.1: Security overview and PII redaction](21-security-pii.md)               | Done    |
| 22  | [Task 8.2: Prompt-injection defence](22-security-injection.md)                    | Done    |
| 23  | [Task 8.3: Rate limit and daily token budget](23-security-rate-limit.md)          | Done    |
| 24  | [Task 8.4: Login with Keycloak (OIDC) and roles](24-security-login.md)            | Done    |
| 25  | [Task 8.5: Red-teaming, security headers, Task 8 summary](25-security-redteam.md) | Done    |
| 26+ | Task 9 deploy (next), 10 monitoring                                               | Planned |

**Visual version:** open [docs/visual/index.html](../visual/index.html) in a browser for diagrams of
each step (see the picture first, then read the text here).

**Full request flow:** [end-to-end-flow.md](end-to-end-flow.md) explains everything that happens
from pressing "Ask" to the answer on screen (with real timings and payloads).

## Shared files

- [problems-and-fixes.md](problems-and-fixes.md): every problem in one table (good for quick revision)
- [interview-questions.md](interview-questions.md): all interview questions in one place
- [glossary.md](glossary.md): simple meanings of the terms we use

## The big picture (one paragraph)

Support teams get many tickets. Our assistant reads a ticket, finds the right help-centre articles
(**RAG**), suggests a category, priority and reply, and can propose actions (like "set priority to
high"). A human must **approve** any action before it happens. We **measure** quality with evals and
**watch** everything in production with tracing (Langfuse). Every setting and secret lives in `.env`.

```mermaid
flowchart LR
  agent[Support agent] --> web[Web app :3010]
  web --> api[API :3011]
  api --> llm[LLM - Claude]
  api --> pg[(Postgres + pgvector)]
  api --> minio[(MinIO files)]
  api -. traces .-> lf[Langfuse Cloud]
```

## Daily commands (cheat sheet)

```bash
pnpm infra:up        # start Postgres + MinIO in Docker
pnpm dev:api         # API on http://localhost:3011
pnpm dev:web         # web on http://localhost:3010
pnpm lint            # check code rules
pnpm typecheck       # check TypeScript types
pnpm format          # auto-format code
pnpm infra:down      # stop Docker services (data is kept)
```
