import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getExampleCareerProfile,
  matchOccupationsExploratory,
  scoreOfficialMiniIp,
} from './careerScoring';
import { OFFICIAL_MINI_IP_ITEMS } from '../data/onetMiniIp';
import onetData from '../data/onetOccupations.json';
import type { OnetOccupation } from '../types/domain';

test('OFFICIAL_MINI_IP_ITEMS has exactly 30 items with 5 per RIASEC dimension', () => {
  assert.equal(OFFICIAL_MINI_IP_ITEMS.length, 30);
  const counts: Record<string, number> = { R: 0, I: 0, A: 0, S: 0, E: 0, C: 0 };
  for (const item of OFFICIAL_MINI_IP_ITEMS) {
    counts[item.dimension] += 1;
  }
  assert.deepEqual(counts, { R: 5, I: 5, A: 5, S: 5, E: 5, C: 5 });
});

test('scoreOfficialMiniIp rejects incomplete questionnaires rather than scoring missing as 0', () => {
  const incomplete: Record<number, number> = { 1: 4, 2: 3 };
  assert.throws(() => scoreOfficialMiniIp(incomplete), /All 30 official Mini-IP items/);
});

test('scoreOfficialMiniIp scores 0-20 per dimension and exposes ties transparently', () => {
  const answers: Record<number, number> = {};
  for (const item of OFFICIAL_MINI_IP_ITEMS) {
    if (item.dimension === 'I' || item.dimension === 'R') answers[item.index] = 4; // 20 each (tie!)
    else if (item.dimension === 'A') answers[item.index] = 2; // 10
    else answers[item.index] = 1; // 5
  }
  const result = scoreOfficialMiniIp(answers);
  assert.equal(result.scores.I, 20);
  assert.equal(result.scores.R, 20);
  assert.equal(result.scores.A, 10);
  assert.equal(result.hasTopTie, true);
  assert.deepEqual(result.rankedGroups[0].dimensions.sort(), ['I', 'R']);
  assert.equal(result.isLowDifferentiation, false);
});

test('scoreOfficialMiniIp detects flat/uniform profiles and matching handles zero-variance safely', () => {
  const flat: Record<number, number> = {};
  for (const item of OFFICIAL_MINI_IP_ITEMS) {
    flat[item.index] = 2; // all 10
  }
  const result = scoreOfficialMiniIp(flat);
  assert.equal(result.isLowDifferentiation, true);
  assert.equal(result.spread, 0);

  const matches = matchOccupationsExploratory(result, onetData.occupations as OnetOccupation[], 10);
  assert.equal(matches.length, 10);
  assert.ok(matches.every((m) => m.matchBand === 'Exploratory match'));
});

test('matchOccupationsExploratory ranks Investigative/Realistic careers high for example STEM profile', () => {
  const example = getExampleCareerProfile();
  const matches = matchOccupationsExploratory(example, onetData.occupations as OnetOccupation[], 12);
  assert.equal(matches.length, 12);
  assert.ok(matches[0].occupation.riasec.I >= 4.5);
  assert.equal(matches[0].matchingMethod, 'conceptlens_exploratory_matching');
});
