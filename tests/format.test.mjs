import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const F = createRequire(import.meta.url)('../js/saffron-format.js');

test('Indian grouping', () => {
  assert.equal(F.group(999), '999');
  assert.equal(F.group(1000), '1,000');
  assert.equal(F.group(100000), '1,00,000');
  assert.equal(F.group(12345678), '1,23,45,678');
  assert.equal(F.inr(10000000), '₹1,00,00,000');
});

test('short and words', () => {
  assert.equal(F.short(10500000), '₹1.05 Cr');
  assert.equal(F.short(1800000), '₹18 L');
  assert.equal(F.short(4500), '₹4,500');
  assert.equal(F.words(1800000), '₹18 lakh');
  assert.equal(F.words(25000000), '₹2.5 crore');
});

test('as-typed formatting keeps the caret after the same digit', () => {
  assert.deepEqual(F.asTyped('1800000', 7), { text: '18,00,000', caret: 9 });
  // typing a 5 between "1," and "8": "1,58,00,000" → caret stays right after the 5
  const r = F.asTyped('1,58,00,000'.replace(/,/g, ''), 2);
  assert.equal(r.text, '1,58,00,000');
  assert.equal(r.text.slice(0, r.caret).replace(/,/g, ''), '15');
  assert.deepEqual(F.asTyped('abc', 3), { text: '', caret: 0 });
  assert.equal(F.parse('₹ 12,34,567'), 1234567);
  assert.equal(F.parse(''), null);
});
