// Full live eval with gates (task 7.4): the chat set, then the triage set, each with --gate.
// Uses real LLM and embedding calls (about 93k Groq tokens, roughly half the free daily limit).
// Exit code 1 if any gate fails, so you can run it before merging a prompt or model change.
// Usage: pnpm eval                          app's provider (Groq)
//        pnpm eval --provider anthropic     both runs use Claude Haiku 5.5 (paid, ~$0.02)
import { spawnSync } from 'node:child_process';

const extra = process.argv.slice(2); // e.g. --provider anthropic --model claude-haiku-5-5
const results: { suite: string; ok: boolean }[] = [];

for (const suite of ['eval:chat', 'eval:triage']) {
  console.log(`\n=== pnpm ${suite} --gate ${extra.join(' ')}`);
  // shell: true so "pnpm" (pnpm.cmd on Windows) is found on every OS.
  const run = spawnSync('pnpm', [suite, '--gate', ...extra], { stdio: 'inherit', shell: true });
  results.push({ suite, ok: run.status === 0 });
}

console.log('\n=== eval summary');
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.suite}`);
if (results.some((r) => !r.ok)) process.exitCode = 1;
