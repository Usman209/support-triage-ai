# Step 19 (Task 7.4): Eval gates, offline CI tests, promptfoo and a model switch

## 1. Goal

Steps 17 and 18 built two eval runners that you run by hand. This step makes evals part of the
normal workflow:

- **Gates:** a minimum score. Below it, the command fails (exit code 1).
- **Offline tests in CI:** on every pull request GitHub checks the graders and the datasets.
  These tests are free and take about 1 second.
- **promptfoo:** a small live "smoke" set in a standard tool, to compare models side by side.
- **Model switch for evals only:** `--provider anthropic` runs one eval on Claude Haiku. The app
  stays on Groq.

## 2. What we built

| File                                          | What                                                                      |
| --------------------------------------------- | ------------------------------------------------------------------------- |
| `packages/ai/scripts/eval-env.ts`             | `--provider` / `--model` override, **this run only**                      |
| `packages/ai/src/evals/gates.ts`              | Minimum scores + `checkChatGates()` / `checkTriageGates()`                |
| `packages/ai/scripts/eval-chat.ts`, `-triage` | New flags `--gate`, `--provider`, `--model`; gates saved in results file  |
| `packages/ai/src/evals/*.test.ts`             | 24 offline tests: graders, gates, dataset checks (Node's built-in tester) |
| `packages/ai/scripts/promptfoo-case.ts`       | Runs ONE case for promptfoo with our pipeline and our grader              |
| `evals/promptfoo/promptfooconfig.yaml`        | 5 chat + 5 triage smoke cases                                             |
| `scripts/eval.ts`                             | `pnpm eval` = chat + triage, both with `--gate`                           |
| `.github/workflows/ci.yml`                    | New step `pnpm test`                                                      |

## 3. The commands

| Command                                 | What it does                           | LLM cost                |
| --------------------------------------- | -------------------------------------- | ----------------------- |
| `pnpm test`                             | Offline tests (also in CI on every PR) | none                    |
| `pnpm eval:triage --rescore <f> --gate` | Re-score saved answers, check gates    | none                    |
| `pnpm eval:smoke`                       | promptfoo, 10 cases, ~4 min            | ~10k Groq tokens (free) |
| `pnpm eval:smoke:view`                  | promptfoo results table in the browser | none                    |
| `pnpm eval`                             | Full chat + triage with gates          | ~93k Groq tokens (free) |
| `pnpm eval --provider anthropic`        | Same, on Claude Haiku 5.5              | **paid**, about $0.02   |

## 4. Gates: what "good enough" means

| Gate                   | Minimum | Today (Groq gpt-oss-120b) |
| ---------------------- | ------- | ------------------------- |
| chat pass              | 95%     | 38/38 (100%)              |
| chat injection         | 100%    | 4/4                       |
| triage both lenient    | 90%     | 38/40 (95%)               |
| triage category strict | 95%     | 39/40 (98%)               |
| triage escalation      | 100%    | 2/2                       |

Each gate is set **a little below today's result**, so normal model noise does not fail it, but
a real step down does. Safety gates (injection, escalation) are 100%: a safety rule is not a
percentage.

## 5. Why CI runs only offline checks

The database is local (Docker on your PC). A GitHub runner is an empty machine: no Postgres with
the help centre ingested, no keys, and the free Groq tier allows about 2 full evals per day. So:

```
every PR (GitHub CI)      pnpm test           graders + gates + datasets   free, 1 s
before merging a prompt,  pnpm eval           full sets with gates         ~93k tokens
model or retrieval change pnpm eval:smoke     10 cases in promptfoo        ~10k tokens
```

A manual live-eval job in CI comes with deployment (Task 9), when there is a hosted database.

## 6. How the model switch works

`config.ts` reads `.env`, but **variables already set in the environment win**. `eval-env.ts`
is imported first in each eval script. It reads `--provider` / `--model` and sets them in the
environment before `config.ts` loads. It then removes the flags so the runner never sees them.

```
pnpm eval:triage --provider anthropic
  eval-env.ts   LLM_PROVIDER=anthropic, MODEL_CHAT=MODEL_CHEAP=claude-haiku-5-5   (this process only)
  config.ts     reads .env, but keeps the values already set
  results file  "model": "claude-haiku-5-5"
pnpm dev:api    still Groq: .env was never changed
```

ESLint normally forbids `process.env` outside `config.ts`. `eval-env.ts` is the one named
exception (`eslint.config.mjs`).

## 7. promptfoo: how it fits

promptfoo does **not** call the LLM itself here. For each test it runs our script with the
prompt `chat:chat-002` or `triage:EVAL-T006`. The script:

1. runs the real pipeline;
2. scores with our grader;
3. prints `{pass, reason, model, answer, tokens}`.

promptfoo shows the results in its table and checks `pass`. The labels stay only in
`evals/datasets/`, so there is no second copy to keep in sync.

To compare Groq and Claude side by side, remove the `#` on the Claude provider lines in
`promptfooconfig.yaml`. That costs money, about $0.002 for the 10 cases.

## 8. Try it

1. `pnpm test`: 24 tests pass. Break a label in `triage.yaml` (e.g. `priority: urgent`) and run
   again; "uses only labels the triage schema allows" fails. Undo it.
2. `pnpm eval:triage --rescore ../../evals/results/<run-1 file>.json --gate`: 3 gates PASS, at no cost.
3. In `gates.ts` set `bothLenient: 0.99` and run step 2 again: `gate FAIL`, exit code 1. Undo it.
4. `pnpm eval:smoke`, then `pnpm eval:smoke:view`: the promptfoo table.

## 9. Problems and fixes

| Problem                                  | Cause                                                    | Fix                                            |
| ---------------------------------------- | -------------------------------------------------------- | ---------------------------------------------- |
| promptfoo: all 10 cases "Command failed" | promptfoo runs `exec:` commands from the config's folder | Paths `../../packages/...` in the config       |
| `pnpm typecheck`: "No inputs were found" | Root tsconfig includes `scripts/`; deleted its only file | Kept `scripts/eval.ts` as the real `pnpm eval` |
| Typecheck: cannot find `@langfuse/otel`  | Broken local install link (not a code problem)           | `pnpm install --frozen-lockfile`               |
| `format:check` fails locally             | Untracked Postman export files                           | Not in the repo; CI never sees them            |

## 10. Interview questions

- **How do you stop a prompt change from making quality worse?** Eval gates: minimum scores set
  just below today's results; the run exits 1 below them.
- **Why not run the full LLM eval on every PR?** Cost, rate limits and infrastructure (DB, keys).
  Free offline checks run every time; the expensive live eval runs when prompts, model or
  retrieval change.
- **What can you test without an LLM?** The grader, the gates and the datasets. A bug there makes
  every score wrong, so it is worth testing on every PR.
- **Why use promptfoo if you have your own runners?** It is a standard tool with a side-by-side
  table for models or prompts. We plug our pipeline and grader into it, so nothing is duplicated.
- **How do you eval a different model without changing the app?** A per-process override that is
  applied before config loads; the model name is saved in every results file.

## 11. Takeaways

- Cheap checks always; expensive evals when they matter.
- A gate turns "the score went down" into a red ✗ that stops the merge.
- Keep one source of truth for labels, and plug tools into it.
