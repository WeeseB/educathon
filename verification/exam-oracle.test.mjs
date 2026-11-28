import test from 'node:test';
import assert from 'node:assert/strict';

const question = (id, marks, minutes, allocation, overrides = {}) =>
  ({ id, marks, minutes, allocation, difficulty: 'easy', chapter: 'allowed', approved: true,
    used: false, archived: false, dependencies: [], ...overrides });
const base = [
  question('EX-012', 20, 15, { CLO2: 20 }),
  question('EX-037', 20, 15, { CLO4: 20 }),
  question('EX-024', 20, 15, { CLO5: 20 }),
  question('EX-051', 20, 20, { CLO7: 20 }),
  question('EX-063', 20, 15, { CLO2: 10, CLO7: 10 }),
];
const distractors = [
  question('used', 20, 15, { CLO2: 20 }, { used: true }),
  question('hard', 20, 15, { CLO2: 20 }, { difficulty: 'hard' }),
  question('outside', 20, 15, { CLO2: 20 }, { chapter: 'outside' }),
  question('unapproved', 20, 15, { CLO2: 20 }, { approved: false }),
  question('slow', 20, 91, { CLO2: 20 }),
];
const requirements = {
  marks: 100, minutes: 90, minimum: { CLO2: 1, CLO4: 1, CLO5: 1, CLO7: 1 },
  mandatory: [], excluded: [],
};

// Reference only. Enumerates all subsets and retains witnesses meeting every hard constraint.
function enumerate(bank, rules = requirements) {
  const solutions = [];
  for (let mask = 0; mask < 2 ** bank.length; mask++) {
    const selected = bank.filter((_, i) => Math.floor(mask / 2 ** i) % 2);
    const ids = selected.map(q => q.id);
    if (new Set(ids).size !== ids.length || !rules.mandatory.every(id => ids.includes(id))) continue;
    if (selected.some(q => !q.approved || q.used || q.archived || q.chapter !== 'allowed' ||
      q.difficulty !== 'easy' || !Number.isFinite(q.minutes) || rules.excluded.includes(q.id) ||
      !q.dependencies.every(dep => ids.includes(dep)))) continue;
    const marks = selected.reduce((sum, q) => sum + q.marks, 0);
    const duration = selected.reduce((sum, q) => sum + q.minutes, 0);
    const allocation = {};
    for (const q of selected) {
      for (const [id, amount] of Object.entries(q.allocation)) allocation[id] = (allocation[id] ?? 0) + amount;
    }
    if (marks === rules.marks && duration <= rules.minutes &&
      Object.entries(rules.minimum).every(([id, amount]) => (allocation[id] ?? 0) >= amount)) {
      solutions.push({ ids, marks, duration, allocation });
    }
  }
  return solutions;
}

test('exhaustive reference finds the unique 100-mark, 80-minute exam among 1,024 subsets', () => {
  const bank = [...base, ...distractors];
  const expected = [{ ids: base.map(q => q.id), marks: 100, duration: 80,
    allocation: { CLO2: 30, CLO4: 20, CLO5: 20, CLO7: 30 } }];
  assert.deepEqual(enumerate(bank), expected);
  assert.deepEqual(enumerate(bank), expected);
});

test('exhaustive reference proves the eight bounded infeasible scenarios', () => {
  const checks = [
    [base.map(q => ({ ...q, marks: 19 })), requirements],
    [base.filter(q => q.id !== 'EX-037'), requirements],
    [base, { ...requirements, minimum: { CLO2: 51, CLO4: 50 } }],
    [base, { ...requirements, minutes: 79 }],
    [[...base, ...distractors], { ...requirements, mandatory: ['outside'] }],
    [[...base, question('oversize', 101, 10, {})], { ...requirements, mandatory: ['oversize'] }],
    [base.map(q => ({ ...q, used: true })), requirements],
    [[{ ...base[0], dependencies: ['missing'] }, ...base.slice(1)], requirements],
  ];
  for (const [bank, rules] of checks) assert.equal(enumerate(bank, rules).length, 0);
});
