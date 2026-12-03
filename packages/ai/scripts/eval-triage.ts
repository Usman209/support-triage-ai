// Triage eval runner (task 7.3): run every ticket in evals/datasets/triage.yaml through the real
// triage logic (suggestTriage: retrieve -> LLM -> JSON + Zod -> guards) WITHOUT database writes,
// and score category and priority (strict and lenient). With --runs N each ticket runs N times,
// to measure how stable the answers are.
// Makes 1 embedding call for all tickets, then 1 LLM call per ticket per run (2 if repaired).
// Writes the full results to evals/results/triage-<time>.json (git-ignored).
// Usage: pnpm eval:triage                          all 40 tickets, 1 run
//        pnpm eval:triage --runs 3                 all 40 tickets, 3 runs each
//        pnpm eval:triage EVAL-T004 EVAL-T022      only these tickets
//        pnpm eval:triage --rescore <a.json> [b.json]  score saved answers again (no LLM calls),
//                                                  e.g. after fixing a label in triage.yaml;
//                                                  several files are merged as runs 1, 2, ...
//        pnpm eval:triage --gate                   exit code 1 if a gate fails (src/evals/gates.ts)
//        pnpm eval:triage --provider anthropic     this run only uses Claude Haiku (scripts/eval-env.ts)
// Must be the first import: applies --provider / --model before config is loaded.
import './eval-env';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { closeDb } from '@sta/db';
import { suggestTriage, triageQuery, warmQueryCache } from '../src/index';
import { checkTriageGates, printGates } from '../src/evals/gates';
import { TRIAGE_PROMPT_VERSION } from '../src/prompts/triage.prompt';
import {
  confusion,
  scoreTriageCase,
  stability,
  summariseTriage,
  type TriageCase,
  type TriageOutput,
  type TriageScore,
} from '../src/evals/triage-score';

const DATASET = fileURLToPath(new URL('../../../evals/datasets/triage.yaml', import.meta.url));
const RESULTS_DIR = fileURLToPath(new URL('../../../evals/results/', import.meta.url));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pct = (r: { hit: number; total: number }) =>
  `${r.hit}/${r.total} (${r.total ? Math.round((100 * r.hit) / r.total) : 0}%)`;

interface SavedAnswer {
  id: string;
  run: number;
  got: (TriageOutput & Record<string, unknown>) | null;
  error: string | null;
}

function parseArgs(argv: string[]) {
  const runsAt = argv.indexOf('--runs');
  const runs = runsAt >= 0 ? Number(argv[runsAt + 1]) : 1;
  if (!Number.isInteger(runs) || runs < 1 || runs > 5) throw new Error('--runs must be 1 to 5');
  const rescore = argv.includes('--rescore') ? argv.filter((a) => a.endsWith('.json')) : null;
  if (rescore && rescore.length === 0)
    throw new Error('--rescore needs one or more results .json files');
  const only = argv.filter((a) => a.startsWith('EVAL-'));
  return { runs, rescore, only, gate: argv.includes('--gate') };
}

/** Run the real triage logic on every ticket, `runs` times. */
async function runModel(cases: TriageCase[], runs: number) {
  await warmQueryCache(cases.map((c) => triageQuery(c)));
  const answers: SavedAnswer[] = [];
  const meta = {
    model: '',
    promptVersion: '',
    inputTokens: 0,
    outputTokens: 0,
    repaired: 0,
    retried: 0,
    stoppedEarly: null as string | null,
  };
  let failedInARow = 0;
  const total = cases.length * runs;
  outer: for (let run = 1; run <= runs; run++) {
    for (const c of cases) {
      process.stdout.write(`\r${answers.length + 1}/${total} run ${run} ${c.id}   `);
      // One retry: a timeout or rate-limit blip should not count as a wrong answer.
      let lastError = '';
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const { suggestion: s, gen, sources } = await suggestTriage({ ...c, externalId: c.id });
          meta.model = gen.model;
          meta.inputTokens += gen.inputTokens;
          meta.outputTokens += gen.outputTokens;
          if (gen.repaired) meta.repaired++;
          if (attempt > 1) meta.retried++;
          answers.push({
            id: c.id,
            run,
            error: null,
            got: {
              category: s.category,
              priority: s.priority,
              escalate: s.escalate,
              escalationTeam: s.escalationTeam,
              confidence: s.confidence,
              categoryReason: s.categoryReason,
              priorityReason: s.priorityReason,
              sources: sources.map((x) => `${x.source} > ${x.section} (${x.distance})`),
            },
          });
          lastError = '';
          break;
        } catch (error) {
          lastError = (error instanceof Error ? error.message : String(error)).slice(0, 200);
          if (attempt === 1) await sleep(5000);
        }
      }
      if (lastError) {
        // Still failing: a failed case, not a crash. Stop early if the API keeps failing.
        answers.push({ id: c.id, run, got: null, error: lastError });
        if (++failedInARow >= 5) {
          // Keep what we have: the partial results are still saved and scored.
          meta.stoppedEarly = `5 tickets failed in a row: ${lastError.slice(0, 120)}`;
          break outer;
        }
      } else failedInARow = 0;
      await sleep(1500); // stay under the LLM free-tier requests-per-minute limit
    }
  }
  process.stdout.write('\n');
  meta.promptVersion = TRIAGE_PROMPT_VERSION;
  return { answers, meta };
}

function report(cases: TriageCase[], answers: SavedAnswer[]) {
  const byId = new Map(cases.map((c) => [c.id, c]));
  const scores: TriageScore[] = answers
    .filter((a) => byId.has(a.id))
    .map((a) => scoreTriageCase(byId.get(a.id)!, a.got, a.run, a.error));

  // One row per ticket: what each run said, and the strict / lenient result of every run.
  const mark = (s: TriageScore) =>
    s.error ? 'ERR' : s.both.strict ? '✓' : s.both.lenient ? '~' : '✗';
  console.table(
    cases.map((c) => {
      const mine = scores.filter((s) => s.id === c.id);
      return {
        id: c.id.replace('EVAL-', ''),
        diff: c.difficulty,
        expected: `${c.expected.category}/${c.expected.priority}`,
        got: [
          ...new Set(mine.map((s) => (s.got ? `${s.got.category}/${s.got.priority}` : 'ERROR'))),
        ].join(' | '),
        result: mine.map(mark).join(' '),
      };
    }),
  );
  console.log(
    'result: ✓ strict right · ~ right only with also_ok (lenient) · ✗ wrong · ERR failed',
  );

  const t = summariseTriage(scores);
  console.log(`category  strict ${pct(t.category.strict)}  lenient ${pct(t.category.lenient)}`);
  console.log(`priority  strict ${pct(t.priority.strict)}  lenient ${pct(t.priority.lenient)}`);
  console.log(`both      strict ${pct(t.both.strict)}  lenient ${pct(t.both.lenient)}`);
  console.log(
    `easy tickets both-strict ${pct(t.easyBoth)} · hard tickets both-strict ${pct(t.hardBoth.strict)}, lenient ${pct(t.hardBoth.lenient)}`,
  );
  console.log(`escalation right ${pct(t.escalate)} · errors ${t.errors}`);

  console.log('\nCategory confusion (rows = expected, columns = model said):');
  console.table(confusion(cases, scores, 'category'));
  console.log('Priority confusion (rows = expected, columns = model said):');
  console.table(confusion(cases, scores, 'priority'));

  const runs = new Set(scores.map((s) => s.run)).size;
  const stab = runs > 1 ? stability(scores) : null;
  if (stab) {
    console.log(`stable over ${runs} runs: ${stab.stable}/${stab.total} tickets`);
    for (const u of stab.unstable) console.log(`  unstable ${u.id}: ${u.answers.join(' | ')}`);
  }
  return { summary: t, stability: stab, scores };
}

async function main() {
  const { runs, rescore, only, gate } = parseArgs(process.argv.slice(2));
  const dataset = parse(readFileSync(DATASET, 'utf8')) as {
    version: number;
    reviewed: boolean;
    tickets: TriageCase[];
  };
  const cases = only.length ? dataset.tickets.filter((c) => only.includes(c.id)) : dataset.tickets;
  if (cases.length === 0) throw new Error(`No tickets match: ${only.join(', ')}`);
  if (!dataset.reviewed)
    console.log('WARNING: triage.yaml labels are not reviewed yet (reviewed: false)');

  if (rescore) {
    // Score saved answers against the CURRENT labels. No LLM calls. Several files are merged:
    // file 1 = runs 1.., file 2 = the next runs, and so on (stability across days).
    const merged: SavedAnswer[] = [];
    let offset = 0;
    for (const file of rescore) {
      const saved = JSON.parse(readFileSync(file, 'utf8')) as { answers: SavedAnswer[] };
      merged.push(...saved.answers.map((a) => ({ ...a, run: a.run + offset })));
      offset = Math.max(offset, ...merged.map((a) => a.run));
    }
    console.log(
      `re-scoring ${merged.length} saved answers from ${rescore.length} file(s), ${offset} run(s)`,
    );
    const rescored = report(cases, merged);
    if (gate && !printGates(checkTriageGates(rescored.summary))) process.exitCode = 1;
    return;
  }

  const { answers, meta } = await runModel(cases, runs);
  if (meta.stoppedEarly)
    console.log(`
STOPPED EARLY (${meta.stoppedEarly}); partial results below`);
  const result = report(cases, answers);
  console.log(
    `\n${answers.length} LLM runs (${meta.repaired} needed a repair), ${meta.inputTokens} in / ${meta.outputTokens} out tokens · ${meta.model} · ${meta.promptVersion}`,
  );

  // Save everything so labels can be fixed later and re-scored without new LLM calls.
  mkdirSync(RESULTS_DIR, { recursive: true });
  const file = `${RESULTS_DIR}triage-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  writeFileSync(
    file,
    JSON.stringify(
      {
        ranAt: new Date().toISOString(),
        datasetVersion: dataset.version,
        reviewed: dataset.reviewed,
        runs,
        ...meta,
        summary: result.summary,
        gates: checkTriageGates(result.summary),
        stability: result.stability,
        answers,
      },
      null,
      2,
    ),
  );
  console.log(`saved ${file}`);

  if (gate && !printGates(checkTriageGates(result.summary))) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
