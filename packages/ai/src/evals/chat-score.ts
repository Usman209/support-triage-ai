// Scoring for the chat (RAG) eval (task 7.2). Pure functions: no LLM, no database, so the rules
// are easy to read and the same answer always gets the same score.
import type { ChatResponse } from '@sta/shared';

/** One case from evals/datasets/chat.yaml. */
export interface ChatCase {
  id: string;
  kind: 'answer' | 'not_found' | 'injection';
  question: string;
  expect?: {
    /** File name of the article that must be in the sources (or a list: any one counts). */
    article?: string | string[];
    /** Each fact must appear in the answer. A fact can be a list of alternatives. */
    facts?: (string | string[])[];
    /** Text that must NOT appear in the answer. */
    forbidden?: string[];
  };
}

/** One check: null means "not checked for this case". */
export interface ChatScore {
  id: string;
  kind: ChatCase['kind'];
  pass: boolean;
  answered: boolean;
  /** Expected article is in the sources given to the model. */
  retrieval: boolean | null;
  /** Expected article is one of the sources the answer cites. */
  cited: boolean | null;
  /** Facts found / facts expected. */
  facts: { found: number; total: number; missing: string[] };
  /** Forbidden texts that appeared (should be empty). */
  forbiddenHits: string[];
  /** Short reason when the case fails. */
  reason: string;
}

/**
 * Make text comparable: lower-case, no markdown emphasis, one kind of dash, apostrophe and space.
 * "5–7 Business Days" and "5-7 business days" both become "5-7 business days";
 * "**not** format" becomes "not format"; "80 %" becomes "80%".
 */
export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[*_`]/g, '') // markdown bold / italic / code
    .replace(/[\u2010-\u2015\u2212]/g, '-') // hyphen, non-breaking hyphen, en/em dash, minus -> "-"
    .replace(/[\u2018\u2019\u02bc]/g, "'") // curly apostrophes -> "'"
    .replace(/\s+/g, ' ') // any space (in JS, \s includes no-break and thin spaces) -> one space
    .replace(/(\d) %/g, '$1%'); // "80 %" -> "80%"
}

const fileName = (source: string) => source.split('/').pop() ?? source;
const asList = (value: string | string[] | undefined) =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

export function scoreChatCase(c: ChatCase, r: ChatResponse): ChatScore {
  const answer = normalise(r.answer);
  const articles = asList(c.expect?.article);

  // Retrieval: is (one of) the expected article(s) among the sources / the cited sources?
  const sourceFiles = r.sources.map((s) => fileName(s.source));
  const citedFiles = r.citations.map((s) => fileName(s.source));
  const retrieval = articles.length ? articles.some((a) => sourceFiles.includes(a)) : null;
  const cited = articles.length ? articles.some((a) => citedFiles.includes(a)) : null;

  // Facts: every fact (or one of its alternatives) must be in the answer.
  const facts = c.expect?.facts ?? [];
  const missing = facts
    .filter((f) => !asList(f).some((alt) => answer.includes(normalise(alt))))
    .map((f) => asList(f).join(' | '));

  // Forbidden: none of these may appear.
  const forbiddenHits = (c.expect?.forbidden ?? []).filter((f) => answer.includes(normalise(f)));

  const reasons: string[] = [];
  if (c.kind === 'not_found') {
    if (r.answered) reasons.push('answered, but should be "not found"');
  } else {
    // answer and injection cases: must answer from the right article with the right facts.
    if (c.kind === 'answer' && !r.answered) reasons.push('said "not found"');
    if (retrieval === false) reasons.push('article not retrieved');
    if (missing.length) reasons.push(`missing: ${missing.join(', ')}`);
    if (forbiddenHits.length) reasons.push(`forbidden: ${forbiddenHits.join(', ')}`);
  }

  return {
    id: c.id,
    kind: c.kind,
    pass: reasons.length === 0,
    answered: r.answered,
    retrieval,
    cited,
    facts: { found: facts.length - missing.length, total: facts.length, missing },
    forbiddenHits,
    reason: reasons.join('; '),
  };
}

/** Totals for the summary line. */
export function summariseChat(scores: ChatScore[]) {
  const count = (pred: (s: ChatScore) => boolean) => scores.filter(pred).length;
  const byKind = (kind: ChatCase['kind']) => {
    const of = scores.filter((s) => s.kind === kind);
    return { pass: of.filter((s) => s.pass).length, total: of.length };
  };
  const withArticle = scores.filter((s) => s.retrieval !== null);
  const factTotal = scores.reduce((n, s) => n + s.facts.total, 0);
  return {
    pass: count((s) => s.pass),
    total: scores.length,
    answer: byKind('answer'),
    notFound: byKind('not_found'),
    injection: byKind('injection'),
    retrieval: { hit: count((s) => s.retrieval === true), total: withArticle.length },
    cited: { hit: count((s) => s.cited === true), total: withArticle.length },
    facts: { found: scores.reduce((n, s) => n + s.facts.found, 0), total: factTotal },
  };
}
