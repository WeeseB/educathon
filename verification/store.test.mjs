import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';

// The store chooses its data file at import time. Give it a fresh directory.
const original = process.cwd();
const isolated = mkdtempSync(fileURLToPath(new URL('./.store-', import.meta.url)));
process.chdir(isolated);
after(() => {
  process.chdir(original);
  rmSync(isolated, { recursive: true });
});
const store = await import('../server/academicStore.ts');
const actor = { professorUid: 'verify-owner', professorName: 'Synthetic verifier' };

function fixture() {
  const course = store.createCourseRecord({
    ownerId: actor.professorUid, ownerName: actor.professorName,
    courseInput: {
      institutionId: 'verify', courseCode: 'VERIFY', currentWeek: 1, totalWeeks: 15,
      chapters: [], clos: [{ id: 'c1', code: 'CLO1' }, { id: 'c2', code: 'CLO2' }],
      programmeOutcomes: [], outcomeGroups: [], cloPloAlignments: [],
      attainmentPolicy: {
        individualThresholdPercent: 70, cohortTargetPercent: 75, aggregationMethod: 'points_weighted',
        assessmentWeightsByAssessmentId: {}, absentHandling: 'exclude_from_attainment_report_participation',
      },
    },
  });
  const common = { ...actor, courseId: course.id };
  const assessment = store.createOrUpdateAssessment({
    ...common, assessment: { name: 'Synthetic Test', items: [
      { id: 'q1', numberLabel: 'Q1', maxMarks: 10, outcomeMappings: [
        { cloId: 'c1', allocatedMaxMarks: 10, approvalStatus: 'professor_approved', measurementType: 'direct' },
      ] },
      { id: 'q2', numberLabel: 'Q2', maxMarks: 20, outcomeMappings: [] },
      { id: 'q3', numberLabel: 'Q3', maxMarks: 20, outcomeMappings: [] },
    ] },
  }).assessment;
  const student = (studentId) => store.enrollSingleStudent({
    ...common, studentId, firstName: 'Synthetic', lastName: studentId,
  }).student.userId;
  return { ...common, assessmentId: assessment.id, first: student('001'), second: student('002') };
}

const header = ['Student_ID', 'Q1 [q1]', 'Q2 [q2]', 'Q3 [q3]', 'Total'];
function workbook(rows, configure = () => {}) {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(book, sheet, 'Grades');
  configure(book, sheet);
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
}
const preview = (f, fileBuffer) => store.previewGradeImport({ ...f, fileBuffer });
const commit = (f, rows) => store.commitGradeImport({
  ...f, rows, fileName: 'synthetic.xlsx', allowOverwriteExisting: false,
});
const valid = (earnedMarks) => ({ status: 'valid', earnedMarks });
const save = (f, ...updates) => store.saveGradesBatch({ ...f, updates });

test('XLSX preserves string IDs and separates zero, blank, decimals and bad records', () => {
  const f = fixture();
  const result = preview(f, workbook([header, ['001', 8, 12, 17, 99], ['002', 0, '', 17.5],
    ['002', 1], ['999', 1], ['', 1], ['001', 'oops'], ['001', -1], ['001', 11]]));
  assert.deepEqual(result.rows.map(row => row.status),
    ['valid', 'valid', 'duplicate_row', 'unknown_student', 'invalid', 'invalid', 'invalid', 'invalid']);
  const [first, second] = result.rows;
  assert.deepEqual([first.studentId, first.calculatedTotal, first.totalMismatch], ['001', 37, true]);
  assert.deepEqual(Object.values(second.parsedMarks).map(x => [x.status, x.earnedMarks]),
    [['zero', 0], ['not_graded', null], ['valid', 17.5]]);
  assert.equal(commit(f, result.rows).importAudit.recordsImported, 2);
});

test('CSV must preserve leading zeros in student IDs', () => {
  const f = fixture();
  const result = preview(f, Buffer.from('Student_ID,Q1 [q1],Q2 [q2],Q3 [q3],Total\r\n001,8,12,17,37\r\n'));
  assert.deepEqual([result.rows[0].studentId, result.rows[0].status], ['001', 'valid']);
});

test('duplicate exercise headers must invalidate the row instead of counting both values', () => {
  const f = fixture();
  const result = preview(f, workbook([['Student_ID', 'Q1 [q1]', 'Q1 [q1]'], ['001', 3, 8]]));
  assert.equal(result.rows[0].status, 'invalid',
    JSON.stringify({ status: result.rows[0].status, total: result.rows[0].calculatedTotal,
      storedQ1: result.rows[0].parsedMarks.q1.earnedMarks }));
});

test('unknown columns, maximum in header, formulas, empty and multiple worksheets', (t) => {
  const f = fixture();
  const result = preview(f, workbook([['Student_ID', 'Q1 [q1] (/99)', 'Unmapped'], ['001', 8, 3]],
    (book, sheet) => {
      sheet.B2.f = '4+4';
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([header, ['002', 8, 12, 17]]), 'Other');
    }));
  assert.deepEqual(result.unmatchedColumns, ['Unmapped']);
  assert.equal(result.rows.length, 1);
  t.diagnostic(`cached formula and inconsistent header maximum: ${result.rows[0].status}, total ${result.rows[0].calculatedTotal}`);
  assert.equal(preview(f, workbook([header])).rows.length, 0);
});

test('existing grade conflicts require approval at preview and again at commit', () => {
  const f = fixture();
  const data = workbook([header, ['001', 8, 12, 17]]);
  const old = preview(f, data);
  assert.equal(save(f, { studentUserId: f.first, itemMarks: { q1: valid(2) } }).ok, true);
  const fresh = preview(f, data);
  assert.equal(fresh.rows[0].status, 'warning_overwrite');
  assert.equal(commit(f, fresh.rows).ok, false);
  assert.equal(commit(f, old.rows).ok, false, 'Stale preview overwrote a newly saved grade');
});

test('a late invalid mark leaves no earlier write in a rejected batch', () => {
  const f = fixture();
  const result = save(f, { studentUserId: f.first, itemMarks: { q1: valid(8) } },
    { studentUserId: f.second, itemMarks: { q1: valid(11) } });
  assert.equal(result.ok, false);
  const fresh = preview(f, workbook([header, ['001', 4, 12, 17]]));
  assert.equal(fresh.rows[0].status, 'valid', 'Failed batch left a grade visible in memory');
});

test('professor analytics, published student data and Excel agree on overlapping evidence', () => {
  const f = fixture();
  assert.equal(save(f, { studentUserId: f.first,
    itemMarks: { q1: valid(8), q2: valid(12), q3: valid(17) } }).ok, true);
  const score = (published) => store.getCourseAnalytics(f.courseId, published).studentSummaries[f.first];
  assert.equal(score(true).assessmentScores.length, 0);
  const released = store.setAssessmentReleaseStatus({ ...f, releaseStatus: 'published' });
  assert.equal(released.releaseStatus, 'published');
  assert.deepEqual(score(true).assessmentScores, score(false).assessmentScores);
  assert.equal(score(true).assessmentScores[0].percent, 74);
  assert.equal(score(true).cloMap.c1.latestPercent, 80);
  const file = store.exportCourseReportXlsx({ courseId: f.courseId, anonymized: true });
  const book = XLSX.read(file, { type: 'buffer' });
  const [, available, missing] = XLSX.utils.sheet_to_json(book.Sheets.CLO_Attainment, { header: 1 });
  assert.deepEqual(available.slice(5, 11), [1, 0, 1, 100, 100, 75]);
  assert.deepEqual(missing.slice(5, 11), [0, 0, 0, 'N/A', 'N/A', 75]);
});
