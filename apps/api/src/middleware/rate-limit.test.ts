// API test for the rate-limit middleware and the budget error (task 8.3). Uses app.request(),
// so no server, no database and no LLM are needed.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Hono } from 'hono';
import { BudgetExceededError, SlidingWindowLimiter } from '@sta/ai';
import { errorHandler } from './error-handler';
import { rateLimit } from './rate-limit';

function testApp(limit: number) {
  const app = new Hono();
  app.onError(errorHandler);
  // In tests there is no socket, so the key comes from a test header.
  app.use(
    '*',
    rateLimit(new SlidingWindowLimiter(limit), (c) => c.req.header('x-test-client') ?? 'x'),
  );
  app.get('/ping', (c) => c.json({ ok: true }));
  app.get('/llm', () => {
    throw new BudgetExceededError(150_000, 150_000);
  });
  return app;
}

describe('rateLimit middleware', () => {
  it('returns 429 with Retry-After once a client is over the limit', async () => {
    const app = testApp(2);
    const ask = () => app.request('/ping', { headers: { 'x-test-client': 'a' } });
    assert.equal((await ask()).status, 200);
    const second = await ask();
    assert.equal(second.headers.get('RateLimit-Remaining'), '0');
    const third = await ask();
    assert.equal(third.status, 429);
    assert.ok(Number(third.headers.get('Retry-After')) > 0);
    assert.equal(((await third.json()) as { error: string }).error, 'rate_limited');
  });

  it('other clients are not affected', async () => {
    const app = testApp(1);
    await app.request('/ping', { headers: { 'x-test-client': 'a' } });
    const other = await app.request('/ping', { headers: { 'x-test-client': 'b' } });
    assert.equal(other.status, 200);
  });
});

describe('error handler: daily budget', () => {
  it('maps BudgetExceededError to 503 budget_exceeded with a friendly message', async () => {
    const res = await testApp(10).request('/llm');
    assert.equal(res.status, 503);
    const body = (await res.json()) as { error: string; message: string };
    assert.equal(body.error, 'budget_exceeded');
    assert.match(body.message, /daily limit/);
  });
});
