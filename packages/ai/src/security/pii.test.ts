// Offline tests for PII redaction (task 8.1). Two halves matter equally:
// personal data MUST be replaced, and normal support text MUST stay as it is
// (a redactor that eats order numbers or "5-7 days" breaks the product).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { redactPII } from './pii';

const r = (text: string) => redactPII(text).text;

describe('redactPII: replaces personal data', () => {
  it('e-mail addresses', () => {
    assert.equal(r('Write to jane.doe+shop@example.co.uk please'), 'Write to [email] please');
  });

  it('phone numbers in common formats', () => {
    assert.equal(r('Call me on +44 20 7946 0958'), 'Call me on [phone]');
    assert.equal(r('my number is (555) 123-4567'), 'my number is [phone]');
    assert.equal(r('mobile 0300-1234567'), 'mobile [phone]');
    assert.equal(r('tel: +1.415.555.0132'), 'tel: [phone]');
  });

  it('card numbers that pass the Luhn check', () => {
    assert.equal(r('card 4111 1111 1111 1111 was charged'), 'card [card] was charged');
    assert.equal(r('5500-0000-0000-0004'), '[card]');
  });

  it('IBANs', () => {
    assert.equal(r('IBAN GB82 WEST 1234 5698 7654 32 please'), 'IBAN [iban] please');
    assert.equal(r('DE89370400440532013000'), '[iban]');
  });

  it('counts what it replaced', () => {
    const out = redactPII('a@b.com, c@d.org, +44 20 7946 0958');
    assert.deepEqual(out.counts, { email: 2, card: 0, iban: 0, phone: 1 });
    assert.equal(out.total, 3);
  });
});

describe('redactPII: keeps normal support text', () => {
  const keep = [
    'Refunds arrive in 5-7 business days.',
    'Order ORD-1234-5678 has not arrived.',
    'I bought it on 2026-12-03 10:30 and it broke.',
    'The Dell XPS 15 with 32 GB RAM and firmware 2.1.0',
    'It is now 30 cheaper, can I get 80% back?',
    'Ticket #48213 is still open.',
  ];
  for (const text of keep) {
    it(`unchanged: "${text}"`, () => assert.equal(r(text), text));
  }

  it('a 16-digit number that fails the Luhn check is not a card', () => {
    assert.equal(r('tracking 1234 5678 9012 3456'), 'tracking 1234 5678 9012 3456');
  });
});
