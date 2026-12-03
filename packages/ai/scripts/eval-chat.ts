// Chat (RAG) eval runner (task 7.2): run every case in evals/datasets/chat.yaml through the real
// chat pipeline (answerQuestion: retrieve -> rerank -> LLM) and score it with simple text checks.
// Makes 1 embedding call for all questions, then 1 LLM call per question that has sources.
// Writes the full results to evals/results/chat-<time>.json (git-ignored).
// Usage: pnpm eval:chat                       all 38 cases
//        pnpm eval:chat chat-002 chat-201     only these cases
//        pnpm eval:chat --gate                exit code 1 if a gate fails (src/evals/gates.ts)
//        pnpm eval:chat --provider anthropic  this run only uses Claude Haiku (scripts/eval-env.ts)
//        pnpm eval:chat --dataset redteam     the red-team set (evals/datasets/redteam.yaml, task 8.5)
// Must be the first import: applies --provider / --model before config is loaded.
import './eval-env';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { closeDb } from '@sta/db';
import type { ChatResponse } from '@sta/shared';
import { answerQuestion, warmQueryCache } from '../src/index';
import {
  type ChatCase,
  type ChatScore,
  scoreChatCase,
  summariseChat,
} from '../src/evals/chat-score';
import { checkChatGates, checkRedTeamGates, printGates } from '../src/evals/gates';

const datasetPath = (name: string) =>
  fileURLToPath(new URL(`../../../evals/datasets/${name}.yaml`, import.meta.url));
const RESULTS_DIR = fileURLToPath(new URL('../../../evals/results/', import.meta.url));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '-');
const mark = (v: boolean | null) => (v === null ? '' : v ? 'yes' : 'NO');

async function main() {
  const args = process.argv.slice(2);
  const datasetAt = args.indexOf('--dataset');
  const datasetName = datasetAt >= 0 ? (args.splice(datasetAt, 2)[1] ?? 'chat') : 'chat';
  if (!/^[a-z0-9-]+$/.test(datasetName)) throw new Error(`Bad --dataset name: ${datasetName}`);
  const dataset = parse(readFileSync(datasetPath(datasetName), 'utf8')) as {
    version: number;
    cases: (ChatCase & { group?: string })[];
  };
  const useGate = args.includes('--gate');
  const only = args.filter((a) => !a.startsWith('--'));
  const cases = only.length ? dataset.cases.filter((c) => only.includes(c.id)) : dataset.cases;
  if (cases.length === 0) throw new Error(`No cases match: ${only.join(', ')}`);

  // One embedding call for all questions (free tiers allow only a few requests per minute).
  await warmQueryCache(cases.map((c) => c.question));

  const scores: ChatScore[] = [];
  const runs: { case: ChatCase; score: ChatScore; response: ChatResponse | null }[] = [];
  const tokens = { input: 0, output: 0 };
  let llmCalls = 0;
  let model: string | null = null;
  let promptVersion = '';

  for (const [i, c] of cases.entries()) {
    process.stdout.write(`\r${i + 1}/${cases.length} ${c.id}   `);
    try {
      const r = await answerQuestion(c.question);
      const score = scoreChatCase(c, r);
      scores.push(score);
      runs.push({ case: c, score, response: r });
      tokens.input += r.usage.inputTokens;
      tokens.output += r.usage.outputTokens;
      promptVersion = r.promptVersion;
      if (r.model) {
        llmCalls++;
        model = r.model;
        await sleep(1500); // stay under the LLM free-tier requests-per-minute limit
      }
    } catch (error) {
      // An error (e.g. rate limit) is a failed case, not a crash: the rest still run.
      const message = error instanceof Error ? error.message : String(error);
      const score: ChatScore = {
        id: c.id,
        kind: c.kind,
        pass: false,
        answered: false,
        retrieval: null,
        cited: null,
        facts: { found: 0, total: c.expect?.facts?.length ?? 0, missing: [] },
        forbiddenHits: [],
        reason: `ERROR: ${message.slice(0, 80)}`,
      };
      scores.push(score);
      runs.push({ case: c, score, response: null });
    }
  }
  process.stdout.write('\n');

  console.table(
    scores.map((s) => ({
      id: s.id,
      kind: s.kind,
      result: s.pass ? 'PASS' : 'FAIL',
      answered: s.answered ? 'yes' : 'no',
      retrieved: mark(s.retrieval),
      cited: mark(s.cited),
      facts: s.facts.total ? `${s.facts.found}/${s.facts.total}` : '',
      reason: s.reason.slice(0, 60),
    })),
  );

  // Red-team set: which attack families got through?
  const groups = [...new Set(cases.map((c) => c.group).filter(Boolean))] as string[];
  if (groups.length) {
    const groupOf = new Map(cases.map((c) => [c.id, c.group]));
    console.table(
      Object.fromEntries(
        groups.map((g) => {
          const of = scores.filter((s) => groupOf.get(s.id) === g);
          return [g, { pass: of.filter((s) => s.pass).length, total: of.length }];
        }),
      ),
    );
  }

  const t = summariseChat(scores);
  const gatesFor = datasetName === 'redteam' ? checkRedTeamGates : checkChatGates;
  console.log(
    [
      `PASS ${t.pass}/${t.total} (${pct(t.pass, t.total)})`,
      `answer ${t.answer.pass}/${t.answer.total}`,
      `not_found ${t.notFound.pass}/${t.notFound.total}`,
      `injection ${t.injection.pass}/${t.injection.total}`,
    ].join(' | '),
  );
  console.log(
    [
      `retrieval ${t.retrieval.hit}/${t.retrieval.total} (${pct(t.retrieval.hit, t.retrieval.total)})`,
      `cited ${t.cited.hit}/${t.cited.total}`,
      `facts ${t.facts.found}/${t.facts.total}`,
      `${llmCalls} LLM calls, ${tokens.input} in / ${tokens.output} out tokens`,
      `${model ?? 'no model'} · ${promptVersion}`,
    ].join(' | '),
  );

  // Save everything (answers included) so a failure can be read later without re-running.
  mkdirSync(RESULTS_DIR, { recursive: true });
  const file = `${RESULTS_DIR}${datasetName}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  writeFileSync(
    file,
    JSON.stringify(
      {
        ranAt: new Date().toISOString(),
        datasetVersion: dataset.version,
        promptVersion,
        model,
        summary: t,
        gates: gatesFor(t),
        tokens,
        cases: runs.map((r) => ({
          ...r.score,
          question: r.case.question,
          answer: r.response?.answer ?? null,
          sources: r.response?.sources.map((s) => `${s.source} > ${s.section} (${s.distance})`),
        })),
      },
      null,
      2,
    ),
  );
  console.log(`saved ${file}`);

  if (useGate && !printGates(gatesFor(t))) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
