import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  ExternalLink,
  Scale,
  Search,
  X,
} from 'lucide-react';
import { TopNav } from '../components/TopNav';
import onetOccupationsData from '../data/onetOccupations.json';
import {
  ONET_MINI_IP_METADATA,
  RIASEC_DIMENSIONS,
  RIASEC_ORDER,
} from '../data/onetMiniIp';
import type { OnetOccupation, RiasecDimension } from '../types/domain';

const SAVED_CAREERS_KEY = 'conceptlens_saved_careers_v1';

export const CareerExplorePage: React.FC = () => {
  const { code: routeCode } = useParams<{ code?: string }>();
  const navigate = useNavigate();

  const allOccupations = onetOccupationsData.occupations as OnetOccupation[];
  const jobZones = onetOccupationsData.jobZones as Record<
    string,
    { zone: number; name: string; education: string; experience: string; training: string }
  >;

  const [search, setSearch] = useState('');
  const [dimFilter, setDimFilter] = useState<RiasecDimension | 'ALL'>('ALL');
  const [zoneFilter, setZoneFilter] = useState<number | 'ALL'>('ALL');
  const [savedOnly, setSavedOnly] = useState(false);

  const [savedCodes, setSavedCodes] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_CAREERS_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [compareCodes, setCompareCodes] = useState<string[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);

  const selectedOccupation = useMemo(() => {
    if (!routeCode) return null;
    const decoded = decodeURIComponent(routeCode);
    return allOccupations.find((o) => o.code === decoded) ?? null;
  }, [allOccupations, routeCode]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allOccupations.filter((occ) => {
      if (savedOnly && !savedCodes.includes(occ.code)) return false;
      if (zoneFilter !== 'ALL' && occ.jobZone !== zoneFilter) return false;
      if (dimFilter !== 'ALL') {
        const topTwo = [...RIASEC_ORDER]
          .sort((a, b) => occ.riasec[b] - occ.riasec[a])
          .slice(0, 2);
        if (!topTwo.includes(dimFilter)) return false;
      }
      if (!q) return true;
      return (
        occ.title.toLowerCase().includes(q) ||
        occ.description.toLowerCase().includes(q) ||
        occ.code.toLowerCase().includes(q)
      );
    });
  }, [allOccupations, dimFilter, savedCodes, savedOnly, search, zoneFilter]);

  const compareList = useMemo(
    () =>
      compareCodes
        .map((c) => allOccupations.find((o) => o.code === c))
        .filter((o): o is OnetOccupation => Boolean(o)),
    [allOccupations, compareCodes]
  );

  const toggleSave = (code: string) => {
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

  const toggleCompare = (code: string) => {
    setCompareCodes((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      if (prev.length >= 3) return prev;
      return [...prev, code];
    });
  };

  const getTopDims = (occ: OnetOccupation) =>
    [...RIASEC_ORDER].sort((a, b) => occ.riasec[b] - occ.riasec[a]).slice(0, 3);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <TopNav />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <Link
              to="/careers"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Career Orientation</span>
            </Link>
            <h1 className="mt-1 text-2xl sm:text-3xl font-display font-bold text-slate-950 dark:text-white">
              Explore Official O*NET® 31.0 Occupations
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Browse {allOccupations.length} diverse occupations across all six RIASEC areas and
              five Job Zones, and compare up to 3 careers side by side.
            </p>
          </div>

          {compareCodes.length > 0 && (
            <button
              type="button"
              onClick={() => setShowCompareModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg shrink-0"
            >
              <Scale className="w-4 h-4" />
              <span>Compare Selected ({compareCodes.length}/3)</span>
            </button>
          )}
        </div>

        {/* Selected Occupation Detail Panel */}
        {selectedOccupation && (
          <section className="bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-800 rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                    O*NET-SOC {selectedOccupation.code}
                  </span>
                  <span>·</span>
                  <span>
                    Job Zone {selectedOccupation.jobZone}:{' '}
                    {jobZones[String(selectedOccupation.jobZone)]?.name}
                  </span>
                  <span>·</span>
                  <span>
                    Leading RIASEC:{' '}
                    {getTopDims(selectedOccupation)
                      .map((d) => RIASEC_DIMENSIONS[d].name)
                      .join(', ')}
                  </span>
                </div>
                <h2 className="text-2xl font-display font-bold text-slate-950 dark:text-white">
                  {selectedOccupation.title}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                  {selectedOccupation.description}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleSave(selectedOccupation.code)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {savedCodes.includes(selectedOccupation.code) ? (
                    <>
                      <BookmarkCheck className="w-3.5 h-3.5 text-teal-600" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>Save Career</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={
                    !compareCodes.includes(selectedOccupation.code) && compareCodes.length >= 3
                  }
                  onClick={() => toggleCompare(selectedOccupation.code)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-950/50 disabled:opacity-40"
                >
                  <Scale className="w-3.5 h-3.5" />
                  <span>
                    {compareCodes.includes(selectedOccupation.code)
                      ? 'In Comparison'
                      : 'Add to Compare'}
                  </span>
                </button>
                <a
                  href={`https://www.onetonline.org/link/summary/${encodeURIComponent(selectedOccupation.code)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  <span>Full O*NET Profile</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => navigate('/careers/explore')}
                  aria-label="Close career details"
                  className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4 border-t border-slate-200 dark:border-slate-800">
              {/* Tasks & Skills */}
              <div className="lg:col-span-7 space-y-5">
                {selectedOccupation.tasks.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Typical Day-to-Day Tasks
                    </h3>
                    <ul className="mt-2 list-disc list-inside space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                      {selectedOccupation.tasks.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {selectedOccupation.skills.length > 0 && (
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Key Skills
                      </h3>
                      <ul className="mt-2 space-y-1 text-sm text-slate-700 dark:text-slate-300">
                        {selectedOccupation.skills.map((s, i) => (
                          <li key={i}>· {s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {selectedOccupation.knowledge.length > 0 && (
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Core Knowledge Areas
                      </h3>
                      <ul className="mt-2 space-y-1 text-sm text-slate-700 dark:text-slate-300">
                        {selectedOccupation.knowledge.map((k, i) => (
                          <li key={i}>· {k}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              {/* Official O*NET RIASEC Profile & Job Zone */}
              <div className="lg:col-span-5 space-y-5">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    O*NET Occupational Interest Profile (1.0 – 7.0 Scale)
                  </h3>
                  <div className="space-y-2">
                    {RIASEC_ORDER.map((dim) => {
                      const val = selectedOccupation.riasec[dim];
                      const pct = Math.round(((val - 1) / 6) * 100);
                      return (
                        <div key={dim} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-medium text-slate-700 dark:text-slate-200">
                              {RIASEC_DIMENSIONS[dim].name} ({dim})
                            </span>
                            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              {val.toFixed(2)}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.max(4, pct)}%`,
                                backgroundColor: RIASEC_DIMENSIONS[dim].accentColor,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {jobZones[String(selectedOccupation.jobZone)] && (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                    <h3 className="font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Typical Preparation · Job Zone {selectedOccupation.jobZone} (U.S. O*NET)
                    </h3>
                    <p>
                      <strong>Education:</strong>{' '}
                      {jobZones[String(selectedOccupation.jobZone)].education}
                    </p>
                    <p>
                      <strong>Training:</strong>{' '}
                      {jobZones[String(selectedOccupation.jobZone)].training}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                      Note: U.S. O*NET Job Zone guidance is informational; degree, apprenticeship,
                      and licensing pathways vary internationally.
                    </p>
                  </div>
                )}

                {selectedOccupation.relatedCodes.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                      Related O*NET Occupations
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {allOccupations
                        .filter((o) => selectedOccupation.relatedCodes.includes(o.code))
                        .slice(0, 6)
                        .map((rel) => (
                          <Link
                            key={rel.code}
                            to={`/careers/explore/${encodeURIComponent(rel.code)}`}
                            className="px-2.5 py-1 text-xs font-medium text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/50"
                          >
                            {rel.title}
                          </Link>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Filter Bar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search occupations by title, description, or O*NET code..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="md:col-span-3">
            <select
              aria-label="Filter by RIASEC interest area"
              value={dimFilter}
              onChange={(e) => setDimFilter(e.target.value as RiasecDimension | 'ALL')}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ALL">All RIASEC Interest Areas</option>
              {RIASEC_ORDER.map((d) => (
                <option key={d} value={d}>
                  {RIASEC_DIMENSIONS[d].name} ({d})
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              aria-label="Filter by Job Zone"
              value={zoneFilter}
              onChange={(e) =>
                setZoneFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ALL">All Job Zones</option>
              {[1, 2, 3, 4, 5].map((z) => (
                <option key={z} value={z}>
                  Job Zone {z}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() => setSavedOnly((v) => !v)}
              className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border transition-colors ${
                savedOnly
                  ? 'bg-teal-700 border-teal-700 text-white'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Bookmark className="w-4 h-4" />
              <span>Saved ({savedCodes.length})</span>
            </button>
          </div>
        </div>

        {/* Occupations Grid */}
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Showing {filtered.length} of {allOccupations.length} official O*NET® 31.0 occupations.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((occ) => {
            const isSaved = savedCodes.includes(occ.code);
            const isCompared = compareCodes.includes(occ.code);
            const topDims = getTopDims(occ);
            return (
              <div
                key={occ.code}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono">
                      {occ.code} · Zone {occ.jobZone}
                    </span>
                    <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                      {topDims.join('·')}
                    </span>
                  </div>
                  <Link
                    to={`/careers/explore/${encodeURIComponent(occ.code)}`}
                    className="block text-base font-display font-bold text-slate-900 dark:text-slate-50 hover:text-indigo-700 dark:hover:text-indigo-400 leading-snug"
                  >
                    {occ.title}
                  </Link>
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-3 leading-relaxed">
                    {occ.description}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <Link
                    to={`/careers/explore/${encodeURIComponent(occ.code)}`}
                    className="font-semibold text-indigo-700 dark:text-indigo-400 hover:underline"
                  >
                    View Details
                  </Link>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!isCompared && compareCodes.length >= 3}
                      onClick={() => toggleCompare(occ.code)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-medium transition-colors disabled:opacity-35 ${
                        isCompared
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {isCompared && <Check className="w-3 h-3" />}
                      <span>{isCompared ? 'Comparing' : 'Compare'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSave(occ.code)}
                      aria-label={isSaved ? 'Unsave career' : 'Save career'}
                      className="p-1 text-slate-400 hover:text-teal-600 dark:hover:text-teal-400"
                    >
                      {isSaved ? (
                        <BookmarkCheck className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                      ) : (
                        <Bookmark className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </main>

      {/* Side-by-Side 3-Way Comparison Modal */}
      {showCompareModal && compareList.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Compare selected O*NET occupations"
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-5xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  Side-by-Side Career Comparison ({compareList.length}/3)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Official O*NET® 31.0 occupational profiles compared across interests, preparation,
                  and core skills.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCompareModal(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close comparison"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-auto">
              <div
                className="grid gap-5"
                style={{
                  gridTemplateColumns: `repeat(${compareList.length}, minmax(240px, 1fr))`,
                }}
              >
                {compareList.map((occ) => (
                  <div
                    key={occ.code}
                    className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 bg-slate-50/40 dark:bg-slate-950/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-[11px] text-teal-700 dark:text-teal-400">
                          {occ.code}
                        </span>
                        <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                          {occ.title}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleCompare(occ.code)}
                        className="text-xs text-slate-400 hover:text-rose-600"
                        aria-label={`Remove ${occ.title} from comparison`}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="text-xs space-y-1">
                      <p className="font-semibold text-slate-700 dark:text-slate-200">
                        Job Zone {occ.jobZone} ({jobZones[String(occ.jobZone)]?.name})
                      </p>
                      <p className="text-slate-600 dark:text-slate-400">
                        {jobZones[String(occ.jobZone)]?.education}
                      </p>
                    </div>

                    <div className="text-xs space-y-1">
                      <p className="font-semibold text-slate-700 dark:text-slate-200">
                        Leading Interests
                      </p>
                      <p className="text-teal-700 dark:text-teal-400 font-medium">
                        {getTopDims(occ)
                          .map((d) => `${RIASEC_DIMENSIONS[d].name} (${occ.riasec[d].toFixed(1)})`)
                          .join(' · ')}
                      </p>
                    </div>

                    <div className="text-xs space-y-1">
                      <p className="font-semibold text-slate-700 dark:text-slate-200">
                        Core Skills
                      </p>
                      <ul className="space-y-0.5 text-slate-600 dark:text-slate-400">
                        {occ.skills.slice(0, 5).map((s, i) => (
                          <li key={i}>· {s}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="text-xs space-y-1">
                      <p className="font-semibold text-slate-700 dark:text-slate-200">
                        Typical Tasks
                      </p>
                      <ul className="space-y-1 text-slate-600 dark:text-slate-400">
                        {occ.tasks.slice(0, 3).map((t, i) => (
                          <li key={i}>· {t}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 text-xs text-slate-500 dark:text-slate-400">
          {ONET_MINI_IP_METADATA.databaseAttribution}
        </div>
      </footer>
    </div>
  );
};
