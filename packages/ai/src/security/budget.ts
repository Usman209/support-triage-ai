// Daily LLM token budget (task 8.3). Every chat-provider call is counted; when today's total
// reaches DAILY_TOKEN_BUDGET, further calls fail fast with BudgetExceededError (the API answers
// 503) instead of hitting the provider's own limit, or a bill.
//
// Why tokens and not dollars? Groq's free tier is limited in tokens per day (200k for
// gpt-oss-120b). Keeping our budget below it leaves room for evals and avoids 429 errors for
// users. For a paid provider the same counter can be turned into dollars with a price table.
//
// In memory, per process: the count starts at 0 when the API restarts, and each eval script has
// its own count. Several replicas (task 9) would need a shared store (Redis or a DB table).
import type { ChatProvider, ChatRequest, ChatResult } from '../providers/types';

export class BudgetExceededError extends Error {
  readonly status = 503;
  constructor(
    readonly used: number,
    readonly limit: number,
  ) {
    super(`Daily LLM token budget reached (${used}/${limit} tokens). Try again tomorrow.`);
    this.name = 'BudgetExceededError';
  }
}

/** UTC day, e.g. "2026-12-03". The budget resets at midnight UTC (like most provider quotas). */
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export class DailyTokenBudget {
  private day = '';
  private used = 0;

  /** limit 0 = no budget (unlimited). */
  constructor(
    readonly limit: number,
    private readonly now: () => number = Date.now,
  ) {}

  private roll() {
    const today = dayOf(this.now());
    if (today !== this.day) {
      this.day = today;
      this.used = 0;
    }
  }

  /** Throws BudgetExceededError when today's budget is used up. Call BEFORE the LLM call. */
  assertAvailable(): void {
    this.roll();
    if (this.limit > 0 && this.used >= this.limit)
      throw new BudgetExceededError(this.used, this.limit);
  }

  /** Add the tokens of a finished call. */
  record(tokens: number): void {
    this.roll();
    this.used += tokens;
  }

  status() {
    this.roll();
    return { day: this.day, used: this.used, limit: this.limit };
  }
}

/** Wrap a chat provider so every call is checked against and counted in the budget. */
export function budgetedChatProvider(inner: ChatProvider, budget: DailyTokenBudget): ChatProvider {
  return {
    name: inner.name,
    async chat(request: ChatRequest): Promise<ChatResult> {
      budget.assertAvailable();
      const result = await inner.chat(request);
      budget.record(result.usage.inputTokens + result.usage.outputTokens);
      return result;
    },
  };
}
