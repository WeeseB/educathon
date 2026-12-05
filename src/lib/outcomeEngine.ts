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
  const approved = item.outcomeMappings.filter((m) => m.approvalStatus === 'professor_approved');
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

/**
 * Computes an individual student's total earned marks & percentage on one assessment,
 * strictly distinguishing valid marks, explicit zero, absent, exempt, not_graded, and withdrawn.
 */
export function computeStudentAssessmentTotal(
  assessment: CourseAssessment,
  grade: StudentAssessmentGrade | undefined,
  enrolmentStatus: CourseEnrolment['status']
): {
  earnedMarks: number | null;
  maxMarks: number;
  percent: number | null;
  status: 'graded' | 'partial' | 'absent' | 'exempt' | 'not_graded' | 'withdrawn';
} {
  const validItems = assessment.items.filter((i) => typeof i.maxMarks === 'number' && i.maxMarks > 0);
  const fullMax = validItems.reduce((sum, i) => sum + (i.maxMarks ?? 0), 0);

  if (enrolmentStatus === 'withdrawn') {
    return { earnedMarks: null, maxMarks: fullMax, percent: null, status: 'withdrawn' };
  }
  if (!grade || validItems.length === 0) {
    return { earnedMarks: null, maxMarks: fullMax, percent: null, status: 'not_graded' };
  }

  let earned = 0;
  let eligibleMax = 0;
  let gradedCount = 0;
  let absentCount = 0;
  let exemptCount = 0;

  for (const item of validItems) {
    const entry = grade.itemMarks[item.id];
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
      gradedCount += 1;
      eligibleMax += itemMax;
      earned += Math.max(0, Math.min(entry.earnedMarks, itemMax));
    }
  }

  if (gradedCount === 0) {
    if (absentCount > 0) return { earnedMarks: null, maxMarks: fullMax, percent: null, status: 'absent' };
    if (exemptCount > 0) return { earnedMarks: null, maxMarks: fullMax, percent: null, status: 'exempt' };
    return { earnedMarks: null, maxMarks: fullMax, percent: null, status: 'not_graded' };
  }

  const percent = eligibleMax > 0 ? (earned / eligibleMax) * 100 : null;
  const allAccounted = gradedCount + exemptCount === validItems.length;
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
    publishedOnly = false,
  } = params;

  const policy = course.attainmentPolicy;
  const eligibleAssessments = [...assessments]
    .filter((a) => (!publishedOnly ? true : a.releaseStatus === 'published'))
    .sort((a, b) => {
      if (a.academicWeek !== b.academicWeek) return a.academicWeek - b.academicWeek;
      const da = a.actualDate || a.plannedDate || a.createdAt;
      const db = b.actualDate || b.plannedDate || b.createdAt;
      return da.localeCompare(db);
    });

  // Index grades by `${assessmentId}::${studentUserId}`
  const gradeIndex = new Map<string, StudentAssessmentGrade>();
  for (const g of grades) {
    gradeIndex.set(`${g.assessmentId}::${g.studentUserId}`, g);
  }

  // Index rubrics by assessmentId
  const rubricByAssessmentId = new Map<string, AssessmentRubric>();
  for (const r of rubrics) {
    if (r.approvalStatus === 'approved') {
      rubricByAssessmentId.set(r.assessmentId, r);
    }
  }

  // Index rubric evaluations per assessment & student
  const rubricEvalByAssessmentStudent = new Map<string, RubricEvaluationRecord>();
  for (const ev of rubricEvaluations) {
    if (ev.targetType === 'individual' && ev.studentUserId) {
      rubricEvalByAssessmentStudent.set(`${ev.assessmentId}::${ev.studentUserId}`, ev);
    } else if (ev.targetType === 'group' && Array.isArray(ev.groupMemberUserIds)) {
      for (const memberUid of ev.groupMemberUserIds) {
        if (!rubricEvalByAssessmentStudent.has(`${ev.assessmentId}::${memberUid}`)) {
          rubricEvalByAssessmentStudent.set(`${ev.assessmentId}::${memberUid}`, ev);
        }
      }
    }
  }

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
      const computed = computeStudentAssessmentTotal(assessment, grade, enrol.status);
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

          // A. Formal exercise / subquestion evidence
          for (const item of assessment.items) {
            if (typeof item.maxMarks !== 'number' || item.maxMarks <= 0) continue;
            const approvedMappings = item.outcomeMappings.filter(
              (m) => m.approvalStatus === 'professor_approved' && m.cloId === clo.id && m.allocatedMaxMarks > 0
            );
            if (approvedMappings.length === 0) continue;

            // Validate item allocation doesn't exceed item.maxMarks
            const allocationCheck = validateItemMappingAllocation(item);
            if (!allocationCheck.valid) continue;

            const mark = grade?.itemMarks[item.id];
            if (!mark) continue;

            let earnedOnItem: number | null = null;
            if (mark.status === 'valid' && typeof mark.earnedMarks === 'number' && Number.isFinite(mark.earnedMarks)) {
              earnedOnItem = Math.max(0, Math.min(mark.earnedMarks, item.maxMarks));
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
                assessmentVersion: assessment.version,
                itemId: item.id,
                itemLabel: `${item.numberLabel}: ${item.title}`,
                earnedMarks: attributedEarned,
                maxMarks: mapping.allocatedMaxMarks,
                measurementType: mapping.measurementType,
                isGroupEvidence: false,
              });
            }
          }

          // B. Approved rubric criterion evidence (if assessment has an approved rubric & evaluation)
          const rubric = rubricByAssessmentId.get(assessment.id);
          const rubricEval = rubricEvalByAssessmentStudent.get(`${assessment.id}::${enrol.studentUserId}`);
          if (rubric && rubricEval) {
            for (const criterion of rubric.criteria) {
              if (!criterion.cloIds.includes(clo.id) || criterion.maxMarks <= 0) continue;
              const scoreRec = rubricEval.criterionScores[criterion.id];
              if (!scoreRec || typeof scoreRec.awardedMarks !== 'number' || !Number.isFinite(scoreRec.awardedMarks)) {
                continue;
              }
              // Divide equally across criterion's linked CLOs only if >1 CLO without double counting
              const divisor = Math.max(1, criterion.cloIds.length);
              const attributedMax = criterion.maxMarks / divisor;
              const boundedAward = Math.max(0, Math.min(scoreRec.awardedMarks, criterion.maxMarks));
              const attributedEarned = boundedAward / divisor;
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
                assessmentVersion: assessment.version,
                itemId: criterion.id,
                itemLabel: `Rubric: ${criterion.name}`,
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
      }

      const totalEarnedMarks = assessmentHistory.reduce((s, h) => s + h.earnedMarks, 0);
      const totalMaxMarks = assessmentHistory.reduce((s, h) => s + h.maxMarks, 0);

      let cumulativePercent: number | null = null;
      if (assessmentHistory.length > 0 && totalMaxMarks > 0) {
        if (policy.aggregationMethod === 'assessment_weighted') {
          let weightedSum = 0;
          let totalWeight = 0;
          for (const h of assessmentHistory) {
            const w = policy.assessmentWeightsByAssessmentId[h.assessmentId];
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

      const threshold = policy.individualThresholdPercent;
      const meetsThresholdOnLatest =
        threshold !== null && latestPercent !== null ? latestPercent >= threshold - 1e-9 : null;
      const meetsThresholdOnCumulative =
        threshold !== null && cumulativePercent !== null ? cumulativePercent >= threshold - 1e-9 : null;

      const hasInsufficientEvidence = assessmentHistory.length === 0;
      const hasAllocatedEstimate = assessmentHistory.some((h) => h.hasAllocatedEstimate);
      const hasGroupEvidence = assessmentHistory.some((h) => h.hasGroupEvidence);

      let statusLabel = 'Insufficient assessment evidence';
      let interpretationNote = 'No approved assessment evidence has been recorded for this outcome yet.';

      if (!hasInsufficientEvidence && latestPercent !== null && cumulativePercent !== null) {
        if (threshold === null) {
          statusLabel = 'Descriptive performance (no threshold configured)';
          interpretationNote = `Latest performance is ${roundDisplay(latestPercent)}%. Configure an individual attainment threshold to evaluate formal status.`;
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
          statusLabel = 'Below threshold on latest assessment';
          interpretationNote = `Cumulative performance (${roundDisplay(cumulativePercent)}%) meets ${threshold}%, but the most recent assessment (${roundDisplay(latestPercent)}%) fell below threshold and warrants review.`;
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

  // 2. Compute Cohort CLO summaries (strictly over ACTIVE students, explicitly reporting withdrawn & absent counts)
  const cloSummaries: CohortCloSummary[] = course.clos.map((clo) => {
    const relevantChapters = course.chapters.filter((ch) => ch.cloIds.includes(clo.id));
    const completedChapters = relevantChapters.filter((ch) => ch.status === 'completed');
    const inProgressChapters = relevantChapters.filter((ch) => ch.status === 'in_progress');
    const earliestScheduledWeek =
      relevantChapters.length > 0
        ? Math.min(...relevantChapters.map((ch) => ch.startWeek))
        : 1;

    let teachingCoverageStatus: CohortCloSummary['teachingCoverageStatus'] = 'upcoming';
    if (relevantChapters.length > 0 && completedChapters.length === relevantChapters.length) {
      teachingCoverageStatus = 'completed';
    } else if (completedChapters.length > 0 || inProgressChapters.length > 0) {
      teachingCoverageStatus = 'in_progress';
    } else if (earliestScheduledWeek <= course.currentWeek) {
      teachingCoverageStatus = 'not_recorded';
    } else {
      teachingCoverageStatus = 'upcoming';
    }

    // Approved mapped items across assessments (including rubrics)
    const evidenceItems: CohortCloSummary['evidenceItems'] = [];
    const assessmentsCoveringClo = new Set<string>();
    for (const assessment of eligibleAssessments) {
      for (const item of assessment.items) {
        const approvedMaps = item.outcomeMappings.filter(
          (m) => m.approvalStatus === 'professor_approved' && m.cloId === clo.id && m.allocatedMaxMarks > 0
        );
        for (const m of approvedMaps) {
          assessmentsCoveringClo.add(assessment.id);
          evidenceItems.push({
            assessmentId: assessment.id,
            assessmentName: assessment.name,
            itemId: item.id,
            itemLabel: `${item.numberLabel}: ${item.title}`,
            allocatedMaxMarks: m.allocatedMaxMarks,
            measurementType: m.measurementType,
          });
        }
      }
      const rubric = rubricByAssessmentId.get(assessment.id);
      if (rubric) {
        for (const crit of rubric.criteria) {
          if (crit.cloIds.includes(clo.id)) {
            assessmentsCoveringClo.add(assessment.id);
            evidenceItems.push({
              assessmentId: assessment.id,
              assessmentName: assessment.name,
              itemId: crit.id,
              itemLabel: `Rubric: ${crit.name}`,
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
          for (const item of assessment.items) {
            const mapped = item.outcomeMappings.some(
              (m) => m.approvalStatus === 'professor_approved' && m.cloId === clo.id
            );
            if (mapped && g.itemMarks[item.id]?.status === 'absent') {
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
      if (sClo.meetsThresholdOnCumulative === true) {
        studentsMeetingCumulativeThreshold += 1;
      }
      if (sClo.improvementDeltaPoints !== null && sClo.improvementDeltaPoints >= 10) {
        improvedStudentCount += 1;
      }
    }

    // Per-assessment historical trend for this CLO
    const assessmentTrend: CohortCloSummary['assessmentTrend'] = [];
    for (const assessment of eligibleAssessments) {
      const scoresForAssessment: number[] = [];
      let meetingOnThisAssessment = 0;
      for (const enrol of activeEnrolments) {
        const sClo = studentSummaries[enrol.studentUserId]?.cloMap[clo.id];
        const hit = sClo?.assessmentHistory.find((h) => h.assessmentId === assessment.id);
        if (hit) {
          scoresForAssessment.push(hit.percent);
          if (
            policy.individualThresholdPercent !== null &&
            hit.percent >= policy.individualThresholdPercent - 1e-9
          ) {
            meetingOnThisAssessment += 1;
          }
        }
      }
      if (scoresForAssessment.length > 0) {
        const avg = scoresForAssessment.reduce((a, b) => a + b, 0) / scoresForAssessment.length;
        const attPct =
          policy.individualThresholdPercent !== null
            ? (meetingOnThisAssessment / scoresForAssessment.length) * 100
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

    const eligibleAssessedCount = studentsWithValidEvidence;
    const latestCohortAttainmentPercent =
      eligibleAssessedCount > 0 && policy.individualThresholdPercent !== null
        ? (studentsMeetingLatestThreshold / eligibleAssessedCount) * 100
        : null;
    const cumulativeCohortAttainmentPercent =
      eligibleAssessedCount > 0 && policy.individualThresholdPercent !== null
        ? (studentsMeetingCumulativeThreshold / eligibleAssessedCount) * 100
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
      statusCode = reassessed ? 'target_met_latest' : 'target_met_latest';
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

    const linkedProgrammeOutcomeIds = course.cloPloAlignments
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
  const groupById = new Map(course.outcomeGroups.map((g) => [g.id, g]));

  const programmeOutcomeContributions: ProgrammeOutcomeContribution[] = course.programmeOutcomes.map(
    (po) => {
      const linkedCloIds = course.cloPloAlignments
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
        for (const item of assessment.items) {
          if (
            item.outcomeMappings.some(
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
          for (const crit of rubric.criteria) {
            if (crit.programmeOutcomeIds.includes(po.id)) {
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
        aggregationConfigured: policy.programmeAggregationConfigured,
        statusBanner,
        linkedCloSummaries,
      };
    }
  );

  // 4. Formal Assessment Distribution Summaries
  const assessmentSummaries: CourseAnalyticsSnapshot['assessmentSummaries'] = eligibleAssessments.map(
    (assessment) => {
      const validMax = assessment.items.reduce((s, i) => s + (i.maxMarks ?? 0), 0);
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

  const scheduledByNow = course.chapters.filter((ch) => ch.endWeek <= course.currentWeek);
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
    totalChapters: course.chapters.length,
    completedChaptersTotal: course.chapters.filter((ch) => ch.status === 'completed').length,
    cloSummaries,
    programmeOutcomeContributions,
    studentSummaries,
    assessmentSummaries,
  };
}
