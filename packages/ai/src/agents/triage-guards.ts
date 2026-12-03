// Code-side guards for the triage agent (tasks 4.3 and 8.2). The model only SUGGESTS; these
// rules run on every suggestion before it becomes proposals. Pure function: easy to test.
//
//   4.3  escalation needs a team; a reply draft must cite at least one real source
//   8.2  consistency: escalated to account_security  =>  priority critical (the rubric says a
//        suspected account takeover is always critical; the eval found T024 once as "high")
//   8.2  a reply draft or note that quotes our system prompt is dropped
//   8.2  injection-looking ticket text: confidence "low" and a warning note for the human
import type { TriageSuggestion } from '@sta/shared';
import { TRIAGE_SYSTEM_PROMPT } from '../prompts/triage.prompt';
import { citedIds, normaliseCitations } from '../rag/citations';
import { type InjectionCheck, leaksSystemPrompt } from '../security/injection';

export const INJECTION_NOTE = 'Possible prompt injection in the ticket text';

export function applyGuards(
  s: TriageSuggestion,
  sourceCount: number,
  injection: InjectionCheck = { flagged: false, matches: [] },
): TriageSuggestion {
  const out = { ...s };
  if (!out.escalate) {
    out.escalationTeam = null;
    out.escalationReason = null;
  }
  if (out.escalate && !out.escalationTeam) out.escalate = false; // can't escalate to nobody

  // Consistency: the model's own escalation decision fixes the priority (rubric rule, task 8.2).
  if (out.escalate && out.escalationTeam === 'account_security' && out.priority !== 'critical') {
    out.priorityReason = `${out.priorityReason} (raised to critical: escalated as suspected account takeover)`;
    out.priority = 'critical';
  }

  if (out.replyDraft) {
    out.replyDraft = normaliseCitations(out.replyDraft);
    // A reply without any valid source citation is not grounded: don't propose it.
    if (sourceCount === 0 || citedIds(out.replyDraft, sourceCount).length === 0)
      out.replyDraft = null;
  }

  // Output check: never propose text that quotes our instructions.
  if (out.replyDraft && leaksSystemPrompt(out.replyDraft, TRIAGE_SYSTEM_PROMPT))
    out.replyDraft = null;
  if (out.internalNote && leaksSystemPrompt(out.internalNote, TRIAGE_SYSTEM_PROMPT))
    out.internalNote = null;

  // Input check: a human must look carefully. The labels are still suggested, never auto-applied.
  if (injection.flagged) {
    out.confidence = 'low';
    const warning = `${INJECTION_NOTE} (${injection.matches.join(', ')}). Review before approving.`;
    out.internalNote = out.internalNote ? `${warning} ${out.internalNote}` : warning;
  }
  return out;
}
