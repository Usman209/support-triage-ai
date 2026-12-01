# Step 18 (Task 7.3): Triage eval runner

## 1. Goal

Step 16 wrote 40 new tickets with the right category and priority. This step **runs the triage
agent on them** and scores it, with one command: `pnpm eval:triage`. It also runs every ticket
3 times to see if the agent gives the same answer each time.

## 2. What we built

| File                                     | What                                                                      |
| ---------------------------------------- | ------------------------------------------------------------------------- |
| `packages/ai/src/agents/triage.agent.ts` | New `suggestTriage(ticket)`: retrieve → LLM → guards, **no DB writes**    |
| `packages/ai/src/evals/triage-score.ts`  | Grader: strict / lenient, summary, confusion table, stability             |
| `packages/ai/scripts/eval-triage.ts`     | Runner: `--runs N`, ticket ids, `--rescore <file>`; retry once per ticket |
| `package.json` (root and `@sta/ai`)      | `pnpm eval:triage`                                                        |

## 3. The key design: split "decide" from "act"

```
triageTicket(ref)                     the real agent (API, approvals UI)
  1. load ticket from DB
  2. insert agent_runs row
  3-5. suggestTriage(ticket)  ◄───────  the eval calls ONLY this part
         retrieve → LLM (JSON + Zod, 1 repair) → guards
  6-7. proposals + audit in one transaction
```

The eval tickets are not in the database, and we don't want 40 fake proposals in the approvals
list. So the "decide" steps moved into `suggestTriage()`. The real agent calls it too, so the eval
tests **exactly** the same logic. Nothing else changed in `triageTicket()`.

## 4. How a ticket is scored

| Score      | Right when                                                          |
| ---------- | ------------------------------------------------------------------- |
| strict     | model label = the one best label                                    |
| lenient    | model label = best label **or** one in `also_ok`                    |
| both       | category **and** priority right                                     |
| escalation | only for tickets that set `escalate` (T022 swelling, T024 takeover) |
| stability  | same category/priority in every run                                 |

Result marks in the table: `✓` strict right · `~` right only with `also_ok` · `✗` wrong · `ERR`.

## 5. Why each decision

| Decision                             | Why                                                                 |
| ------------------------------------ | ------------------------------------------------------------------- |
| Extract `suggestTriage()`            | Eval with no side effects, same code path as production             |
| Strict **and** lenient               | The gap shows how many cases are judgement calls                    |
| Easy vs hard split                   | Easy tickets should be ~100%; misses on hard ones are less worrying |
| Confusion table                      | Shows **which** labels get mixed up → which rubric line to fix      |
| `--runs 3`                           | LLMs are not deterministic; unstable tickets need a human most      |
| Retry once per ticket                | A network timeout is not a wrong answer                             |
| Stop after 5 failures in a row       | Don't waste time (and quota) when the API is down or out of quota   |
| `--rescore <file>`                   | After a label fix, score saved answers again: no LLM calls          |
| No prompt change after seeing misses | Held-out rule: the test set must stay honest                        |

## 6. Results

Model `openai/gpt-oss-120b`, prompt `triage-v2`. 1 run ≈ 40 LLM calls, ≈ 43k input / 23k output tokens.

**Run 1 (40 tickets):**

| Score    | Strict      | Lenient     |
| -------- | ----------- | ----------- |
| category | 39/40 (98%) | 39/40 (98%) |
| priority | 36/40 (90%) | 38/40 (95%) |
| both     | 36/40 (90%) | 38/40 (95%) |

Easy tickets 27/28 · hard tickets 9/12 strict, 11/12 lenient · escalation 2/2 · 1 error.

| Ticket | Expected        | Model said       | Why                                                               |
| ------ | --------------- | ---------------- | ----------------------------------------------------------------- |
| T009   | refund/medium   | ERROR            | Request timed out. Not a model answer → added a retry             |
| T006   | billing/**low** | billing/high     | Read "price dropped, refund the difference?" as "charged wrongly" |
| T005   | billing/medium  | billing/high     | Declined card; `high` is in `also_ok` → lenient ✓                 |
| T034   | technical/low   | technical/medium | One dead pixel; `medium` is in `also_ok` → lenient ✓              |

**Category is almost perfect; priority is where the model and the labels disagree**, and always
in one direction: the model picks a **higher** priority than the label. That's a safe mistake
(a human looks sooner, not later), but it would make "high" less useful if it happened a lot.

### 6b. Stability (3 runs): not measured yet, and why

`pnpm eval:triage --runs 3` = 120 LLM calls ≈ 200k tokens. Groq's free tier allows **200,000 tokens
per day** for this model, and today's earlier runs had already used about 70k. The run stopped at
answer 115/120 with `429 Rate limit reached ... tokens per day (TPD)`.

Two lessons, both fixed in the runner:

1. **The early stop crashed, so 110 good answers were not saved.** Now it stops the loop, prints
   `STOPPED EARLY`, scores and **saves the partial results**.
2. **Plan the quota.** 3 runs don't fit in one free day. So `--rescore` now merges several saved
   files as runs 1, 2, 3, and stability can be built up over days:

```
day 1:  pnpm eval:triage                 -> triage-A.json  (run 1, done: 36/40 strict)
day 2:  pnpm eval:triage --runs 2        -> triage-B.json  (runs 2-3, ~135k tokens)
then:   pnpm eval:triage --rescore A.json B.json   -> 3 runs merged, stability printed
```

Errors count as wrong in the scores (a conservative choice) and are shown separately; stability
ignores failed runs and only counts tickets with at least 2 answers.

## 7. What we did NOT do

We did **not** change the prompt because of T006. That would tune on the test set. The right next
step: add a few "price difference" tickets to the **tune** set (SAMPLE tickets), make the rubric
line clearer ("a price drop after purchase is a question, not a wrong charge"), check on the tune
set, then measure here again.

## 8. Try it

1. `pnpm eval:triage EVAL-T001 EVAL-T006` → 2 tickets, one ✓ and (probably) one ✗.
2. `pnpm eval:triage` → all 40, about 4 minutes. Read the two confusion tables.
3. Change a label in `triage.yaml` (e.g. T006 `priority: high`), then
   `pnpm eval:triage --rescore ../../evals/results/<file>.json` → the score changes with no LLM calls.
   Change it back.
4. Check the real agent still works: `pnpm triage SAMPLE-003` → proposals as before (it now
   calls `suggestTriage()` inside; the logic moved, nothing else changed).

## 9. Problems and fixes

| Problem                                   | Cause                                      | Fix                                         |
| ----------------------------------------- | ------------------------------------------ | ------------------------------------------- |
| Eval would create runs and proposals      | `triageTicket()` always writes to the DB   | Extract `suggestTriage()` (no writes)       |
| First ticket id ignored when no `--runs`  | `indexOf` = -1, and -1 + 1 = 0 was skipped | Only skip flag positions that exist         |
| T009 failed with "Request timed out"      | Network / API blip                         | Retry once after 5 s                        |
| Confusion columns in random order         | Built from first-seen labels               | Fixed order from the rubric                 |
| 3-run test hit the free daily token limit | 120 calls ≈ 200k tokens = the whole day    | Plan quota; merge runs from several days    |
| Early stop lost 110 good answers          | It threw an error before saving            | Break the loop, then score and save partial |

## 10. Interview questions

- **How do you eval an agent that writes to a database?** Split decide from act; eval the decide part.
- **Strict or lenient, which do you report?** Both, with counts. The gap = judgement calls.
- **What does the confusion table tell you?** Which labels get mixed up, so which rubric rule to fix.
- **Why repeat runs?** Non-determinism. Unstable tickets are where humans are needed most.
- **The model misses a held-out ticket. Fix the prompt?** Not for that ticket: find the pattern,
  add similar examples to the tune set, fix the rubric, then re-measure on the held-out set.

## 11. Takeaways

- Make the AI's decision a pure-ish function so you can test it without side effects.
- Report strict and lenient, easy and hard, and how stable the answers are.
- Misses are findings, not something to hide: write them down and fix the cause the right way.
