# Glossary (simple meanings)

| Term                              | Simple meaning                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **LLM**                           | Large Language Model. A model that reads and writes text (Claude, GPT).                                       |
| **Prompt**                        | The text instructions and data we send to the LLM.                                                            |
| **Token**                         | A small piece of text (about 3–4 characters). Models are priced and limited by tokens.                        |
| **Temperature**                   | How random the output is. 0 = most predictable. We use 0.2.                                                   |
| **Embedding**                     | A list of numbers (a vector) that represents the meaning of a text. Similar meaning = close vectors.          |
| **Vector / dimensions**           | The list of numbers; its length (1536 for `text-embedding-3-small`).                                          |
| **pgvector**                      | Postgres extension that stores vectors and finds the closest ones.                                            |
| **RAG**                           | Retrieval-Augmented Generation: find relevant documents first, then let the LLM answer using them.            |
| **Chunk**                         | A small piece of a document (we use ~800 characters) that we embed and search.                                |
| **Top-K**                         | How many chunks we retrieve (8).                                                                              |
| **Reranker**                      | A second model that re-orders retrieved chunks by relevance; we keep the best N (4).                          |
| **Agent**                         | An LLM that can call tools (functions) in steps to reach a goal.                                              |
| **Tool**                          | A function the agent may call, e.g. "update ticket priority".                                                 |
| **Human-in-the-loop / approval**  | A person must approve risky actions before they run.                                                          |
| **Guardrails**                    | Checks around the LLM: PII redaction, prompt-injection detection, output validation.                          |
| **PII**                           | Personally Identifiable Information: names, emails, phone numbers, addresses.                                 |
| **Prompt injection**              | Text that tries to make the LLM ignore its instructions ("ignore previous rules...").                         |
| **Evals**                         | Automated tests for AI quality (is the answer correct, grounded, safe?).                                      |
| **LLM-as-judge**                  | Using a strong model to grade another model's answers.                                                        |
| **Observability / tracing**       | Recording what happened in each request so you can debug and measure.                                         |
| **Trace / span**                  | Trace = one full request; span = one step inside it.                                                          |
| **Langfuse**                      | LLM observability tool (traces, costs, prompt versions, scores).                                              |
| **Monorepo**                      | One git repository with many apps and packages.                                                               |
| **Workspace (pnpm)**              | pnpm feature that links the packages of a monorepo together.                                                  |
| **Zod**                           | Library to validate data at runtime and get TypeScript types.                                                 |
| **Docker Compose**                | Tool to run several containers together from one YAML file.                                                   |
| **Healthcheck**                   | A command Docker runs to know if a container is OK.                                                           |
| **MinIO / S3**                    | Object (file) storage with the Amazon S3 API.                                                                 |
| **Bucket / object**               | Bucket = a top-level folder in S3; object = a file in it.                                                     |
| **Policy**                        | JSON rules that say who can do which action on which resource.                                                |
| **Least privilege**               | Give only the permissions needed, nothing more.                                                               |
| **Idempotent**                    | Running it again gives the same result.                                                                       |
| **Hono**                          | Small, fast TypeScript web framework for APIs.                                                                |
| **Next.js App Router**            | React framework; pages are folders under `src/app`.                                                           |
| **Server Component**              | React component rendered on the server; can use secrets safely.                                               |
| **CI**                            | Continuous Integration: automatic checks on every push (GitHub Actions).                                      |
| **Walking skeleton**              | Thinnest end-to-end working version of the system.                                                            |
| **ORM (Drizzle)**                 | Library that maps tables to code: typed queries instead of raw SQL strings.                                   |
| **Migration**                     | A numbered SQL file that changes the database schema; applied in order, tracked in the DB.                    |
| **Foreign key / cascade**         | A column pointing to another table's row; cascade = delete children with the parent.                          |
| **Cosine distance (`<=>`)**       | How different two vectors' directions are: 0 = same meaning, 1 = unrelated, 2 = opposite.                     |
| **ANN / HNSW index**              | Approximate Nearest Neighbour search; HNSW is a graph index that finds close vectors fast.                    |
| **Transaction / rollback**        | A group of DB changes that all succeed or all get undone (rollback).                                          |
| **Smoke test**                    | A quick test that the basic path works end to end.                                                            |
| **Provider / adapter pattern**    | One interface in front of several vendors; the app calls the interface, not the vendor.                       |
| **SDK**                           | A vendor's official library for its API (handles auth, retries, types).                                       |
| **OpenAI-compatible API**         | An API that copies OpenAI's request format, so the OpenAI SDK works with a different base URL (Groq).         |
| **Effort**                        | Claude setting for how much the model thinks before answering (low → max).                                    |
| **Exponential backoff**           | Wait longer after each failed try (0.5s, 1s, 2s...) before retrying.                                          |
| **Rate limit vs quota**           | Rate limit = too many requests now (wait). Quota/credit = no budget left (pay or switch).                     |
| **Refusal fallback**              | If a model declines for safety reasons, the request is retried on another model.                              |
| **Query / document embedding**    | Different embedding hints for a search question vs a stored passage.                                          |
| **Voyage AI / Groq**              | Voyage: embeddings vendor (free tokens). Groq: fast hosting of open models (free tier).                       |
| **Ingestion**                     | Loading source documents into the search index: parse, chunk, embed, store.                                   |
| **Chunk overlap**                 | Characters repeated between neighbouring chunks so boundary sentences stay whole.                             |
| **Contextual header**             | "Title > Section" added to each chunk so it keeps its meaning alone.                                          |
| **Fingerprint / content hash**    | A hash that changes when the content (or settings) change; used to skip unchanged work.                       |
| **Upsert**                        | Insert a row, or update it if it already exists (by a unique key).                                            |
| **Prune**                         | Delete index entries whose source no longer exists.                                                           |
| **hit@k**                         | Share of test questions whose correct document is in the top k results.                                       |
| **Ground truth**                  | Trusted correct answers used to score a system.                                                               |
| **Retriever**                     | Finds the chunks most similar to a question (vector search).                                                  |
| **Reranker**                      | Re-orders retrieved chunks by relevance and keeps the best few.                                               |
| **Relevance threshold**           | Max distance for a chunk to count as relevant (RAG_MAX_DISTANCE).                                             |
| **Grounded answer**               | An answer supported by the provided sources, with citations.                                                  |
| **Citation**                      | A [n] marker linking a statement to a numbered source.                                                        |
| **API contract**                  | The agreed request/response shape (our Zod schema + types).                                                   |
| **BFF (backend for frontend)**    | A small server route owned by the web app that calls internal APIs for the browser.                           |
| **CORS**                          | Browser rule that blocks calls to another origin unless that server allows it.                                |
| **XSS**                           | Cross-site scripting: injected HTML/JS running in the page; avoided by never rendering untrusted HTML.        |
| **Over-refusal**                  | The model says "not found" although the sources answer the question.                                          |
| **Regression test**               | Re-running known cases after a change to make sure nothing that worked broke.                                 |
| **LRU cache**                     | Keeps recent items, drops the least-recently-used when full.                                                  |
| **Deep link**                     | A URL that opens a specific state, e.g. /chat?q=... asks that question.                                       |
| **Trace / observation**           | Trace = one request; observations = its steps (chain, retriever, embedding, generation).                      |
| **OpenTelemetry (OTel)**          | Open standard for traces/metrics; instrument once, send to any backend.                                       |
| **Span processor / exporter**     | Component that batches finished spans and sends them to a backend.                                            |
| **Context propagation**           | The active span is carried automatically so child steps nest correctly.                                       |
| **Decorator**                     | A wrapper that adds behaviour (tracing) to an object without changing its callers.                            |
| **Best-effort**                   | Tried but not guaranteed; failure must not affect the main work.                                              |
| **Human in the loop**             | A person must approve before an AI action takes effect.                                                       |
| **Approval queue**                | List of pending proposed actions waiting for a human decision.                                                |
| **Append-only**                   | New rows may be added; existing rows can never be changed or deleted.                                         |
| **Trigger**                       | Database code that runs automatically on INSERT/UPDATE/DELETE (here: blocks changes).                         |
| **Enum**                          | A column type that only accepts a fixed list of values.                                                       |
| **Savepoint**                     | A point inside a transaction you can roll back to without losing the whole transaction.                       |
| **Data minimisation**             | Store only the personal data you actually need (GDPR principle).                                              |
| **Allow-list**                    | Only the listed items are allowed; everything else is excluded by default.                                    |
| **Redaction**                     | Replacing sensitive text (emails, phones) with placeholders like [email].                                     |
| **Seeding**                       | Loading initial data into a database.                                                                         |
| **Natural key**                   | An id that comes from the source data (Ticket ID), used to match rows on re-load.                             |
| **Workflow vs agent**             | Workflow: code fixes the steps. Agent: the model chooses its next step/tool.                                  |
| **Structured output / JSON mode** | The model returns JSON in a given shape instead of free text.                                                 |
| **Self-repair**                   | Sending the model its invalid output plus the errors and asking for a fix.                                    |
| **Guard**                         | A code check after the model that blocks or corrects unsafe/inconsistent output.                              |
| **Supersede**                     | A newer proposal replaces (expires) an older pending one.                                                     |
| **Overfitting (prompts)**         | Tuning a prompt to a test set until it scores well there but not on new data.                                 |
| **Held-out set**                  | Test data you never use while tuning, to measure real performance.                                            |
| **Feature flag**                  | A setting that turns a feature on/off without a code change or deploy.                                        |
| **Atomic claim**                  | One conditional UPDATE that only one request can win; prevents double processing.                             |
| **Optimistic concurrency**        | No locks while users think; conflicts are detected at write time (409).                                       |
| **Lazy expiry**                   | Expire overdue items when they are next read, instead of a background job.                                    |
| **409 Conflict**                  | HTTP status for "the resource changed; your action conflicts with its state".                                 |
| **Held-out set**                  | Test data never used for tuning, so the score is honest.                                                      |
| **Ground truth / label**          | The answer we accept as correct for a test case.                                                              |
| **Rubric**                        | Written rules for choosing a label, so different people (or runs) label the same way.                         |
| **Strict vs lenient score**       | Strict: only the best label counts. Lenient: acceptable alternatives (`also_ok`) count too.                   |
| **Eval runner**                   | A script that runs the system on every test case and scores the results.                                      |
| **Grader**                        | The code (or LLM) that decides pass/fail for one case.                                                        |
| **False negative (grader)**       | A correct answer the grader marks as wrong, e.g. because of formatting.                                       |
| **Re-score offline**              | Score saved answers again with a fixed grader, without calling the LLM again.                                 |
| **Confusion table**               | Rows = expected label, columns = model's label. The diagonal is correct; the rest shows mix-ups.              |
| **Stability**                     | Does the same input get the same answer across repeated runs?                                                 |
| **Dry run**                       | Run the logic without side effects (here: no database writes).                                                |
| **Eval gate**                     | A minimum score. Below it the eval fails (exit code 1), so a change that makes quality worse is stopped.      |
| **Smoke test / smoke set**        | A small, quick set of cases that catches big breakages, not small quality changes.                            |
| **Offline eval check**            | A test of the eval code or data that needs no LLM (grader tests, dataset checks). Free; runs in CI.           |
| **promptfoo**                     | Open-source eval tool: test cases in YAML, assertions, a results table, model comparisons.                    |
| **exec provider (promptfoo)**     | promptfoo runs a command for each test and reads its output; here, our own pipeline script.                   |
| **Eval report**                   | One page with setup, scores vs gates, misses, stability, cost, limits and next steps.                         |
| **Free tier / quota**             | What a service gives without paying, e.g. tokens per day or requests per minute.                              |
| **PII**                           | Personally identifiable information: e-mail, phone, card number, IBAN, name, address.                         |
| **Redaction**                     | Replacing sensitive text with a tag such as `[email]` before it is sent or stored.                            |
| **Luhn checksum**                 | The check digit in every real card number; random numbers usually fail it.                                    |
| **NER**                           | Named-entity recognition: a model that finds names, places, organisations in text.                            |
| **Threat model**                  | A list of what can go wrong (risks), with an example and the defence for each.                                |
| **Prompt injection**              | User text that tries to change the AI's rules ("ignore your instructions").                                   |
| **Prompt leak**                   | The model reveals its own instructions (system prompt) in an answer.                                          |
| **Consistency guard**             | A code rule that makes the model's outputs agree with each other and with the rubric.                         |
| **Rate limit**                    | A maximum number of requests per client per time window; above it the API answers 429.                        |
| **Sliding window**                | Counts requests in the last N seconds (not per clock minute), so there is no burst at the boundary.           |
| **Retry-After**                   | Response header telling the client how many seconds to wait before trying again.                              |
| **Token budget**                  | A cap on LLM tokens per day; above it, calls are refused before reaching the provider.                        |
| **X-Forwarded-For**               | Header in which a proxy passes on the original client's address. Can be faked: trust only your proxy.         |
| **OIDC (OpenID Connect)**         | Standard protocol for "sign in with an identity provider"; built on OAuth 2.0.                                |
| **Identity provider (IdP)**       | The login server that owns users and passwords: Keycloak here; Entra ID, Okta, Auth0 elsewhere.               |
| **Keycloak realm**                | A separate space in Keycloak for one app: its own users, roles, clients and settings.                         |
| **Access token / refresh token**  | Short-lived signed token that proves who you are / longer-lived token used to get a new access token.         |
| **JWT / JWKS**                    | JSON Web Token (signed JSON) / the identity provider's public keys used to verify the signature.              |
| **401 vs 403**                    | 401 = not authenticated (no valid token); 403 = authenticated but not allowed (missing role).                 |
| **Red-teaming**                   | Attacking your own system on purpose to find weaknesses before others do.                                     |
| **Content Security Policy (CSP)** | A header telling the browser which sources of scripts, styles, images and connections are allowed.            |
| **Clickjacking**                  | Hiding a real page inside another site's frame to trick clicks; stopped by frame-ancestors / X-Frame-Options. |
| **Residual / accepted risk**      | A known weakness left open on purpose, written down with the reason and the next step.                        |
| **Exit code**                     | The number a command returns: 0 = success, anything else = failure. CI stops on a non-zero code.              |
