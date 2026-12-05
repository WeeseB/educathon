import type {
  AssessmentCloScore,
  AssessmentItem,
  AssessmentRubric,
  CloStatusCode,
  CohortCloSummary,
  CourseAnalyticsSnapshot,
  CourseAssessment,
  CourseEnrolment,
  CourseRecord,
  EvidenceContribution,
  ProgrammeOutcomeContribution,
  RubricEvaluationRecord,
  StudentAssessmentGrade,
  StudentCloSummary,
  StudentProfile,
} from '../types/academic.ts';

export function roundDisplay(value: number | null, decimals = 1): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/**
 * Validates that an assessment item's approved outcome mappings do not
 * double-count marks beyond the exercise's maximum available marks.
 */
export function validateItemMappingAllocation(item: AssessmentItem): {
  valid: boolean;
  totalAllocated: number;
  maxMarks: number | null;
  error?: string;
} {
  const approved = (item.outcomeMappings ?? []).filter((m) => m.approvalStatus === 'professor_approved');
  if (
    approved.some(
      (m) =>
        typeof m.allocatedMaxMarks !== 'number' ||
        !Number.isFinite(m.allocatedMaxMarks) ||
        m.allocatedMaxMarks < 0
    )
  ) {
    return {
      valid: false,
      totalAllocated: 0,
      maxMarks: item.maxMarks,
      error: `Item "${item.numberLabel}" contains an invalid negative or non-numeric mark allocation.`,
    };
  }
  const totalAllocated = approved.reduce((sum, m) => sum + (m.allocatedMaxMarks || 0), 0);
  if (item.maxMarks === null || item.maxMarks <= 0) {
    return {
      valid: approved.length === 0,
      totalAllocated,
      maxMarks: item.maxMarks,
      error:
        approved.length > 0
          ? `Item "${item.numberLabel}" has no confirmed maximum mark yet.`
          : undefined,
    };
  }
  if (totalAllocated > item.maxMarks + 1e-6) {
    return {
      valid: false,
      totalAllocated,
      maxMarks: item.maxMarks,
      error: `Allocated marks (${totalAllocated}) exceed maximum marks (${item.maxMarks}) on ${item.numberLabel}. Double counting is not allowed.`,
    };
  }
  return { valid: true, totalAllocated, maxMarks: item.maxMarks };
}

function resolveAssessmentItemsForGrade(
  assessment: CourseAssessment,
  grade: StudentAssessmentGrade | undefined
): { items: AssessmentItem[]; versionUsed: number; versionMismatchUnresolved: boolean } {
  if (
    grade &&
    typeof grade.assessmentVersion === 'number' &&
    typeof assessment.version === 'number' &&
    grade.assessmentVersion !== assessment.version
  ) {
    const snapshot = assessment.versionSnapshots?.[grade.assessmentVersion];
    if (snapshot && Array.isArray(snapshot.items)) {
      return {
        items: snapshot.items,
        versionUsed: snapshot.version ?? grade.assessmentVersion,
        versionMismatchUnresolved: false,
      };
    }
    return {
      items: [],
      versionUsed: grade.assessmentVersion,
      versionMismatchUnresolved: true,
    };
  }
  return {
    items: assessment.items ?? [],
    versionUsed: assessment.version ?? 1,
    versionMismatchUnresolved: false,
  };
}

function compareTimestampStrings(a: string, b: string): number {
  if (a === b) return 0;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
    return ta < tb ? -1 : 1;
  }
  return a < b ? -1 : 1;
}

function canonicalGradeSignature(g: StudentAssessmentGrade): string {
  const itemMarks = g.itemMarks ?? {};
  const sortedKeys = Object.keys(itemMarks).sort();
  const normalizedEntries = sortedKeys.map((k) => {
    const entry = itemMarks[k];
    const normalizedMarks =
      typeof entry?.earnedMarks === 'number' && Number.isFinite(entry.earnedMarks)
        ? entry.earnedMarks === 0
          ? 0
          : entry.earnedMarks
        : null;
    return [k, entry?.status ?? null, normalizedMarks];
  });
  return JSON.stringify({
    assessmentVersion: typeof g.assessmentVersion === 'number' ? g.assessmentVersion : null,
    entries: normalizedEntries,
  });
}

function indexGradesDeterministically(grades: StudentAssessmentGrade[]): {
  gradeIndex: Map<string, StudentAssessmentGrade>;
  ambiguousGradeKeys: Set<string>;
} {
  const grouped = new Map<string, StudentAssessmentGrade[]>();
  for (const g of grades) {
    const key = `${g.assessmentId}::${g.studentUserId}`;
    const list = grouped.get(key);
    if (list) {
      list.push(g);
    } else {
      grouped.set(key, [g]);
    }
  }

  const gradeIndex = new Map<string, StudentAssessmentGrade>();
  const ambiguousGradeKeys = new Set<string>();

  for (const [key, group] of grouped.entries()) {
    if (group.length === 1) {
      gradeIndex.set(key, group[0]);
      continue;
    }

    const allHaveTimestamps = group.every(
      (g) => typeof g.updatedAt === 'string' && g.updatedAt.trim().length > 0
    );

    let candidates = group;
    if (allHaveTimestamps) {
      let latestTs = group[0].updatedAt.trim();
      for (let i = 1; i < group.length; i++) {
        const ts = group[i].updatedAt.trim();
        if (compareTimestampStrings(ts, latestTs) > 0) {
          latestTs = ts;
        }
      }
      candidates = group.filter((g) => compareTimestampStrings(g.updatedAt.trim(), latestTs) === 0);
      if (candidates.length === 1) {
        gradeIndex.set(key, candidates[0]);
        continue;
      }
    }

    const firstSig = canonicalGradeSignature(candidates[0]);
    const allIdentical = candidates.every((c) => canonicalGradeSignature(c) === firstSig);
    if (allIdentical) {
      gradeIndex.set(key, candidates[0]);
    } else {
      ambiguousGradeKeys.add(key);
    }
  }

  return { gradeIndex, ambiguousGradeKeys };
}

function canonicalRubricEvalSignature(ev: RubricEvaluationRecord, studentUserId: string): string {
  const scores = ev.criterionScores ?? {};
  const sortedKeys = Object.keys(scores).sort();
  const normalizedEntries = sortedKeys.map((k) => {
    const entry = scores[k];
    const normalizedAward =
      typeof entry?.awardedMarks === 'number' && Number.isFinite(entry.awardedMarks)
        ? entry.awardedMarks === 0
          ? 0
          : entry.awardedMarks
        : null;
    return [k, normalizedAward];
  });
  const indivContrib =
    ev.targetType === 'group' && ev.individualContributionMarks
      ? ev.individualContributionMarks[studentUserId] ?? null
      : null;
  return JSON.stringify({
    targetType: ev.targetType,
    groupName: ev.groupName ?? null,
    indivContrib,
    entries: normalizedEntries,
  });
}

function resolveRubricEvalCandidates(
  group: RubricEvaluationRecord[],
  studentUserId: string
): RubricEvaluationRecord | undefined {
  if (group.length === 0) return undefined;
  if (group.length === 1) return group[0];

  const allHaveTimestamps = group.every(
    (ev) => typeof ev.updatedAt === 'string' && ev.updatedAt.trim().length > 0
  );
  let candidates = group;
  if (allHaveTimestamps) {
    let latestTs = group[0].updatedAt.trim();
    for (let i = 1; i < group.length; i++) {
      const ts = group[i].updatedAt.trim();
      if (compareTimestampStrings(ts, latestTs) > 0) {
        latestTs = ts;
      }
    }
    candidates = group.filter((ev) => compareTimestampStrings(ev.updatedAt.trim(), latestTs) === 0);
    if (candidates.length === 1) return candidates[0];
  }

  const firstSig = canonicalRubricEvalSignature(candidates[0], studentUserId);
  const allIdentical = candidates.every(
    (c) => canonicalRubricEvalSignature(c, studentUserId) === firstSig
  );
  return allIdentical ? candidates[0] : undefined;
}

function indexRubricEvaluationsDeterministically(
  rubricEvaluations: RubricEvaluationRecord[]
): Map<string, RubricEvaluationRecord> {
  const indivByKey = new Map<string, { studentUserId: string; list: RubricEvaluationRecord[] }>();
  const groupByKey = new Map<string, { studentUserId: string; list: RubricEvaluationRecord[] }>();

  for (const ev of rubricEvaluations) {
    if (ev.targetType === 'individual' && ev.studentUserId) {
      const key = `${ev.assessmentId}::${ev.studentUserId}`;
      const bucket = indivByKey.get(key);
      if (bucket) bucket.list.push(ev);
      else indivByKey.set(key, { studentUserId: ev.studentUserId, list: [ev] });
    } else if (ev.targetType === 'group' && Array.isArray(ev.groupMemberUserIds)) {
      for (const memberUid of ev.groupMemberUserIds) {
        const key = `${ev.assessmentId}::${memberUid}`;
        const bucket = groupByKey.get(key);
        if (bucket) bucket.list.push(ev);
        else groupByKey.set(key, { studentUserId: memberUid, list: [ev] });
      }
    }
  }

  const resolved = new Map<string, RubricEvaluationRecord>();
  const allKeys = new Set<string>([...indivByKey.keys(), ...groupByKey.keys()]);
  for (const key of allKeys) {
    const indivBucket = indivByKey.get(key);
    if (indivBucket) {
      const winner = resolveRubricEvalCandidates(indivBucket.list, indivBucket.studentUserId);
      if (winner) resolved.set(key, winner);
      continue;
    }
    const grpBucket = groupByKey.get(key);
    if (grpBucket) {
      const winner = resolveRubricEvalCandidates(grpBucket.list, grpBucket.studentUserId);
      if (winner) resolved.set(key, winner);
    }
  }
  return resolved;
}

/**
 * Computes an individual student's total earned marks & percentage on one assessment,
 * strictly distinguishing valid marks, explicit zero, absent, exempt, not_graded, and withdrawn,
 * and supporting approved rubric evaluations while rejecting out-of-range stored marks.
 */
export function computeStudentAssessmentTotal(
  assessment: CourseAssessment,
  grade: StudentAssessmentGrade | undefined,
  enrolmentStatus: CourseEnrolment['status'],
  rubric?: AssessmentRubric,
  rubricEval?: RubricEvaluationRecord
): {
  earnedMarks: number | null;
  maxMarks: number;
  percent: number | null;
  status: 'graded' | 'partial' | 'absent' | 'exempt' | 'not_graded' | 'withdrawn';
} {
  const { items: resolvedItems, versionMismatchUnresolved } = resolveAssessmentItemsForGrade(
    assessment,
    grade
  );
  const itemsForMax = versionMismatchUnresolved ? (assessment.items ?? []) : resolvedItems;
  const validMaxItems = itemsForMax.filter((i) => typeof i.maxMarks === 'number' && i.maxMarks > 0);
  const approvedRubric = rubric && rubric.approvalStatus === 'approved' ? rubric : undefined;
  const validCriteria = approvedRubric
    ? (approvedRubric.criteria ?? []).filter((c) => typeof c.maxMarks === 'number' && c.maxMarks > 0)
    : [];

  const fullItemMax = validMaxItems.reduce((sum, i) => sum + (i.maxMarks ?? 0), 0);
  const fullRubricMax = validCriteria.reduce((sum, c) => sum + c.maxMarks, 0);
  const fullMax = fullItemMax + fullRubricMax;

  if (enrolmentStatus === 'withdrawn') {
    return { earnedMarks: null, maxMarks: fullMax, percent: null, status: 'withdrawn' };
  }

  const validItems = versionMismatchUnresolved
    ? []
    : resolvedItems.filter((i) => typeof i.maxMarks === 'number' && i.maxMarks > 0);

  if ((!grade || validItems.length === 0) && (!approvedRubric || !rubricEval || validCriteria.length === 0)) {
    return { earnedMarks: null, maxMarks: fullMax, percent: null, status: 'not_graded' };
  }

  let earned = 0;
  let eligibleMax = 0;
  let gradedCount = 0;
  let gradedCriteriaCount = 0;
  let absentCount = 0;
  let exemptCount = 0;

  if (grade && validItems.length > 0) {
    for (const item of validItems) {
      const entry = grade.itemMarks?.[item.id];
      const itemMax = item.maxMarks ?? 0;
      if (!entry || entry.status === 'not_graded') {
        continue;
      }
      if (entry.status === 'absent') {
        absentCount += 1;
        continue;
      }
      if (entry.status === 'exempt') {
        exemptCount += 1;
        continue;
      }
      if (entry.status === 'withdrawn') {
        return { earnedMarks: null, maxMarks: fullMax, percent: null, status: 'withdrawn' };
      }
      if (entry.status === 'zero') {
        gradedCount += 1;
        eligibleMax += itemMax;
        earned += 0;
        continue;
      }
      if (entry.status === 'valid' && typeof entry.earnedMarks === 'number' && Number.isFinite(entry.earnedMarks)) {
        if (entry.earnedMarks < 0 || entry.earnedMarks > itemMax) {
          // Reject out-of-range corrupted stored marks rather than clamping into valid scores
          continue;
        }
        gradedCount += 1;
        eligibleMax += itemMax;
        earned += entry.earnedMarks;
      }
    }
  }

  if (approvedRubric && rubricEval && validCriteria.length > 0) {
    for (const criterion of validCriteria) {
      const scoreRec = rubricEval.criterionScores?.[criterion.id];
      if (!scoreRec || typeof scoreRec.awardedMarks !== 'number' || !Number.isFinite(scoreRec.awardedMarks)) {
        continue;
      }
      if (scoreRec.awardedMarks < 0 || scoreRec.awardedMarks > criterion.maxMarks) {
        continue;
      }
      gradedCriteriaCount += 1;
      eligibleMax += criterion.maxMarks;
      earned += scoreRec.awardedMarks;
    }
  }

  const totalGradedUnits = gradedCount + gradedCriteriaCount;
  const totalGradableUnits = validItems.length + validCriteria.length;

  if (totalGradedUnits === 0) {
    if (absentCount > 0) return { earnedMarks: null, maxMarks: fullMax, percent: null, status: 'absent' };
    if (exemptCount > 0) return { earnedMarks: null, maxMarks: fullMax, percent: null, status: 'exempt' };
    return { earnedMarks: null, maxMarks: fullMax, percent: null, status: 'not_graded' };
  }

  const percent = eligibleMax > 0 ? (earned / eligibleMax) * 100 : null;
  const allAccounted = totalGradedUnits + exemptCount === totalGradableUnits;
  return {
    earnedMarks: earned,
    maxMarks: eligibleMax,
    percent,
    status: allAccounted ? 'graded' : 'partial',
  };
}

/**
 * Deterministic Course Learning Outcome Attainment Engine.
 * Retains full floating-point precision internally; callers round for presentation only.
 * Never delegates mathematical scoring to AI.
 */
export function computeCourseAnalytics(params: {
  course: CourseRecord;
  enrolments: CourseEnrolment[];
  studentsByUserId: Record<string, StudentProfile>;
  assessments: CourseAssessment[];
  grades: StudentAssessmentGrade[];
  rubrics?: AssessmentRubric[];
  rubricEvaluations?: RubricEvaluationRecord[];
  formativeEvidenceByStudentClo?: Record<
    string,
    Record<string, { earnedMarks: number; maxMarks: number; sessionCount: number }>
  >;
  /** When true (student view), restricts ALL evidence strictly to published assessments. */
  publishedOnly?: boolean;
}): CourseAnalyticsSnapshot {
  const {
    course,
    enrolments,
    studentsByUserId,
    assessments,
    grades,
    rubrics = [],
    rubricEvaluations = [],
    formativeEvidenceByStudentClo,
    publishedOnly = false,
  } = params;

  const rawPolicy = course.attainmentPolicy as Partial<CourseRecord['attainmentPolicy']> | undefined;
  const policy: CourseRecord['attainmentPolicy'] = {
    version: rawPolicy?.version ?? 1,
    individualThresholdPercent:
      rawPolicy && 'individualThresholdPercent' in rawPolicy
        ? (rawPolicy.individualThresholdPercent ?? null)
        : 70,
    individualThresholdSource: rawPolicy?.individualThresholdSource ?? 'Default threshold (70%)',
    cohortTargetPercent:
      rawPolicy && 'cohortTargetPercent' in rawPolicy
        ? (rawPolicy.cohortTargetPercent ?? null)
        : 75,
    aggregationMethod: rawPolicy?.aggregationMethod ?? 'points_weighted',
    assessmentWeightsByAssessmentId: rawPolicy?.assessmentWeightsByAssessmentId ?? {},
    absentHandling: rawPolicy?.absentHandling ?? 'exclude_from_attainment_report_participation',
    reassessmentPolicy: rawPolicy?.reassessmentPolicy ?? 'track_both_latest_and_cumulative',
    includeFormativeQuizzesInSummative: rawPolicy?.includeFormativeQuizzesInSummative ?? false,
    programmeAggregationConfigured: rawPolicy?.programmeAggregationConfigured ?? false,
    programmeAggregationFormulaNote: rawPolicy?.programmeAggregationFormulaNote,
    updatedAt: rawPolicy?.updatedAt ?? '',
  };
  const eligibleAssessments = [...assessments]
    .filter((a) => (!publishedOnly ? true : a.releaseStatus === 'published'))
    .sort((a, b) => {
      if (a.academicWeek !== b.academicWeek) return (a.academicWeek ?? 0) - (b.academicWeek ?? 0);
      const da = a.actualDate || a.plannedDate || a.createdAt || '';
      const db = b.actualDate || b.plannedDate || b.createdAt || '';
      return da.localeCompare(db);
    });

  // Order-independent duplicate grade resolution
  const { gradeIndex } = indexGradesDeterministically(grades);

  // Index rubrics by assessmentId
  const rubricByAssessmentId = new Map<string, AssessmentRubric>();
  for (const r of rubrics) {
    if (r.approvalStatus === 'approved') {
      rubricByAssessmentId.set(r.assessmentId, r);
    }
  }

  // Index rubric evaluations per assessment & student (order-independent, individual > group)
  const rubricEvalByAssessmentStudent = indexRubricEvaluationsDeterministically(rubricEvaluations);

  const activeEnrolments = enrolments.filter((e) => e.status === 'active');
  const withdrawnEnrolments = enrolments.filter((e) => e.status === 'withdrawn');
  const inactiveEnrolments = enrolments.filter((e) => e.status === 'inactive');

  // 1. Compute per-student assessment totals and per-student CLO attainment
  const studentSummaries: CourseAnalyticsSnapshot['studentSummaries'] = {};

  for (const enrol of enrolments) {
    const profile = studentsByUserId[enrol.studentUserId];
    const fullName = profile ? `${profile.firstName} ${profile.lastName}`.trim() : enrol.studentId;

    const assessmentScores = eligibleAssessments.map((assessment) => {
      const grade = gradeIndex.get(`${assessment.id}::${enrol.studentUserId}`);
      const rubric = rubricByAssessmentId.get(assessment.id);
      const rubricEval = rubricEvalByAssessmentStudent.get(`${assessment.id}::${enrol.studentUserId}`);
      const computed = computeStudentAssessmentTotal(
        assessment,
        grade,
        enrol.status,
        rubric,
        rubricEval
      );
      return {
        assessmentId: assessment.id,
        assessmentName: assessment.name,
        academicWeek: assessment.academicWeek,
        releaseStatus: assessment.releaseStatus,
        earnedMarks: computed.earnedMarks,
        maxMarks: computed.maxMarks,
        percent: computed.percent,
        status: computed.status,
      };
    });

    const cloMap: Record<string, StudentCloSummary> = {};

    for (const clo of course.clos) {
      const assessmentHistory: AssessmentCloScore[] = [];

      if (enrol.status !== 'withdrawn') {
        for (const assessment of eligibleAssessments) {
          const contributions: EvidenceContribution[] = [];
          const grade = gradeIndex.get(`${assessment.id}::${enrol.studentUserId}`);
          const { items: versionedItems, versionUsed, versionMismatchUnresolved } =
            resolveAssessmentItemsForGrade(assessment, grade);

          // A. Formal exercise / subquestion evidence (pinned to grade's assessmentVersion snapshot if modified)
          if (!versionMismatchUnresolved) {
            for (const item of versionedItems) {
              if (typeof item.maxMarks !== 'number' || item.maxMarks <= 0) continue;
              const allApprovedOnItem = (item.outcomeMappings ?? []).filter(
                (m) => m.approvalStatus === 'professor_approved' && m.allocatedMaxMarks > 0
              );
              const isMultiMappingItem = allApprovedOnItem.length > 1;
              // Undifferentiated single score across >1 CLO requires explicit 'allocated_estimate' approval
              const approvedMappings = allApprovedOnItem.filter(
                (m) =>
                  m.cloId === clo.id &&
                  (!isMultiMappingItem || m.measurementType === 'allocated_estimate')
              );
              if (approvedMappings.length === 0) continue;

              // Validate item allocation doesn't exceed item.maxMarks
              const allocationCheck = validateItemMappingAllocation(item);
              if (!allocationCheck.valid) continue;

              const mark = grade?.itemMarks?.[item.id];
              if (!mark) continue;

              let earnedOnItem: number | null = null;
              if (
                mark.status === 'valid' &&
                typeof mark.earnedMarks === 'number' &&
                Number.isFinite(mark.earnedMarks)
              ) {
                if (mark.earnedMarks < 0 || mark.earnedMarks > item.maxMarks) {
                  continue;
                }
                earnedOnItem = mark.earnedMarks;
              } else if (mark.status === 'zero') {
                earnedOnItem = 0;
              } else if (
                mark.status === 'absent' &&
                policy.absentHandling === 'count_as_zero'
              ) {
                earnedOnItem = 0;
              } else {
                // absent (default exclude), exempt, not_graded, withdrawn => no valid evidence
                continue;
              }

              for (const mapping of approvedMappings) {
                const proportion = mapping.allocatedMaxMarks / item.maxMarks;
                const attributedEarned = earnedOnItem * proportion;
                contributions.push({
                  assessmentId: assessment.id,
                  assessmentName: assessment.name,
                  assessmentDate: assessment.actualDate || assessment.plannedDate || null,
                  academicWeek: assessment.academicWeek,
                  assessmentVersion: versionUsed,
                  itemId: item.id,
                  itemLabel: item.title ? `${item.numberLabel}: ${item.title}` : item.numberLabel,
                  earnedMarks: attributedEarned,
                  maxMarks: mapping.allocatedMaxMarks,
                  measurementType: mapping.measurementType,
                  isGroupEvidence: false,
                });
              }
            }
          }

          // B. Approved rubric criterion evidence (if assessment has an approved rubric & evaluation)
          const rubric = rubricByAssessmentId.get(assessment.id);
          const rubricEval = rubricEvalByAssessmentStudent.get(`${assessment.id}::${enrol.studentUserId}`);
          if (rubric && rubricEval) {
            for (const criterion of rubric.criteria ?? []) {
              if (!criterion.cloIds?.includes(clo.id) || criterion.maxMarks <= 0) continue;
              const scoreRec = rubricEval.criterionScores?.[criterion.id];
              if (!scoreRec || typeof scoreRec.awardedMarks !== 'number' || !Number.isFinite(scoreRec.awardedMarks)) {
                continue;
              }
              if (scoreRec.awardedMarks < 0 || scoreRec.awardedMarks > criterion.maxMarks) {
                continue;
              }
              // Divide equally across criterion's linked CLOs only if >1 CLO without double counting
              const divisor = Math.max(1, criterion.cloIds.length);
              const attributedMax = criterion.maxMarks / divisor;
              const attributedEarned = scoreRec.awardedMarks / divisor;
              const isGroup = rubricEval.targetType === 'group';
              const indivContribution =
                isGroup && rubricEval.individualContributionMarks
                  ? rubricEval.individualContributionMarks[enrol.studentUserId]
                  : null;

              contributions.push({
                assessmentId: assessment.id,
                assessmentName: assessment.name,
                assessmentDate: assessment.actualDate || assessment.plannedDate || null,
                academicWeek: assessment.academicWeek,
                assessmentVersion: assessment.version ?? 1,
                itemId: criterion.id,
                itemLabel: `Rubric: ${criterion.name ?? criterion.id}`,
                earnedMarks: attributedEarned,
                maxMarks: attributedMax,
                measurementType: divisor === 1 ? 'direct' : 'allocated_estimate',
                isGroupEvidence: isGroup,
                groupNote: isGroup
                  ? indivContribution !== null && indivContribution !== undefined
                    ? `Group rubric score (${rubricEval.groupName || 'Project Group'}); individual contribution recorded separately (${indivContribution}%).`
                    : `Group rubric score (${rubricEval.groupName || 'Project Group'}) — does not assume equal individual attainment.`
                  : undefined,
              });
            }
          }

          if (contributions.length > 0) {
            const totalEarned = contributions.reduce((s, c) => s + c.earnedMarks, 0);
            const totalMax = contributions.reduce((s, c) => s + c.maxMarks, 0);
            if (totalMax > 0) {
              assessmentHistory.push({
                assessmentId: assessment.id,
                assessmentName: assessment.name,
                academicWeek: assessment.academicWeek,
                assessmentDate: assessment.actualDate || assessment.plannedDate || null,
                earnedMarks: totalEarned,
                maxMarks: totalMax,
                percent: (totalEarned / totalMax) * 100,
                hasAllocatedEstimate: contributions.some((c) => c.measurementType === 'allocated_estimate'),
                hasGroupEvidence: contributions.some((c) => c.isGroupEvidence),
                contributions,
              });
            }
          }
        }

        // C. Optional formative diagnostic quiz evidence (strictly opt-in via policy.includeFormativeQuizzesInSummative)
        if (policy.includeFormativeQuizzesInSummative && formativeEvidenceByStudentClo) {
          const formativeEntry = formativeEvidenceByStudentClo[enrol.studentUserId]?.[clo.id];
          if (
            formativeEntry &&
            typeof formativeEntry.maxMarks === 'number' &&
            formativeEntry.maxMarks > 0 &&
            typeof formativeEntry.earnedMarks === 'number' &&
            Number.isFinite(formativeEntry.earnedMarks) &&
            formativeEntry.earnedMarks >= 0 &&
            formativeEntry.earnedMarks <= formativeEntry.maxMarks
          ) {
            const sessionLabel =
              formativeEntry.sessionCount > 1
                ? `Formative Live Quizzes (${formativeEntry.sessionCount} sessions)`
                : 'Formative Live Quiz';
            const formativeWeek =
              typeof course.currentWeek === 'number' && course.currentWeek > 0
                ? course.currentWeek
                : 1;
            const formativeContribution: EvidenceContribution = {
              assessmentId: 'formative-live-quizzes',
              assessmentName: sessionLabel,
              assessmentDate: null,
              academicWeek: formativeWeek,
              assessmentVersion: 1,
              itemId: `formative-${clo.id}`,
              itemLabel: sessionLabel,
              earnedMarks: formativeEntry.earnedMarks,
              maxMarks: formativeEntry.maxMarks,
              measurementType: 'direct',
              isGroupEvidence: false,
            };
            assessmentHistory.push({
              assessmentId: 'formative-live-quizzes',
              assessmentName: sessionLabel,
              academicWeek: formativeWeek,
              assessmentDate: null,
              earnedMarks: formativeEntry.earnedMarks,
              maxMarks: formativeEntry.maxMarks,
              percent: (formativeEntry.earnedMarks / formativeEntry.maxMarks) * 100,
              hasAllocatedEstimate: false,
              hasGroupEvidence: false,
              contributions: [formativeContribution],
            });
            assessmentHistory.sort((a, b) => (a.academicWeek ?? 0) - (b.academicWeek ?? 0));
          }
        }
      }

      const totalEarnedMarks = assessmentHistory.reduce((s, h) => s + h.earnedMarks, 0);
      const totalMaxMarks = assessmentHistory.reduce((s, h) => s + h.maxMarks, 0);

      let cumulativePercent: number | null = null;
      if (assessmentHistory.length > 0 && totalMaxMarks > 0) {
        if (policy.aggregationMethod === 'assessment_weighted') {
          let weightedSum = 0;
          let totalWeight = 0;
          for (const h of assessmentHistory) {
            const w = policy.assessmentWeightsByAssessmentId?.[h.assessmentId];
            if (typeof w === 'number' && w > 0) {
              weightedSum += h.percent * w;
              totalWeight += w;
            }
          }
          // Fall back to points-weighted only when no custom outcome assessment weights are set
          cumulativePercent =
            totalWeight > 0 ? weightedSum / totalWeight : (totalEarnedMarks / totalMaxMarks) * 100;
        } else {
          // Default: Cumulative points-weighted achievement
          cumulativePercent = (totalEarnedMarks / totalMaxMarks) * 100;
        }
      }

      const latest = assessmentHistory.length > 0 ? assessmentHistory[assessmentHistory.length - 1] : null;
      const previous = assessmentHistory.length > 1 ? assessmentHistory[assessmentHistory.length - 2] : null;
      const latestPercent = latest ? latest.percent : null;
      const previousPercent = previous ? previous.percent : null;
      const improvementDeltaPoints =
        latestPercent !== null && previousPercent !== null ? latestPercent - previousPercent : null;

      // Shared group marks alone cannot directly establish individual threshold attainment
      const latestIsGroupOnly =
        latest !== null &&
        latest.contributions.length > 0 &&
        latest.contributions.every((c) => c.isGroupEvidence);
      const cumulativeIsGroupOnly =
        assessmentHistory.length > 0 &&
        assessmentHistory.every(
          (h) => h.contributions.length > 0 && h.contributions.every((c) => c.isGroupEvidence)
        );

      const threshold = policy.individualThresholdPercent;
      const meetsThresholdOnLatest =
        threshold !== null && latestPercent !== null && !latestIsGroupOnly
          ? latestPercent >= threshold - 1e-9
          : null;
      const rawMeetsCumulative =
        threshold !== null && cumulativePercent !== null && !cumulativeIsGroupOnly
          ? cumulativePercent >= threshold - 1e-9
          : null;

      const latestSupersedesGap =
        policy.reassessmentPolicy === 'latest_supersedes_concern' &&
        assessmentHistory.length >= 2 &&
        latestPercent !== null &&
        cumulativePercent !== null &&
        latestPercent > cumulativePercent &&
        meetsThresholdOnLatest === true &&
        rawMeetsCumulative === false;

      const meetsThresholdOnCumulative = latestSupersedesGap ? true : rawMeetsCumulative;

      const hasInsufficientEvidence = assessmentHistory.length === 0;
      const hasAllocatedEstimate = assessmentHistory.some((h) => h.hasAllocatedEstimate);
      const hasGroupEvidence = assessmentHistory.some((h) => h.hasGroupEvidence);

      let statusLabel = 'Insufficient assessment evidence';
      let interpretationNote = 'No approved assessment evidence has been recorded for this outcome yet.';

      if (!hasInsufficientEvidence && latestPercent !== null && cumulativePercent !== null) {
        if (threshold === null) {
          statusLabel = 'Descriptive performance (no threshold configured)';
          interpretationNote = `Latest performance is ${roundDisplay(latestPercent)}%. Configure an individual attainment threshold to evaluate formal status.`;
        } else if (latestIsGroupOnly && cumulativeIsGroupOnly) {
          statusLabel = 'Group evidence only (individual attainment unverified)';
          interpretationNote = `Shared group score is ${roundDisplay(latestPercent)}%, which does not directly establish individual ${threshold}% threshold attainment without individual assessment evidence.`;
        } else if (latestSupersedesGap) {
          statusLabel = 'Latest reassessment supersedes earlier gap';
          interpretationNote = `Latest reassessment reached ${roundDisplay(latestPercent)}% (threshold ${threshold}%), superseding the earlier gap under the configured reassessment policy (cumulative across attempts is ${roundDisplay(cumulativePercent)}%).`;
        } else if (meetsThresholdOnLatest && meetsThresholdOnCumulative) {
          statusLabel =
            improvementDeltaPoints !== null && improvementDeltaPoints >= 10
              ? 'Cumulative target met — Improvement observed'
              : 'Cumulative target met';
          interpretationNote = `Both latest (${roundDisplay(latestPercent)}%) and cumulative (${roundDisplay(cumulativePercent)}%) performance meet the ${threshold}% threshold.`;
        } else if (meetsThresholdOnLatest && !meetsThresholdOnCumulative) {
          statusLabel = 'Target met on latest assessment — Improvement observed';
          interpretationNote = `Earlier achievement was below ${threshold}%, while the latest assessment reached ${roundDisplay(latestPercent)}% (cumulative remains ${roundDisplay(cumulativePercent)}%). Later performance provides evidence of improvement.`;
        } else if (!meetsThresholdOnLatest && meetsThresholdOnCumulative) {
          statusLabel = latestIsGroupOnly
            ? 'Cumulative target met (latest is shared group evidence)'
            : 'Below threshold on latest assessment';
          interpretationNote = latestIsGroupOnly
            ? `Cumulative performance (${roundDisplay(cumulativePercent)}%) meets ${threshold}%; the latest item (${roundDisplay(latestPercent)}%) reflects shared group work.`
            : `Cumulative performance (${roundDisplay(cumulativePercent)}%) meets ${threshold}%, but the most recent assessment (${roundDisplay(latestPercent)}%) fell below threshold and warrants review.`;
        } else {
          statusLabel =
            improvementDeltaPoints !== null && improvementDeltaPoints >= 10
              ? 'Below threshold — Improvement observed'
              : 'Below threshold';
          interpretationNote =
            improvementDeltaPoints !== null && improvementDeltaPoints >= 10
              ? `Performance improved by +${roundDisplay(improvementDeltaPoints)} percentage points to ${roundDisplay(latestPercent)}%, though it remains below the ${threshold}% threshold.`
              : `Latest assessment performance (${roundDisplay(latestPercent)}%) is below the configured ${threshold}% threshold and indicates a topic needing further attention.`;
        }
      }

      cloMap[clo.id] = {
        cloId: clo.id,
        cloCode: clo.code,
        shortDescription: clo.shortDescription,
        officialWording: clo.officialWording,
        assessmentHistory,
        totalEarnedMarks,
        totalMaxMarks,
        cumulativePercent,
        latestPercent,
        latestAssessmentName: latest?.assessmentName ?? null,
        improvementDeltaPoints,
        previousPercent,
        meetsThresholdOnLatest,
        meetsThresholdOnCumulative,
        hasInsufficientEvidence,
        hasAllocatedEstimate,
        hasGroupEvidence,
        statusLabel,
        interpretationNote,
      };
    }

    studentSummaries[enrol.studentUserId] = {
      studentUserId: enrol.studentUserId,
      studentId: enrol.studentId,
      fullName,
      enrolmentStatus: enrol.status,
      cloMap,
      assessmentScores,
    };
  }

  const currentWeek =
    typeof course.currentWeek === 'number' && Number.isFinite(course.currentWeek)
      ? course.currentWeek
      : 0;

  // 2. Compute Cohort CLO summaries (strictly over ACTIVE students, explicitly reporting withdrawn & absent counts)
  const cloSummaries: CohortCloSummary[] = course.clos.map((clo) => {
    const relevantChapters = (course.chapters ?? []).filter((ch) => ch.cloIds?.includes(clo.id));
    const completedChapters = relevantChapters.filter((ch) => ch.status === 'completed');
    const inProgressChapters = relevantChapters.filter((ch) => ch.status === 'in_progress');
    const earliestScheduledWeek =
      relevantChapters.length > 0
        ? Math.min(
            ...relevantChapters.map((ch) =>
              typeof ch.startWeek === 'number' && Number.isFinite(ch.startWeek) && ch.startWeek > 0
                ? ch.startWeek
                : 1
            )
          )
        : 1;

    let teachingCoverageStatus: CohortCloSummary['teachingCoverageStatus'] = 'upcoming';
    if (relevantChapters.length > 0 && completedChapters.length === relevantChapters.length) {
      teachingCoverageStatus = 'completed';
    } else if (completedChapters.length > 0 || inProgressChapters.length > 0) {
      teachingCoverageStatus = 'in_progress';
    } else if (earliestScheduledWeek <= currentWeek) {
      teachingCoverageStatus = 'not_recorded';
    } else {
      teachingCoverageStatus = 'upcoming';
    }

    // Approved mapped items across assessments (including rubrics)
    const evidenceItems: CohortCloSummary['evidenceItems'] = [];
    const assessmentsCoveringClo = new Set<string>();
    for (const assessment of eligibleAssessments) {
      for (const item of assessment.items ?? []) {
        if (!validateItemMappingAllocation(item).valid) continue;
        const allApprovedOnItem = (item.outcomeMappings ?? []).filter(
          (m) => m.approvalStatus === 'professor_approved' && m.allocatedMaxMarks > 0
        );
        const isMultiMappingItem = allApprovedOnItem.length > 1;
        const approvedMaps = allApprovedOnItem.filter(
          (m) =>
            m.cloId === clo.id &&
            (!isMultiMappingItem || m.measurementType === 'allocated_estimate')
        );
        for (const m of approvedMaps) {
          assessmentsCoveringClo.add(assessment.id);
          evidenceItems.push({
            assessmentId: assessment.id,
            assessmentName: assessment.name,
            itemId: item.id,
            itemLabel: item.title ? `${item.numberLabel}: ${item.title}` : item.numberLabel,
            allocatedMaxMarks: m.allocatedMaxMarks,
            measurementType: m.measurementType,
          });
        }
      }
      const rubric = rubricByAssessmentId.get(assessment.id);
      if (rubric) {
        for (const crit of rubric.criteria ?? []) {
          if (crit.cloIds?.includes(clo.id) && crit.maxMarks > 0) {
            assessmentsCoveringClo.add(assessment.id);
            evidenceItems.push({
              assessmentId: assessment.id,
              assessmentName: assessment.name,
              itemId: crit.id,
              itemLabel: `Rubric: ${crit.name ?? crit.id}`,
              allocatedMaxMarks: crit.maxMarks / Math.max(1, crit.cloIds.length),
              measurementType: crit.cloIds.length === 1 ? 'direct' : 'allocated_estimate',
            });
          }
        }
      }
    }

    // Active student evidence counts
    let studentsWithValidEvidence = 0;
    let studentsWithoutEvidence = 0;
    let studentsAbsentCount = 0;
    let studentsMeetingLatestThreshold = 0;
    let studentsBelowLatestThreshold = 0;
    let studentsMeetingCumulativeThreshold = 0;
    let cumulativeThresholdEvaluatedCount = 0;
    let sumLatest = 0;
    let sumCumulative = 0;
    let improvedStudentCount = 0;

    for (const enrol of activeEnrolments) {
      const sSummary = studentSummaries[enrol.studentUserId];
      const sClo = sSummary?.cloMap[clo.id];
      if (!sClo || sClo.hasInsufficientEvidence || sClo.latestPercent === null || sClo.cumulativePercent === null) {
        studentsWithoutEvidence += 1;
        // Check if student was explicitly marked absent on any mapped item
        let wasAbsent = false;
        for (const assessment of eligibleAssessments) {
          const g = gradeIndex.get(`${assessment.id}::${enrol.studentUserId}`);
          if (!g) continue;
          const { items: gItems, versionMismatchUnresolved } = resolveAssessmentItemsForGrade(
            assessment,
            g
          );
          if (versionMismatchUnresolved) continue;
          for (const item of gItems) {
            const mapped = (item.outcomeMappings ?? []).some(
              (m) => m.approvalStatus === 'professor_approved' && m.cloId === clo.id
            );
            if (mapped && g.itemMarks?.[item.id]?.status === 'absent') {
              wasAbsent = true;
            }
          }
        }
        if (wasAbsent) studentsAbsentCount += 1;
        continue;
      }

      studentsWithValidEvidence += 1;
      sumLatest += sClo.latestPercent;
      sumCumulative += sClo.cumulativePercent;

      if (sClo.meetsThresholdOnLatest === true) {
        studentsMeetingLatestThreshold += 1;
      } else if (sClo.meetsThresholdOnLatest === false) {
        studentsBelowLatestThreshold += 1;
      }
      if (sClo.meetsThresholdOnCumulative !== null) {
        cumulativeThresholdEvaluatedCount += 1;
        if (sClo.meetsThresholdOnCumulative === true) {
          studentsMeetingCumulativeThreshold += 1;
        }
      }
      if (sClo.improvementDeltaPoints !== null && sClo.improvementDeltaPoints >= 10) {
        improvedStudentCount += 1;
      }
    }

    // Per-assessment historical trend for this CLO
    const assessmentTrend: CohortCloSummary['assessmentTrend'] = [];
    for (const assessment of eligibleAssessments) {
      const scoresForAssessment: number[] = [];
      let individuallyEvaluatedOnAssessment = 0;
      let meetingOnThisAssessment = 0;
      for (const enrol of activeEnrolments) {
        const sClo = studentSummaries[enrol.studentUserId]?.cloMap[clo.id];
        const hit = sClo?.assessmentHistory.find((h) => h.assessmentId === assessment.id);
        if (hit) {
          scoresForAssessment.push(hit.percent);
          const hitIsGroupOnly =
            hit.contributions.length > 0 && hit.contributions.every((c) => c.isGroupEvidence);
          if (!hitIsGroupOnly) {
            individuallyEvaluatedOnAssessment += 1;
            if (
              policy.individualThresholdPercent !== null &&
              hit.percent >= policy.individualThresholdPercent - 1e-9
            ) {
              meetingOnThisAssessment += 1;
            }
          }
        }
      }
      if (scoresForAssessment.length > 0) {
        const avg = scoresForAssessment.reduce((a, b) => a + b, 0) / scoresForAssessment.length;
        const attPct =
          policy.individualThresholdPercent !== null && individuallyEvaluatedOnAssessment > 0
            ? (meetingOnThisAssessment / individuallyEvaluatedOnAssessment) * 100
            : null;
        assessmentTrend.push({
          assessmentId: assessment.id,
          assessmentName: assessment.name,
          academicWeek: assessment.academicWeek,
          assessedStudents: scoresForAssessment.length,
          averagePercent: avg,
          attainmentPercent: attPct,
        });
      }
    }

    if (policy.includeFormativeQuizzesInSummative && formativeEvidenceByStudentClo) {
      const formativeScores: number[] = [];
      let formativeMeeting = 0;
      let formativeName = 'Formative Live Quizzes';
      const formativeWeek = currentWeek > 0 ? currentWeek : 1;
      for (const enrol of activeEnrolments) {
        const sClo = studentSummaries[enrol.studentUserId]?.cloMap[clo.id];
        const hit = sClo?.assessmentHistory.find((h) => h.assessmentId === 'formative-live-quizzes');
        if (hit) {
          formativeName = hit.assessmentName;
          formativeScores.push(hit.percent);
          if (
            policy.individualThresholdPercent !== null &&
            hit.percent >= policy.individualThresholdPercent - 1e-9
          ) {
            formativeMeeting += 1;
          }
        }
      }
      if (formativeScores.length > 0) {
        const avg = formativeScores.reduce((a, b) => a + b, 0) / formativeScores.length;
        const attPct =
          policy.individualThresholdPercent !== null
            ? (formativeMeeting / formativeScores.length) * 100
            : null;
        assessmentTrend.push({
          assessmentId: 'formative-live-quizzes',
          assessmentName: formativeName,
          academicWeek: formativeWeek,
          assessedStudents: formativeScores.length,
          averagePercent: avg,
          attainmentPercent: attPct,
        });
        assessmentTrend.sort((a, b) => (a.academicWeek ?? 0) - (b.academicWeek ?? 0));
      }
    }

    const eligibleAssessedCount = studentsWithValidEvidence;
    const latestThresholdEvaluatedCount =
      studentsMeetingLatestThreshold + studentsBelowLatestThreshold;
    const latestCohortAttainmentPercent =
      latestThresholdEvaluatedCount > 0 && policy.individualThresholdPercent !== null
        ? (studentsMeetingLatestThreshold / latestThresholdEvaluatedCount) * 100
        : null;
    const cumulativeCohortAttainmentPercent =
      cumulativeThresholdEvaluatedCount > 0 && policy.individualThresholdPercent !== null
        ? (studentsMeetingCumulativeThreshold / cumulativeThresholdEvaluatedCount) * 100
        : null;
    const averageLatestScorePercent =
      eligibleAssessedCount > 0 ? sumLatest / eligibleAssessedCount : null;
    const averageCumulativeScorePercent =
      eligibleAssessedCount > 0 ? sumCumulative / eligibleAssessedCount : null;

    const reassessed = assessmentTrend.length >= 2;
    const cohortTarget = policy.cohortTargetPercent;

    // Multi-dimensional status taxonomy (Section 12 & 46)
    let statusCode: CloStatusCode = 'upcoming';
    let statusLabel = 'Upcoming';

    if (eligibleAssessedCount === 0) {
      if (teachingCoverageStatus === 'upcoming' && evidenceItems.length === 0) {
        statusCode = 'upcoming';
        statusLabel = 'Upcoming';
      } else if (teachingCoverageStatus === 'not_recorded' && evidenceItems.length === 0) {
        statusCode = 'teaching_not_recorded';
        statusLabel = 'Teaching completion not recorded';
      } else if (evidenceItems.length === 0) {
        statusCode = 'taught_not_assessed';
        statusLabel = 'Taught but not assessed';
      } else {
        statusCode = 'evidence_incomplete';
        statusLabel = 'Assessment evidence incomplete';
      }
    } else if (policy.individualThresholdPercent === null || cohortTarget === null) {
      statusCode = 'evidence_incomplete';
      statusLabel = 'Descriptive only (target not configured)';
    } else if (latestThresholdEvaluatedCount === 0 && cumulativeThresholdEvaluatedCount === 0) {
      statusCode = 'evidence_incomplete';
      statusLabel = 'Group evidence only (individual attainment unverified)';
    } else if (
      cumulativeCohortAttainmentPercent !== null &&
      cumulativeCohortAttainmentPercent >= cohortTarget - 1e-9
    ) {
      statusCode = 'cumulative_target_met';
      statusLabel = 'Cumulative target met';
    } else if (
      latestCohortAttainmentPercent !== null &&
      latestCohortAttainmentPercent >= cohortTarget - 1e-9
    ) {
      statusCode = 'target_met_latest';
      statusLabel = 'Target met on latest assessment';
    } else if (
      reassessed &&
      assessmentTrend.length >= 2 &&
      assessmentTrend[assessmentTrend.length - 1].averagePercent -
        assessmentTrend[assessmentTrend.length - 2].averagePercent >=
        10 &&
      improvedStudentCount >= Math.max(2, Math.floor(eligibleAssessedCount * 0.25))
    ) {
      statusCode = 'improvement_observed';
      statusLabel = 'Improvement observed (below target)';
    } else {
      statusCode = 'below_target';
      statusLabel = 'Below target';
    }

    const linkedProgrammeOutcomeIds = (course.cloPloAlignments ?? [])
      .filter((a) => a.approved && a.cloId === clo.id)
      .map((a) => a.programmeOutcomeId);

    return {
      cloId: clo.id,
      cloCode: clo.code,
      shortDescription: clo.shortDescription,
      officialWording: clo.officialWording,
      relevantChapterIds: relevantChapters.map((c) => c.id),
      linkedProgrammeOutcomeIds,
      plannedInSyllabus: true,
      teachingCoverageStatus,
      teachingCompletedChaptersCount: completedChapters.length,
      teachingTotalChaptersCount: relevantChapters.length,
      assessmentCoverageCount: evidenceItems.length,
      reassessed,
      totalEnrolledActive: activeEnrolments.length,
      withdrawnCount: withdrawnEnrolments.length,
      eligibleAssessedCount,
      studentsWithValidEvidence,
      studentsWithoutEvidence,
      studentsAbsentCount,
      studentsMeetingLatestThreshold,
      studentsBelowLatestThreshold,
      studentsMeetingCumulativeThreshold,
      latestCohortAttainmentPercent,
      cumulativeCohortAttainmentPercent,
      averageLatestScorePercent,
      averageCumulativeScorePercent,
      cohortTargetPercent: cohortTarget,
      individualThresholdPercent: policy.individualThresholdPercent,
      statusCode,
      statusLabel,
      assessmentTrend,
      evidenceItems,
    };
  });

  // 3. Programme / Student Outcome course contribution (honest non-fabrication — Section 32)
  const cloSummaryById = new Map(cloSummaries.map((c) => [c.cloId, c]));
  const groupById = new Map((course.outcomeGroups ?? []).map((g) => [g.id, g]));

  const programmeOutcomeContributions: ProgrammeOutcomeContribution[] = (
    course.programmeOutcomes ?? []
  ).map((po) => {
    const linkedCloIds = (course.cloPloAlignments ?? [])
      .filter((a) => a.approved && a.programmeOutcomeId === po.id)
      .map((a) => a.cloId);

    const linkedCloSummaries = linkedCloIds
      .map((cid) => cloSummaryById.get(cid))
      .filter((x): x is CohortCloSummary => Boolean(x))
      .map((c) => ({
        cloId: c.cloId,
        cloCode: c.cloCode,
        shortDescription: c.shortDescription,
        latestCohortAttainmentPercent: c.latestCohortAttainmentPercent,
        cumulativeCohortAttainmentPercent: c.cumulativeCohortAttainmentPercent,
        statusLabel: c.statusLabel,
      }));

    let directEvidenceItemCount = 0;
    for (const assessment of eligibleAssessments) {
      for (const item of assessment.items ?? []) {
        if (
          (item.outcomeMappings ?? []).some(
            (m) =>
              m.approvalStatus === 'professor_approved' &&
              m.directProgrammeOutcomeIds?.includes(po.id)
          )
        ) {
          directEvidenceItemCount += 1;
        }
      }
      const rubric = rubricByAssessmentId.get(assessment.id);
      if (rubric) {
        for (const crit of rubric.criteria ?? []) {
          if (crit.programmeOutcomeIds?.includes(po.id)) {
            directEvidenceItemCount += 1;
          }
        }
      }
    }

    const group = groupById.get(po.groupId);
    const statusBanner = policy.programmeAggregationConfigured
      ? policy.programmeAggregationFormulaNote || 'Institutional aggregation policy configured.'
      : 'Course contribution and supporting evidence — programme attainment methodology not configured.';

    return {
      programmeOutcomeId: po.id,
      groupId: po.groupId,
      groupName: group?.name ?? 'Programme Outcomes',
      displayCode: po.displayCode,
      officialWording: po.officialWording,
      shortDescription: po.shortDescription,
      linkedCloIds,
      assessedLinkedCloCount: linkedCloSummaries.filter(
        (c) => c.latestCohortAttainmentPercent !== null
      ).length,
      directEvidenceItemCount,
      aggregationConfigured: Boolean(policy.programmeAggregationConfigured),
      statusBanner,
      linkedCloSummaries,
    };
  });

  // 4. Formal Assessment Distribution Summaries
  const assessmentSummaries: CourseAnalyticsSnapshot['assessmentSummaries'] = eligibleAssessments.map(
    (assessment) => {
      const rubric = rubricByAssessmentId.get(assessment.id);
      const rubricMax = rubric
        ? (rubric.criteria ?? []).reduce(
            (s, c) => s + (typeof c.maxMarks === 'number' && c.maxMarks > 0 ? c.maxMarks : 0),
            0
          )
        : 0;
      const validMax =
        (assessment.items ?? []).reduce((s, i) => s + (i.maxMarks ?? 0), 0) + rubricMax;
      const pcts: number[] = [];
      let absentStudents = 0;

      for (const enrol of activeEnrolments) {
        const sAss = studentSummaries[enrol.studentUserId]?.assessmentScores.find(
          (x) => x.assessmentId === assessment.id
        );
        if (!sAss) continue;
        if (sAss.status === 'absent') {
          absentStudents += 1;
        } else if (sAss.percent !== null) {
          pcts.push(sAss.percent);
        }
      }

      const sorted = [...pcts].sort((a, b) => a - b);
      const avg = pcts.length > 0 ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null;
      const median =
        sorted.length === 0
          ? null
          : sorted.length % 2 === 1
            ? sorted[Math.floor(sorted.length / 2)]
            : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;

      const buckets = [
        { label: '<60%', min: -1, max: 60, count: 0 },
        { label: '60–69%', min: 60, max: 70, count: 0 },
        { label: '70–79%', min: 70, max: 80, count: 0 },
        { label: '80–89%', min: 80, max: 90, count: 0 },
        { label: '90–100%', min: 90, max: 101, count: 0 },
      ];
      for (const p of pcts) {
        const b = buckets.find((x) => p >= x.min && p < x.max);
        if (b) b.count += 1;
      }

      return {
        assessmentId: assessment.id,
        name: assessment.name,
        type: assessment.type,
        academicWeek: assessment.academicWeek,
        releaseStatus: assessment.releaseStatus,
        maxMarks: validMax || assessment.maxMarks || 0,
        assessedStudents: pcts.length,
        absentStudents,
        averagePercent: avg,
        medianPercent: median,
        distributionBuckets: buckets.map(({ label, count }) => ({ label, count })),
      };
    }
  );

  const allChapters = course.chapters ?? [];
  const scheduledByNow = allChapters.filter((ch) => {
    const endW =
      typeof ch.endWeek === 'number' && Number.isFinite(ch.endWeek) && ch.endWeek > 0
        ? ch.endWeek
        : typeof ch.startWeek === 'number' && Number.isFinite(ch.startWeek) && ch.startWeek > 0
          ? ch.startWeek
          : 1;
    return endW <= currentWeek;
  });
  const completedByNow = scheduledByNow.filter((ch) => ch.status === 'completed');

  return {
    courseId: course.id,
    computedAt: new Date().toISOString(),
    policyVersion: policy.version,
    totalEnrolledAll: enrolments.length,
    activeEnrolledCount: activeEnrolments.length,
    withdrawnCount: withdrawnEnrolments.length,
    inactiveCount: inactiveEnrolments.length,
    scheduledChaptersByCurrentWeek: scheduledByNow.length,
    completedChaptersByCurrentWeek: completedByNow.length,
    totalChapters: allChapters.length,
    completedChaptersTotal: allChapters.filter((ch) => ch.status === 'completed').length,
    cloSummaries,
    programmeOutcomeContributions,
    studentSummaries,
    assessmentSummaries,
  };
}
