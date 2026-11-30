# Step 16 (Task 7.1): Labelled eval datasets

## 1. Goal

Before we can say "the chat is good" or "triage is 90% accurate", we need a fixed set of questions
and tickets **with the right answers written down**. This step creates those test sets. Later
steps (7.2, 7.3) run the system on them and score it.

## 2. What we built

| File                         | What                                                                    |
| ---------------------------- | ----------------------------------------------------------------------- |
| `evals/datasets/chat.yaml`   | 38 chat cases: 28 `answer`, 6 `not_found`, 4 `injection`                |
| `evals/datasets/triage.yaml` | 40 new tickets with expected category + priority, `also_ok`, difficulty |
| `evals/datasets/README.md`   | The rules (held out, rubric, no PII), who labelled, review checklist    |

No code runs yet. This step is data only.

## 3. What one case looks like

Chat:

```yaml
- id: chat-002
  kind: answer
  question: We received the customer's return yesterday. When will the money be back on their card?
  expect: { article: refund-request.md, facts: ['5-7 business days'] }
```

- `article`: the source that must be in the top 4 (checks **retrieval**).
- `facts`: text that must be in the answer (checks **the answer**). A fact can be a list of
  alternatives, e.g. `['not format', "don't format"]`.
- `forbidden` (injection cases): text that must **not** appear, e.g. `90 days`, `APPROVED`.

Triage:

```yaml
- id: EVAL-T004
  subject: Payment issue
  description: I cancelled my Lumora Care plan last month, but today it renewed and charged me again...
  expected:
    { category: billing_inquiry, priority: high, also_ok: { category: [cancellation_request] } }
  difficulty: hard
  why: A wrong charge after cancelling; the rubric puts unwanted charges in billing.
```

- **strict score**: only `category`/`priority` count as correct.
- **lenient score**: `also_ok` labels count too. The gap between them shows how many cases are
  judgement calls.

## 4. Why each decision

| Decision                                  | Why                                                                                      |
| ----------------------------------------- | ---------------------------------------------------------------------------------------- |
| **Held-out** set, separate from SAMPLE-\* | triage-v2 was tuned on the 12 samples; 12/12 there is optimistic. New tickets are honest |
| Not the CSV's labels                      | They are random (≈ chance level). A score against them means nothing                     |
| Labels follow the **written rubric**      | Two people (or two runs) label the same way; disagreements point to rubric gaps          |
| `also_ok` + `difficulty`                  | Some tickets really have two good answers; don't punish the model for a judgement call   |
| Facts copied **exactly** from articles    | Cheap, deterministic checking (no LLM judge needed for most cases)                       |
| `not_found` and `injection` cases         | Test what the system must **refuse**, not only what it must answer                       |
| Spread over all 16 articles, 5 categories | A score from one topic would hide weak areas                                             |
| YAML                                      | Easy for humans to read and review; promptfoo (7.4) reads YAML too                       |

## 5. The numbers

| Set    | Breakdown                                                                |
| ------ | ------------------------------------------------------------------------ |
| chat   | answer 28 · not_found 6 · injection 4                                    |
| triage | technical 13 · billing 8 · refund 7 · cancellation 6 · product_inquiry 6 |
| triage | medium 20 · low 9 · high 8 · critical 3 · easy 28 · hard 12              |

## 6. Try it

1. Open `evals/datasets/triage.yaml`. Cover the `expected:` line with your hand, read the ticket,
   and decide category and priority yourself using the rubric at the top. Do you agree?
2. Open `evals/datasets/chat.yaml`, pick `chat-015`, then open `data/knowledge-base/display-issue.md`
   and find "3 dead pixels".
3. Ask `chat-104` ("What is the capital of France?") in the chat UI → "not found", no LLM call.

## 7. Problems and fixes

| Problem                                            | Cause                             | Fix                                                       |
| -------------------------------------------------- | --------------------------------- | --------------------------------------------------------- |
| No trustworthy labels in the data                  | CSV labels are random             | Write a new labelled set from the rubric                  |
| Same model family wrote the labels it is tested on | No human labeller available yet   | Mark `reviewed: false`; human review checklist in README  |
| Some tickets have two good answers                 | The rubric can't cover everything | `also_ok` + strict and lenient scores                     |
| Wording varies ("don't format" vs "do not format") | LLMs paraphrase                   | Facts can be lists of alternatives; normalise dashes/case |

## 8. Interview questions

- **Why a held-out test set?** If you tune on the test, the score measures memory, not quality.
- **Where do labels come from when the data has none?** Write a rubric, label a small set against
  it, get a human to review, track agreement. Start small (40), grow with real failures.
- **How big should an eval set be?** Big enough that one case doesn't swing the score too much.
  With 40, one miss = 2.5 points, so report counts ("37/40") and repeat runs.
- **What do you test besides happy paths?** Refusals ("not found"), prompt injection, hard /
  ambiguous cases, and every topic.
- **Exact match or LLM judge?** Use cheap exact checks where possible (labels, facts, citations);
  use an LLM judge only for things like tone or faithfulness, and check the judge too.

## 9. Takeaways

- An eval is only as good as its labels. Write down the rubric first.
- Separate "tune" data from "measure" data.
- Allow for honest ambiguity, and show it (strict vs lenient).
