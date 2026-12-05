import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Run in an isolated temporary directory so SQLite & vault keys never touch repo state
const originalCwd = process.cwd();
const isolatedDir = fs.mkdtempSync(fileURLToPath(new URL('./.sec-', import.meta.url)));
process.chdir(isolatedDir);
delete process.env.PLATFORM_OWNER_EMAIL;
delete process.env.BOOTSTRAP_TOKEN;

after(() => {
  process.chdir(originalCwd);
  fs.rmSync(isolatedDir, { recursive: true, force: true });
});

const vault = await import('../server/cryptoVault.ts');
const sec = await import('../server/securityMiddleware.ts');
const rbac = await import('../server/rbacStore.ts');
const store = await import('../server/academicStore.ts');
const classroom = await import('../server/classroomStore.ts');

test('1. Anonymous remote bootstrap takeover is blocked & AES-256-GCM encryption at rest protects student/guardian PII on disk', () => {
  // Remote internet bot without setupToken MUST be blocked (AUTH-01 defense)
  const remoteBotAttempt = rbac.claimInitialPlatformAdmin({
    fullName: 'Remote Attacker',
    email: 'bot@evil.tld',
    password: 'StrongBotPassword123!',
    institutionName: 'Hijacked Tenant',
    clientIp: '203.0.113.42',
  });
  assert.equal(remoteBotAttempt.ok, false);
  assert.equal(remoteBotAttempt.status, 403);

  const boot = rbac.claimInitialPlatformAdmin({
    fullName: 'Dr. Karim Haddad',
    email: 'admin@uls.edu',
    password: 'StrongAdminPassword123!',
    institutionName: 'Université La Sagesse',
    institutionShortCode: 'ULS',
    institutionDomain: 'uls.edu',
    country: 'Lebanon',
    institutionType: 'university',
    clientIp: '127.0.0.1',
  });
  assert.equal(boot.ok, true);
  const ulsId = boot.institution.id;

  const profRes = rbac.createStaffAccountByAdmin(boot.identity, {
    institutionId: ulsId,
    email: 'prof.nassar@uls.edu',
    fullName: 'Dr. Rami Nassar',
    role: 'professor',
    temporaryPassword: 'TempProfPassword123!',
    mustChangePassword: false,
  });
  assert.equal(profRes.ok, true);

  const stuRes = rbac.createOrUpdateStudentByAdmin(boot.identity, ulsId, {
    studentId: '002026001',
    firstName: 'Nadia',
    lastName: 'Haddad',
    email: 'nadia.confidential.pii@uls.edu',
    guardianName: 'Samir Haddad Confidential',
    guardianEmail: 'samir.guardian.secret@uls.edu',
    temporaryPassword: 'StuPassword123!',
    mustChangePassword: false,
  });
  assert.equal(stuRes.ok, true);

  const course = store.createCourseRecord({
    ownerId: profRes.account.id,
    ownerName: profRes.account.fullName,
    courseInput: {
      institutionId: ulsId,
      institutionName: 'Université La Sagesse',
      courseCode: 'MGT 440',
      courseTitle: 'Entrepreneurship',
      academicTerm: 'Fall 2026',
      currentWeek: 5,
      totalWeeks: 15,
      clos: [{ id: 'CLO1', code: 'CLO1', officialWording: 'Foundations', shortDescription: 'Foundations', provenance: { sourceType: 'professor_manual' } }],
    },
  });

  store.enrollSingleStudent({
    courseId: course.id,
    professorUid: profRes.account.id,
    professorName: profRes.account.fullName,
    studentId: '002026001',
    firstName: 'Nadia',
    lastName: 'Haddad',
  });

  const ass = store.createOrUpdateAssessment({
    courseId: course.id,
    professorUid: profRes.account.id,
    professorName: profRes.account.fullName,
    assessment: {
      name: 'Midterm Exam',
      type: 'midterm',
      academicWeek: 5,
      items: [
        {
          id: 'ex1',
          numberLabel: 'Exercise 1',
          title: 'Venture Sizing',
          description: '',
          maxMarks: 10,
          chapterIds: [],
          outcomeMappings: [
            {
              id: 'm1',
              cloId: 'CLO1',
              allocatedMaxMarks: 10,
              measurementType: 'direct',
              approvalStatus: 'professor_approved',
              rationale: 'Direct',
            },
          ],
        },
      ],
    },
  }).assessment;

  const saveRes = store.saveGradesBatch({
    courseId: course.id,
    assessmentId: ass.id,
    professorUid: profRes.account.id,
    professorName: profRes.account.fullName,
    updates: [
      {
        studentUserId: stuRes.userId,
        overallComment: 'CONFIDENTIAL_MEDICAL_ACCOMMODATION_NOTE_9921',
        itemMarks: {
          ex1: { status: 'valid', earnedMarks: 9, comment: 'PRIVATE_ITEM_FEEDBACK_8812' },
        },
      },
    ],
  });
  assert.equal(saveRes.ok, true);
  store.setAssessmentReleaseStatus({
    courseId: course.id,
    assessmentId: ass.id,
    professorUid: profRes.account.id,
    professorName: profRes.account.fullName,
    releaseStatus: 'published',
  });

  // Scan every SQLite / WAL / SHM file in ./data to verify ZERO plaintext PII leakage on disk!
  const dataDir = path.join(isolatedDir, 'data');
  const dbFiles = fs.readdirSync(dataDir).filter((f) => f.includes('sqlite'));
  assert.ok(dbFiles.length >= 1, 'Expected SQLite database file on disk');
  for (const file of dbFiles) {
    const rawText = fs.readFileSync(path.join(dataDir, file)).toString('utf8');
    assert.equal(rawText.includes('nadia.confidential.pii@uls.edu'), false, `Plaintext student email leaked in ${file}`);
    assert.equal(rawText.includes('samir.guardian.secret@uls.edu'), false, `Plaintext guardian email leaked in ${file}`);
    assert.equal(rawText.includes('CONFIDENTIAL_MEDICAL_ACCOMMODATION_NOTE_9921'), false, `Plaintext overall comment leaked in ${file}`);
    assert.equal(rawText.includes('PRIVATE_ITEM_FEEDBACK_8812'), false, `Plaintext item comment leaked in ${file}`);
  }

  // Yet authorized in-memory student view decrypts feedback accurately
  const ws = store.getStudentCourseWorkspace(course.id, stuRes.userId);
  assert.equal(ws.myResults[0].overallComment, 'CONFIDENTIAL_MEDICAL_ACCOMMODATION_NOTE_9921');
  assert.equal(ws.myResults[0].items[0].comment, 'PRIVATE_ITEM_FEEDBACK_8812');
});

test('2. Formula injection neutralization & ZIP decompression bomb protection', () => {
  assert.equal(vault.sanitizeSpreadsheetCell('=CMD|\' /C calc\'!A0'), '\'=CMD|\' /C calc\'!A0');
  assert.equal(vault.sanitizeSpreadsheetCell('+HYPERLINK("http://evil.tld")'), '\'+HYPERLINK("http://evil.tld")');
  assert.equal(vault.sanitizeSpreadsheetCell('@SUM(A1:A10)'), '\'@SUM(A1:A10)');
  assert.equal(vault.sanitizeSpreadsheetCell('-12.5'), '-12.5');
  assert.equal(vault.sanitizeSpreadsheetCell(85), 85);

  // Truncated / malformed PK\x03\x04 archive must be rejected before XLSX/mammoth parsing
  const fakeZip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
  assert.throws(() => vault.validateZipArchiveSafety(fakeZip), /truncated|corrupt|malformed/i);
});

test('3. Hardcoded vendor Gmail backdoor is removed & multi-tenant boundaries block cross-tenant escalation', () => {
  // Unprovisioned external Gmail (including former hardcoded owner address) MUST be rejected
  const backdoorAttempt = rbac.resolveOrBootstrapGoogleStaff({
    email: 'wissam.j.boustany@gmail.com',
    emailVerified: true,
    displayName: 'External Unprovisioned',
  });
  assert.equal(backdoorAttempt.ok, false);

  const state = store.getAcademicStateInternal();
  const admin = Object.values(state.staffAccounts).find((s) => s.role === 'platform_admin');
  const adminPub = rbac.toPublicStaffAccount(admin);
  const profUls = Object.values(state.staffAccounts).find((s) => s.email === 'prof.nassar@uls.edu');
  const ulsCourse = Object.values(state.courses)[0];

  // Create second K-12 school tenant (CSJ) with colliding Student ID 002026001
  const csjRes = rbac.createInstitutionTenant(adminPub, {
    name: 'Collège Saint-Joseph',
    shortCode: 'CSJ',
    domain: 'csj.edu.lb',
    country: 'Lebanon',
    academicYear: '2026–2027',
    institutionType: 'school',
    termStructure: 'trimester_36w',
    minorPrivacyMode: true,
  });
  assert.equal(csjRes.ok, true);
  const csjId = csjRes.institution.id;

  const csjStuRes = rbac.createOrUpdateStudentByAdmin(adminPub, csjId, {
    studentId: '002026001',
    firstName: 'Sami',
    lastName: 'Boutros',
    temporaryPassword: 'SchoolPassword123!',
    mustChangePassword: false,
  });
  assert.equal(csjStuRes.ok, true);

  // MT-01: Professor in ULS attempts to PATCH course.institutionId to CSJ -> MUST stay ULS!
  const updatedCourse = store.updateCourseRecord(ulsCourse.id, profUls.id, profUls.fullName, {
    institutionId: csjId,
    ownerId: 'spoofed-owner',
  });
  assert.equal(updatedCourse.institutionId, ulsCourse.institutionId);
  assert.equal(updatedCourse.ownerId, profUls.id);

  // Course professor attempting to overwrite existing ULS student's configured password -> MUST fail!
  const ulsStudent = Object.values(state.studentsByUserId).find(
    (s) => s.institutionId === ulsCourse.institutionId && s.studentId === '002026001'
  );
  const pwHijack = store.setCourseStudentPassword({
    courseId: ulsCourse.id,
    professorUid: profUls.id,
    professorName: profUls.fullName,
    studentUserId: ulsStudent.userId,
    newPassword: 'HijackedPassword999!',
  });
  assert.equal(pwHijack.ok, false);

  // MT-02: Colliding Student ID '002026001' across ULS and CSJ
  // 1) Without institution selector -> returns ambiguous (never silently picks ULS or locks out CSJ!)
  const ambiguousLogin = store.authenticateStudentAccount({
    studentId: '002026001',
    password: 'SchoolPassword123!',
  });
  assert.ok(ambiguousLogin && 'ambiguous' in ambiguousLogin && ambiguousLogin.ambiguous === true);

  // 2) With institutionShortCode 'CSJ' -> authenticates Sami Boutros cleanly!
  const csjLogin = store.authenticateStudentAccount({
    studentId: '002026001',
    password: 'SchoolPassword123!',
    institutionShortCode: 'CSJ',
  });
  assert.ok(csjLogin && 'token' in csjLogin);
  assert.equal(csjLogin.identity.firstName, 'Sami');
  assert.equal(csjLogin.identity.institutionId, csjId);

  // 3) With institutionShortCode 'ULS' -> authenticates Nadia Haddad cleanly!
  const ulsLogin = store.authenticateStudentAccount({
    studentId: '002026001',
    password: 'StuPassword123!',
    institutionShortCode: 'ULS',
  });
  assert.ok(ulsLogin && 'token' in ulsLogin);
  assert.equal(ulsLogin.identity.firstName, 'Nadia');

  // MT-03: Suspending CSJ immediately invalidates Sami's active student token & blocks login with 403!
  const suspendRes = rbac.setInstitutionTenantStatus(adminPub, csjId, 'suspended');
  assert.equal(suspendRes.ok, true);
  assert.equal(store.verifyStudentAccountToken(csjLogin.token), null);
  const suspendedStuLogin = store.authenticateStudentAccount({
    studentId: '002026001',
    password: 'SchoolPassword123!',
    institutionShortCode: 'CSJ',
  });
  assert.ok(suspendedStuLogin && 'ok' in suspendedStuLogin && suspendedStuLogin.ok === false && suspendedStuLogin.status === 403);
  // Meanwhile ULS student token remains unaffected
  assert.notEqual(store.verifyStudentAccountToken(ulsLogin.token), null);

  // Reactivate CSJ
  rbac.setInstitutionTenantStatus(adminPub, csjId, 'active');
});

test('4. Parent/Guardian read-only portal isolation, Dean analytics oversight & GDPR Art. 17 erasure', () => {
  const state = store.getAcademicStateInternal();
  const admin = rbac.toPublicStaffAccount(
    Object.values(state.staffAccounts).find((s) => s.role === 'platform_admin')
  );
  const ulsCourse = Object.values(state.courses)[0];
  const profUls = Object.values(state.staffAccounts).find((s) => s.email === 'prof.nassar@uls.edu');
  const nadia = Object.values(state.studentsByUserId).find(
    (s) => s.institutionId === ulsCourse.institutionId && s.studentId === '002026001'
  );

  // Create a secret draft pop-quiz in ULS -> must NOT leak to Student schedule or Parent overview!
  store.createOrUpdateAssessment({
    courseId: ulsCourse.id,
    professorUid: profUls.id,
    professorName: profUls.fullName,
    assessment: {
      name: 'Secret Pop Quiz Draft',
      type: 'quiz',
      academicWeek: 9,
      status: 'draft',
      releaseStatus: 'draft',
      items: [{ id: 'pq1', numberLabel: 'Q1', title: 'Secret', description: '', maxMarks: 5, chapterIds: [], outcomeMappings: [] }],
    },
  });

  const stuWs = store.getStudentCourseWorkspace(ulsCourse.id, nadia.userId);
  assert.equal(
    stuWs.upcomingSchedule.some((a) => a.name.includes('Secret Pop Quiz')),
    false,
    'Private draft quiz must not leak to student upcoming schedule'
  );

  // Provision Academic Dean -> can view Institutional Analytics, cannot delete faculty
  const deanRes = rbac.createStaffAccountByAdmin(admin, {
    institutionId: ulsCourse.institutionId,
    email: 'dean@uls.edu',
    fullName: 'Dean Layla Khoury',
    role: 'academic_dean',
    temporaryPassword: 'DeanPassword123!',
    mustChangePassword: false,
  });
  assert.equal(deanRes.ok, true);
  const instOverview = rbac.getInstitutionalAnalyticsOverview(deanRes.account, ulsCourse.institutionId);
  assert.equal(instOverview.ok, true);
  assert.equal(instOverview.analytics.totalCourses, 1);
  assert.equal(instOverview.analytics.coursesWithPublishedGrades, 1);
  const deanDeleteAttempt = rbac.deleteStaffAccountByAdmin(deanRes.account, profUls.id);
  assert.equal(deanDeleteAttempt.ok, false);

  // Issue Parent/Guardian Access for Nadia
  const parentIssued = rbac.issueParentAccessByAdmin(admin, nadia.userId, {
    fullName: 'Samir Haddad',
    email: 'samir@uls.edu',
    relationship: 'Father',
  });
  assert.equal(parentIssued.ok, true);

  const parentAuth = store.authenticateParentGuardian({
    institutionShortCode: 'ULS',
    accessCodeId: parentIssued.guardian.accessCodeId,
    passcode: parentIssued.temporaryPasscode,
  });
  assert.ok(parentAuth && 'token' in parentAuth);

  const parentOverview = store.getParentPortalOverview(parentAuth.identity.id);
  assert.ok(parentOverview);
  assert.equal(parentOverview.children.length, 1);
  assert.equal(parentOverview.children[0].courseWorkspaces[0].myResults.length, 1);
  assert.equal(parentOverview.children[0].courseWorkspaces[0].myResults[0].percent, 90);
  assert.equal(
    parentOverview.children[0].courseWorkspaces[0].upcomingSchedule.some((a) =>
      a.name.includes('Secret Pop Quiz')
    ),
    false
  );

  // Export GDPR portability archive, then execute GDPR Art. 17 Right-to-Erasure
  const gdprExport = rbac.exportStudentGdprDataByAdmin(admin, nadia.userId);
  assert.equal(gdprExport.ok, true);
  assert.equal(gdprExport.exportPackage.profile.email, 'nadia.confidential.pii@uls.edu');

  const eraseRes = rbac.eraseStudentGdprByAdmin(admin, nadia.userId);
  assert.equal(eraseRes.ok, true);
  assert.equal(state.studentsByUserId[nadia.userId].firstName, 'Redacted');
  assert.equal(state.studentsByUserId[nadia.userId].email, undefined);
  // Parent token & student login immediately revoked after GDPR erasure
  assert.equal(store.verifyParentSessionToken(parentAuth.token), null);
  const postEraseLogin = store.authenticateStudentAccount({
    studentId: '002026001',
    password: 'StuPassword123!',
    institutionShortCode: 'ULS',
  });
  assert.ok(!postEraseLogin || ('ok' in postEraseLogin && postEraseLogin.ok === false));
});

test('5. NAT-safe per-account brute-force lockout & live quiz participant hijack defense', () => {
  // 8 failed attempts on student A locks ONLY student A, leaving student B on same IP unlocked
  for (let i = 0; i < 8; i++) {
    sec.recordAccountAuthFailure('student:inst-test:victim01');
  }
  assert.equal(sec.checkAccountLockout('student:inst-test:victim01').locked, true);
  assert.equal(sec.checkAccountLockout('student:inst-test:classmate02').locked, false);

  // Live quiz participant hijack defense: existingParticipantId WITHOUT matching rejoinToken must not hijack!
  const sess = classroom.createSessionRecord({
    ownerId: 'prof-live-1',
    ownerName: 'Prof Live',
    institutionId: 'inst-live',
    title: 'Security Quiz',
    subject: 'CS',
    topic: 'Auth',
    educationalLevel: 'University',
  });
  classroom.transitionTeacherSession({
    sessionId: sess.session.id,
    ownerId: 'prof-live-1',
    targetState: 'LOBBY',
  });

  const joined = classroom.joinSessionParticipant({
    code: sess.session.code,
    displayName: 'Alice',
  });
  assert.equal(joined.ok, true);
  assert.ok(joined.rejoinToken, 'Expected cryptographic rejoinToken on initial join');

  const hijackAttempt = classroom.joinSessionParticipant({
    code: sess.session.code,
    existingParticipantId: joined.participant.id,
    rejoinToken: 'forged-wrong-rejoin-token',
  });
  assert.equal(hijackAttempt.ok, false, 'Must reject participant rejoin without valid rejoinToken');

  const legitRejoin = classroom.joinSessionParticipant({
    code: sess.session.code,
    existingParticipantId: joined.participant.id,
    rejoinToken: joined.rejoinToken,
  });
  assert.equal(legitRejoin.ok, true);
  assert.equal(legitRejoin.participant.id, joined.participant.id);
});
