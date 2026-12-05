import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { syncTeacherProfile } from '../lib/firestoreSync';
import { canAccessAdminConsole } from '../lib/rbacPolicy';
import type { InstitutionRecord, StaffAccountPublic } from '../types/rbac';

export type AppLocale = 'en' | 'fr' | 'ar';

export interface StudentSessionIdentity {
  userId: string;
  studentId: string;
  institutionId: string;
  firstName: string;
  lastName: string;
  email?: string;
  mustChangePassword?: boolean;
  provider: string;
}

interface AppContextValue {
  // Institutional Staff & Admin RBAC Auth (held strictly in React memory for custom sessions)
  user: User | null;
  staffIdentity: StaffAccountPublic | null;
  authReady: boolean;
  authError: string | null;
  clearAuthError: () => void;
  isStaffAuthenticated: boolean;
  isTeacherAuthenticated: boolean;
  isAdminAuthenticated: boolean;
  isPlatformAdmin: boolean;
  teacherDisplayName: string;
  signInStaff: (params: { email: string; password: string }) => Promise<StaffAccountPublic>;
  signInWithPasscode: (params: { passcode: string; email?: string; fullName?: string }) => Promise<StaffAccountPublic>;
  claimBootstrapAdmin: (params: {
    fullName: string;
    email: string;
    password: string;
    institutionName: string;
    institutionShortCode?: string;
    institutionDomain?: string;
    country?: string;
  }) => Promise<{ identity: StaffAccountPublic; institution: InstitutionRecord }>;
  changeStaffPassword: (params: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<StaffAccountPublic>;
  signInWithGoogle: () => Promise<StaffAccountPublic>;
  signOutAll: () => Promise<void>;
  getTeacherAuthHeaders: () => Promise<Record<string, string>>;
  getStaffAuthHeaders: () => Promise<Record<string, string>>;

  // Student account auth (university-style Student ID + password — token held in React memory)
  studentIdentity: StudentSessionIdentity | null;
  studentToken: string | null;
  isStudentAuthenticated: boolean;
  signInStudent: (params: {
    studentId: string;
    password: string;
    institutionId?: string;
  }) => Promise<StudentSessionIdentity>;
  changeStudentPassword: (params: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<StudentSessionIdentity>;
  signOutStudent: () => void;
  getStudentAuthHeaders: () => Record<string, string>;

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
  const [staffToken, setStaffToken] = useState<string | null>(null);
  const [staffIdentity, setStaffIdentity] = useState<StaffAccountPublic | null>(null);
  const staffTokenRef = useRef<string | null>(null);
  staffTokenRef.current = staffToken;

  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Student session token & identity held in React memory only (never localStorage/sessionStorage)
  const [studentToken, setStudentToken] = useState<string | null>(null);
  const [studentIdentity, setStudentIdentity] = useState<StudentSessionIdentity | null>(null);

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

  useEffect(() => {
    let cancelled = false;
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const idToken = await nextUser.getIdToken();
          const res = await fetch('/api/auth/staff/me', {
            headers: { Authorization: `Bearer ${idToken}` },
          });
          const data = await res.json().catch(() => ({}));
          if (!cancelled) {
            if (res.ok && data.identity) {
              setStaffIdentity(data.identity as StaffAccountPublic);
              if (nextUser.emailVerified) {
                void syncTeacherProfile().catch(() => {});
              }
            } else {
              // Unprovisioned Google account — do not grant educator access
              if (!staffTokenRef.current) {
                setStaffIdentity(null);
              }
              setAuthError(
                data.error ||
                  'No active faculty or IT administrator account exists for this Google address.'
              );
              await signOut(auth).catch(() => {});
            }
          }
        } catch {
          if (!cancelled && !staffTokenRef.current) {
            setStaffIdentity(null);
          }
        }
      } else if (!staffTokenRef.current && !cancelled) {
        setStaffIdentity(null);
      }
      if (!cancelled) {
        setAuthReady(true);
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const signInStaff = useCallback(
    async (params: { email: string; password: string }): Promise<StaffAccountPublic> => {
      setAuthError(null);
      const res = await fetch('/api/auth/staff/login', {
        method: 'POST',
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
      setStaffToken(data.token as string);
      setStaffIdentity(data.identity as StaffAccountPublic);
      return data.identity as StaffAccountPublic;
    },
    []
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Invalid passcode.';
        setAuthError(msg);
        throw new Error(msg);
      }
      setStaffToken(data.token as string);
      setStaffIdentity(data.identity as StaffAccountPublic);
      return data.identity as StaffAccountPublic;
    },
    []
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
    }): Promise<{ identity: StaffAccountPublic; institution: InstitutionRecord }> => {
      setAuthError(null);
      const res = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Unable to complete initial setup.';
        setAuthError(msg);
        throw new Error(msg);
      }
      setStaffToken(data.token as string);
      setStaffIdentity(data.identity as StaffAccountPublic);
      return {
        identity: data.identity as StaffAccountPublic,
        institution: data.institution as InstitutionRecord,
      };
    },
    []
  );

  const getStaffAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    if (staffToken) {
      return { Authorization: `Bearer ${staffToken}` };
    }
    if (auth.currentUser) {
      const idToken = await auth.currentUser.getIdToken();
      return { Authorization: `Bearer ${idToken}` };
    }
    return {};
  }, [staffToken]);

  const changeStaffPassword = useCallback(
    async (params: {
      currentPassword: string;
      newPassword: string;
    }): Promise<StaffAccountPublic> => {
      setAuthError(null);
      const headers = await getStaffAuthHeaders();
      const res = await fetch('/api/auth/staff/change-password', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Could not update password.';
        throw new Error(msg);
      }
      setStaffToken(data.token as string);
      setStaffIdentity(data.identity as StaffAccountPublic);
      return data.identity as StaffAccountPublic;
    },
    [getStaffAuthHeaders]
  );

  const signInWithGoogle = useCallback(async (): Promise<StaffAccountPublic> => {
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const idToken = await result.user.getIdToken();
      const res = await fetch('/api/auth/staff/me', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.identity) {
        await signOut(auth).catch(() => {});
        const msg =
          data.error ||
          'No active professor or IT administrator account exists for this Google email.';
        setAuthError(msg);
        throw new Error(msg);
      }
      setStaffToken(null);
      setStaffIdentity(data.identity as StaffAccountPublic);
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
  }, []);

  const signOutAll = useCallback(async () => {
    setStaffToken(null);
    setStaffIdentity(null);
    setAuthError(null);
    if (auth.currentUser) {
      await signOut(auth).catch(() => {});
    }
  }, []);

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
      setStudentToken(data.token as string);
      setStudentIdentity(data.identity as StudentSessionIdentity);
      return data.identity as StudentSessionIdentity;
    },
    []
  );

  const changeStudentPassword = useCallback(
    async (params: {
      currentPassword: string;
      newPassword: string;
    }): Promise<StudentSessionIdentity> => {
      if (!studentToken) {
        throw new Error('Student session expired. Please sign in again.');
      }
      const res = await fetch('/api/auth/student/change-password', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${studentToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Unable to update student password.');
      }
      setStudentToken(data.token as string);
      setStudentIdentity(data.identity as StudentSessionIdentity);
      return data.identity as StudentSessionIdentity;
    },
    [studentToken]
  );

  const signOutStudent = useCallback(() => {
    setStudentToken(null);
    setStudentIdentity(null);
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
    const isStaffAuthenticated = Boolean(staffIdentity && staffIdentity.status === 'active');
    const isTeacherAuthenticated = Boolean(
      isStaffAuthenticated && !staffIdentity?.mustChangePassword
    );
    const isAdminAuthenticated = Boolean(
      staffIdentity && canAccessAdminConsole(staffIdentity)
    );
    const isPlatformAdmin = staffIdentity?.role === 'platform_admin';

    return {
      user,
      staffIdentity,
      authReady,
      authError,
      clearAuthError,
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
      isStudentAuthenticated: Boolean(studentToken && studentIdentity),
      signInStudent,
      changeStudentPassword,
      signOutStudent,
      getStudentAuthHeaders,
      theme,
      toggleTheme,
      locale,
      setLocale,
    };
  }, [
    user,
    staffIdentity,
    authReady,
    authError,
    clearAuthError,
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
    changeStudentPassword,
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
