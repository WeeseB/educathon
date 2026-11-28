import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Cloud,
  Compass,
  Download,
  ExternalLink,
  Info,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { TopNav } from '../components/TopNav';
import { useApp } from '../context/AppContext';
import onetOccupationsData from '../data/onetOccupations.json';
import {
  ONET_MINI_IP_METADATA,
  RIASEC_DIMENSIONS,
  RIASEC_ORDER,
} from '../data/onetMiniIp';
import {
  getExampleCareerProfile,
  matchOccupationsExploratory,
} from '../lib/careerScoring';
import {
  deleteCareerProfileFromFirestore,
  saveCareerProfileToFirestore,
} from '../lib/firestoreSync';
import type {
  AiCareerGuideResult,
  OccupationMatchResult,
  OnetOccupation,
  RiasecProfileResult,
} from '../types/domain';

const RESULT_KEY = 'conceptlens_career_result_v1';
const SAVED_CAREERS_KEY = 'conceptlens_saved_careers_v1';

interface StoredCareerBundle {
  profile: RiasecProfileResult;
  matches: OccupationMatchResult[];
}

export const CareerResultsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useApp();
  const isExampleQuery = searchParams.get('example') === '1';

  const [savedCodes, setSavedCodes] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_CAREERS_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [jobZoneFilter, setJobZoneFilter] = useState<number | 'ALL'>('ALL');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<string | null>(null);

  // Optional AI Career Guide state
  const [studentQuestion, setStudentQuestion] = useState('');
  const [educationPref, setEducationPref] = useState('');
  const [aiGuide, setAiGuide] = useState<AiCareerGuideResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const bundle = useMemo<StoredCareerBundle | null>(() => {
    if (isExampleQuery) {
      const profile = getExampleCareerProfile();
      const matches = matchOccupationsExploratory(
        profile,
        onetOccupationsData.occupations as OnetOccupation[],
        18
      );
      return { profile, matches };
    }
    try {
      const raw = localStorage.getItem(RESULT_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as StoredCareerBundle;
    } catch {
      return null;
    }
  }, [isExampleQuery]);

  const jobZoneMeta = onetOccupationsData.jobZones as Record<
    string,
    { name: string; education: string; experience: string; training: string }
  >;

  const toggleSaveCareer = (code: string) => {
    setSavedCodes((prev) => {
      const next = prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code];
      try {
        localStorage.setItem(SAVED_CAREERS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleExportReport = () => {
    if (!bundle) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      source: 'ConceptLens — Discover Your Future',
      attribution: ONET_MINI_IP_METADATA.prescribedAttribution,
      databaseAttribution: ONET_MINI_IP_METADATA.databaseAttribution,
      profile: bundle.profile,
      topMatches: bundle.matches.slice(0, 12).map((m) => ({
        code: m.occupation.code,
        title: m.occupation.title,
        jobZone: m.occupation.jobZone,
        matchBand: m.matchBand,
        sharedDimensions: m.sharedDimensions,
      })),
      savedOccupationCodes: savedCodes,
      optionalAiGuide: aiGuide,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'conceptlens-career-profile.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteLocalResults = async () => {
    try {
      localStorage.removeItem(RESULT_KEY);
      localStorage.removeItem('conceptlens_career_draft_v1');
      localStorage.removeItem(SAVED_CAREERS_KEY);
    } catch {
      // ignore
    }
    if (user && user.emailVerified) {
      await deleteCareerProfileFromFirestore().catch(() => {});
    }
    navigate('/careers');
  };

  const handleSaveToCloud = async () => {
    if (!bundle || !user || !user.emailVerified) return;
    setCloudStatus('Saving privately...');
    try {
      await saveCareerProfileToFirestore(bundle.profile, savedCodes);
      setCloudStatus('Saved privately to your account.');
    } catch {
      setCloudStatus('Could not save to cloud right now.');
    }
  };

  const handleGenerateAiGuide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/career-guide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scores: bundle.profile.scores,
          maxPossiblePerDimension: bundle.profile.maxPossiblePerDimension,
          leadingDimensions: bundle.profile.leadingDimensions,
          matchedOccupationCodes: bundle.matches.slice(0, 8).map((m) => m.occupation.code),
          optionalStudentQuestion: studentQuestion.trim() || undefined,
          optionalEducationPreference: educationPref.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate AI career exploration guide.');
      }
      setAiGuide(data.guide);
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to generate AI career exploration guide.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  if (!bundle) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
        <TopNav />
        <main className="flex-1 max-w-2xl mx-auto px-4 sm:px-6 py-16 text-center space-y-4">
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            No saved career profile found on this device
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Complete the official 30-item O*NET® Mini Interest Profiler (about 5 minutes), enter
            your official O*NET scores manually, or preview an example profile.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/careers/assessment"
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              <Compass className="w-4 h-4" />
              <span>Start 30-Item Assessment</span>
            </Link>
            <Link
              to="/careers/results?example=1"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <span>View Example Career Profile</span>
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const { profile, matches } = bundle;

  const chartData = RIASEC_ORDER.map((dim) => ({
    code: dim,
    name: RIASEC_DIMENSIONS[dim].name,
    score: profile.scores[dim],
    max: profile.maxPossiblePerDimension,
    color: RIASEC_DIMENSIONS[dim].accentColor,
  }));

  const filteredMatches =
    jobZoneFilter === 'ALL'
      ? matches
      : matches.filter((m) => m.occupation.jobZone === jobZoneFilter);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <TopNav />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Example Profile Notice */}
        {profile.isExampleProfile && (
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm text-amber-900 dark:text-amber-200">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
              <span>
                <strong>Example Career Profile:</strong> You are previewing a sample RIASEC profile
                for demonstration purposes. Take the 30-item O*NET® Mini-IP to discover your own
                private profile.
              </span>
            </div>
            <Link
              to="/careers/assessment"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg shrink-0"
            >
              <span>Take Official 30-Item Mini-IP</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* Header + Privacy Controls */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
              {profile.instrumentVersion}
            </p>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-950 dark:text-white">
              Your Vocational Interest Profile
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Leading interest area{profile.leadingDimensions.length > 1 ? 's' : ''}:{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {profile.leadingDimensions
                  .map((d) => `${RIASEC_DIMENSIONS[d].name} (${d})`)
                  .join(' · ')}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportReport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>

            {user && user.emailVerified && !profile.isExampleProfile && (
              <button
                type="button"
                onClick={() => void handleSaveToCloud()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 rounded-lg"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>Save Privately to Account</span>
              </button>
            )}

            <Link
              to="/careers/assessment"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retake</span>
            </Link>

            {!profile.isExampleProfile &&
              (!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Local Results</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleDeleteLocalResults()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
                >
                  <span>Confirm Permanent Delete</span>
                </button>
              ))}
          </div>
        </div>

        {cloudStatus && (
          <p className="text-xs text-indigo-700 dark:text-indigo-400 px-1">{cloudStatus}</p>
        )}

        {/* Transparent Tie & Low-Differentiation Guidance */}
        {(profile.hasTopTie || profile.isLowDifferentiation) && (
          <div className="p-4 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-sm text-sky-900 dark:text-sky-200 space-y-1">
            {profile.hasTopTie && (
              <p>
                <strong>Tied Top Interest Areas:</strong>{' '}
                {profile.rankedGroups[0].dimensions
                  .map((d) => RIASEC_DIMENSIONS[d].name)
                  .join(' and ')}{' '}
                received the exact same highest score ({profile.rankedGroups[0].score} /{' '}
                {profile.maxPossiblePerDimension}). Both are treated equally — ConceptLens never
                breaks ties arbitrarily.
              </p>
            )}
            {profile.isLowDifferentiation && (
              <p>
                <strong>Broad / Evenly Balanced Profile:</strong> Your scores across all six areas
                are close together (spread of {profile.spread} point
                {profile.spread === 1 ? '' : 's'}). This is completely normal — explore a wide
                variety of occupations below and try hands-on projects or clubs to discover what
                energizes you most.
              </p>
            )}
          </div>
        )}

        {/* Dual RIASEC Visualizations: Radar Chart + Horizontal Bar Chart */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
              Six-Axis RIASEC Interest Radar
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Official deterministic scores on a 0 – {profile.maxPossiblePerDimension} scale.
            </p>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={chartData}>
                  <PolarGrid stroke="#CBD5E1" />
                  <PolarAngleAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <PolarRadiusAxis
                    angle={30}
                    domain={[0, profile.maxPossiblePerDimension]}
                    tick={false}
                    axisLine={false}
                  />
                  <Radar
                    name="Interest Score"
                    dataKey="score"
                    stroke="#0D9488"
                    fill="#0D9488"
                    fillOpacity={0.28}
                    strokeWidth={2}
                  />
                  <Tooltip
                    formatter={(val) => [
                      `${val ?? 0} / ${profile.maxPossiblePerDimension}`,
                      'Score',
                    ]}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
              RIASEC Score Comparison
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Exact numeric scores across all six vocational interest areas.
            </p>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} layout="vertical" margin={{ left: 12, right: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis
                    type="number"
                    domain={[0, profile.maxPossiblePerDimension]}
                    tick={{ fontSize: 11 }}
                  />
                  <YAxis type="category" dataKey="name" width={98} tick={{ fontSize: 12 }} />
                  <Tooltip
                    formatter={(val) => [
                      `${val ?? 0} / ${profile.maxPossiblePerDimension}`,
                      'Score',
                    ]}
                  />
                  <Bar dataKey="score" radius={[0, 6, 6, 0]} maxBarSize={26}>
                    {chartData.map((entry) => (
                      <Cell key={entry.code} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Accessible Numeric Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {RIASEC_ORDER.map((dim) => {
            const meta = RIASEC_DIMENSIONS[dim];
            const isLeading = profile.leadingDimensions.includes(dim);
            return (
              <div
                key={dim}
                className={`p-4 rounded-xl border ${
                  isLeading
                    ? 'bg-teal-50/60 dark:bg-teal-950/30 border-teal-300 dark:border-teal-800'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {meta.name}
                  </span>
                  <span className="font-mono font-bold" style={{ color: meta.accentColor }}>
                    {dim}
                  </span>
                </div>
                <p className="mt-1.5 text-2xl font-display font-bold tabular-nums text-slate-950 dark:text-white">
                  {profile.scores[dim]}
                  <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                    /{profile.maxPossiblePerDimension}
                  </span>
                </p>
              </div>
            );
          })}
        </div>

        {/* Matched Official O*NET 31.0 Occupations */}
        <section className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">
                Matched Official O*NET® 31.0 Occupations
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Exploratory profile-shape alignment against official O*NET Occupational Interest
                profiles. Preparation levels reflect U.S. O*NET Job Zones 1–5; local education
                pathways vary by country.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                aria-label="Filter by O*NET Job Zone"
                value={jobZoneFilter}
                onChange={(e) =>
                  setJobZoneFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                }
                className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
              >
                <option value="ALL">All Preparation Levels (Job Zones 1–5)</option>
                {[1, 2, 3, 4, 5].map((z) => (
                  <option key={z} value={z}>
                    Job Zone {z}: {jobZoneMeta[String(z)]?.name ?? ''}
                  </option>
                ))}
              </select>
              <Link
                to="/careers/explore"
                className="px-3.5 py-2 text-xs font-medium text-teal-700 dark:text-teal-400 border border-teal-300 dark:border-teal-800 hover:bg-teal-50 dark:hover:bg-teal-950/50 rounded-lg"
              >
                Browse All 135 Occupations
              </Link>
            </div>
          </div>

          {filteredMatches.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500">
              No top matches found in Job Zone {jobZoneFilter}. Try selecting All Preparation Levels
              or browse the full O*NET catalog.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredMatches.map((m) => {
                const isSaved = savedCodes.includes(m.occupation.code);
                const jz = jobZoneMeta[String(m.occupation.jobZone)];
                return (
                  <div
                    key={m.occupation.code}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-teal-700 dark:text-teal-400">
                            {m.matchBand}
                          </span>
                          <span> · Job Zone {m.occupation.jobZone}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleSaveCareer(m.occupation.code)}
                          aria-label={isSaved ? 'Remove from saved careers' : 'Save career'}
                          className="text-slate-400 hover:text-teal-600 dark:hover:text-teal-400"
                        >
                          {isSaved ? (
                            <BookmarkCheck className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                          ) : (
                            <Bookmark className="w-4 h-4" />
                          )}
                        </button>
                      </div>

                      <h3 className="text-base font-display font-bold text-slate-900 dark:text-slate-50 leading-snug">
                        {m.occupation.title}
                      </h3>

                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-3 leading-relaxed">
                        {m.occupation.description}
                      </p>

                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Shared interests:{' '}
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {m.sharedDimensions.length > 0
                            ? m.sharedDimensions.map((d) => RIASEC_DIMENSIONS[d].name).join(', ')
                            : 'Broad exploratory fit'}
                        </span>
                        {jz ? ` · ${jz.name}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <Link
                        to={`/careers/explore/${encodeURIComponent(m.occupation.code)}`}
                        className="font-semibold text-indigo-700 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
                      >
                        <span>Explore Career</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                      <a
                        href={`https://www.onetonline.org/link/summary/${encodeURIComponent(m.occupation.code)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 inline-flex items-center gap-1"
                      >
                        <span>O*NET {m.occupation.code}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Clearly Separated Optional AI Career Exploration Guide & Action Plan */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-5">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
              Optional AI Career Exploration Guide · Separate from Official O*NET Scores
            </p>
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-50">
              Generate a Personalized Exploration &amp; Action Plan
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Ask Gemini to translate your official RIASEC scores and top O*NET matches into
              beginner projects, useful school subjects, and thoughtful questions for a mentor or
              guidance counselor. This helper never changes your official scores.
            </p>
          </div>

          <form onSubmit={(e) => void handleGenerateAiGuide(e)} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5">
              <input
                value={studentQuestion}
                onChange={(e) => setStudentQuestion(e.target.value)}
                placeholder="Optional question (e.g., How can I combine science and helping people?)"
                className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="md:col-span-4">
              <input
                value={educationPref}
                onChange={(e) => setEducationPref(e.target.value)}
                placeholder="Optional pathway preference (e.g., Vocational, University, Unsure)"
                className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={aiLoading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                <span>{aiLoading ? 'Generating Guide...' : 'Build Exploration Plan'}</span>
              </button>
            </div>
          </form>

          {aiError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-300 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{aiError}</span>
            </div>
          )}

          {aiGuide && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-6 text-sm">
              <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                {aiGuide.overview}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                      How Your Interests Connect to Real Work
                    </h3>
                    <ul className="mt-1.5 list-disc list-inside space-y-1 text-slate-700 dark:text-slate-300">
                      {aiGuide.interestActivityConnections.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Useful Subjects &amp; Foundations to Explore
                    </h3>
                    <ul className="mt-1.5 list-disc list-inside space-y-1 text-slate-700 dark:text-slate-300">
                      {aiGuide.usefulSubjects.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Questions for a Teacher or Career Counselor
                    </h3>
                    <ul className="mt-1.5 list-disc list-inside space-y-1 text-slate-700 dark:text-slate-300">
                      {aiGuide.counsellorQuestions.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                      Beginner Projects &amp; Hands-On Ideas
                    </h3>
                    <ul className="mt-1.5 list-disc list-inside space-y-1 text-slate-700 dark:text-slate-300">
                      {aiGuide.beginnerProjects.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Step-by-Step Exploration Action Plan
                    </h3>
                    <ol className="mt-1.5 space-y-2">
                      {aiGuide.actionPlanSteps.map((s, i) => (
                        <li
                          key={i}
                          className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700"
                        >
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {i + 1}. {s.step}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                            {s.detail}
                          </p>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                {aiGuide.disclaimer}
              </p>
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
          <p>{ONET_MINI_IP_METADATA.prescribedAttribution}</p>
          <p>{ONET_MINI_IP_METADATA.databaseAttribution}</p>
        </div>
      </footer>
    </div>
  );
};
