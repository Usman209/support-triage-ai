// Offline tests for the rate limiter and the daily token budget (task 8.3).
// A fake clock replaces Date.now, so "one minute later" or "the next day" takes no time.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChatProvider } from '../providers/types';
import { BudgetExceededError, budgetedChatProvider, DailyTokenBudget } from './budget';
import { SlidingWindowLimiter } from './rate-limiter';

function fakeClock(start = Date.UTC(2026, 11, 3, 10, 0, 0)) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe('SlidingWindowLimiter', () => {
  it('allows up to the limit, then refuses with a retry time', () => {
    const clock = fakeClock();
    const limiter = new SlidingWindowLimiter(3, 60_000, clock.now);
    assert.deepEqual(
      [1, 2, 3].map(() => limiter.check('ip-a').remaining),
      [2, 1, 0],
    );
    clock.advance(20_000);
    const refused = limiter.check('ip-a');
    assert.equal(refused.allowed, false);
    assert.equal(refused.retryAfterSeconds, 40); // the first request leaves the window in 40 s
  });

  it('each client has its own window', () => {
    const limiter = new SlidingWindowLimiter(1, 60_000, fakeClock().now);
    assert.equal(limiter.check('ip-a').allowed, true);
    assert.equal(limiter.check('ip-b').allowed, true);
    assert.equal(limiter.check('ip-a').allowed, false);
  });

  it('allows again once old requests leave the window', () => {
    const clock = fakeClock();
    const limiter = new SlidingWindowLimiter(2, 60_000, clock.now);
    limiter.check('ip-a');
    limiter.check('ip-a');
    assert.equal(limiter.check('ip-a').allowed, false);
    clock.advance(60_001);
    assert.equal(limiter.check('ip-a').allowed, true);
  });
});

describe('DailyTokenBudget', () => {
  it('refuses once the day is used up, and resets the next UTC day', () => {
    const clock = fakeClock();
    const budget = new DailyTokenBudget(1000, clock.now);
    budget.assertAvailable();
    budget.record(1200); // one call may go over; the NEXT call is refused
    assert.throws(() => budget.assertAvailable(), BudgetExceededError);
    clock.advance(24 * 60 * 60 * 1000);
    assert.doesNotThrow(() => budget.assertAvailable());
    assert.equal(budget.status().used, 0);
  });

  it('limit 0 means unlimited', () => {
    const budget = new DailyTokenBudget(0, fakeClock().now);
    budget.record(10_000_000);
    assert.doesNotThrow(() => budget.assertAvailable());
  });
});

describe('budgetedChatProvider', () => {
  const fake: ChatProvider = {
    name: 'fake',
    chat: async () => ({
      text: 'ok',
      model: 'fake-model',
      stopReason: 'stop',
      refused: false,
      usedFallback: false,
      usage: { inputTokens: 600, outputTokens: 400 },
      latencyMs: 1,
    }),
  };

  it('counts every call and stops calling the provider when the budget is gone', async () => {
    let calls = 0;
    const counting: ChatProvider = { name: 'fake', chat: (r) => (calls++, fake.chat(r)) };
    const budget = new DailyTokenBudget(1500, fakeClock().now);
    const provider = budgetedChatProvider(counting, budget);
    await provider.chat({ messages: [] });
    await provider.chat({ messages: [] });
    await assert.rejects(provider.chat({ messages: [] }), BudgetExceededError);
    assert.equal(calls, 2); // the third call never reached the provider
    assert.equal(budget.status().used, 2000);
  });
});
