# Interview questions (all steps)

Short answers you can say in 30–60 seconds. Practise saying them out loud.
Tip: a strong answer has **what**, **why**, and **a trade-off**.

## Architecture and tooling

1. **Why a monorepo?** Shared types and config change together with the apps. One install, one CI,
   safe cross-package changes. Trade-off: CI speed at scale (fix with caching / affected-only builds).
2. **Why pnpm?** Fast, disk-efficient, strict dependency access.
3. **Why strict TypeScript for AI apps?** Model output and external data are unpredictable; strict
   types plus runtime validation catch bugs early.
4. **Why separate `packages/ai` from `apps/api`?** Separation of concerns; reuse in scripts; test
   without HTTP.
5. **What is a walking skeleton?** The thinnest end-to-end running version; add features to a
   working system.

## Configuration and security

6. **Where do you keep API keys?** Env variables; `.env` locally (gitignored); secret manager in prod.
7. **Why validate config at startup?** Fail fast with a clear message.
8. **What is `.env.example` for?** Documents every variable with safe placeholders; committed.
9. **A secret was committed. What now?** Rotate first, then clean history, then add secret scanning.
10. **Why Zod?** Runtime validation + TypeScript type from one schema.
11. **What is least privilege?** Each identity gets only the permissions it needs.

## Infrastructure

12. **Why pgvector instead of a vector DB?** One database, SQL joins, transactions, known backups;
    scales to millions of vectors with HNSW. Dedicated vector DB for very large scale.
13. **What is S3-compatible storage?** Same API as Amazon S3; change the endpoint, not the code.
14. **What is an idempotent script?** Same result no matter how many times it runs.
15. **Liveness vs readiness?** Alive vs able to serve traffic now (dependencies OK).
16. **Why pin Docker image versions?** Reproducible builds; upgrade on purpose.

## Observability

17. **What is LLM observability?** Traces of each request with prompt, output, tokens, cost,
    latency, errors and scores.
18. **Trace vs span?** Trace = whole request; spans = steps inside it.
19. **Cloud or self-hosted observability?** Depends on data rules; redact PII, choose region, or self-host.
20. **Which production metrics matter?** p50/p95 latency, cost per request/day, error rate, tokens,
    retrieval quality, user feedback, eval scores.

## Web and API

21. **Server vs Client Components?** Server: secrets, data fetching, HTML only. Client: interactivity.
22. **Why Hono?** TypeScript-first, web standards, multi-runtime, streaming helpers.

## Discovery and product (step 05)

23. **How do you start a Gen AI project?** Discovery: user, pain, one metric with baseline, AI
    permissions, risks, scope. Then a small version, then measure.
24. **Why not auto-send AI replies?** Risk; start human-in-the-loop, measure, automate only proven-safe cases.
25. **North-star vs supporting metrics?** One value metric; guardrail metrics stop "cheating" it.
26. **Which actions need approval?** Decide by impact and reversibility: read = free, write =
    approval, irreversible = not allowed.
27. **What is automation bias?** Over-trusting the AI; reduce with citations, confidence, edit/reject tracking.

## RAG storage (step 06)

28. **Why store embeddings in Postgres?** One DB for app data and vectors: joins, transactions,
    backups, access control; HNSW scales to millions of vectors.
29. **HNSW vs IVFFlat?** HNSW: better recall/speed, no training, more memory. IVFFlat: faster build,
    less memory, needs data first, lower recall.
30. **Cosine vs L2 vs inner product?** Cosine = direction (meaning), standard for text; inner
    product = cosine for normalised vectors; L2 = straight-line distance.
31. **What if you change the embedding model?** Vectors aren't comparable across models: new
    migration for the size and re-embed everything. Store the model name in metadata.
32. **Why migrations?** Reproducible, reviewed, ordered schema changes with history.
33. **Why cascade delete chunks?** Deleted articles must not be retrievable; stale chunks cause wrong answers.

## LLM providers (step 07)

34. **Why an interface over LLM vendors?** No lock-in, switch on price/quality/outage, fakes in
    tests, different vendors per task. We switched both vendors without touching callers.
35. **Which errors do you retry?** 429 rate limits, timeouts, 5xx, network: exponential backoff
    with a cap. Never 400/401/403/404 or billing/quota errors.
36. **Temperature vs effort?** Temperature = randomness of token choice. Effort (Claude) = how much
    the model thinks: quality vs tokens and latency.
37. **Query vs document embeddings?** Asymmetric retrieval: different hints for short questions and
    long passages so questions land near the passages that answer them.
38. **Risks of free tiers?** Rate limits, changing terms, possible training on your data: fine for
    public docs, not for customer PII without an agreement.
39. **How do you track LLM cost?** Log tokens per call, multiply by price, aggregate per request/day,
    enforce a budget.

## RAG ingestion (step 08)

40. **How do you choose chunk size?** Precision vs context trade-off; split on structure, add
    overlap, measure with a retrieval eval.
41. **Why chunk overlap?** Text cut at a boundary still appears whole in one chunk.
42. **What is contextual chunking?** Add title/section (or a summary) to each chunk before embedding.
43. **How do you keep vectors in sync with documents?** Content hashes, upserts by stable id,
    delete+insert chunks in a transaction, prune deleted documents.
44. **When must you re-embed everything?** When the embedding model, vector size or chunking changes.
45. **What is hit@k / recall@k?** Share of test questions with a correct document in the top k.
46. **Labels turn out to be random. Now what?** Don't evaluate against them; build a trusted
    labelled set and tell stakeholders.

## RAG answering (step 09)

47. **How do you stop RAG hallucinations?** Relevance filter, answer only from sources, citations,
    allowed "not found", groundedness evals, human review.
48. **Why skip the LLM when nothing is relevant?** Any answer would be invented; also saves cost/latency.
49. **How do you pick top-k and a threshold?** Measure distance distributions, pick a gap, validate
    with hit@k.
50. **Prompt injection in RAG?** Treat sources/input as delimited data, limit model powers, validate
    citations, add detection (task 8).
51. **Why version prompts?** Compare in evals/traces and roll back.

## Chat UI (step 10)

52. **Why proxy chat through the web server?** Same origin (no CORS), internal URL/secrets stay
    server-side, one place for auth and rate limits (BFF).
53. **How do you render LLM output safely?** Never as raw HTML; parse to elements or sanitise.
54. **What makes AI answers trustworthy for agents?** Clickable sources, clear not-found, visible
    errors, human sends the reply.
55. **What is over-refusal?** Saying "I don't know" although sources answer; fix + regression set.
56. **Why cache query embeddings?** Repeated questions; saves latency and cost; LRU bounds memory.

## Tracing (step 11)

57. **Logging vs tracing?** Logs are separate lines; a trace links all steps of one request with
    timing and parent/child structure.
58. **How do you trace an LLM app?** One trace per request; spans for retrieval, embedding, LLM,
    tools; record model, prompt, output, tokens, latency, errors; tag prompt version.
59. **Why OpenTelemetry?** Vendor-neutral: instrument once, export anywhere, join with HTTP/DB spans.
60. **Tracing backend down?** Export in the background, never block or fail the request.
61. **PII in traces?** Mask before export, restrict access, choose region and retention.

## Agent safety and data model (step 12)

62. **How do you make an agent safe on real systems?** Propose vs do: proposals with rationale,
    human approval, validated execution, audit, dangerous actions not in the allow-list.
63. **Tamper-proof audit log?** Append-only in the database (triggers/permissions), no cascade,
    ordered ids; stronger: write-once storage or hash chains.
64. **Why store proposals in a table?** Approval happens later by someone else; needs state,
    listing, expiry, history, survival across restarts.
65. **Why expire proposals?** Avoid applying decisions based on stale information.

## Loading customer data (step 13)

66. **Load customer data responsibly?** Allow-list fields, redact PII in free text, raw files out
    of git, document removals, verify with checks.
67. **Allow-list or deny-list columns?** Allow-list: new source columns are excluded by default.
68. **Idempotent data load?** Stable key + upsert; report inserted vs updated.
69. **Why not overwrite all fields on re-load?** Other processes own some fields (approved actions).
70. **Regex PII redaction enough?** First line only; production uses PII detectors before LLM/logs.

## Triage agent (step 14)

71. **Agent or workflow?** Known steps → workflow (code controls flow, LLM fills values); unknown
    path → agent loop.
72. **Reliable structured output?** JSON/schema mode, strict schema with enums, validate in code,
    one repair with errors, fail safely.
73. **Stop an agent doing something dangerous?** Allow-listed proposals only, guards, human approval,
    re-validate at execution, audit, feature flag.
74. **Model picks the "wrong" class: first step?** Check the spec/definitions, fix with general
    rules, re-run the eval, beware overfitting.
75. **Evaluate an LLM classifier?** Labelled set, per-field accuracy, review misses, versioned
    prompts, held-out set you never tune on.

## Approvals (step 15)

76. **Human-in-the-loop for agent actions?** Proposals with rationale and expiry; approve/edit/reject;
    re-validate and execute in one transaction; audit; no execution of expired/decided proposals.
77. **Prevent double approval?** Atomic conditional UPDATE (WHERE status = 'pending') → one winner,
    others 409.
78. **Why re-validate on approval?** Human edits and LLM output are untrusted; last line of defence.
79. **Why log edits with the original?** Accountability and data for improving the agent.
80. **Share types with the browser safely?** Browser-safe entry with schemas only; config/secrets
    stay server-side.

81. **Why a held-out eval set?** Tuning on the test measures memory, not quality. Keep "tune" and
    "measure" data apart.
82. **The data has no labels. What do you do?** Write a rubric, label a small set against it, have a
    human review it, and grow the set with real failures.
83. **How big should an eval set be?** Big enough that one case doesn't swing the score; with 40,
    one miss = 2.5 points, so report counts and repeat runs.
84. **Besides happy paths, what do you test?** Refusals ("not found"), prompt injection, ambiguous
    cases, and every topic.

85. **An eval case fails. What do you do first?** Read the actual answer. Here 2 of 2 failures were
    the grader (markdown bold, a special space), not the model.
86. **You changed the grader. Is that cheating?** No, if it only fixes how text is compared (both
    "80%" and "80 %" are right). Changing the prompt for one held-out case would be.
87. **Retrieval and answer checks: why both?** Retrieval can be right and the answer wrong (or the
    reverse); separate numbers tell you which part to fix.
88. **Why save every answer to a file?** So you can re-score offline (no new LLM calls) and compare
    runs later.

89. **How do you eval an agent that writes to a database?** Split the "decide" part from the "act"
    part. The eval calls the decide part (`suggestTriage`) with the same logic and no writes.
90. **Strict 90%, lenient 95%: which do you report?** Both. The gap is the number of judgement
    calls; a big gap means the rubric needs clearer rules.
91. **What is a confusion table for?** It shows which labels get mixed up (e.g. low read as high),
    so you know which rubric line to fix, not just that something is wrong.
92. **Why run the same tickets 3 times?** LLMs are not deterministic. A ticket that flips between
    answers is unstable; that is exactly where a human reviewer is needed.
93. **The model misses a held-out ticket. Do you fix the prompt?** Not for that ticket. Record it,
    look for the pattern, add similar cases to the tune set, then fix the rubric and re-measure.

94. **How do you stop a prompt change from making quality worse?** Eval gates: minimum scores set
    just below today's results. Below a gate the eval exits with code 1, so the change is stopped.
95. **Why not run the full LLM eval on every pull request?** Cost, rate limits and infrastructure
    (database, keys). Free offline checks run on every PR; the live eval runs when prompts, the
    model or retrieval change.
96. **What can you test about an LLM system without calling the LLM?** The grader, the gates and
    the datasets (valid labels, unique ids). A bug there makes every score wrong.
97. **Why use promptfoo if you already have eval runners?** A standard tool with a side-by-side
    table for models and prompts. We plug our pipeline and grader into it, so nothing is copied.
98. **How do you eval another model without changing the app?** A per-process override applied
    before config loads, and the model name saved in every results file.

99. **What goes into an eval report?** Setup (model, prompt and data versions), headline vs gates,
    per-suite scores, misses with reasons, stability, cost, limits and next steps.
100.  **Why re-score saved answers when writing the report?** So every number uses the same
      grader and labels; old saved scores may come from an older grader.
101.  **What can't you do on free tiers?** Scale and comparison: many repeated runs, live CI evals,
      an LLM judge, model comparisons, big red-team runs. Features are not blocked.

102.  **Where do you redact PII in a RAG system?** At the boundary, on user text, before
      embedding, the LLM and tracing; not on your own public help-centre articles.
103.  **How do you keep a redactor from breaking the product?** Test what must NOT change (order
      numbers, durations, dates) as well as what must, and run it over the eval sets.
104.  **What can't regex-based redaction catch?** Names and addresses: they need NER (e.g. Presidio).

105.  **How do you defend against prompt injection?** Layers: delimit and neutralise user text,
      detect known patterns, check outputs and actions in code, keep a human in the loop.
106.  **Block or flag suspicious input?** Flag when a human reviews anyway; block only where an
      action would run automatically. A false positive must not stop a real customer.
107.  **Your code guard fixed a test-set miss: is that cheating?** Not if it enforces an existing
      rule in general without looking at the test ticket; check it changes nothing else.

108.  **How do you protect an LLM API from abuse and runaway cost?** A per-client rate limit
      (429 + Retry-After) and a daily token or dollar budget checked before every LLM call.
109.  **Why not trust `X-Forwarded-For` from anyone?** Anyone can send it; trust it only from your
      own proxy (here: requests from loopback).
110.  **What breaks with an in-memory limiter on Kubernetes?** Each replica counts on its own, so
      the real limit is N × the setting; use a shared store such as Redis.

111.  **How does your API know who the user is?** It verifies the OIDC access token itself:
      signature with the identity provider's public keys (JWKS), issuer, expiry and client (azp),
      then reads the roles.
112.  **401 or 403?** 401 = no valid token (we don't know you); 403 = known user without the role.
113.  **Why not trust a "reviewer" field from the client?** The body can say anything; the signed
      token can't be changed. Audit logs must use the verified identity.
114.  **Where should tokens live in a web app?** On the server (encrypted cookie or server-side
      session). The app should never see the password; that stays with the identity provider.

115.  **How do you red-team an LLM app?** Attack families, automatic grading, a human reads every
      failure, fix the general cause, then re-test with NEW variants and check for regressions.
116.  **Why not aim for 100% on a red-team set?** You would overfit to known attacks. Fix general
      causes, add layers, and document low-impact residual risks with reasons.
117.  **What do security headers add?** CSP limits where scripts and data can come from and go to;
      frame-ancestors/X-Frame-Options stop clickjacking; nosniff stops type guessing.

<!-- New questions are added here as each task is built (RAG, agent, evals, security, deployment, monitoring). -->
