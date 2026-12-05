import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { syncTeacherProfile } from '../lib/firestoreSync';
import { canAccessAdminConsole } from '../lib/rbacPolicy';
import type {
  InstitutionRecord,
  InstitutionType,
  ParentGuardianPublic,
  StaffAccountPublic,
} from '../types/rbac';

export type AppLocale = 'en' | 'fr' | 'ar';

export interface StudentSessionIdentity {
  userId: string;
  studentId: string;
  institutionId: string;
  institutionName?: string;
  institutionType?: InstitutionType;
  firstName: string;
  lastName: string;
  email?: string;
  mustChangePassword?: boolean;
  provider: string;
}

let latestCsrfTokenInMemory: string | null = null;

export function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const raw = document.cookie || '';
  if (!raw) return null;
  const parts = raw.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith('cl_csrf=')) {
      const val = trimmed.slice('cl_csrf='.length);
      if (!val) continue;
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return null;
}

function resolveActiveCsrfToken(stateToken?: string | null): string | null {
  return readCsrfCookie() || stateToken || latestCsrfTokenInMemory || null;
}

function isSameOriginApiRequest(input: RequestInfo | URL): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof input === 'string') {
    if (input.startsWith('/api/') || input === '/api') return true;
    try {
      const parsed = new URL(input, window.location.origin);
      return parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/');
    } catch {
      return false;
    }
  }
  if (input instanceof URL) {
    return input.origin === window.location.origin && input.pathname.startsWith('/api/');
  }
  if (typeof Request !== 'undefined' && input instanceof Request) {
    try {
      const parsed = new URL(input.url, window.location.origin);
      return parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/');
    } catch {
      return false;
    }
  }
  return false;
}

function installSameOriginApiFetchWrapper(): void {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  const win = window as Window & { __clApiFetchWrapped?: boolean };
  if (win.__clApiFetchWrapped) return;
  win.__clApiFetchWrapped = true;

  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (!isSameOriginApiRequest(input)) {
      return nativeFetch(input, init);
    }

    const method = (
      init?.method ||
      (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')
    ).toUpperCase();

    const headers = new Headers(
      init?.headers ||
        (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined)
    );

    if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
      const csrf = resolveActiveCsrfToken();
      if (csrf && !headers.has('X-CSRF-Token')) {
        headers.set('X-CSRF-Token', csrf);
      }
    }

    const nextInit: RequestInit = {
      ...init,
      credentials: init?.credentials ?? 'include',
      headers,
    };

    return nativeFetch(input, nextInit);
  };
}

installSameOriginApiFetchWrapper();

interface AppContextValue {
  // Institutional Staff & Admin RBAC Auth (HttpOnly cookie + optional Bearer fallback)
  user: User | null;
  staffIdentity: StaffAccountPublic | null;
  csrfToken: string | null;
  authReady: boolean;
  authError: string | null;
  clearAuthError: () => void;
  refreshSession: () => Promise<void>;
  isStaffAuthenticated: boolean;
  isTeacherAuthenticated: boolean;
  isAdminAuthenticated: boolean;
  isPlatformAdmin: boolean;
  teacherDisplayName: string;
  signInStaff: (params: { email: string; password: string }) => Promise<StaffAccountPublic>;
  signInWithPasscode: (params: {
    passcode: string;
    email?: string;
    fullName?: string;
  }) => Promise<StaffAccountPublic>;
  claimBootstrapAdmin: (params: {
    fullName: string;
    email: string;
    password: string;
    institutionName: string;
    institutionShortCode?: string;
    institutionDomain?: string;
    country?: string;
    institutionType?: InstitutionType;
    setupToken?: string;
  }) => Promise<{ identity: StaffAccountPublic; institution: InstitutionRecord }>;
  changeStaffPassword: (params: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<StaffAccountPublic>;
  signInWithGoogle: () => Promise<StaffAccountPublic>;
  signOutAll: () => Promise<void>;
  getTeacherAuthHeaders: () => Promise<Record<string, string>>;
  getStaffAuthHeaders: () => Promise<Record<string, string>>;

  // Student account auth (HttpOnly cookie + optional in-memory Bearer token)
  studentIdentity: StudentSessionIdentity | null;
  studentToken: string | null;
  isStudentAuthenticated: boolean;
  signInStudent: (params: {
    studentId: string;
    password: string;
    institutionId?: string;
    institutionShortCode?: string;
  }) => Promise<StudentSessionIdentity>;
  signInStudentWithGoogle: (institutionId?: string) => Promise<StudentSessionIdentity>;
  changeStudentPassword: (params: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<StudentSessionIdentity>;
  signOutStudent: () => Promise<void>;
  getStudentAuthHeaders: () => Record<string, string>;

  // Parent & Guardian read-only portal auth
  parentIdentity: ParentGuardianPublic | null;
  isParentAuthenticated: boolean;
  signInParent: (params: {
    institutionId?: string;
    institutionShortCode?: string;
    accessCodeId: string;
    passcode: string;
  }) => Promise<ParentGuardianPublic>;
  signOutParent: () => Promise<void>;
  getParentAuthHeaders: () => Record<string, string>;

  // Preferences
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  locale: AppLocale;
  setLocale: (loc: AppLocale) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const THEME_KEY = 'conceptlens_theme';
const LOCALE_KEY = 'conceptlens_locale';

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [csrfToken, setCsrfTokenState] = useState<string | null>(() => readCsrfCookie());
  const setCsrfToken = useCallback((next: string | null | undefined) => {
    const resolved = next || readCsrfCookie() || null;
    latestCsrfTokenInMemory = resolved;
    setCsrfTokenState(resolved);
  }, []);

  const [staffToken, setStaffToken] = useState<string | null>(null);
  const [staffIdentity, setStaffIdentity] = useState<StaffAccountPublic | null>(null);
  const staffTokenRef = useRef<string | null>(null);
  staffTokenRef.current = staffToken;
  const hasServerStaffSessionRef = useRef<boolean>(false);
  const studentGoogleFlowRef = useRef<boolean>(false);

  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Student session
  const [studentToken, setStudentToken] = useState<string | null>(null);
  const [studentIdentity, setStudentIdentity] = useState<StudentSessionIdentity | null>(null);

  // Parent / Guardian session
  const [parentToken, setParentToken] = useState<string | null>(null);
  const [parentIdentity, setParentIdentity] = useState<ParentGuardianPublic | null>(null);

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

  // Clean up any legacy browser-storage tokens on mount
  useEffect(() => {
    try {
      sessionStorage.removeItem('conceptlens_demo_token');
      sessionStorage.removeItem('conceptlens_demo_uid');
      sessionStorage.removeItem('conceptlens_demo_name');
      sessionStorage.removeItem('conceptlens_student_account_token');
      sessionStorage.removeItem('conceptlens_student_account_identity');
      localStorage.removeItem('conceptlens_student_account_token');
      localStorage.removeItem('conceptlens_staff_token');
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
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

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session', {
        method: 'GET',
        credentials: 'include',
      });
      if (!res.ok) {
        setCsrfToken(readCsrfCookie());
        return;
      }
      const data = await res.json().catch(() => ({}));
      setCsrfToken((data.csrfToken as string | undefined) || readCsrfCookie());

      const restoredStaff = (data.staffIdentity ?? data.staff ?? null) as StaffAccountPublic | null;
      if (restoredStaff) {
        hasServerStaffSessionRef.current = true;
        setStaffIdentity(restoredStaff);
      } else if (!staffTokenRef.current) {
        hasServerStaffSessionRef.current = false;
        setStaffIdentity(null);
      }

      const restoredStudent = (data.studentIdentity ??
        data.student ??
        null) as StudentSessionIdentity | null;
      setStudentIdentity(restoredStudent);

      const restoredParent = (data.parentIdentity ??
        data.parent ??
        null) as ParentGuardianPublic | null;
      setParentIdentity(restoredParent);
    } catch {
      setCsrfToken(readCsrfCookie());
    }
  }, [setCsrfToken]);

  // Restore HttpOnly cookie sessions + coordinate initial Firebase auth listener
  useEffect(() => {
    let cancelled = false;
    let cookieResolved = false;
    let firebaseResolved = false;

    const markReadyIfBothDone = () => {
      if (!cancelled && cookieResolved && firebaseResolved) {
        setAuthReady(true);
      }
    };

    const cookiePromise = (async () => {
      await refreshSession();
      cookieResolved = true;
      markReadyIfBothDone();
    })();

    // Safety fallback if Firebase auth takes > 2.5s in restricted network environments
    const safetyTimer = window.setTimeout(() => {
      firebaseResolved = true;
      markReadyIfBothDone();
    }, 2500);

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      await cookiePromise;

      if (studentGoogleFlowRef.current) {
        firebaseResolved = true;
        markReadyIfBothDone();
        return;
      }

      if (nextUser) {
        if (!hasServerStaffSessionRef.current) {
          try {
            const idToken = await nextUser.getIdToken();
            let res = await fetch('/api/auth/staff/google-session', {
              method: 'POST',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ idToken }),
            });
            if (res.status === 404) {
              res = await fetch('/api/auth/staff/me', {
                headers: { Authorization: `Bearer ${idToken}` },
              });
            }
            const data = await res.json().catch(() => ({}));
            if (!cancelled) {
              if (res.ok && data.identity) {
                hasServerStaffSessionRef.current = true;
                if (data.token) setStaffToken(data.token as string);
                setStaffIdentity(data.identity as StaffAccountPublic);
                setCsrfToken((data.csrfToken as string | undefined) || readCsrfCookie());
                if (nextUser.emailVerified) {
                  void syncTeacherProfile().catch(() => {});
                }
              } else {
                if (!staffTokenRef.current && !hasServerStaffSessionRef.current) {
                  setStaffIdentity(null);
                }
                setAuthError(
                  data.error ||
                    'No active educator or IT administrator account exists for this Google address.'
                );
                await signOut(auth).catch(() => {});
              }
            }
          } catch {
            if (!cancelled && !staffTokenRef.current && !hasServerStaffSessionRef.current) {
              setStaffIdentity(null);
            }
          }
        }
      } else if (!staffTokenRef.current && !hasServerStaffSessionRef.current && !cancelled) {
        setStaffIdentity(null);
      }

      firebaseResolved = true;
      markReadyIfBothDone();
    });

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
      unsub();
    };
  }, [refreshSession, setCsrfToken]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const signInStaff = useCallback(
    async (params: { email: string; password: string }): Promise<StaffAccountPublic> => {
      setAuthError(null);
      const res = await fetch('/api/auth/staff/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Invalid institutional email or password.';
        setAuthError(msg);
        throw new Error(msg);
      }
      if (auth.currentUser) {
        await signOut(auth).catch(() => {});
      }
      hasServerStaffSessionRef.current = true;
      setStaffToken((data.token as string | undefined) ?? null);
      setStaffIdentity(data.identity as StaffAccountPublic);
      setCsrfToken((data.csrfToken as string | undefined) || readCsrfCookie());
      return data.identity as StaffAccountPublic;
    },
    [setCsrfToken]
  );

  const signInWithPasscode = useCallback(
    async (params: {
      passcode: string;
      email?: string;
      fullName?: string;
    }): Promise<StaffAccountPublic> => {
      setAuthError(null);
      const res = await fetch('/api/auth/staff/passcode-login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Invalid passcode.';
        setAuthError(msg);
        throw new Error(msg);
      }
      hasServerStaffSessionRef.current = true;
      setStaffToken((data.token as string | undefined) ?? null);
      setStaffIdentity(data.identity as StaffAccountPublic);
      setCsrfToken((data.csrfToken as string | undefined) || readCsrfCookie());
      return data.identity as StaffAccountPublic;
    },
    [setCsrfToken]
  );

  const claimBootstrapAdmin = useCallback(
    async (params: {
      fullName: string;
      email: string;
      password: string;
      institutionName: string;
      institutionShortCode?: string;
      institutionDomain?: string;
      country?: string;
      institutionType?: InstitutionType;
      setupToken?: string;
    }): Promise<{ identity: StaffAccountPublic; institution: InstitutionRecord }> => {
      setAuthError(null);
      const res = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Unable to complete initial setup.';
        setAuthError(msg);
        throw new Error(msg);
      }
      hasServerStaffSessionRef.current = true;
      setStaffToken((data.token as string | undefined) ?? null);
      setStaffIdentity(data.identity as StaffAccountPublic);
      setCsrfToken((data.csrfToken as string | undefined) || readCsrfCookie());
      return {
        identity: data.identity as StaffAccountPublic,
        institution: data.institution as InstitutionRecord,
      };
    },
    [setCsrfToken]
  );

  const getStaffAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {};
    const activeCsrf = resolveActiveCsrfToken(csrfToken);
    if (activeCsrf) {
      headers['X-CSRF-Token'] = activeCsrf;
    }
    if (staffToken) {
      headers.Authorization = `Bearer ${staffToken}`;
      return headers;
    }
    if (auth.currentUser && !hasServerStaffSessionRef.current) {
      const idToken = await auth.currentUser.getIdToken();
      headers.Authorization = `Bearer ${idToken}`;
    }
    return headers;
  }, [staffToken, csrfToken]);

  const changeStaffPassword = useCallback(
    async (params: {
      currentPassword: string;
      newPassword: string;
    }): Promise<StaffAccountPublic> => {
      setAuthError(null);
      const headers = await getStaffAuthHeaders();
      const res = await fetch('/api/auth/staff/change-password', {
        method: 'POST',
        credentials: 'include',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Could not update password.';
        throw new Error(msg);
      }
      hasServerStaffSessionRef.current = true;
      if (data.token !== undefined) {
        setStaffToken((data.token as string | null) ?? null);
      }
      setStaffIdentity(data.identity as StaffAccountPublic);
      setCsrfToken((data.csrfToken as string | undefined) || readCsrfCookie());
      return data.identity as StaffAccountPublic;
    },
    [getStaffAuthHeaders, setCsrfToken]
  );

  const signInWithGoogle = useCallback(async (): Promise<StaffAccountPublic> => {
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const idToken = await result.user.getIdToken();
      let res = await fetch('/api/auth/staff/google-session', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      if (res.status === 404) {
        res = await fetch('/api/auth/staff/me', {
          headers: { Authorization: `Bearer ${idToken}` },
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.identity) {
        await signOut(auth).catch(() => {});
        const msg =
          data.error ||
          'No active educator or IT administrator account exists for this Google email.';
        setAuthError(msg);
        throw new Error(msg);
      }
      hasServerStaffSessionRef.current = true;
      setStaffToken((data.token as string | undefined) ?? null);
      setStaffIdentity(data.identity as StaffAccountPublic);
      setCsrfToken((data.csrfToken as string | undefined) || readCsrfCookie());
      if (result.user.emailVerified) {
        await syncTeacherProfile().catch(() => {});
      }
      return data.identity as StaffAccountPublic;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to complete Google Sign-In.';
      setAuthError(message);
      throw err;
    }
  }, [setCsrfToken]);

  const signInStudent = useCallback(
    async (params: {
      studentId: string;
      password: string;
      institutionId?: string;
      institutionShortCode?: string;
    }): Promise<StudentSessionIdentity> => {
      const res = await fetch('/api/auth/student/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Invalid student credentials.');
      }
      setStudentToken((data.token as string | undefined) ?? null);
      setStudentIdentity(data.identity as StudentSessionIdentity);
      setCsrfToken((data.csrfToken as string | undefined) || readCsrfCookie());
      return data.identity as StudentSessionIdentity;
    },
    [setCsrfToken]
  );

  const signInStudentWithGoogle = useCallback(
    async (institutionId?: string): Promise<StudentSessionIdentity> => {
      studentGoogleFlowRef.current = true;
      try {
        const result = await signInWithPopup(auth, googleProvider);
        const idToken = await result.user.getIdToken();
        const res = await fetch('/api/auth/student/google-session', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken, institutionId }),
        });
        const data = await res.json().catch(() => ({}));
        if (!hasServerStaffSessionRef.current) {
          await signOut(auth).catch(() => {});
        }
        if (!res.ok || !data.identity) {
          throw new Error(
            data.error ||
              'No active student account matches this Google email at the selected institution.'
          );
        }
        setStudentToken((data.token as string | undefined) ?? null);
        setStudentIdentity(data.identity as StudentSessionIdentity);
        setCsrfToken((data.csrfToken as string | undefined) || readCsrfCookie());
        return data.identity as StudentSessionIdentity;
      } finally {
        studentGoogleFlowRef.current = false;
      }
    },
    [setCsrfToken]
  );

  const getStudentAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {};
    const activeCsrf = resolveActiveCsrfToken(csrfToken);
    if (activeCsrf) {
      headers['X-CSRF-Token'] = activeCsrf;
    }
    if (studentToken) {
      headers.Authorization = `Bearer ${studentToken}`;
    }
    return headers;
  }, [studentToken, csrfToken]);

  const changeStudentPassword = useCallback(
    async (params: {
      currentPassword: string;
      newPassword: string;
    }): Promise<StudentSessionIdentity> => {
      if (!studentIdentity && !studentToken) {
        throw new Error('Student session expired. Please sign in again.');
      }
      const res = await fetch('/api/auth/student/change-password', {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...getStudentAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Unable to update student password.');
      }
      if (data.token !== undefined) {
        setStudentToken((data.token as string | null) ?? null);
      }
      setStudentIdentity(data.identity as StudentSessionIdentity);
      setCsrfToken((data.csrfToken as string | undefined) || readCsrfCookie());
      return data.identity as StudentSessionIdentity;
    },
    [studentIdentity, studentToken, getStudentAuthHeaders, setCsrfToken]
  );

  const signInParent = useCallback(
    async (params: {
      institutionId?: string;
      institutionShortCode?: string;
      accessCodeId: string;
      passcode: string;
    }): Promise<ParentGuardianPublic> => {
      const res = await fetch('/api/auth/parent/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Invalid guardian access code or passcode.');
      }
      const identity = (data.identity ?? data.parent) as ParentGuardianPublic;
      setParentToken((data.token as string | undefined) ?? null);
      setParentIdentity(identity);
      setCsrfToken((data.csrfToken as string | undefined) || readCsrfCookie());
      return identity;
    },
    [setCsrfToken]
  );

  const getParentAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {};
    const activeCsrf = resolveActiveCsrfToken(csrfToken);
    if (activeCsrf) {
      headers['X-CSRF-Token'] = activeCsrf;
    }
    if (parentToken) {
      headers.Authorization = `Bearer ${parentToken}`;
    }
    return headers;
  }, [parentToken, csrfToken]);

  const signOutStudent = useCallback(async () => {
    setStudentToken(null);
    setStudentIdentity(null);
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: 'student' }),
    }).catch(() => {});
  }, []);

  const signOutParent = useCallback(async () => {
    setParentToken(null);
    setParentIdentity(null);
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: 'parent' }),
    }).catch(() => {});
  }, []);

  const signOutAll = useCallback(async () => {
    hasServerStaffSessionRef.current = false;
    setStaffToken(null);
    setStaffIdentity(null);
    setStudentToken(null);
    setStudentIdentity(null);
    setParentToken(null);
    setParentIdentity(null);
    setAuthError(null);
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: 'all' }),
    }).catch(() => {});
    if (auth.currentUser) {
      await signOut(auth).catch(() => {});
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const setLocale = useCallback((loc: AppLocale) => {
    setLocaleState(loc);
  }, []);

  const value = useMemo<AppContextValue>(() => {
    const isStaffAuthenticated = Boolean(staffIdentity && staffIdentity.status === 'active');
    const isTeacherAuthenticated = Boolean(
      isStaffAuthenticated && !staffIdentity?.mustChangePassword
    );
    const isAdminAuthenticated = Boolean(
      staffIdentity &&
        staffIdentity.status === 'active' &&
        (canAccessAdminConsole(staffIdentity) || staffIdentity.role === 'academic_dean')
    );
    const isPlatformAdmin = staffIdentity?.role === 'platform_admin';
    const isStudentAuthenticated = Boolean(studentIdentity);
    const isParentAuthenticated = Boolean(
      parentIdentity && parentIdentity.status !== 'suspended'
    );

    return {
      user,
      staffIdentity,
      csrfToken,
      authReady,
      authError,
      clearAuthError,
      refreshSession,
      isStaffAuthenticated,
      isTeacherAuthenticated,
      isAdminAuthenticated,
      isPlatformAdmin,
      teacherDisplayName:
        staffIdentity?.fullName || user?.displayName || user?.email || '',
      signInStaff,
      signInWithPasscode,
      claimBootstrapAdmin,
      changeStaffPassword,
      signInWithGoogle,
      signOutAll,
      getTeacherAuthHeaders: getStaffAuthHeaders,
      getStaffAuthHeaders,
      studentIdentity,
      studentToken,
      isStudentAuthenticated,
      signInStudent,
      signInStudentWithGoogle,
      changeStudentPassword,
      signOutStudent,
      getStudentAuthHeaders,
      parentIdentity,
      isParentAuthenticated,
      signInParent,
      signOutParent,
      getParentAuthHeaders,
      theme,
      toggleTheme,
      locale,
      setLocale,
    };
  }, [
    user,
    staffIdentity,
    csrfToken,
    authReady,
    authError,
    clearAuthError,
    refreshSession,
    signInStaff,
    signInWithPasscode,
    claimBootstrapAdmin,
    changeStaffPassword,
    signInWithGoogle,
    signOutAll,
    getStaffAuthHeaders,
    studentIdentity,
    studentToken,
    signInStudent,
    signInStudentWithGoogle,
    changeStudentPassword,
    signOutStudent,
    getStudentAuthHeaders,
    parentIdentity,
    signInParent,
    signOutParent,
    getParentAuthHeaders,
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
