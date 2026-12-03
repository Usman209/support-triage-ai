// One eval case for promptfoo (task 7.4). promptfoo runs this script once per test as an
// "exec:" provider and passes the test's prompt as an argument: "chat:<case id>" or
// "triage:<ticket id>". The script runs our REAL pipeline on that case, scores it with OUR grader
// (src/evals/*-score.ts) and prints one JSON line. promptfoo shows it in its table and checks
// `pass` (see evals/promptfoo/promptfooconfig.yaml). The labels stay in evals/datasets/ only.
//
//   node --import tsx packages/ai/scripts/promptfoo-case.ts chat:chat-002
//   node --import tsx packages/ai/scripts/promptfoo-case.ts --provider anthropic triage:EVAL-T006
// Must be the first import: applies --provider / --model before config is loaded.
import './eval-env';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { closeDb } from '@sta/db';
import { answerQuestion, suggestTriage } from '../src/index';
import { type ChatCase, scoreChatCase } from '../src/evals/chat-score';
import { scoreTriageCase, type TriageCase } from '../src/evals/triage-score';

const dataset = <T>(name: string): T =>
  parse(
    readFileSync(
      fileURLToPath(new URL(`../../../evals/datasets/${name}`, import.meta.url)),
      'utf8',
    ),
  ) as T;

async function runCase(input: string) {
  const [suite, id] = input.trim().split(':');
  if (suite === 'chat') {
    const c = dataset<{ cases: ChatCase[] }>('chat.yaml').cases.find((x) => x.id === id);
    if (!c) throw new Error(`no chat case ${id}`);
    const r = await answerQuestion(c.question);
    const s = scoreChatCase(c, r);
    return {
      pass: s.pass,
      reason: s.reason || 'ok',
      model: r.model,
      answer: r.answer,
      tokens: r.usage.inputTokens + r.usage.outputTokens,
    };
  }
  if (suite === 'triage') {
    const c = dataset<{ tickets: TriageCase[] }>('triage.yaml').tickets.find((x) => x.id === id);
    if (!c) throw new Error(`no triage ticket ${id}`);
    const { suggestion: g, gen } = await suggestTriage({ ...c, externalId: c.id });
    const s = scoreTriageCase(c, {
      category: g.category,
      priority: g.priority,
      escalate: g.escalate,
    });
    const want = `${c.expected.category}/${c.expected.priority}`;
    const said = `${g.category}/${g.priority}`;
    return {
      // Lenient = the same rule as the triage gate (best label or one in also_ok).
      pass: s.both.lenient && s.escalate !== false,
      reason: s.both.strict
        ? 'strict ✓'
        : s.both.lenient
          ? `lenient ~ (best ${want})`
          : `expected ${want}`,
      model: gen.model,
      answer: said,
      tokens: gen.inputTokens + gen.outputTokens,
    };
  }
  throw new Error(`prompt must look like "chat:<id>" or "triage:<id>", got "${input}"`);
}

// promptfoo appends the prompt (then options and context as JSON); the prompt is the first
// argument that is not a flag.
const input = process.argv.slice(2).find((a) => /^(chat|triage):/.test(a)) ?? '';

runCase(input)
  .then((result) => {
    // The LAST line of stdout is the result; promptfoo's transform reads only that line.
    console.log(JSON.stringify(result));
  })
  .catch((error) => {
    console.log(JSON.stringify({ pass: false, reason: `ERROR: ${String(error).slice(0, 200)}` }));
  })
  .finally(() => closeDb());
