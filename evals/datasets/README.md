# Eval datasets (task 7.1)

Labelled test sets used by the eval runners (task 7.2 chat, 7.3 triage) and by promptfoo (7.4).

| File          | Cases | What it tests                                                                  |
| ------------- | ----- | ------------------------------------------------------------------------------ |
| `chat.yaml`   | 38    | 28 answerable questions, 6 that must get "not found", 4 prompt-injection tries |
| `triage.yaml` | 40    | New tickets with the expected category and priority (28 easy, 12 hard)         |

## Rules

1. **Held out.** Never change a prompt, the chunk size or the threshold _because of_ one case here.
   Tune on the 12 `SAMPLE-*` tickets and the `kb:check` questions; measure here. Otherwise the
   score only shows how well we memorised the test.
2. **Labels follow the written rubric** in `packages/ai/src/prompts/triage.prompt.ts`, not gut
   feeling. Where a careful human could choose another label, it is listed in `also_ok` and the
   case is marked `difficulty: hard`.
3. **No personal data.** All tickets and questions are invented. Products come from the dataset's
   product list.
4. **Facts are copied from the articles**, so a chat answer can be checked by simple text matching.

## Who wrote the labels, and what is still to do

The cases were drafted by the AI assistant during development, from the sample articles and the
rubric. That is a known risk: the same kind of model that is being tested wrote the expected
answers. So a human must review them:

- [ ] Read every `triage.yaml` ticket: do you agree with `category` and `priority`? Fix or add to
      `also_ok`. Then set `reviewed: true` at the top.
- [ ] Skim `chat.yaml`: is each expected fact really in the article?

## Why not use the CSV's own labels?

The CSV labels are random (for example "Data loss" is Critical in 26% of rows, which is the same as
chance with 4 priorities). See `docs/discovery-brief.md`, "Data findings". Measuring against random
labels would give a meaningless score.

## Known gaps

- Only 3 `critical` tickets: add more as real examples appear.
- English only, short tickets. Real tickets are longer and messier.
- 40 tickets: one wrong answer changes accuracy by 2.5 points. Report the count, not just the %.
