// Stage 3: the scroll story's household + milestones map onto revo-shaped person data.
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../js/engine-bridge.js';

const E = globalThis.SaffronEngine;
const strip = p => ({ ...p, profile_id: undefined, full_name: undefined });

test('story defaults (partner + 1 kid, home on, university on) equal the dependents=2 sample family', () => {
  const a = E.buildPerson({ age: 32, income: 1800000, dependents: 2 });
  const s = E.shape({ age: 32, dependents: 2 });
  const b = E.buildPerson({ age: 32, income: 1800000, household: s.household, milestones: s.milestones });
  assert.deepEqual(strip(b), strip(a));
  assert.deepEqual(s.household, { partner: true, kids: 1, parents: false });
  assert.equal(s.milestones.home.age, 50);
  assert.equal(s.milestones.university.age, 48);
});

test('household pills set spouse, children and parents', () => {
  const p = E.buildPerson({ age: 32, household: { partner: false, kids: 2, parents: true } });
  assert.equal(p.dependents.spouse, null);
  assert.equal(p.dependents.children.length, 2);
  assert.equal(p.dependents.parents.length, 1);
  assert.equal(p.marital_status, 'single');
  assert.equal(E.shape({ household: { partner: false, kids: 2, parents: true } }).dependents, 3);
});

test('dragging Home Keys later lengthens the loan; switching it off removes it', () => {
  const near = E.buildPerson({ age: 32, milestones: { home: { on: true, age: 45 } } });
  const far = E.buildPerson({ age: 32, milestones: { home: { on: true, age: 55 } } });
  assert.equal(near.liabilities[0].remaining_tenure_months, 13 * 12);
  assert.equal(far.liabilities[0].remaining_tenure_months, 23 * 12);
  assert.ok(far.liabilities[0].emi_inr < near.liabilities[0].emi_inr);
  assert.deepEqual(E.buildPerson({ age: 32, milestones: { home: { on: false } } }).liabilities, []);
});

test('University pin sets when the eldest child turns 18; off removes education goals', () => {
  const p = E.buildPerson({ age: 32, household: { partner: true, kids: 2 }, milestones: { university: { on: true, age: 40 } } });
  assert.deepEqual(p.dependents.children.map(c => c.age), [10, 6]);
  assert.deepEqual(p.goals.map(g => g.target_year), [2034, 2038]);
  const off = E.buildPerson({ age: 32, household: { partner: true, kids: 1 }, milestones: { university: { on: false } } });
  assert.equal(off.goals.length, 0);
});

test('Business pin adds a wealth_creation goal that raises the need and shows on the timeline', async () => {
  const base = { age: 32, income: 1800000, household: { partner: true, kids: 1 } };
  const a = await E.protection({ ...base, plan: 'return', riders: [] });
  const b = await E.protection({ ...base, milestones: { business: { on: true, age: 42 } }, plan: 'return', riders: [] });
  const goal = b.person.goals.find(g => g.goal_type === 'wealth_creation');
  assert.equal(goal.target_year, 2036);
  assert.ok(b.needs.gross_need > a.needs.gross_need);
  assert.ok(b.timeline.milestones.some(m => m.kind === 'goal' && m.age === 42));
  assert.deepEqual(b.story.milestones.business, { on: true, age: 42 });
});

test('pin ages are clamped to sensible ranges', () => {
  const s = E.shape({ age: 32, milestones: { home: { on: true, age: 99 }, university: { on: true, age: 10 }, business: { on: true, age: 80 } } });
  assert.equal(s.milestones.home.age, 65);
  assert.equal(s.milestones.university.age, 33);
  assert.equal(s.milestones.business.age, 60);
});
