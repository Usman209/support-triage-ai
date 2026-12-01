// Scoring for the triage eval (task 7.3). Pure functions: no LLM, no database.
//   strict  = the model's label equals the one best label
//   lenient = the model's label is the best label OR one of expected.also_ok
// With several runs per ticket we also measure stability: does the same ticket get the same label?

/** One ticket from evals/datasets/triage.yaml. */
export interface TriageCase {
  id: string;
  subject: string;
  product: string | null;
  channel: string | null;
  description: string;
  expected: {
    category: string;
    priority: string;
    also_ok?: { category?: string[]; priority?: string[] };
    escalate?: boolean;
  };
  difficulty: 'easy' | 'hard';
  why: string;
}

/** What the model said for one ticket in one run (null when the run failed). */
export interface TriageOutput {
  category: string;
  priority: string;
  escalate: boolean;
}

export interface TriageScore {
  id: string;
  difficulty: TriageCase['difficulty'];
  run: number;
  got: TriageOutput | null;
  error: string | null;
  category: { strict: boolean; lenient: boolean };
  priority: { strict: boolean; lenient: boolean };
  /** Both category and priority right. */
  both: { strict: boolean; lenient: boolean };
  /** Only checked when the label sets expected.escalate. */
  escalate: boolean | null;
}

export function scoreTriageCase(
  c: TriageCase,
  got: TriageOutput | null,
  run = 1,
  error: string | null = null,
): TriageScore {
  const okCat = [c.expected.category, ...(c.expected.also_ok?.category ?? [])];
  const okPri = [c.expected.priority, ...(c.expected.also_ok?.priority ?? [])];
  const category = {
    strict: got?.category === c.expected.category,
    lenient: !!got && okCat.includes(got.category),
  };
  const priority = {
    strict: got?.priority === c.expected.priority,
    lenient: !!got && okPri.includes(got.priority),
  };
  return {
    id: c.id,
    difficulty: c.difficulty,
    run,
    got,
    error,
    category,
    priority,
    both: {
      strict: category.strict && priority.strict,
      lenient: category.lenient && priority.lenient,
    },
    escalate:
      c.expected.escalate === undefined || !got ? null : got.escalate === c.expected.escalate,
  };
}

const rate = (scores: TriageScore[], pick: (s: TriageScore) => boolean) => ({
  hit: scores.filter(pick).length,
  total: scores.length,
});

/** Totals over every (ticket, run) pair. */
export function summariseTriage(scores: TriageScore[]) {
  const hard = scores.filter((s) => s.difficulty === 'hard');
  const easy = scores.filter((s) => s.difficulty === 'easy');
  const esc = scores.filter((s) => s.escalate !== null);
  return {
    category: {
      strict: rate(scores, (s) => s.category.strict),
      lenient: rate(scores, (s) => s.category.lenient),
    },
    priority: {
      strict: rate(scores, (s) => s.priority.strict),
      lenient: rate(scores, (s) => s.priority.lenient),
    },
    both: {
      strict: rate(scores, (s) => s.both.strict),
      lenient: rate(scores, (s) => s.both.lenient),
    },
    easyBoth: rate(easy, (s) => s.both.strict),
    hardBoth: {
      strict: rate(hard, (s) => s.both.strict),
      lenient: rate(hard, (s) => s.both.lenient),
    },
    escalate: rate(esc, (s) => s.escalate === true),
    errors: scores.filter((s) => s.error).length,
  };
}

/**
 * Confusion table: rows = expected label, columns = what the model said, cells = count.
 * The diagonal is correct; anything off the diagonal shows which labels get mixed up.
 */
export function confusion(
  cases: TriageCase[],
  scores: TriageScore[],
  field: 'category' | 'priority',
): Record<string, Record<string, number>> {
  const expected = new Map(cases.map((c) => [c.id, c.expected[field]]));
  // Fixed order (as listed in the dataset / rubric), so tables from different runs line up.
  const order =
    field === 'priority'
      ? ['critical', 'high', 'medium', 'low']
      : [...new Set(cases.map((c) => c.expected.category))];
  const said = [...new Set(scores.map((s) => s.got?.[field] ?? 'ERROR'))];
  const columns = [...order, ...said.filter((x) => !order.includes(x))].filter((x) =>
    said.includes(x),
  );
  const table: Record<string, Record<string, number>> = {};
  for (const want of order.filter((w) => scores.some((s) => expected.get(s.id) === w))) {
    table[want] = Object.fromEntries(columns.map((col) => [col, 0]));
  }
  for (const s of scores) {
    const row = table[expected.get(s.id) ?? '?'];
    const col = s.got?.[field] ?? 'ERROR';
    if (row) row[col] = (row[col] ?? 0) + 1;
  }
  return table;
}

/**
 * Stability over several runs: a ticket is stable when every answered run gave the same category
 * AND the same priority. Failed runs (errors) are ignored; tickets with fewer than 2 answers are
 * not counted. Returns the unstable tickets with what each run said.
 */
export function stability(scores: TriageScore[]) {
  const byId = new Map<string, string[]>();
  for (const s of scores) {
    if (!s.got) continue;
    byId.set(s.id, [...(byId.get(s.id) ?? []), `${s.got.category}/${s.got.priority}`]);
  }
  const counted = [...byId].filter(([, answers]) => answers.length >= 2);
  const unstable = counted
    .filter(([, answers]) => new Set(answers).size > 1)
    .map(([id, answers]) => ({ id, answers }));
  return { stable: counted.length - unstable.length, total: counted.length, unstable };
}
