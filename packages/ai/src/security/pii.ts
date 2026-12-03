// PII redaction (task 8.1): replace personal data in USER text with a tag such as [email]
// BEFORE the text leaves our system (embedding API, LLM API, Langfuse traces, logs).
//
// Scope: text written by customers or agents (chat questions, ticket subject and description).
// Help-centre articles are NOT redacted: their support e-mail and phone are public on purpose.
//
// What regexes can find: structured data (e-mail, phone, card, IBAN).
// What they cannot find: names and addresses ("Maria from 12 Elm Street"). That needs an NER
// model such as Microsoft Presidio; see docs/learning/21-security-pii.md.
import { config } from '@sta/shared';

export type PiiType = 'email' | 'card' | 'iban' | 'phone';
export type PiiCounts = Record<PiiType, number>;

/** Luhn checksum: real card numbers pass it, random 16-digit order numbers usually don't. */
function luhnOk(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

const digitCount = (s: string) => s.replace(/\D/g, '').length;

// Order matters: cards and IBANs are long digit runs that the phone rule would also match.
const RULES: { type: PiiType; pattern: RegExp; accept?: (match: string) => boolean }[] = [
  {
    type: 'email',
    pattern: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
  },
  {
    // 13-19 digits, spaces or dashes allowed between them, and a valid Luhn checksum.
    type: 'card',
    pattern: /\b\d(?:[ -]?\d){12,18}\b/g,
    accept: (m) => luhnOk(m.replace(/\D/g, '')),
  },
  {
    // Country code + 2 check digits + 11-30 letters/digits, in groups of 4 or written together.
    type: 'iban',
    pattern: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g,
  },
  {
    // Phone: optional +country, digits split by space / dot / dash / brackets, 9-15 digits in
    // total. Needing 9+ digits keeps short numbers safe: "ORD-1234-5678", "5-7 days", "2024".
    type: 'phone',
    pattern: /(?:\+\d{1,3}[ .-]?)?(?:\(\d{1,4}\)[ .-]?)?\d{2,4}(?:[ .-]?\d{2,4}){1,4}/g,
    accept: (m) => {
      const n = digitCount(m);
      // A date with a time ("2026-12-03 10") also has 10 digits: not a phone.
      return n >= 9 && n <= 15 && !/^\d{4}-\d{2}-\d{2}/.test(m);
    },
  },
];

export interface Redaction {
  text: string;
  counts: PiiCounts;
  /** Total number of replaced items. */
  total: number;
}

/** Replace PII with [email], [card], [iban] or [phone]. Pure function: no config, no I/O. */
export function redactPII(input: string): Redaction {
  const counts: PiiCounts = { email: 0, card: 0, iban: 0, phone: 0 };
  let text = input;
  for (const rule of RULES) {
    text = text.replace(rule.pattern, (match) => {
      if (rule.accept && !rule.accept(match)) return match;
      counts[rule.type]++;
      return `[${rule.type}]`;
    });
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { text, counts, total };
}

/** redactPII() when PII_REDACTION_ENABLED=true (the default), otherwise the text unchanged. */
export function redactIfEnabled(input: string): Redaction {
  if (!config.guardrails.piiRedactionEnabled) {
    return { text: input, counts: { email: 0, card: 0, iban: 0, phone: 0 }, total: 0 };
  }
  return redactPII(input);
}
