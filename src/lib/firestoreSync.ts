import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type {
  ClassroomSession,
  DiagnosticQuestion,
  RiasecProfileResult,
} from '../types/domain';

function clampString(val: string | undefined | null, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

export async function syncTeacherProfile(): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email || !user.emailVerified) return;

  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: clampString(user.displayName || 'Teacher', 120),
        email: clampString(user.email, 200),
        photoURL: clampString(user.photoURL || '', 500),
        role: 'teacher',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: clampString(user.displayName || 'Teacher', 120),
        email: clampString(user.email, 200),
        photoURL: clampString(user.photoURL || '', 500),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveQuestionToBankFirestore(question: DiagnosticQuestion): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const path = `questionBanks/${question.id}`;
  const ref = doc(db, 'questionBanks', question.id);
  try {
    const existing = await getDoc(ref);
    const basePayload = {
      id: clampString(question.id, 128),
      version: Math.max(1, Math.min(1000, Math.round(question.version || 1))),
      ownerId: user.uid,
      subject: clampString(question.subject, 80),
      topic: clampString(question.topic, 120),
      educationalLevel: clampString(question.educationalLevel, 60),
      learningObjective: clampString(question.learningObjective, 240),
      text: clampString(question.text, 1200),
      questionType: clampString(question.questionType, 40),
      difficulty: question.difficulty,
      correctOptionId: clampString(question.correctOptionId, 64),
      explanation: clampString(question.explanation, 1200),
      options: question.options.slice(0, 6),
      targetedMisconceptionIds: question.targetedMisconceptionIds.slice(0, 10),
      approved: Boolean(question.approved),
      sourceType: question.sourceType,
    };

    if (!existing.exists()) {
      await setDoc(ref, {
        ...basePayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        version: basePayload.version,
        subject: basePayload.subject,
        topic: basePayload.topic,
        educationalLevel: basePayload.educationalLevel,
        learningObjective: basePayload.learningObjective,
        text: basePayload.text,
        questionType: basePayload.questionType,
        difficulty: basePayload.difficulty,
        correctOptionId: basePayload.correctOptionId,
        explanation: basePayload.explanation,
        options: basePayload.options,
        targetedMisconceptionIds: basePayload.targetedMisconceptionIds,
        approved: basePayload.approved,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadTeacherQuestionBankFirestore(): Promise<DiagnosticQuestion[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return [];

  const path = 'questionBanks';
  try {
    const q = query(collection(db, 'questionBanks'), where('ownerId', '==', user.uid));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        ...(data as DiagnosticQuestion),
        createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
        updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteQuestionFromBankFirestore(questionId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const path = `questionBanks/${questionId}`;
  try {
    await deleteDoc(doc(db, 'questionBanks', questionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function persistSessionToFirestore(session: ClassroomSession): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const path = `sessions/${session.id}`;
  const ref = doc(db, 'sessions', session.id);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        id: clampString(session.id, 128),
        code: clampString(session.code.toUpperCase(), 12),
        ownerId: user.uid,
        title: clampString(session.title, 160),
        subject: clampString(session.subject, 80),
        topic: clampString(session.topic, 120),
        educationalLevel: clampString(session.educationalLevel, 60),
        className: clampString(session.className, 80),
        learningObjectives: session.learningObjectives.slice(0, 10).map((o) => clampString(o, 240)),
        confidenceEnabled: Boolean(session.confidenceEnabled),
        state: session.state,
        activeQuestionId: session.activeQuestionId,
        activeQuestionVersion: session.activeQuestionVersion,
        activeAttemptId: clampString(session.activeAttemptId, 64),
        stateRevision: Math.max(1, session.stateRevision),
        resultsReleased: Boolean(session.resultsReleased),
        questionIds: session.questionIds.slice(0, 50),
        isDemo: Boolean(session.isDemo),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (existing.data().state !== 'COMPLETED') {
      await updateDoc(ref, {
        state: session.state,
        activeQuestionId: session.activeQuestionId,
        activeQuestionVersion: session.activeQuestionVersion,
        activeAttemptId: clampString(session.activeAttemptId, 64),
        stateRevision: Math.max(1, session.stateRevision),
        resultsReleased: Boolean(session.resultsReleased),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSessionFromFirestore(sessionId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const path = `sessions/${sessionId}`;
  try {
    await deleteDoc(doc(db, 'sessions', sessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCareerProfileToFirestore(
  profile: RiasecProfileResult,
  savedOccupationCodes: string[]
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const path = `careerProfiles/${user.uid}`;
  try {
    await setDoc(doc(db, 'careerProfiles', user.uid), {
      uid: user.uid,
      scores: profile.scores,
      maxPossiblePerDimension: profile.maxPossiblePerDimension,
      instrumentVersion: clampString(profile.instrumentVersion, 160),
      sourceMode: profile.sourceMode,
      savedOccupationCodes: savedOccupationCodes.slice(0, 30),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCareerProfileFromFirestore(): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const path = `careerProfiles/${user.uid}`;
  try {
    await deleteDoc(doc(db, 'careerProfiles', user.uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
