import type {
  ClassroomSession,
  DiagnosticQuestion,
  RiasecProfileResult,
} from '../types/domain';

/**
 * Client-side Firestore sync is intentionally disabled (no-op).
 * All multi-tenant RBAC, encrypted student PII, academic gradebooks, question banks,
 * and live classroom sessions are persisted exclusively through the authenticated
 * Express + SQLite WAL backend APIs.
 */

export async function syncTeacherProfile(): Promise<void> {
  return;
}

export async function saveQuestionToBankFirestore(_question: DiagnosticQuestion): Promise<void> {
  return;
}

export async function loadTeacherQuestionBankFirestore(): Promise<DiagnosticQuestion[]> {
  return [];
}

export async function deleteQuestionFromBankFirestore(_questionId: string): Promise<void> {
  return;
}

export async function persistSessionToFirestore(_session: ClassroomSession): Promise<void> {
  return;
}

export async function deleteSessionFromFirestore(_sessionId: string): Promise<void> {
  return;
}

export async function saveCareerProfileToFirestore(
  _profile: RiasecProfileResult,
  _savedOccupationCodes: string[]
): Promise<void> {
  return;
}

export async function deleteCareerProfileFromFirestore(): Promise<void> {
  return;
}
