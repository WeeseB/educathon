import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCourseAnalytics, computeStudentAssessmentTotal } from '../src/lib/outcomeEngine.ts';

const mapping = (cloId, allocatedMaxMarks) =>
  ({ cloId, allocatedMaxMarks, approvalStatus: 'professor_approved', measurementType: 'direct' });
const item = (id, maxMarks, outcomeMappings = [mapping('CLO2', maxMarks)]) =>
  ({ id, numberLabel: id, maxMarks, outcomeMappings });
const assessment = (id, items, academicWeek = 1) =>
  ({ id, name: id, items, academicWeek, version: 1, releaseStatus: 'published', createdAt: '2026-01-01' });
const mark = (earnedMarks, status = earnedMarks === 0 ? 'zero' : 'valid') => ({ earnedMarks, status });
const grade = (assessmentId, itemMarks, studentUserId = 's0', assessmentVersion = 1) =>
  ({ assessmentId, studentUserId, assessmentVersion, itemMarks });
const enrol = (studentUserId, status = 'active') => ({ studentUserId, studentId: studentUserId, status });

function analytics(assessments, grades, { enrolments = [enrol('s0')], policy = {}, ...extra } = {}) {
  return computeCourseAnalytics({
    course: {
      clos: ['CLO2', 'CLO3', 'CLO5', 'CLO7'].map(id => ({ id, code: id })),
      programmeOutcomes: [], outcomeGroups: [], cloPloAlignments: [], chapters: [],
      attainmentPolicy: {
        individualThresholdPercent: 70, cohortTargetPercent: 75, aggregationMethod: 'points_weighted',
        absentHandling: 'exclude_from_attainment_report_participation',
        assessmentWeightsByAssessmentId: {}, ...policy,
      },
    },
    enrolments, studentsByUserId: {}, assessments, grades, ...extra,
  });
}

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10,
  `Expected ${expected}, got ${actual}`);
const clo = (snapshot, id = 'CLO2') => snapshot.studentSummaries.s0.cloMap[id];

test('37/50, decimal, zero, maximum, missing and participation statuses', () => {
  const exam = assessment('a', [item('q1', 10), item('q2', 20), item('q3', 20)]);
  const total = (marks, status = 'active') => computeStudentAssessmentTotal(exam, grade('a', marks), status);
  assert.deepEqual(total({ q1: mark(8), q2: mark(12), q3: mark(17) }),
    { earnedMarks: 37, maxMarks: 50, percent: 74, status: 'graded' });
  const { percent, ...decimal } = total({ q1: mark(8.5), q2: mark(0), q3: mark(20) });
  assert.deepEqual(decimal, { earnedMarks: 28.5, maxMarks: 50, status: 'graded' });
  near(percent, 57);
  assert.deepEqual(total({ q1: mark(8) }), { earnedMarks: 8, maxMarks: 10, percent: 80, status: 'partial' });
  for (const status of ['absent', 'exempt', 'not_graded', 'withdrawn']) {
    const result = total({ q1: mark(null, status) });
    assert.equal(result.status, status);
    assert.equal(result.percent, null);
  }
  assert.equal(total({ q1: mark(8) }, 'withdrawn').status, 'withdrawn');
});

test('full precision, insufficient evidence and monotonicity across every quarter-point', () => {
  const exam = assessment('a', [item('q1', 10), item('q2', 20)]);
  near(clo(analytics([exam], [grade('a', { q1: mark(8), q2: mark(15) })])).latestPercent, 230 / 3);
  assert.equal(clo(analytics([exam], [])).hasInsufficientEvidence, true);
  assert.equal(clo(analytics([exam], [])).latestPercent, null);
  let previous = -1;
  for (let quarters = 0; quarters <= 40; quarters++) {
    const score = clo(analytics([exam], [grade('a', { q1: mark(quarters / 4), q2: mark(15) })])).latestPercent;
    assert.ok(score >= previous && score <= 100);
    previous = score;
  }
});

test('latest versus cumulative and independently configured outcome weights', () => {
  const first = { ...assessment('a', [item('q', 10)]), courseWeightPercent: 90 };
  const second = { ...assessment('b', [item('q', 10)], 2), courseWeightPercent: 10 };
  const history = clo(analytics([second, first], [grade('a', { q: mark(4) }), grade('b', { q: mark(8) })]));
  assert.deepEqual(history.assessmentHistory.map(row => row.percent), [40, 80]);
  assert.deepEqual([history.latestPercent, history.cumulativePercent, history.improvementDeltaPoints,
    history.meetsThresholdOnLatest, history.meetsThresholdOnCumulative], [80, 60, 40, true, false]);
  second.items = [item('q', 30)];
  const grades = [grade('a', { q: mark(8) }), grade('b', { q: mark(15) })];
  near(clo(analytics([first, second], grades)).cumulativePercent, 57.5);
  const weighted = analytics([first, second], grades, { policy: {
    aggregationMethod: 'assessment_weighted', assessmentWeightsByAssessmentId: { a: 1, b: 3 },
  } });
  near(clo(weighted).cumulativePercent, 57.5); // Here 1:3 happens to equal the points ratio.
  const equal = analytics([first, second], grades, { policy: {
    aggregationMethod: 'assessment_weighted', assessmentWeightsByAssessmentId: { a: 1, b: 1 },
  } });
  near(clo(equal).cumulativePercent, 65);
});

test('undifferentiated 13/20 must leave both CLOs without direct or approved estimated evidence', () => {
  const exam = assessment('a', [item('q', 20, [mapping('CLO2', 12), mapping('CLO3', 8)])]);
  const snapshot = analytics([exam], [grade('a', { q: mark(13) })]);
  assert.deepEqual(['CLO2', 'CLO3'].map(id => clo(snapshot, id).latestPercent), [null, null]);
});

test('separate 9/12 and 4/8 scored items yield 13/20, 75% and 50%', () => {
  const exam = assessment('a', [item('q2', 12), item('q3', 8, [mapping('CLO3', 8)])]);
  const record = grade('a', { q2: mark(9), q3: mark(4) });
  const snapshot = analytics([exam], [record]);
  assert.equal(computeStudentAssessmentTotal(exam, record, 'active').earnedMarks, 13);
  assert.deepEqual(['CLO2', 'CLO3'].map(id => clo(snapshot, id).latestPercent), [75, 50]);
});

test('a newer assessment version must not reinterpret an older grade', () => {
  const record = grade('a', { q: mark(8) });
  const v1 = assessment('a', [item('q', 10)]);
  const v2 = { ...assessment('a', [item('q', 20)]), version: 2 };
  assert.equal(clo(analytics([v1], [record])).latestPercent, 80);
  const reinterpreted = clo(analytics([v2], [record]));
  assert.notEqual(reinterpreted.latestPercent, 40);
});

test('invalid stored marks must not become valid academic results', () => {
  const exam = assessment('a', [item('q', 10)]);
  const percentages = [-1, 11].map(value => computeStudentAssessmentTotal(exam,
    grade('a', { q: mark(value) }), 'active').percent);
  assert.deepEqual(percentages, [null, null]);
});

test('duplicate grade records cannot make official results depend on input order', () => {
  const exam = assessment('a', [item('q', 10)]);
  const grades = [grade('a', { q: mark(4) }), grade('a', { q: mark(8) })];
  assert.equal(clo(analytics([exam], grades)).latestPercent, clo(analytics([exam], [...grades].reverse())).latestPercent);
});

test('cohort threshold includes 70%, excludes missing/absent/exempt/withdrawn and handles membership changes', () => {
  const exam = assessment('a', [item('q', 100)]);
  const scores = [95, 90, 85, 80, 75, 70, 65, 60, 55, 40];
  const roster = [...scores.map((_, i) => enrol('s' + i)), enrol('missing'), enrol('absent'),
    enrol('exempt'), enrol('withdrawn', 'withdrawn')];
  const records = [...scores.map((n, i) => grade('a', { q: mark(n) }, 's' + i)),
    grade('a', { q: mark(null, 'absent') }, 'absent'), grade('a', { q: mark(null, 'exempt') }, 'exempt'),
    grade('a', { q: mark(100) }, 'withdrawn')];
  const cohort = (enrolments, grades = records) => analytics([exam], grades, { enrolments }).cloSummaries[0];
  const all = cohort(roster);
  assert.deepEqual([all.eligibleAssessedCount, all.studentsMeetingLatestThreshold, all.studentsBelowLatestThreshold,
    all.latestCohortAttainmentPercent, all.statusCode], [10, 6, 4, 60, 'below_target']);
  assert.equal(cohort(roster.slice(0, 6)).latestCohortAttainmentPercent, 100);
  assert.equal(cohort(roster.slice(6, 10)).latestCohortAttainmentPercent, 0);
  assert.equal(cohort([]).latestCohortAttainmentPercent, null);
  near(cohort(roster.filter(e => e.studentUserId !== 's9')).latestCohortAttainmentPercent, 200 / 3);
});

test('individual rubric provides 80%, 75%, 80% and the assessment total is 35/45', (t) => {
  const exam = { ...assessment('p', []), type: 'project', maxMarks: 45 };
  const scores = [8, 15, 12];
  const criteria = [10, 20, 15].map((maxMarks, i) =>
    ({ id: 'c' + i, maxMarks, cloIds: [['CLO2'], ['CLO5'], ['CLO7']][i], weightPercent: [20, 50, 30][i] }));
  const rubric = { assessmentId: 'p', approvalStatus: 'approved', criteria };
  const evaluation = { assessmentId: 'p', targetType: 'individual', studentUserId: 's0',
    criterionScores: Object.fromEntries(scores.map((awardedMarks, i) => ['c' + i, { awardedMarks }])) };
  const result = analytics([exam], [], { rubrics: [rubric], rubricEvaluations: [evaluation] });
  assert.deepEqual(['CLO2', 'CLO5', 'CLO7'].map(id => clo(result, id).latestPercent), [80, 75, 80]);
  const { earnedMarks, percent } = result.studentSummaries.s0.assessmentScores[0];
  t.diagnostic(`Rubric assessment total actual marks ${earnedMarks}, percent ${percent}`);
  assert.equal(earnedMarks, 35);
  near(percent, 700 / 9);
});

test('shared group marks do not directly establish individual threshold attainment', () => {
  const exam = assessment('p', []);
  const rubric = { assessmentId: 'p', approvalStatus: 'approved',
    criteria: [{ id: 'c', maxMarks: 10, cloIds: ['CLO2'] }] };
  const evaluation = { assessmentId: 'p', targetType: 'group', groupMemberUserIds: ['s0', 's1'],
    criterionScores: { c: { awardedMarks: 8 } } };
  const result = analytics([exam], [], { enrolments: [enrol('s0'), enrol('s1')],
    rubrics: [rubric], rubricEvaluations: [evaluation] });
  assert.equal(clo(result).hasGroupEvidence, true);
  assert.equal(result.cloSummaries[0].studentsMeetingLatestThreshold, 0);
});
