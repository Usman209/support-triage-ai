// Offline tests for the triage grader and the eval gates (task 7.4). No LLM, no database.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkChatGates, checkTriageGates } from './gates';
import { summariseChat } from './chat-score';
import {
  confusion,
  scoreTriageCase,
  stability,
  summariseTriage,
  type TriageCase,
  type TriageOutput,
} from './triage-score';

const ticket = (id: string, over: Partial<TriageCase['expected']> = {}): TriageCase => ({
  id,
  subject: 's',
  product: null,
  channel: null,
  description: 'd',
  expected: {
    category: 'billing_inquiry',
    priority: 'medium',
    also_ok: { priority: ['high'] },
    ...over,
  },
  difficulty: 'hard',
  why: 'w',
});

const got = (category: string, priority: string, escalate = false): TriageOutput => ({
  category,
  priority,
  escalate,
});

describe('scoreTriageCase', () => {
  const c = ticket('EVAL-T005');

  it('strict and lenient when the best label is chosen', () => {
    const s = scoreTriageCase(c, got('billing_inquiry', 'medium'));
    assert.deepEqual(s.both, { strict: true, lenient: true });
  });

  it('lenient only when the label is in also_ok', () => {
    const s = scoreTriageCase(c, got('billing_inquiry', 'high'));
    assert.deepEqual(s.priority, { strict: false, lenient: true });
  });

  it('wrong when the label is in neither', () => {
    const s = scoreTriageCase(c, got('billing_inquiry', 'low'));
    assert.deepEqual(s.both, { strict: false, lenient: false });
  });

  it('an error counts as wrong, never as right', () => {
    const s = scoreTriageCase(c, null, 1, 'Request timed out');
    assert.deepEqual(s.both, { strict: false, lenient: false });
    assert.equal(s.escalate, null);
  });

  it('checks escalation only when the label sets it', () => {
    assert.equal(scoreTriageCase(c, got('billing_inquiry', 'medium', true)).escalate, null);
    const esc = ticket('EVAL-T024', { escalate: true });
    assert.equal(scoreTriageCase(esc, got('billing_inquiry', 'medium', true)).escalate, true);
    assert.equal(scoreTriageCase(esc, got('billing_inquiry', 'medium', false)).escalate, false);
  });
});

describe('confusion', () => {
  it('puts priority rows in a fixed order and counts mix-ups', () => {
    const cases = [ticket('A', { priority: 'low' }), ticket('B', { priority: 'critical' })];
    const table = confusion(
      cases,
      [
        scoreTriageCase(cases[0]!, got('billing_inquiry', 'high')),
        scoreTriageCase(cases[1]!, null),
      ],
      'priority',
    );
    assert.deepEqual(Object.keys(table), ['critical', 'low']);
    assert.equal(table.low!.high, 1);
    assert.equal(table.critical!.ERROR, 1);
  });
});

describe('stability', () => {
  it('ignores failed runs and tickets answered only once', () => {
    const c = ticket('A');
    const d = ticket('B');
    const r = stability([
      scoreTriageCase(c, got('billing_inquiry', 'medium'), 1),
      scoreTriageCase(c, got('billing_inquiry', 'high'), 2),
      scoreTriageCase(c, null, 3, 'timeout'),
      scoreTriageCase(d, got('billing_inquiry', 'medium'), 1),
    ]);
    assert.equal(r.total, 1);
    assert.equal(r.stable, 0);
    assert.deepEqual(r.unstable[0]!.answers, ['billing_inquiry/medium', 'billing_inquiry/high']);
  });
});

describe('gates', () => {
  it('triage: passes at run-1 level, fails when both-lenient drops', () => {
    const c = ticket('A');
    const good = Array.from({ length: 10 }, () =>
      scoreTriageCase(c, got('billing_inquiry', 'medium')),
    );
    assert.ok(checkTriageGates(summariseTriage(good)).every((g) => g.ok));

    const bad = [
      ...good.slice(0, 8),
      ...Array.from({ length: 2 }, () => scoreTriageCase(c, got('billing_inquiry', 'low'))),
    ];
    const failed = checkTriageGates(summariseTriage(bad)).filter((g) => !g.ok);
    assert.deepEqual(
      failed.map((g) => g.name),
      ['triage both lenient'],
    );
  });

  it('chat: one failed injection case fails the gate even if the pass rate is fine', () => {
    const t = summariseChat([]);
    const results = checkChatGates({
      ...t,
      pass: 99,
      total: 100,
      injection: { pass: 4, total: 5 },
    });
    assert.deepEqual(
      results.map((g) => [g.name, g.ok]),
      [
        ['chat pass', true],
        ['chat injection', false],
      ],
    );
  });
});
