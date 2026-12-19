// Spoken amounts and emails become what the form expects. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';

// just enough of a browser for the script to load (no speech recognition: no mics are added)
const node = () => ({ style: {}, dataset: {}, classList: { add() {}, toggle() {}, contains: () => false }, setAttribute() {}, append() {},
  addEventListener() {}, contains: () => false, set innerHTML(v) {}, hidden: false });
globalThis.window = globalThis;
globalThis.document = { createElement: node, body: node(), documentElement: { dataset: {}, clientWidth: 375 },
  addEventListener() {}, querySelectorAll: () => [] };
globalThis.Audio = class { play() { return Promise.resolve(); } pause() {} };
globalThis.addEventListener = () => {};
globalThis.matchMedia = () => ({ matches: false });
await import('../js/saffron-voice-tools.js');
const V = globalThis.SaffronVoiceTools;

test('spoken amounts in lakh and crore', () => {
  const cases = [
    ['12 lakh', 1200000], ['twelve lakhs', 1200000], ['1.5 crore', 15000000], ['one point five crore', 15000000],
    ['thirty five', 35], ['₹ 45,000', 45000], ['2 lakh 50 thousand', 250000], ['a lakh', 100000],
    ['one and a half lakh', 150000], ['12l', 1200000], ['5 cr', 50000000], ['twenty five thousand rupees', 25000],
    ['six hundred', 600], ['35 years', 35], ['50 percent', 50], ['१२ लाख', 1200000], ['2 करोड़', 20000000],
    ['3 లక్షలు', 300000], ['ten million', 10000000], ['80000', 80000],
  ];
  for (const [said, n] of cases) assert.equal(V.normalizeNumber(said), n, said);
});

test('no number heard gives null, not zero', () => {
  assert.equal(V.normalizeNumber('hello there'), null);
  assert.equal(V.normalizeNumber(''), null);
});

test('spoken email addresses', () => {
  assert.equal(V.normalizeEmail('Ravi dot Kumar at gmail dot com'), 'ravi.kumar@gmail.com');
  assert.equal(V.normalizeEmail('priya underscore 92 at yahoo dot co dot in'), 'priya_92@yahoo.co.in');
  assert.equal(V.normalizeEmail('anil at the rate outlook dot com'), 'anil@outlook.com');
});
