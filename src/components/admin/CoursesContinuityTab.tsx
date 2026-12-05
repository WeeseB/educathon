import React, { useState } from 'react';
import { ArrowRightLeft, CheckCircle2, Search } from 'lucide-react';
import type { StaffWithCourses } from './FacultyAndStaffTab';

export interface AdminCourseRow {
  id: string;
  courseCode: string;
  courseTitle: string;
  academicTerm: string;
  section: string;
  department: string;
  ownerId: string;
  ownerName: string;
  ownerStatus: 'active' | 'suspended' | 'unassigned';
  activeStudentsCount: number;
  assessmentsCount: number;
  updatedAt: string;
}

interface CoursesContinuityTabProps {
  courses: AdminCourseRow[];
  professors: StaffWithCourses[];
  getAuthHeaders: () => Promise<Record<string, string>>;
  onRefresh: () => Promise<void>;
}

export const CoursesContinuityTab: React.FC<CoursesContinuityTabProps> = ({
  courses,
  professors,
  getAuthHeaders,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [selectedTargets, setSelectedTargets] = useState<Record<string, string>>({});
  const [busyCourseId, setBusyCourseId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeProfessors = professors.filter(
    (p) => p.role === 'professor' && p.status === 'active'
  );

  const filtered = courses.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.courseCode.toLowerCase().includes(q) ||
      c.courseTitle.toLowerCase().includes(q) ||
      c.ownerName.toLowerCase().includes(q)
    );
  });

  const handleReassign = async (course: AdminCourseRow) => {
    const targetId = selectedTargets[course.id];
    if (!targetId || targetId === course.ownerId) return;
    setError(null);
    setBanner(null);
    setBusyCourseId(course.id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/courses/${course.id}/reassign`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ newProfessorId: targetId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not reassign course.');
      setBanner(
        `Reassigned ${course.courseCode} (${course.courseTitle}) to ${data.newOwnerName}. All syllabi, alignments, rosters, and grades were preserved.`
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Course reassignment failed.');
    } finally {
      setBusyCourseId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Course Ownership &amp; Faculty Continuity
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Transfer courses between professors at any point in the academic year without losing
            syllabi, examination alignments, student rosters, or CLO attainment records.
          </p>
        </div>
        <div className="relative shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="search"
            aria-label="Search courses"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search course or professor..."
            className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm w-64"
          />
        </div>
      </div>

      {banner && (
        <div className="rounded-xl border border-teal-200 dark:border-teal-900 bg-teal-50/70 dark:bg-teal-950/30 px-4 py-3 text-xs text-teal-900 dark:text-teal-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-semibold">Course</th>
                <th className="px-4 py-3 font-semibold">Term &amp; Section</th>
                <th className="px-4 py-3 font-semibold">Current Professor</th>
                <th className="px-4 py-3 font-semibold">Students / Exams</th>
                <th className="px-4 py-3 font-semibold text-right">Reassign Ownership</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                    No courses have been created in this institution yet.
                  </td>
                </tr>
              ) : (
                filtered.map((course) => {
                  const currentSelection = selectedTargets[course.id] ?? '';
                  return (
                    <tr
                      key={course.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          <span className="font-mono text-indigo-700 dark:text-indigo-400">
                            {course.courseCode}
                          </span>{' '}
                          — {course.courseTitle}
                        </div>
                        <div className="text-xs text-slate-500">
                          {course.department || 'General Academic Department'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                        {course.academicTerm} · {course.section}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {course.ownerName}
                        </div>
                        <div className="text-[11px]">
                          {course.ownerStatus === 'active' && (
                            <span className="text-teal-700 dark:text-teal-400">Active faculty</span>
                          )}
                          {course.ownerStatus === 'suspended' && (
                            <span className="text-amber-700 dark:text-amber-400">
                              Suspended faculty — reassign recommended
                            </span>
                          )}
                          {course.ownerStatus === 'unassigned' && (
                            <span className="text-rose-700 dark:text-rose-400">
                              Unassigned (IT Custody)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {course.activeStudentsCount} students · {course.assessmentsCount} exams
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <select
                            aria-label={`Select replacement professor for ${course.courseCode}`}
                            value={currentSelection}
                            onChange={(e) =>
                              setSelectedTargets((prev) => ({
                                ...prev,
                                [course.id]: e.target.value,
                              }))
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs max-w-[220px]"
                          >
                            <option value="">Select professor…</option>
                            {activeProfessors
                              .filter((p) => p.id !== course.ownerId)
                              .map((prof) => (
                                <option key={prof.id} value={prof.id}>
                                  {prof.fullName}
                                </option>
                              ))}
                          </select>
                          <button
                            type="button"
                            disabled={!currentSelection || busyCourseId === course.id}
                            onClick={() => void handleReassign(course)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            <span>Reassign</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
