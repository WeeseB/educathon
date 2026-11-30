import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { syncTeacherProfile } from '../lib/firestoreSync';
import type { ClassroomSession } from '../types/domain';

export type AppLocale = 'en' | 'fr' | 'ar';

export interface StudentSessionIdentity {
  userId: string;
  studentId: string;
  institutionId: string;
  firstName: string;
  lastName: string;
  email?: string;
  isSyntheticDemo: boolean;
  provider: string;
}

interface AppContextValue {
  // Professor / Teacher auth
  user: User | null;
  authReady: boolean;
  authError: string | null;
  demoToken: string | null;
  demoTeacherId: string | null;
  isTeacherAuthenticated: boolean;
  isDemoTeacher: boolean;
  teacherDisplayName: string;
  signInWithGoogle: () => Promise<void>;
  signInDemoProfessor: (opts?: { oneClickDemo?: boolean; email?: string; password?: string }) => Promise<void>;
  signOutAll: () => Promise<void>;
  launchInteractiveDemo: (presetId?: string) => Promise<ClassroomSession | null>;
  getTeacherAuthHeaders: () => Promise<Record<string, string>>;

  // Student account auth (university-style Student ID + password)
  studentIdentity: StudentSessionIdentity | null;
  studentToken: string | null;
  isStudentAuthenticated: boolean;
  signInStudent: (params: { studentId: string; password: string; institutionId?: string }) => Promise<StudentSessionIdentity>;
  signOutStudent: () => void;
  getStudentAuthHeaders: () => Record<string, string>;

  // Preferences
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  locale: AppLocale;
  setLocale: (loc: AppLocale) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const DEMO_TOKEN_KEY = 'conceptlens_demo_token';
const DEMO_UID_KEY = 'conceptlens_demo_uid';
const DEMO_NAME_KEY = 'conceptlens_demo_name';
const STUDENT_TOKEN_KEY = 'conceptlens_student_account_token';
const STUDENT_ID_JSON_KEY = 'conceptlens_student_account_identity';
const THEME_KEY = 'conceptlens_theme';
const LOCALE_KEY = 'conceptlens_locale';

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [demoToken, setDemoToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(DEMO_TOKEN_KEY);
    } catch {
      return null;
    }
  });
  const [demoTeacherId, setDemoTeacherId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(DEMO_UID_KEY);
    } catch {
      return null;
    }
  });
  const [demoTeacherName, setDemoTeacherName] = useState<string>(() => {
    try {
      return sessionStorage.getItem(DEMO_NAME_KEY) || 'Dr. Samira Khoury (Demo Professor)';
    } catch {
      return 'Dr. Samira Khoury (Demo Professor)';
    }
  });

  const [studentToken, setStudentToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(STUDENT_TOKEN_KEY);
    } catch {
      return null;
    }
  });
  const [studentIdentity, setStudentIdentity] = useState<StudentSessionIdentity | null>(() => {
    try {
      const raw = sessionStorage.getItem(STUDENT_ID_JSON_KEY);
      return raw ? (JSON.parse(raw) as StudentSessionIdentity) : null;
    } catch {
      return null;
    }
  });

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [locale, setLocaleState] = useState<AppLocale>(() => {
    try {
      const saved = localStorage.getItem(LOCALE_KEY);
      return saved === 'fr' || saved === 'ar' ? saved : 'en';
    } catch {
      return 'en';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    // `.dark` drives legacy `dark:` classes; data-theme drives the design-system tokens.
    root.classList.toggle('dark', theme === 'dark');
    root.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = locale;
    root.dir = locale === 'ar' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem(LOCALE_KEY, locale);
    } catch {
      // ignore
    }
  }, [locale]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser && nextUser.emailVerified) {
        void syncTeacherProfile().catch((err) => {
          console.warn('Teacher profile sync skipped:', err);
        });
      }
    });
    return () => unsub();
  }, []);

  // Re-verify persisted student token silently on mount
  useEffect(() => {
    if (!studentToken) return;
    fetch('/api/auth/student/me', {
      headers: { Authorization: `Bearer ${studentToken}` },
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('expired'))))
      .then((data: { identity: StudentSessionIdentity }) => {
        setStudentIdentity(data.identity);
      })
      .catch(() => {
        setStudentToken(null);
        setStudentIdentity(null);
        try {
          sessionStorage.removeItem(STUDENT_TOKEN_KEY);
          sessionStorage.removeItem(STUDENT_ID_JSON_KEY);
        } catch {
          // ignore
        }
      });
  }, [studentToken]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user.emailVerified) {
        await syncTeacherProfile();
      }
      setDemoToken(null);
      setDemoTeacherId(null);
      try {
        sessionStorage.removeItem(DEMO_TOKEN_KEY);
        sessionStorage.removeItem(DEMO_UID_KEY);
        sessionStorage.removeItem(DEMO_NAME_KEY);
      } catch {
        // ignore
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to complete Google Sign-In.';
      setAuthError(message);
      throw err;
    }
  }, []);

  const signInDemoProfessor = useCallback(
    async (opts?: { oneClickDemo?: boolean; email?: string; password?: string }) => {
      setAuthError(null);
      const res = await fetch('/api/auth/professor/demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(opts?.email ? { email: opts.email, password: opts.password } : { oneClickDemo: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Unable to sign in as demonstration professor.';
        setAuthError(msg);
        throw new Error(msg);
      }
      setDemoToken(data.token);
      setDemoTeacherId(data.uid);
      setDemoTeacherName(data.displayName || 'Dr. Samira Khoury (Demo Professor)');
      try {
        sessionStorage.setItem(DEMO_TOKEN_KEY, data.token);
        sessionStorage.setItem(DEMO_UID_KEY, data.uid);
        sessionStorage.setItem(DEMO_NAME_KEY, data.displayName || 'Dr. Samira Khoury (Demo Professor)');
      } catch {
        // ignore
      }
    },
    []
  );

  const signOutAll = useCallback(async () => {
    setDemoToken(null);
    setDemoTeacherId(null);
    try {
      sessionStorage.removeItem(DEMO_TOKEN_KEY);
      sessionStorage.removeItem(DEMO_UID_KEY);
      sessionStorage.removeItem(DEMO_NAME_KEY);
    } catch {
      // ignore
    }
    if (auth.currentUser) {
      await signOut(auth);
    }
  }, []);

  const getTeacherAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    if (auth.currentUser) {
      const idToken = await auth.currentUser.getIdToken();
      return { Authorization: `Bearer ${idToken}` };
    }
    if (demoToken) {
      return { Authorization: `Bearer ${demoToken}` };
    }
    return {};
  }, [demoToken]);

  const launchInteractiveDemo = useCallback(
    async (presetId?: string): Promise<ClassroomSession | null> => {
      setAuthError(null);
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (demoToken) {
        headers.Authorization = `Bearer ${demoToken}`;
      }
      const res = await fetch('/api/demo/bootstrap', {
        method: 'POST',
        headers,
        body: JSON.stringify({ presetId }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not launch demonstration classroom.');
      }
      const data = (await res.json()) as {
        demoToken: string;
        demoTeacherId: string;
        session: ClassroomSession;
      };
      setDemoToken(data.demoToken);
      setDemoTeacherId(data.demoTeacherId);
      try {
        sessionStorage.setItem(DEMO_TOKEN_KEY, data.demoToken);
        sessionStorage.setItem(DEMO_UID_KEY, data.demoTeacherId);
      } catch {
        // ignore
      }
      return data.session;
    },
    [demoToken]
  );

  const signInStudent = useCallback(
    async (params: {
      studentId: string;
      password: string;
      institutionId?: string;
    }): Promise<StudentSessionIdentity> => {
      const res = await fetch('/api/auth/student/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Invalid student credentials.');
      }
      setStudentToken(data.token);
      setStudentIdentity(data.identity);
      try {
        sessionStorage.setItem(STUDENT_TOKEN_KEY, data.token);
        sessionStorage.setItem(STUDENT_ID_JSON_KEY, JSON.stringify(data.identity));
      } catch {
        // ignore
      }
      return data.identity as StudentSessionIdentity;
    },
    []
  );

  const signOutStudent = useCallback(() => {
    setStudentToken(null);
    setStudentIdentity(null);
    try {
      sessionStorage.removeItem(STUDENT_TOKEN_KEY);
      sessionStorage.removeItem(STUDENT_ID_JSON_KEY);
    } catch {
      // ignore
    }
  }, []);

  const getStudentAuthHeaders = useCallback((): Record<string, string> => {
    if (!studentToken) return {};
    return { Authorization: `Bearer ${studentToken}` };
  }, [studentToken]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const setLocale = useCallback((loc: AppLocale) => {
    setLocaleState(loc);
  }, []);

  const value = useMemo<AppContextValue>(() => {
    const isReal = Boolean(user);
    const isDemo = !isReal && Boolean(demoToken);
    return {
      user,
      authReady,
      authError,
      demoToken,
      demoTeacherId,
      isTeacherAuthenticated: isReal || isDemo,
      isDemoTeacher: isDemo,
      teacherDisplayName: user?.displayName || user?.email || (isDemo ? demoTeacherName : ''),
      signInWithGoogle,
      signInDemoProfessor,
      signOutAll,
      launchInteractiveDemo,
      getTeacherAuthHeaders,
      studentIdentity,
      studentToken,
      isStudentAuthenticated: Boolean(studentToken && studentIdentity),
      signInStudent,
      signOutStudent,
      getStudentAuthHeaders,
      theme,
      toggleTheme,
      locale,
      setLocale,
    };
  }, [
    user,
    authReady,
    authError,
    demoToken,
    demoTeacherId,
    demoTeacherName,
    signInWithGoogle,
    signInDemoProfessor,
    signOutAll,
    launchInteractiveDemo,
    getTeacherAuthHeaders,
    studentIdentity,
    studentToken,
    signInStudent,
    signOutStudent,
    getStudentAuthHeaders,
    theme,
    toggleTheme,
    locale,
    setLocale,
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
