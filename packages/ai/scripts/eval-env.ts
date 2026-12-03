// Eval-only model override (task 7.4). Import this FIRST in an eval script, before anything that
// loads config, so the override is in place when config reads the environment.
//
//   pnpm eval:triage --provider anthropic                     Claude Haiku 5.5 for this run only
//   pnpm eval:triage --provider anthropic --model claude-sonnet-5-5
//   pnpm eval:chat   --model openai/gpt-oss-20b               another model on the same provider
//
// It only changes THIS process. The app (.env, pnpm dev:api) keeps its own provider (Groq).
// The flags are removed from process.argv, so the runner's own argument parsing never sees them.
// This is the one place outside config.ts allowed to touch process.env (see eslint.config.mjs).

const DEFAULT_MODEL: Record<string, string> = {
  anthropic: 'claude-haiku-5-5', // cheapest Claude model: about $0.02 for a full chat + triage run
  groq: 'openai/gpt-oss-120b',
};

function takeFlag(name: string): string | undefined {
  const at = process.argv.indexOf(name);
  if (at < 0) return undefined;
  const value = process.argv[at + 1];
  if (!value || value.startsWith('--')) throw new Error(`${name} needs a value`);
  process.argv.splice(at, 2);
  return value;
}

const provider = takeFlag('--provider');
const model = takeFlag('--model') ?? (provider ? DEFAULT_MODEL[provider] : undefined);

if (provider) process.env.LLM_PROVIDER = provider;
if (model) {
  // Both tiers, so every LLM call in the run uses the chosen model.
  process.env.MODEL_CHAT = model;
  process.env.MODEL_CHEAP = model;
}
if (provider || model) {
  console.log(
    `eval override: provider=${provider ?? '(from .env)'} model=${model ?? '(from .env)'} (this run only)`,
  );
}

export {};
