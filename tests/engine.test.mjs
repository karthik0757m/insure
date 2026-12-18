// Checks the mock engine against revo's published benchmarks (../revo/HANDOFF.md §3).
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../js/engine-bridge.js';

const E = globalThis.SaffronEngine;
const ARJUN = E.ARJUN;

test('Arjun: gross need ₹1,46,20,048 and a ₹1.1 Cr gap', async () => {
  const n = await E.calculateNeeds({ person: ARJUN });
  assert.equal(n.gross_need, 14620048);
  assert.equal(n.existing_cover, 3000000);
  assert.equal(n.gap, 11000000);
});

test('Arjun: Kesaro Term ₹1.1 Cr for 28 years is ₹1,077/month', async () => {
  const q = await E.quote({ person: ARJUN, product_id: 'PRD-X4CBUF', sum_assured: 11000000, term: 28 });
  assert.equal(q.total_instalment, 1077);
});

test('Official benchmark: 30, male, non-smoker, ₹1 Cr, 30 years, with ADB = ₹914 + ₹131', async () => {
  const person = { ...ARJUN, age: 30 };
  const q = await E.quote({ person, product_id: 'PRD-X4CBUF', sum_assured: 10000000, term: 30,
    riders: [{ rider_id: 'RDR-LUR23D', sa: 5000000 }] });
  assert.equal(q.base_instalment, 914);
  assert.equal(q.riders[0].instalment, 131);
  assert.equal(q.total_instalment, 1045);
});

test('Band edge: ₹50 L costs less than ₹49 L on Kesaro Term at 28 years', async () => {
  const at = sa => E.quote({ person: ARJUN, product_id: 'PRD-X4CBUF', sum_assured: sa, term: 28 });
  assert.equal((await at(4900000)).total_instalment, 528);
  assert.equal((await at(5000000)).total_instalment, 514);
});

test('Arjun timeline: loan ₹5.8 L at 49, paid off at 50, goal at 48, child 25 at 55, ends at 85', async () => {
  const t = await E.lifeTimeline({ person: ARJUN, basket: [{ product_name: 'Saffron Kesaro Term', product_type: 'Term Life', sum_assured: 11000000, policy_term: 28 }] });
  const at = a => t.snapshots.find(s => s.age === a);
  assert.equal(t.start, 32);
  assert.equal(t.end, 85);
  assert.equal(Math.round(at(49).liabilities / 100000), 6);   // ₹5.8 L, shown rounded to lakhs
  assert.equal(at(50).liabilities, 0);
  const kinds = Object.fromEntries(t.milestones.map(m => [m.kind, m.age]));
  assert.equal(kinds.loan, 50);
  assert.equal(kinds.goal, 48);
  assert.equal(kinds.child, 55);
  assert.equal(kinds.retire, 60);
  assert.equal(at(40).cover, 14000000);
  assert.equal(at(60).cover, 0);
});

test('Hero defaults reproduce Arjun exactly', async () => {
  const p = E.buildPerson({ age: 32, income: 1800000, dependents: 2 });
  const strip = ({ profile_id, full_name, ...rest }) => rest;
  assert.deepEqual(strip(p), strip(ARJUN));
});

test('protection(): Kesaro Return adds the zero-cost exit milestone at the end of the term', async () => {
  const v = await E.protection({ age: 32, income: 1800000, dependents: 2, plan: 'return', riders: [] });
  assert.equal(v.plan.product_name, 'Saffron Kesaro Return');
  assert.equal(v.plan.sum_assured, 11000000);
  const exit = v.timeline.milestones.find(m => m.kind === 'exit');
  assert.equal(exit.age, 32 + v.quote.policy_term);
  assert.equal(exit.amount, v.quote.base_instalment * 12 * v.quote.policy_term);
  assert.ok(v.quote.total_instalment > 1077 * 1.5, 'premium-back cover costs well above plain term');
});

test('protection(): Kesaro Return above entry age 55 falls back to pure term with a note', async () => {
  const v = await E.protection({ age: 58, income: 1800000, dependents: 1, plan: 'return', riders: [] });
  assert.equal(v.plan?.product_name ?? 'Saffron Kesaro Term', 'Saffron Kesaro Term');
  assert.ok(v.notes.some(n => n.includes('entry ages up to 55')));
  assert.ok(!v.timeline.milestones.some(m => m.kind === 'exit'));
});

test('Riders reprice and stay within revo caps; ATPD is not offered on Kesaro Return', async () => {
  const base = await E.protection({ age: 32, income: 1800000, dependents: 2, plan: 'term', riders: [] });
  const all = await E.protection({ age: 32, income: 1800000, dependents: 2, plan: 'term',
    riders: ['RDR-LUR23D', 'RDR-I0Q2E6', 'RDR-GRH8AS', 'RDR-XBHTE9'] });
  assert.equal(all.riderError, null);
  assert.ok(all.quote.total_instalment > base.quote.total_instalment);
  const ret = await E.protection({ age: 32, income: 1800000, dependents: 2, plan: 'return', riders: ['RDR-I0Q2E6'] });
  assert.ok(!ret.quote.riders.some(r => r.rider_id === 'RDR-I0Q2E6'));
});

test('Every age 18–60 and income band prices without throwing', async () => {
  for (const plan of ['term', 'return']) for (let age = 18; age <= 60; age += 3)
    for (const income of [300000, 1800000, 10000000]) for (const dependents of [0, 2, 4]) {
      const v = await E.protection({ age, income, dependents, plan, riders: ['RDR-LUR23D', 'RDR-GRH8AS', 'RDR-XBHTE9'] });
      assert.ok(v.timeline.snapshots.length > 0);
    }
});

test('Indian digit grouping', () => {
  assert.equal(E.inr(11000000), '1,10,00,000');
  assert.equal(E.inr(1077), '1,077');
});
