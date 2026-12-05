import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowRightLeft,
  CheckCircle2,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { getInstitutionTerminology } from '../../lib/institutionProfile';
import type {
  CourseCollaborator,
  CourseCollaboratorRole,
  InstitutionType,
} from '../../types/rbac';
import { AccessibleModal } from '../ui/AccessibleModal';
import type { StaffWithCourses } from './FacultyAndStaffTab';

export interface AdminCourseRow {
  id: string;
  courseCode: string;
  courseTitle: string;
  academicTerm: string;
  section: string;
  department: string;
  gradeLevel?: string;
  archived?: boolean;
  collaborators?: CourseCollaborator[];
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
  institutionType?: InstitutionType;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onRefresh: () => Promise<void>;
}

export const CoursesContinuityTab: React.FC<CoursesContinuityTabProps> = ({
  courses,
  professors,
  institutionType,
  getAuthHeaders,
  onRefresh,
}) => {
  const term = useMemo(() => getInstitutionTerminology(institutionType), [institutionType]);

  const [search, setSearch] = useState('');
  const [archiveFilter, setArchiveFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [selectedTargets, setSelectedTargets] = useState<Record<string, string>>({});
  const [busyCourseId, setBusyCourseId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Co-Teachers & TAs Modal
  const [collabCourseId, setCollabCourseId] = useState<string | null>(null);
  const [collabStaffId, setCollabStaffId] = useState('');
  const [collabRole, setCollabRole] = useState<CourseCollaboratorRole>('co_teacher');
  const [collabBusy, setCollabBusy] = useState(false);

  const activeEducators = useMemo(
    () =>
      professors.filter(
        (p) => (p.role === 'professor' || p.role === 'academic_dean') && p.status === 'active'
      ),
    [professors]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses
      .filter((c) => {
        if (archiveFilter === 'active') return !c.archived;
        if (archiveFilter === 'archived') return Boolean(c.archived);
        return true;
      })
      .filter((c) => {
        if (!q) return true;
        return (
          c.courseCode.toLowerCase().includes(q) ||
          c.courseTitle.toLowerCase().includes(q) ||
          c.ownerName.toLowerCase().includes(q) ||
          (c.department || '').toLowerCase().includes(q)
        );
      });
  }, [courses, archiveFilter, search]);

  const activeCollabCourse = useMemo(
    () => courses.find((c) => c.id === collabCourseId) ?? null,
    [courses, collabCourseId]
  );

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
      if (!res.ok) throw new Error(data.error || `Could not reassign ${term.courseSingular.toLowerCase()}.`);
      setBanner(
        `Reassigned ${course.courseCode} (${course.courseTitle}) to ${
          data.newOwnerName || 'new educator'
        }. All ${term.syllabusLabel.toLowerCase()}s, alignments, rosters, and grades were preserved.`
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reassignment failed.');
    } finally {
      setBusyCourseId(null);
    }
  };

  const handleToggleArchive = async (course: AdminCourseRow) => {
    setError(null);
    setBanner(null);
    setBusyCourseId(course.id);
    const nextArchived = !course.archived;
    try {
      const headers = await getAuthHeaders();
      let res = await fetch(`/api/admin/courses/${course.id}/archive`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ archived: nextArchived }),
      });
      if (res.status === 404 || res.status === 405) {
        res = await fetch(`/api/admin/courses/${course.id}/archive`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ archived: nextArchived }),
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update archive state.');
      setBanner(
        `${nextArchived ? 'Archived' : 'Restored'} ${course.courseCode} (${course.courseTitle}).`
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Archive state update failed.');
    } finally {
      setBusyCourseId(null);
    }
  };

  const handleAddCollaborator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCollabCourse || !collabStaffId) return;
    setError(null);
    setCollabBusy(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/admin/courses/${activeCollabCourse.id}/collaborators`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffId: collabStaffId, role: collabRole }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not add co-educator / TA.');
      setCollabStaffId('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add collaborator.');
    } finally {
      setCollabBusy(false);
    }
  };

  const handleRemoveCollaborator = async (courseId: string, staffId: string) => {
    setError(null);
    setCollabBusy(true);
    try {
      const headers = await getAuthHeaders();
      let res = await fetch(`/api/admin/courses/${courseId}/collaborators/${staffId}`, {
        method: 'DELETE',
        headers,
      });
      if (res.status === 404) {
        res = await fetch(`/api/admin/courses/${courseId}/collaborators`, {
          method: 'DELETE',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ staffId }),
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not remove collaborator.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove collaborator.');
    } finally {
      setCollabBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            {term.courseSingular} Ownership, Co-Teaching &amp; Continuity
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Transfer {term.coursePlural.toLowerCase()} between {term.educatorPlural.toLowerCase()},
            assign co-teachers or TAs, and archive completed offerings without losing historical
            records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              aria-label={`Search ${term.coursePlural.toLowerCase()}`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${term.courseSingular.toLowerCase()} or ${term.educatorSingular.toLowerCase()}…`}
              className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm w-56 sm:w-64"
            />
          </div>

          <select
            aria-label="Filter archive status"
            value={archiveFilter}
            onChange={(e) => setArchiveFilter(e.target.value as 'active' | 'archived' | 'all')}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          >
            <option value="active">Active {term.coursePlural}</option>
            <option value="archived">Archived {term.coursePlural}</option>
            <option value="all">All ({courses.length})</option>
          </select>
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
                <th className="px-4 py-3 font-semibold">{term.courseSingular}</th>
                <th className="px-4 py-3 font-semibold">Term &amp; Section</th>
                <th className="px-4 py-3 font-semibold">Lead &amp; Co-Educators</th>
                <th className="px-4 py-3 font-semibold">Students / Assessments</th>
                <th className="px-4 py-3 font-semibold text-right">Continuity Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                    No {term.coursePlural.toLowerCase()} match the selected view.
                  </td>
                </tr>
              ) : (
                filtered.map((course) => {
                  const currentSelection = selectedTargets[course.id] ?? '';
                  const collabs = course.collaborators || [];
                  return (
                    <tr
                      key={course.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            <span className="font-mono text-indigo-700 dark:text-indigo-400">
                              {course.courseCode}
                            </span>{' '}
                            — {course.courseTitle}
                          </span>
                          {course.archived && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              Archived
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          {course.department || term.departmentOrSubjectLabel}
                          {course.gradeLevel ? ` · ${course.gradeLevel}` : ''}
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
                            <span className="text-teal-700 dark:text-teal-400">
                              Active {term.educatorSingular.toLowerCase()}
                            </span>
                          )}
                          {course.ownerStatus === 'suspended' && (
                            <span className="text-amber-700 dark:text-amber-400">
                              Suspended — reassign recommended
                            </span>
                          )}
                          {course.ownerStatus === 'unassigned' && (
                            <span className="text-rose-700 dark:text-rose-400">
                              Unassigned (IT Custody)
                            </span>
                          )}
                          {collabs.length > 0 && (
                            <span className="text-indigo-700 dark:text-indigo-300 font-medium">
                              {' '}
                              · +{collabs.length} co-teacher/TA
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {course.activeStudentsCount} students · {course.assessmentsCount} assessments
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              setCollabCourseId(course.id);
                              setCollabStaffId('');
                              setCollabRole('co_teacher');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                          >
                            <Users className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Co-Teachers / TAs ({collabs.length})</span>
                          </button>

                          <select
                            aria-label={`Select replacement ${term.educatorSingular.toLowerCase()} for ${course.courseCode}`}
                            value={currentSelection}
                            onChange={(e) =>
                              setSelectedTargets((prev) => ({
                                ...prev,
                                [course.id]: e.target.value,
                              }))
                            }
                            className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs max-w-[175px]"
                          >
                            <option value="">Reassign to…</option>
                            {activeEducators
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
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold disabled:opacity-40 whitespace-nowrap cursor-pointer"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            <span>Reassign</span>
                          </button>

                          <button
                            type="button"
                            disabled={busyCourseId === course.id}
                            onClick={() => void handleToggleArchive(course)}
                            aria-label={`${course.archived ? 'Unarchive' : 'Archive'} ${course.courseCode}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                          >
                            {course.archived ? (
                              <>
                                <ArchiveRestore className="w-3.5 h-3.5 text-teal-600" />
                                <span>Restore</span>
                              </>
                            ) : (
                              <>
                                <Archive className="w-3.5 h-3.5 text-slate-500" />
                                <span>Archive</span>
                              </>
                            )}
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

      {/* MANAGE CO-TEACHERS & TAS MODAL */}
      <AccessibleModal
        isOpen={Boolean(activeCollabCourse)}
        onClose={() => setCollabCourseId(null)}
        title={
          activeCollabCourse
            ? `Co-Teachers & TAs — ${activeCollabCourse.courseCode}`
            : 'Manage Co-Teachers & TAs'
        }
        subtitle={
          activeCollabCourse
            ? `${activeCollabCourse.courseTitle} · Lead: ${activeCollabCourse.ownerName}`
            : undefined
        }
      >
        {activeCollabCourse && (
          <div className="space-y-4 text-xs sm:text-sm">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Current Collaborators
              </p>
              {(activeCollabCourse.collaborators || []).length === 0 ? (
                <p className="text-xs text-slate-500 rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3">
                  No co-teachers or teaching assistants assigned to this{' '}
                  {term.courseSingular.toLowerCase()} yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                  {(activeCollabCourse.collaborators || []).map((col) => (
                    <div
                      key={col.staffId}
                      className="p-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {col.fullName}
                        </span>
                        <span className="ml-2 font-mono text-slate-500">{col.email}</span>
                        <span className="ml-2 px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold">
                          {col.role === 'co_teacher' ? 'Co-Teacher' : 'TA / Grader'}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={collabBusy}
                        onClick={() =>
                          void handleRemoveCollaborator(activeCollabCourse.id, col.staffId)
                        }
                        aria-label={`Remove ${col.fullName}`}
                        className="p-1.5 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form
              onSubmit={handleAddCollaborator}
              className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Add Co-Teacher or Teaching Assistant
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  required
                  aria-label="Select staff member"
                  value={collabStaffId}
                  onChange={(e) => setCollabStaffId(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  <option value="">Select staff member…</option>
                  {activeEducators
                    .filter(
                      (s) =>
                        s.id !== activeCollabCourse.ownerId &&
                        !(activeCollabCourse.collaborators || []).some(
                          (c) => c.staffId === s.id
                        )
                    )
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.email})
                      </option>
                    ))}
                </select>

                <select
                  aria-label="Collaborator role"
                  value={collabRole}
                  onChange={(e) => setCollabRole(e.target.value as CourseCollaboratorRole)}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  <option value="co_teacher">Co-Teacher (Full curriculum &amp; grading)</option>
                  <option value="ta_grader">Teaching Assistant / Grader</option>
                </select>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCollabCourseId(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  Done
                </button>
                <button
                  type="submit"
                  disabled={!collabStaffId || collabBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{collabBusy ? 'Adding…' : 'Add Collaborator'}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </AccessibleModal>
    </div>
  );
};
