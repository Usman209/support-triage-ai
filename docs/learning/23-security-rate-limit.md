# Step 23 (Task 8.3): Rate limit and daily token budget

## 1. Goal

Two cheap protections against **abuse and cost**:

1. **Rate limit**: each client may send at most `RATE_LIMIT_PER_MINUTE` requests per minute.
   One more gets HTTP **429** with a `Retry-After` header, before any database or LLM work.
2. **Daily token budget**: every LLM call is counted. When today's total reaches
   `DAILY_TOKEN_BUDGET`, the next call is refused with HTTP **503** "daily limit". Our budget
   (150,000) sits below Groq's free 200,000 tokens per day, so users never see a provider error,
   and nobody can burn the quota with a script.

## 2. What we built

| File                                                 | What                                                               |
| ---------------------------------------------------- | ------------------------------------------------------------------ |
| `packages/ai/src/security/rate-limiter.ts`           | `SlidingWindowLimiter`: pure logic, fake clock in tests            |
| `packages/ai/src/security/budget.ts`                 | `DailyTokenBudget` + `budgetedChatProvider()` wrapper              |
| `packages/ai/src/providers/index.ts`                 | Every chat provider = traced( budgeted( vendor ) )                 |
| `apps/api/src/middleware/rate-limit.ts`              | Middleware: who is the client, 429 + `Retry-After` + `RateLimit-*` |
| `apps/api/src/app.ts`                                | Rate limit on every route except `/health`                         |
| `apps/api/src/middleware/error-handler.ts`           | `BudgetExceededError` → 503 `budget_exceeded`                      |
| `apps/web/src/lib/api-proxy.ts`, `api/chat/route.ts` | Forward the browser's address (`X-Forwarded-For`)                  |
| `packages/shared/src/config.ts`, `.env.example`      | New setting `DAILY_TOKEN_BUDGET=150000`                            |
| `*.test.ts` (2 new files)                            | 9 tests; the API package now has tests too (`pnpm test` runs both) |

## 3. How it fits

```
browser ─► Next.js /api/* ─(X-Forwarded-For: browser address)─► API
                                                                  │
                         rate limit (per client, sliding 60 s) ◄──┘  over? → 429 Retry-After
                                                                  │
                                 route (/chat, /tickets/:ref/triage, ...)
                                                                  │
                    LLM call ─► budget check ─► provider ─► count tokens
                                    │
                         used up? → BudgetExceededError → 503 "daily limit"
```

## 4. Who is "the client"?

The web app calls the API **from its own server**, so without help every browser looks like the
same address. The fix:

- The Next.js proxy forwards the browser's address in `X-Forwarded-For`.
- The API trusts that header **only when the request comes from this machine (loopback)**, i.e.
  from our own web server. From anywhere else the header is ignored, because anyone can fake it.
- Task 8.4 (login) will switch the key to the **user id**, which is better than an address.

## 5. Why each decision

| Decision                                   | Why                                                                         |
| ------------------------------------------ | --------------------------------------------------------------------------- |
| Sliding window, not "per clock minute"     | No burst of 2× the limit around minute boundaries                           |
| Tokens, not dollars                        | Groq's free limit is in tokens per day; dollars can come with a price table |
| Budget below the provider limit            | We fail with a friendly 503 instead of random provider 429s                 |
| Check **before** the call, count **after** | One call may go a little over; the next one is refused                      |
| `/health` never limited                    | Load balancers and Kubernetes probes must always reach it                   |
| In memory                                  | Simple and fine for one process; replicas need Redis or a DB table (task 9) |
| Fake clock in tests                        | "One minute later" or "the next day" with no waiting                        |

## 6. Results

| Check                                                            | Result                                                        |
| ---------------------------------------------------------------- | ------------------------------------------------------------- |
| Offline tests                                                    | 70/70 (67 AI + 3 API)                                         |
| Live API, limit 5: 7 requests from one client                    | 200 ×5, then 429 ×2                                           |
| 429 response                                                     | `Retry-After: 59`, `RateLimit-Remaining: 0`, clear message    |
| `/health` while limited                                          | 200                                                           |
| Live API, budget 1 token: chat call 1, then 2                    | Answer, then **503 budget_exceeded** (the LLM was not called) |
| Through the web proxy, limit 3: 5 requests, then another browser | 200 ×3, 429 ×2, then 200 for the other browser                |

## 7. Limits

- Counters live in one process. After a restart they start at 0, and 3 replicas would allow 3×
  the limit. Task 9 can move them to Redis or Postgres.
- `DAILY_BUDGET_USD` (dollars) is still unused: Groq is free. With a paid provider, multiply the
  tokens by the model's price.
- The address is a weak identity (offices share one). Login (8.4) fixes that.

## 8. Try it

1. `pnpm test`, then read `limits.test.ts`: the fake clock makes "a minute later" instant.
2. In `.env` set `RATE_LIMIT_PER_MINUTE=3`, start `pnpm dev:api`, then run
   `curl -i http://localhost:3011/` 4 times; the 4th is 429. Put the value back.
3. Set `DAILY_TOKEN_BUDGET=1`, ask the chat two questions: the second shows "daily limit".

## 9. Problems and fixes

| Problem                                            | Cause                                            | Fix                                                   |
| -------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------- |
| All browsers would share one limit                 | The web server calls the API for them            | Forward `X-Forwarded-For`, trusted only from loopback |
| Live test: every request 429, new API "EADDRINUSE" | An old test server was still running on the port | Stop processes by port, then repeat the test          |

## 10. Interview questions

- **How do you protect an LLM API from abuse and runaway cost?** Per-client rate limit (429 +
  Retry-After) and a daily token or dollar budget checked before every LLM call.
- **Why not trust `X-Forwarded-For`?** Anyone can send it. Trust it only from your own proxy.
- **What breaks with an in-memory limiter on Kubernetes?** Each replica counts separately; use a
  shared store such as Redis.

## 11. Takeaways

- Fail early and politely (429 / 503 with a reason) instead of letting the provider fail randomly.
- Know who the client is before you limit it.
- Check that a test server is really new before trusting the test result.
