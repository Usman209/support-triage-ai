// Per-client rate limit (task 8.3): at most RATE_LIMIT_PER_MINUTE requests per client per minute.
// Over the limit -> 429 with a Retry-After header, before any database or LLM work.
//
// Who is "the client"? The socket address, EXCEPT when the request comes from our own web server
// on this machine (loopback): the Next.js proxy forwards the browser's address in
// X-Forwarded-For, and only then do we trust that header. A header from any other caller is
// ignored, because anyone can fake it. Since task 8.4 a signed-in user is keyed by the user id
// (better than an address: an office shares one address, one person can switch networks).
import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context, MiddlewareHandler } from 'hono';
import { SlidingWindowLimiter } from '@sta/ai';
import { config } from '@sta/shared';

const LOOPBACK = /^(127\.|::1$|::ffff:127\.)/;

export function clientKey(c: Context): string {
  const user = c.get('user');
  if (user && user.id !== 'dev') return `user:${user.id}`;
  let remote = 'unknown';
  try {
    remote = getConnInfo(c).remote.address ?? 'unknown';
  } catch {
    // app.request() in tests has no socket
  }
  const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
  return LOOPBACK.test(remote) && forwarded ? forwarded : remote;
}

export function rateLimit(
  limiter = new SlidingWindowLimiter(config.limits.rateLimitPerMinute),
  keyOf: (c: Context) => string = clientKey,
): MiddlewareHandler {
  return async (c, next) => {
    const decision = limiter.check(keyOf(c));
    c.header('RateLimit-Limit', String(decision.limit));
    c.header('RateLimit-Remaining', String(decision.remaining));
    if (!decision.allowed) {
      c.header('Retry-After', String(decision.retryAfterSeconds));
      return c.json(
        {
          error: 'rate_limited',
          message: `Too many requests. Try again in ${decision.retryAfterSeconds} s.`,
          retryAfterSeconds: decision.retryAfterSeconds,
        },
        429,
      );
    }
    await next();
  };
}
