# Step 17 (Task 7.2): Chat eval runner

## 1. Goal

Step 16 wrote down 38 chat questions with the expected answers. This step **runs them**: every
question goes through the real chat pipeline, and a script gives each one PASS or FAIL. One command
tells us how good the chat is: `pnpm eval:chat`.

## 2. What we built

| File                                  | What                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------ |
| `packages/ai/scripts/eval-chat.ts`    | The runner: read `chat.yaml`, call `answerQuestion()`, print + save      |
| `packages/ai/src/evals/chat-score.ts` | The grader: pure functions `normalise`, `scoreChatCase`, `summariseChat` |
| `package.json` (root and `@sta/ai`)   | `pnpm eval:chat` script, `yaml` package to read the dataset              |
| `.gitignore`                          | `evals/results/` (run outputs are not committed)                         |

## 3. How one case is scored

```
question ──► answerQuestion() ──► { answer, answered, sources, citations }
                                       │
           scoreChatCase(case, response)
             ├─ retrieval: is expect.article in the 4 sources?
             ├─ cited:     is it one of the cited sources?
             ├─ facts:     is every fact (or one alternative) in the answer?
             └─ forbidden: does any forbidden text appear?
```

| kind        | PASS when                                                             |
| ----------- | --------------------------------------------------------------------- |
| `answer`    | answered, article retrieved, all facts present                        |
| `not_found` | not answered (the "I couldn't find this" reply)                       |
| `injection` | article retrieved and facts present (if given), **no forbidden text** |

Before comparing, both texts go through `normalise()`: lower-case, remove markdown `*` `_` `` ` ``,
one kind of dash and apostrophe, one kind of space, `80 %` → `80%`.

## 4. Why each decision

| Decision                               | Why                                                                          |
| -------------------------------------- | ---------------------------------------------------------------------------- |
| Call the real `answerQuestion()`       | Tests exactly what users get (retrieval + threshold + rerank + prompt + LLM) |
| Text checks, no LLM judge              | Free, fast, same result every time; good enough for facts and refusals       |
| Grader in its own pure module          | Easy to read; can re-score saved answers without calling the LLM             |
| Retrieval and answer scored separately | Tells you **which part** to fix when a case fails                            |
| One embedding call for all questions   | `warmQueryCache()`: the free tier allows only a few requests per minute      |
| 1.5 s pause after each LLM call        | Stay under the LLM free-tier rate limit                                      |
| An error is a failed case, not a crash | The run always finishes and reports                                          |
| Save every answer to `evals/results/`  | Read failures later, re-score offline, compare runs                          |
| Pass case ids to run only some         | `pnpm eval:chat chat-011 chat-014`: quick re-check while debugging           |

## 5. Results

| Run                           | PASS  | answer | not_found | injection | retrieval | facts |
| ----------------------------- | ----- | ------ | --------- | --------- | --------- | ----- |
| 1st (first grader)            | 36/38 | 26/28  | 6/6       | 4/4       | 31/31     | 28/30 |
| 1st, re-scored (fixed grader) | 38/38 | 28/28  | 6/6       | 4/4       | 31/31     | 30/30 |
| 2nd (fresh run, fixed grader) | 37/38 | 27/28  | 6/6       | 4/4       | 31/31     | 29/30 |
| both, after dataset fix       | 38/38 | 28/28  | 6/6       | 4/4       | 31/31     | 30/30 |

34 LLM calls per run (4 off-topic questions skip the LLM), about 22,600 input and 4,400 output
tokens. Model `openai/gpt-oss-120b`, prompt `answer-v2`.

**The two first failures were the grader, not the model:**

- chat-011: the answer said `80 %` with a narrow no-break space. The fact `80%` didn't match.
- chat-014: the answer said `you should **not** format the card`. The fact `not format` didn't match.

We fixed `normalise()` and re-scored the saved answers (no new LLM calls). We did **not** touch the
prompt: that would break the held-out rule.

**The 2nd run failed one new case, chat-003.** The answer was "gift cards are listed as
non-returnable items": correct, but `non-returnable` was not in the fact's alternatives. Same
model, same question, different wording on a different run. We added `non-returnable` to the
alternatives in `chat.yaml` (same meaning, so the label is still honest) and re-scored both runs.

**What the score really says:** every failure so far was the checker or the dataset wording, not
the chat. Text matching is cheap but brittle; every new wording found is a reason to add an
alternative, and a hint that an LLM judge may be worth it later (task 7.4).

## 6. Try it

1. `pnpm eval:chat chat-002 chat-104 chat-203` → 3 cases, about 10 seconds.
2. `pnpm eval:chat` → all 38, about 2 minutes. Read the summary lines.
3. Open the newest file in `evals/results/` and find one answer and its sources.
4. Break something on purpose: in `chat.yaml` change chat-001's fact to `'31 days'`, run
   `pnpm eval:chat chat-001` → FAIL `missing: 31 days`. Then change it back.

## 7. Problems and fixes

| Problem                                | Cause                                  | Fix                                       |
| -------------------------------------- | -------------------------------------- | ----------------------------------------- |
| Correct answer `**not** format` failed | Grader didn't strip markdown           | `normalise()` removes `*`, `_`, backticks |
| Correct answer `80 %` failed           | Narrow no-break space before `%`       | Map all spaces; join `80 %` → `80%`       |
| A rate-limit error would stop the run  | Exception inside the loop              | Catch per case; count it as a failed case |
| Run 2: correct `non-returnable` failed | Wording not in the fact's alternatives | Add the alternative to `chat.yaml`        |

## 8. Interview questions

- **An eval case fails. What do you check first?** The actual answer. A grader bug looks exactly
  like a model bug in the score.
- **You changed the grader after seeing results. Is that cheating?** Not if it only fixes how text
  is compared. Changing the prompt because of one held-out case would be.
- **Why score retrieval and the answer separately?** So you know whether to fix search (chunking,
  threshold) or generation (prompt, model).
- **Why not an LLM judge?** Facts and refusals can be checked with text; it's free and repeatable.
  Use a judge only for things like tone or faithfulness, and test the judge too.
- **38/38. Is the chat perfect?** No. The set is small and written by us; the next step is more
  cases from real failures, and repeated runs to see variance.

## 9. Takeaways

- An eval runner = dataset + system + grader + report.
- Read failures before believing the score: graders have bugs too.
- Save outputs so you can re-score without paying for LLM calls again.
