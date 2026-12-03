// Tests on the real app (task 8.4 / 8.5): public routes, login required elsewhere, and the
// security headers on every response. /health needs no database; no request reaches an LLM.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { app } from './app';

describe('security headers (task 8.5)', () => {
  it('are on every response', async () => {
    const res = await app.request('/health');
    const h = (name: string) => res.headers.get(name);
    assert.equal(h('X-Content-Type-Options'), 'nosniff');
    assert.equal(h('X-Frame-Options'), 'SAMEORIGIN');
    assert.match(h('Content-Security-Policy') ?? '', /default-src 'none'/);
    assert.match(h('Content-Security-Policy') ?? '', /frame-ancestors 'none'/);
    assert.equal(h('Referrer-Policy'), 'no-referrer');
    assert.equal(h('Cross-Origin-Resource-Policy'), 'same-origin');
    assert.equal(h('X-Powered-By'), null);
  });

  it('are also on error responses (401)', async () => {
    const res = await app.request('/approvals');
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff');
  });
});

describe('public vs protected routes (task 8.4)', () => {
  it('/ and /health need no login', async () => {
    assert.equal((await app.request('/')).status, 200);
    assert.equal((await app.request('/health')).status !== 401, true);
  });

  it('everything else needs a token', async () => {
    for (const [method, path] of [
      ['POST', '/chat'],
      ['GET', '/approvals'],
      ['GET', '/tickets/SAMPLE-001'],
      ['POST', '/tickets/SAMPLE-001/triage'],
    ] as const) {
      const res = await app.request(path, { method });
      assert.equal(res.status, 401, `${method} ${path}`);
    }
  });
});
