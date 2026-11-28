import {
  OFFICIAL_MINI_IP_ITEMS,
  ONET_MINI_IP_METADATA,
  RIASEC_ORDER,
} from '../data/onetMiniIp';
import type {
  OccupationMatchResult,
  OnetOccupation,
  RiasecDimension,
  RiasecProfileResult,
  RiasecScores,
} from '../types/domain';

/**
 * Deterministic scoring for the official 2016 O*NET Mini-IP (30 items, 0..4 per item, 0..20 per RIASEC dimension).
 * Strictly requires all 30 items to be answered; never scores missing items as 0.
 * Handles ties transparently without arbitrarily forcing a single top dimension.
 */
export function scoreOfficialMiniIp(answers: Record<number, number>): RiasecProfileResult {
  const missingIndices: number[] = [];
  for (const item of OFFICIAL_MINI_IP_ITEMS) {
    const val = answers[item.index];
    if (typeof val !== 'number' || !Number.isInteger(val) || val < 0 || val > 4) {
      missingIndices.push(item.index);
    }
  }

  if (missingIndices.length > 0) {
    throw new Error(
      `All 30 official Mini-IP items must be answered before scoring. Missing or invalid item(s): ${missingIndices
        .slice(0, 5)
        .join(', ')}${missingIndices.length > 5 ? '...' : ''}.`
    );
  }

  const scores: RiasecScores = { R: 0, I: 0, A: 0, S: 0, E: 0, C: 0 };
  for (const item of OFFICIAL_MINI_IP_ITEMS) {
    scores[item.dimension] += answers[item.index];
  }

  return buildRiasecProfileResult({
    scores,
    maxPossiblePerDimension: ONET_MINI_IP_METADATA.dimensionScoreMax,
    instrumentVersion: ONET_MINI_IP_METADATA.instrumentVersion,
    scoringConvention: ONET_MINI_IP_METADATA.scoringConvention,
    sourceMode: 'onet_mini_ip_2016',
  });
}

/**
 * Last-resort / manual official score entry (e.g., student completed the profiler at onetinterestprofiler.org
 * and enters their official 6 RIASEC scores).
 */
export function scoreManualOfficialRiasec(
  scores: RiasecScores,
  maxPossiblePerDimension = 40
): RiasecProfileResult {
  for (const dim of RIASEC_ORDER) {
    const v = scores[dim];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > maxPossiblePerDimension) {
      throw new Error(`Invalid score for ${dim}: must be between 0 and ${maxPossiblePerDimension}.`);
    }
  }

  return buildRiasecProfileResult({
    scores: { ...scores },
    maxPossiblePerDimension,
    instrumentVersion: 'Manual entry of official O*NET Interest Profiler scores',
    scoringConvention: `Direct entry of official 0–${maxPossiblePerDimension} RIASEC scores obtained from onetinterestprofiler.org.`,
    sourceMode: 'manual_official_scores',
  });
}

function buildRiasecProfileResult(params: {
  scores: RiasecScores;
  maxPossiblePerDimension: number;
  instrumentVersion: string;
  scoringConvention: string;
  sourceMode: RiasecProfileResult['sourceMode'];
  isExampleProfile?: boolean;
}): RiasecProfileResult {
  const {
    scores,
    maxPossiblePerDimension,
    instrumentVersion,
    scoringConvention,
    sourceMode,
    isExampleProfile,
  } = params;

  // Group dimensions by exact score so ties are surfaced transparently
  const uniqueScores = Array.from(new Set(RIASEC_ORDER.map((d) => scores[d]))).sort((a, b) => b - a);
  const rankedGroups = uniqueScores.map((score, idx) => ({
    rank: idx + 1,
    score,
    dimensions: RIASEC_ORDER.filter((d) => scores[d] === score),
  }));

  const maxScore = uniqueScores[0] ?? 0;
  const minScore = uniqueScores[uniqueScores.length - 1] ?? 0;
  const spread = maxScore - minScore;

  // Low differentiation threshold: range <= 15% of scale (e.g. <= 3 points on a 0–20 scale)
  const isLowDifferentiation = spread <= Math.max(2, Math.round(maxPossiblePerDimension * 0.15));

  const topGroup = rankedGroups[0];
  const hasTopTie = (topGroup?.dimensions.length ?? 0) > 1;

  // Leading dimensions: include all tied top-rank dimensions plus rank-2 if top rank has only 1 dimension
  const leadingDimensions: RiasecDimension[] = [];
  for (const group of rankedGroups) {
    if (leadingDimensions.length === 0) {
      leadingDimensions.push(...group.dimensions);
    } else if (leadingDimensions.length < 3 && maxScore - group.score <= Math.max(3, Math.round(maxPossiblePerDimension * 0.2))) {
      leadingDimensions.push(...group.dimensions);
    }
    if (leadingDimensions.length >= 3) break;
  }

  return {
    scores,
    maxPossiblePerDimension,
    rankedGroups,
    leadingDimensions,
    hasTopTie,
    isLowDifferentiation,
    spread,
    instrumentVersion,
    scoringConvention,
    sourceMode,
    completedAt: new Date().toISOString(),
    isExampleProfile,
  };
}

/**
 * Transparent ConceptLens exploratory matching against official O*NET 31.0 Occupational Interest (OI) profiles.
 * Normalizes student scores (0..maxPossible) and O*NET OI scores (1.00..7.00) to [0, 1] before comparing
 * profile shape (centered Pearson correlation when variance > 0) combined with cosine similarity.
 * Never outputs fabricated "suitability percentages".
 */
export function matchOccupationsExploratory(
  profile: RiasecProfileResult,
  occupations: OnetOccupation[],
  limit = 18
): OccupationMatchResult[] {
  if (!occupations.length) return [];

  const studentVec = RIASEC_ORDER.map((d) =>
    profile.maxPossiblePerDimension > 0 ? profile.scores[d] / profile.maxPossiblePerDimension : 0
  );
  const studentMean = studentVec.reduce((a, b) => a + b, 0) / 6;
  const studentCentered = studentVec.map((v) => v - studentMean);
  const studentStd = Math.sqrt(studentCentered.reduce((sum, v) => sum + v * v, 0));
  const studentNorm = Math.sqrt(studentVec.reduce((sum, v) => sum + v * v, 0));

  const topStudentDims = new Set(profile.leadingDimensions.slice(0, 3));

  const results: OccupationMatchResult[] = occupations.map((occ) => {
    // Official O*NET OI scores range from 1.00 to 7.00 -> normalize to [0, 1]
    const occVec = RIASEC_ORDER.map((d) => Math.max(0, Math.min(1, ((occ.riasec[d] ?? 1) - 1) / 6)));
    const occMean = occVec.reduce((a, b) => a + b, 0) / 6;
    const occCentered = occVec.map((v) => v - occMean);
    const occStd = Math.sqrt(occCentered.reduce((sum, v) => sum + v * v, 0));
    const occNorm = Math.sqrt(occVec.reduce((sum, v) => sum + v * v, 0));

    let similarity = 0;

    if (studentStd > 1e-6 && occStd > 1e-6) {
      // Pearson correlation in [-1, 1] mapped to [0, 1], blended with cosine similarity for magnitude fidelity
      const pearson =
        studentCentered.reduce((sum, v, i) => sum + v * occCentered[i], 0) / (studentStd * occStd);
      const cosine =
        studentNorm > 1e-6 && occNorm > 1e-6
          ? studentVec.reduce((sum, v, i) => sum + v * occVec[i], 0) / (studentNorm * occNorm)
          : 0;
      similarity = 0.65 * ((pearson + 1) / 2) + 0.35 * cosine;
    } else if (studentNorm > 1e-6 && occNorm > 1e-6) {
      // Flat/uniform non-zero student profile: fall back cleanly to cosine similarity
      similarity = studentVec.reduce((sum, v, i) => sum + v * occVec[i], 0) / (studentNorm * occNorm);
    } else {
      // Zero-vector profile (all Strongly Dislike): preserve exploratory browsing with neutral similarity
      similarity = 0.5;
    }

    const occTopDims = [...RIASEC_ORDER]
      .sort((a, b) => (occ.riasec[b] ?? 0) - (occ.riasec[a] ?? 0))
      .slice(0, 3);

    const sharedDimensions = occTopDims.filter((d) => topStudentDims.has(d));

    let matchBand: OccupationMatchResult['matchBand'] = 'Exploratory match';
    if (!profile.isLowDifferentiation && similarity >= 0.82 && sharedDimensions.length >= 2) {
      matchBand = 'Strong interest alignment';
    } else if (!profile.isLowDifferentiation && similarity >= 0.68 && sharedDimensions.length >= 1) {
      matchBand = 'Good interest alignment';
    }

    return {
      occupation: occ,
      similarityScore: Math.round(similarity * 1000) / 1000,
      matchBand,
      sharedDimensions,
      matchingMethod: 'conceptlens_exploratory_matching',
    };
  });

  results.sort((a, b) => b.similarityScore - a.similarityScore || a.occupation.title.localeCompare(b.occupation.title));
  return results.slice(0, limit);
}

/**
 * Clearly labelled Example Career Profile for live hackathon presentations
 * so presenters can demonstrate the Career Orientation results page immediately.
 */
export function getExampleCareerProfile(): RiasecProfileResult {
  return buildRiasecProfileResult({
    scores: { R: 13, I: 18, A: 11, S: 14, E: 8, C: 10 },
    maxPossiblePerDimension: 20,
    instrumentVersion: ONET_MINI_IP_METADATA.instrumentVersion,
    scoringConvention: ONET_MINI_IP_METADATA.scoringConvention,
    sourceMode: 'onet_mini_ip_2016',
    isExampleProfile: true,
  });
}
