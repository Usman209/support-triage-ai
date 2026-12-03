// Central error handler: log the details on the server, return a safe JSON error to the client.
// Never send stack traces, SQL or provider messages to callers (they can leak internals).
import type { ErrorHandler } from 'hono';
import { BudgetExceededError } from '@sta/ai';

/** Errors from LLM/embedding SDKs carry an HTTP `status` from the upstream provider. */
function upstreamStatus(error: unknown): number | undefined {
  const status = (error as { status?: unknown })?.status;
  return typeof status === 'number' ? status : undefined;
}

export const errorHandler: ErrorHandler = (error, c) => {
  // Our own daily LLM budget (task 8.3): expected, so a short log line, not a stack trace.
  if (error instanceof BudgetExceededError) {
    console.warn(`[api] ${c.req.method} ${c.req.path}: ${error.message}`);
    return c.json(
      {
        error: 'budget_exceeded',
        message: 'The AI assistant has reached its daily limit. Please try again tomorrow.',
      },
      503,
    );
  }

  const status = upstreamStatus(error);
  console.error(`[api] ${c.req.method} ${c.req.path} failed:`, error);

  if (status === 429) {
    return c.json(
      { error: 'rate_limited', message: 'The AI provider is busy. Try again shortly.' },
      503,
    );
  }
  if (status !== undefined || /voyage|embedding/i.test(String(error))) {
    return c.json(
      { error: 'upstream_error', message: 'The AI provider failed. Try again later.' },
      502,
    );
  }
  return c.json({ error: 'internal_error', message: 'Something went wrong.' }, 500);
};
