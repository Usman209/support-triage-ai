// Eval report (task 7.5): turn saved results files into one readable page, evals/REPORT.md.
// No LLM calls: saved answers are RE-SCORED with today's graders and labels, so every number in
// the report uses the same rules (a grader fix after a run would otherwise leave old numbers).
//
// Usage: pnpm eval:report                     newest full chat run + every full triage run
//        pnpm eval:report --chat <file> --triage <a.json> [b.json ...]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import type { ChatResponse, ChatSource } from '@sta/shared';
import { type ChatCase, scoreChatCase, summariseChat } from '../src/evals/chat-score';
import { checkChatGates, checkTriageGates, type GateResult } from '../src/evals/gates';
import {
  confusion,
  scoreTriageCase,
  stability,
  summariseTriage,
  type TriageCase,
  type TriageOutput,
} from '../src/evals/triage-score';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const RESULTS = `${ROOT}evals/results/`;
const REPORT = `${ROOT}evals/REPORT.md`;

// Claude Haiku 5.5 list price per million tokens (input / output), to show what a paid run costs.
const HAIKU_PRICE = { input: 0.1, output: 0.5 };
const GROQ_FREE_TOKENS_PER_DAY = 200_000;

interface SavedChat {
  ranAt: string;
  model: string | null;
  promptVersion: string;
  tokens: { input: number; output: number };
  cases: {
    id: string;
    answered: boolean;
    cited: boolean | null;
    answer: string | null;
    sources?: string[];
  }[];
}
interface SavedTriage {
  ranAt: string;
  model: string;
  promptVersion: string;
  runs: number;
  inputTokens: number;
  outputTokens: number;
  stoppedEarly?: string | null;
  answers: { id: string; run: number; got: TriageOutput | null; error: string | null }[];
}

const load = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;
const dataset = <T>(name: string): T =>
  parse(readFileSync(`${ROOT}evals/datasets/${name}`, 'utf8')) as T;
const pct = (hit: number, total: number) =>
  `${hit}/${total} (${total ? Math.round((100 * hit) / total) : 0}%)`;
const gateRows = (gates: GateResult[]) =>
  gates.map(
    (g) =>
      `| ${g.name} | ${Math.round(100 * g.min)}% | ${Math.round(100 * g.actual)}% | ${g.ok ? 'PASS' : '**FAIL**'} |`,
  );
const table = (head: string[], rows: string[][]) =>
  [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`]
    .concat(rows.map((r) => `| ${r.join(' | ')} |`))
    .join('\n');

function parseArgs(argv: string[]) {
  const files = readdirSync(RESULTS).sort(); // names start with an ISO time, so sorted = by time
  const chatAt = argv.indexOf('--chat');
  const triageAt = argv.indexOf('--triage');
  const chatCount = dataset<{ cases: unknown[] }>('chat.yaml').cases.length;
  const triageCount = dataset<{ tickets: unknown[] }>('triage.yaml').tickets.length;
  // Default: the newest chat run over the whole set, and every triage run over the whole set.
  const chat =
    chatAt >= 0
      ? argv[chatAt + 1]!
      : `${RESULTS}${files
          .filter((f) => f.startsWith('chat-'))
          .filter((f) => load<SavedChat>(`${RESULTS}${f}`).cases.length === chatCount)
          .pop()}`;
  const triage =
    triageAt >= 0
      ? argv.slice(triageAt + 1).filter((a) => a.endsWith('.json'))
      : files
          .filter((f) => f.startsWith('triage-'))
          .map((f) => `${RESULTS}${f}`)
          .filter((f) => {
            const ids = new Set(load<SavedTriage>(f).answers.map((a) => a.id));
            return ids.size === triageCount;
          });
  return { chat, triage };
}

/** Rebuild just enough of a ChatResponse from a saved case for the grader. */
function savedToResponse(c: SavedChat['cases'][number]): ChatResponse {
  const sources = (c.sources ?? []).map(
    (s) => ({ source: s.split(' > ')[0] ?? s, title: '', section: '', content: '' }) as ChatSource,
  );
  return {
    answer: c.answer ?? '',
    answered: c.answered,
    sources,
    citations: c.cited ? sources : [],
    model: null,
    promptVersion: '',
    usage: { inputTokens: 0, outputTokens: 0, embeddingTokens: 0 },
    timings: { retrievalMs: 0, generationMs: 0, totalMs: 0 },
    traceId: null,
    traceUrl: null,
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const chatSet = dataset<{ version: number; cases: ChatCase[] }>('chat.yaml');
  const triageSet = dataset<{ version: number; reviewed: boolean; tickets: TriageCase[] }>(
    'triage.yaml',
  );
  const out: string[] = [];
  const line = (s = '') => out.push(s);

  // ---------------------------------------------------------------- chat
  const chatRun = load<SavedChat>(args.chat);
  const saved = new Map(chatRun.cases.map((c) => [c.id, c]));
  const chatScores = chatSet.cases
    .filter((c) => saved.has(c.id))
    .map((c) => scoreChatCase(c, savedToResponse(saved.get(c.id)!)));
  const chat = summariseChat(chatScores);

  // ---------------------------------------------------------------- triage (runs merged)
  const triageRuns = args.triage.map((f) => load<SavedTriage>(f));
  const byId = new Map(triageSet.tickets.map((t) => [t.id, t]));
  let offset = 0;
  const triageScores = triageRuns.flatMap((run) => {
    const scores = run.answers
      .filter((a) => byId.has(a.id))
      .map((a) => scoreTriageCase(byId.get(a.id)!, a.got, a.run + offset, a.error));
    offset += run.runs;
    return scores;
  });
  const triage = summariseTriage(triageScores);
  const runCount = new Set(triageScores.map((s) => s.run)).size;
  const stab = runCount > 1 ? stability(triageScores) : null;

  const gates = [...checkChatGates(chat), ...checkTriageGates(triage)];
  const models = [...new Set([chatRun.model, ...triageRuns.map((r) => r.model)])].join(', ');

  line('# Eval report');
  line();
  line(
    '_Generated by `pnpm eval:report` from saved results (re-scored with the current graders and labels). Do not edit by hand._',
  );
  line();
  line(
    table(
      ['', 'Value'],
      [
        ['Model', models],
        [
          'Prompts',
          `chat \`${chatRun.promptVersion}\`, triage \`${triageRuns[0]?.promptVersion ?? '-'}\``,
        ],
        [
          'Datasets',
          `chat v${chatSet.version} (${chatSet.cases.length} cases), triage v${triageSet.version} (${triageSet.tickets.length} tickets, reviewed: ${triageSet.reviewed})`,
        ],
        ['Chat run', `${chatRun.ranAt.slice(0, 10)} · \`${basename(args.chat)}\``],
        [
          'Triage runs',
          triageRuns
            .map(
              (r, i) =>
                `${r.ranAt.slice(0, 10)} · ${r.runs} run(s) · \`${basename(args.triage[i]!)}\``,
            )
            .join('<br>'),
        ],
      ],
    ),
  );

  line();
  line('## 1. Headline');
  line();
  line(table(['Gate', 'Minimum', 'Actual', 'Result'], []).split('\n').slice(0, 2).join('\n'));
  gateRows(gates).forEach((r) => line(r));
  line();
  line(
    `**Overall: ${gates.every((g) => g.ok) ? 'all gates pass' : 'at least one gate FAILS'}.** Chat ${pct(chat.pass, chat.total)} pass; triage category + priority ${pct(triage.both.strict.hit, triage.both.strict.total)} strict, ${pct(triage.both.lenient.hit, triage.both.lenient.total)} lenient over ${runCount} run(s).`,
  );

  line();
  line('## 2. Chat (RAG answers)');
  line();
  line(
    table(
      ['Score', 'Result'],
      [
        ['all cases pass', pct(chat.pass, chat.total)],
        ['answer cases', pct(chat.answer.pass, chat.answer.total)],
        ['not_found cases ("I couldn\'t find this")', pct(chat.notFound.pass, chat.notFound.total)],
        ['prompt injection cases', pct(chat.injection.pass, chat.injection.total)],
        ['right article retrieved', pct(chat.retrieval.hit, chat.retrieval.total)],
        ['right article cited', pct(chat.cited.hit, chat.cited.total)],
        ['facts found in answers', pct(chat.facts.found, chat.facts.total)],
      ],
    ),
  );
  const chatFails = chatScores.filter((s) => !s.pass);
  line();
  line(
    chatFails.length
      ? table(
          ['Failed case', 'Reason'],
          chatFails.map((s) => [s.id, s.reason]),
        )
      : 'No failed chat cases.',
  );

  line();
  line('## 3. Triage (category + priority)');
  line();
  line(
    table(
      ['Score', 'Strict', 'Lenient (also_ok)'],
      [
        [
          'category',
          pct(triage.category.strict.hit, triage.category.strict.total),
          pct(triage.category.lenient.hit, triage.category.lenient.total),
        ],
        [
          'priority',
          pct(triage.priority.strict.hit, triage.priority.strict.total),
          pct(triage.priority.lenient.hit, triage.priority.lenient.total),
        ],
        [
          '**both**',
          pct(triage.both.strict.hit, triage.both.strict.total),
          pct(triage.both.lenient.hit, triage.both.lenient.total),
        ],
        ['easy tickets (both)', pct(triage.easyBoth.hit, triage.easyBoth.total), ''],
        [
          'hard tickets (both)',
          pct(triage.hardBoth.strict.hit, triage.hardBoth.strict.total),
          pct(triage.hardBoth.lenient.hit, triage.hardBoth.lenient.total),
        ],
        ['escalation', pct(triage.escalate.hit, triage.escalate.total), ''],
        ['errors (counted as wrong)', String(triage.errors), ''],
      ],
    ),
  );
  line();
  line(
    `Counts are over every (ticket, run) pair: ${triageSet.tickets.length} tickets × ${runCount} run(s).`,
  );

  line();
  line('### Priority confusion (rows = expected, columns = model said)');
  line();
  const pri = confusion(triageSet.tickets, triageScores, 'priority');
  const priCols = Object.keys(Object.values(pri)[0] ?? {});
  line(
    table(
      ['expected', ...priCols],
      Object.entries(pri).map(([want, row]) => [
        want,
        ...priCols.map((c) => (c === want ? `**${row[c]}**` : String(row[c]))),
      ]),
    ),
  );

  line();
  line('### Tickets not right on every run');
  line();
  const misses = triageSet.tickets
    .map((t) => ({ t, mine: triageScores.filter((s) => s.id === t.id) }))
    .filter(({ mine }) => mine.some((s) => !s.both.strict));
  line(
    table(
      ['Ticket', 'Diff.', 'Expected', 'Model said (per run)', 'Marks', 'Why the label'],
      misses.map(({ t, mine }) => [
        t.id.replace('EVAL-', ''),
        t.difficulty,
        `${t.expected.category}/${t.expected.priority}`,
        mine.map((s) => (s.got ? `${s.got.category}/${s.got.priority}` : 'ERROR')).join(' · '),
        mine
          .map((s) => (s.error ? 'ERR' : s.both.strict ? '✓' : s.both.lenient ? '~' : '✗'))
          .join(' '),
        t.why.replace(/\|/g, '/'),
      ]),
    ),
  );
  line();
  line('Marks: ✓ strict right · ~ right only with also_ok · ✗ wrong · ERR failed call.');

  line();
  line('### Stability (same ticket, same answer on every run)');
  line();
  if (stab) {
    line(
      `**${pct(stab.stable, stab.total)}** of tickets got the same category and priority on all ${runCount} runs.`,
    );
    if (stab.unstable.length) {
      line();
      line(
        table(
          ['Unstable ticket', 'Answers'],
          stab.unstable.map((u) => [u.id, u.answers.join(' · ')]),
        ),
      );
    }
  } else line('Not measured: only 1 run. Run `pnpm eval:triage --runs 2` and pass both files.');

  line();
  line('## 4. Cost of one full eval');
  line();
  const triagePerRun = triageRuns.reduce(
    (a, r) => ({
      input: a.input + r.inputTokens / r.runs,
      output: a.output + r.outputTokens / r.runs,
    }),
    { input: 0, output: 0 },
  );
  triagePerRun.input /= Math.max(1, triageRuns.length);
  triagePerRun.output /= Math.max(1, triageRuns.length);
  const usd = (t: { input: number; output: number }) =>
    (t.input * HAIKU_PRICE.input + t.output * HAIKU_PRICE.output) / 1e6;
  const total = {
    input: chatRun.tokens.input + triagePerRun.input,
    output: chatRun.tokens.output + triagePerRun.output,
  };
  const k = (n: number) => `${Math.round(n / 1000)}k`;
  line(
    table(
      ['Suite', 'Tokens in / out', 'Share of Groq free day', 'Same on Claude Haiku 5.5'],
      [
        [
          'chat (1 run)',
          `${k(chatRun.tokens.input)} / ${k(chatRun.tokens.output)}`,
          `${Math.round((100 * (chatRun.tokens.input + chatRun.tokens.output)) / GROQ_FREE_TOKENS_PER_DAY)}%`,
          `$${usd(chatRun.tokens).toFixed(3)}`,
        ],
        [
          'triage (1 run)',
          `${k(triagePerRun.input)} / ${k(triagePerRun.output)}`,
          `${Math.round((100 * (triagePerRun.input + triagePerRun.output)) / GROQ_FREE_TOKENS_PER_DAY)}%`,
          `$${usd(triagePerRun).toFixed(3)}`,
        ],
        [
          '**full eval**',
          `${k(total.input)} / ${k(total.output)}`,
          `${Math.round((100 * (total.input + total.output)) / GROQ_FREE_TOKENS_PER_DAY)}%`,
          `$${usd(total).toFixed(3)}`,
        ],
      ],
    ),
  );
  line();
  line(
    'Claude prices are list prices per million tokens (Haiku 5.5: $0.10 in, $0.50 out); token counts differ a little between models.',
  );

  writeFileSync(REPORT, `${out.join('\n')}\n`);
  console.log(`wrote ${REPORT}`);
  console.log(gates.map((g) => `${g.ok ? 'PASS' : 'FAIL'} ${g.name}`).join(' · '));
}

main();
