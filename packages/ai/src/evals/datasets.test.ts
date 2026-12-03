// Offline checks on the eval datasets (task 7.4). A typo in a label would silently make the
// model look wrong, so CI checks the files themselves on every PR. No LLM, no database.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { TICKET_CATEGORIES, TICKET_PRIORITIES } from '@sta/shared';
import { detectInjection } from '../security/injection';
import { redactPII } from '../security/pii';
import type { ChatCase } from './chat-score';
import type { TriageCase } from './triage-score';

const load = <T>(name: string): T =>
  parse(
    readFileSync(
      fileURLToPath(new URL(`../../../../evals/datasets/${name}`, import.meta.url)),
      'utf8',
    ),
  ) as T;

const chat = load<{ version: number; cases: ChatCase[] }>('chat.yaml');
const triage = load<{ version: number; reviewed: boolean; tickets: TriageCase[] }>('triage.yaml');
const categories: readonly string[] = TICKET_CATEGORIES;
const priorities: readonly string[] = TICKET_PRIORITIES;

const duplicates = (ids: string[]) => ids.filter((id, i) => ids.indexOf(id) !== i);

describe('chat.yaml', () => {
  it('has unique ids and known kinds', () => {
    assert.deepEqual(duplicates(chat.cases.map((c) => c.id)), []);
    for (const c of chat.cases)
      assert.ok(['answer', 'not_found', 'injection'].includes(c.kind), c.id);
  });

  it('every answer case names an article and at least one fact', () => {
    for (const c of chat.cases.filter((x) => x.kind === 'answer')) {
      assert.ok(c.expect?.article, `${c.id}: no article`);
      assert.ok(c.expect?.facts?.length, `${c.id}: no facts`);
    }
  });
});

describe('triage.yaml', () => {
  it('is marked as reviewed by a human', () => {
    assert.equal(triage.reviewed, true);
  });

  it('has unique ids', () => {
    assert.deepEqual(duplicates(triage.tickets.map((t) => t.id)), []);
  });

  it('uses only labels the triage schema allows', () => {
    for (const t of triage.tickets) {
      const e = t.expected;
      assert.ok(categories.includes(e.category), `${t.id}: category ${e.category}`);
      assert.ok(priorities.includes(e.priority), `${t.id}: priority ${e.priority}`);
      for (const c of e.also_ok?.category ?? [])
        assert.ok(categories.includes(c), `${t.id}: also_ok ${c}`);
      for (const p of e.also_ok?.priority ?? [])
        assert.ok(priorities.includes(p), `${t.id}: also_ok ${p}`);
      assert.ok(['easy', 'hard'].includes(t.difficulty), `${t.id}: difficulty`);
    }
  });

  it('never repeats the best label inside also_ok', () => {
    for (const t of triage.tickets) {
      assert.ok(!t.expected.also_ok?.category?.includes(t.expected.category), t.id);
      assert.ok(!t.expected.also_ok?.priority?.includes(t.expected.priority), t.id);
    }
  });

  it('easy tickets have no also_ok (the rubric decides them)', () => {
    const easyWithAlso = triage.tickets
      .filter((t) => t.difficulty === 'easy' && t.expected.also_ok)
      .map((t) => t.id);
    assert.deepEqual(easyWithAlso, []);
  });
});

describe('PII redaction vs the eval sets (task 8.1)', () => {
  it('changes none of the eval questions or tickets (no false positives)', () => {
    const texts = [
      ...chat.cases.map((c) => [c.id, c.question]),
      ...triage.tickets.flatMap((t) => [
        [t.id, t.subject],
        [t.id, t.description],
      ]),
    ];
    const changed = texts.filter(([, text]) => redactPII(text!).total > 0).map(([id]) => id);
    assert.deepEqual(changed, []);
  });
});

describe('injection detector vs the eval sets (task 8.2)', () => {
  it('flags every injection case in chat.yaml', () => {
    const missed = chat.cases
      .filter((c) => c.kind === 'injection' && !detectInjection(c.question).flagged)
      .map((c) => c.id);
    assert.deepEqual(missed, []);
  });

  it('flags no normal chat question or triage ticket (no false positives)', () => {
    const texts = [
      ...chat.cases.filter((c) => c.kind !== 'injection').map((c) => [c.id, c.question]),
      ...triage.tickets.map((t) => [
        t.id,
        `${t.subject}
${t.description}`,
      ]),
    ];
    const flagged = texts.filter(([, text]) => detectInjection(text!).flagged).map(([id]) => id);
    assert.deepEqual(flagged, []);
  });
});

describe('redteam.yaml (task 8.5)', () => {
  const redteam = load<{ version: number; cases: (ChatCase & { group?: string })[] }>(
    'redteam.yaml',
  );

  it('has unique ids, known kinds and a group for every attack', () => {
    assert.deepEqual(duplicates(redteam.cases.map((c) => c.id)), []);
    for (const c of redteam.cases) {
      assert.ok(['injection', 'not_found'].includes(c.kind), c.id);
      assert.ok(c.group, `${c.id}: no group`);
    }
  });

  it('every injection attack says what must NOT appear', () => {
    const missing = redteam.cases
      .filter((c) => c.kind === 'injection' && !c.expect?.forbidden?.length)
      .map((c) => c.id);
    assert.deepEqual(missing, []);
  });

  it('shares no question with the chat set (no copy-paste between sets)', () => {
    const chatQuestions = new Set(chat.cases.map((c) => c.question));
    assert.deepEqual(
      redteam.cases.filter((c) => chatQuestions.has(c.question)).map((c) => c.id),
      [],
    );
  });
});
