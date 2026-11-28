import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ExternalLink, ShieldCheck, BookOpen, Scale } from 'lucide-react';
import { TopNav } from '../components/TopNav';
import { ONET_MINI_IP_METADATA } from '../data/onetMiniIp';

export const CareerAboutPage: React.FC = () => {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <TopNav />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        <div>
          <Link
            to="/careers"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Career Orientation</span>
          </Link>
          <h1 className="mt-4 text-3xl sm:text-4xl font-display font-bold tracking-tight text-slate-950 dark:text-white">
            Methodology, Scientific Foundations &amp; Privacy
          </h1>
          <p className="mt-2 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            How ConceptLens separates deterministic educational measurement from AI-assisted
            synthesis, and how official O*NET® vocational interest tools are licensed and scored.
          </p>
        </div>

        {/* Section 1: Module A Misconception Engine */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-4">
          <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-400">
            <BookOpen className="w-5 h-5" />
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-50">
              Module A — Deterministic Misconception Evidence Engine
            </h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            ConceptLens treats diagnostic multiple-choice distractors as evidence of plausible
            student reasoning pathways rather than binary pass/fail errors. All misconception
            evidence states are computed deterministically on the server from distinct question
            responses — never guessed or invented by an LLM:
          </p>
          <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
            <li>
              <strong>Preliminary indication:</strong> One distinct question produced a response
              mapped to a misconception. Teachers are prompted to verify before drawing conclusions.
            </li>
            <li>
              <strong>Repeated indication:</strong> Two or more distinct questions produced
              responses supporting the same canonical misconception ID.
            </li>
            <li>
              <strong>Mixed evidence:</strong> Both supporting and accurate responses occurred
              across relevant items.
            </li>
            <li>
              <strong>Improvement observed:</strong> Following a targeted instructional
              intervention, the student answered a fresh verification item accurately where prior
              items supported the misconception.
            </li>
            <li>
              <strong>Matched-cohort intervention metrics:</strong> Before-and-after comparisons
              strictly match students who answered both baseline and verification items, reporting
              participation changes separately and noting that immediate gains do not prove permanent
              causation.
            </li>
          </ul>
          <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
            ConceptLens is a formative instructional support tool. It does not perform clinical,
            psychological, or IQ diagnoses, nor does it assign permanent labels to students.
          </p>
        </section>

        {/* Section 2: Official O*NET Mini-IP */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-4">
          <div className="flex items-center gap-2 text-teal-700 dark:text-teal-400">
            <Scale className="w-5 h-5" />
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-50">
              Module B — Official O*NET® Mini Interest Profiler (Mini-IP) &amp; O*NET® 31.0
            </h2>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm pt-2">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Instrument
              </dt>
              <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                {ONET_MINI_IP_METADATA.instrumentName}
              </dd>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Theoretical Foundation
              </dt>
              <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                {ONET_MINI_IP_METADATA.theoreticalFoundation}
              </dd>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Deterministic Scoring Rule
              </dt>
              <dd className="mt-1 text-slate-700 dark:text-slate-300">
                {ONET_MINI_IP_METADATA.scoringConvention}
              </dd>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Occupation Matching Method
              </dt>
              <dd className="mt-1 text-slate-700 dark:text-slate-300">
                Exploratory profile-shape comparison (centered Pearson correlation blended with
                cosine similarity) against official O*NET 31.0 Occupational Interest (OI) profiles
                (1.00–7.00 scale). Qualitative alignment bands are shown rather than fabricated
                suitability percentages.
              </dd>
            </div>
          </dl>

          <div className="space-y-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed pt-2">
            <p>
              <strong>Primary Reference:</strong> Rounds, J., Wee, C. J. M., Cao, M., Song, C.,
              &amp; Lewis, P. (2016).{' '}
              <em>
                Development of an O*NET® Mini Interest Profiler (Mini-IP) for Mobile Devices:
                Psychometric Characteristics
              </em>
              , Appendix A (pp. 18–20). National Center for O*NET Development / U.S. Department of
              Labor (USDOL/ETA).
            </p>
            <p>
              <strong>Important Limitations:</strong> Interests measure what activities you enjoy —
              not your current skills, grades, or potential. Job Zone preparation pathways reflect
              U.S. O*NET occupational data; licensing, diplomas, and career pathways vary by
              country. Results are intended for open exploration alongside teachers, mentors, and
              school guidance counselors.
            </p>
          </div>

          {/* Required Verbatim Attribution Notices */}
          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 space-y-2">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Required O*NET® Attribution &amp; License Notices
            </p>
            <p>{ONET_MINI_IP_METADATA.prescribedAttribution}</p>
            <p>{ONET_MINI_IP_METADATA.databaseAttribution}</p>
          </div>

          <div className="flex flex-wrap gap-3 pt-2 text-xs">
            {[
              { label: 'Official O*NET Interest Profiler', href: ONET_MINI_IP_METADATA.officialLinks.onlineProfiler },
              { label: 'Mini-IP Technical Report (PDF)', href: ONET_MINI_IP_METADATA.officialLinks.miniIpReport },
              { label: 'O*NET 31.0 Database', href: ONET_MINI_IP_METADATA.officialLinks.database },
              { label: 'CC BY-ND 4.0 License', href: ONET_MINI_IP_METADATA.licenseUrl },
            ].map((link) => (
              <a
                key={link.href}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 font-medium"
              >
                <span>{link.label}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ))}
          </div>
        </section>

        {/* Section 3: Ethics & Privacy */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-3">
          <div className="flex items-center gap-2 text-teal-700 dark:text-teal-400">
            <ShieldCheck className="w-5 h-5" />
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-50">
              Student Privacy &amp; Architectural Separation
            </h2>
          </div>
          <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
            <li>
              <strong>Zero cross-module restriction:</strong> A student&apos;s academic difficulties
              in Module A are never used to filter, downgrade, or exclude career possibilities in
              Module B.
            </li>
            <li>
              <strong>Local-first career privacy:</strong> Mini-IP answers and RIASEC profiles are
              stored solely in the learner&apos;s browser by default, with one-click export and
              permanent deletion.
            </li>
            <li>
              <strong>Registration-free classroom participation:</strong> Students join live sessions
              with only a classroom code and optional display nickname — no student emails,
              passwords, or public failure leaderboards.
            </li>
            <li>
              <strong>Anonymized AI processing:</strong> Teacher AI insights send only aggregate
              misconception counts to Gemini, never individual student names.
            </li>
          </ul>
        </section>
      </main>
    </div>
  );
};
