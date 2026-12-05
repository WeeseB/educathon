import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, LogIn, LogOut, Mail, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useI18n } from '../../i18n/translations';
import { validatePasswordStrength } from '../../lib/rbacPolicy';
import { BrandLogo } from '../BrandLogo';

interface StaffSignInCardProps {
  heading?: string;
  description?: string;
  badgeText?: string;
}

export function evaluatePasswordStrengthLevel(password: string): {
  score: 0 | 1 | 2 | 3;
  labelKey: 'auth.pwStrengthWeak' | 'auth.pwStrengthGood' | 'auth.pwStrengthStrong';
  toneClass: string;
  barClass: string;
} {
  if (!password) {
    return {
      score: 0,
      labelKey: 'auth.pwStrengthWeak',
      toneClass: 'text-slate-500 dark:text-slate-400',
      barClass: 'bg-slate-200 dark:bg-slate-800',
    };
  }
  const baseCheck = validatePasswordStrength(password);
  if (!baseCheck.valid) {
    return {
      score: 1,
      labelKey: 'auth.pwStrengthWeak',
      toneClass: 'text-amber-700 dark:text-amber-400',
      barClass: 'bg-amber-500',
    };
  }
  const hasMixedCaseOrSymbol =
    (/[a-z]/.test(password) && /[A-Z]/.test(password)) || /[^A-Za-z0-9]/.test(password);
  if (password.length >= 12 && hasMixedCaseOrSymbol) {
    return {
      score: 3,
      labelKey: 'auth.pwStrengthStrong',
      toneClass: 'text-teal-700 dark:text-teal-400',
      barClass: 'bg-teal-600',
    };
  }
  return {
    score: 2,
    labelKey: 'auth.pwStrengthGood',
    toneClass: 'text-indigo-700 dark:text-indigo-400',
    barClass: 'bg-indigo-600',
  };
}

export const StaffSignInCard: React.FC<StaffSignInCardProps> = ({
  heading,
  description,
  badgeText,
}) => {
  const { signInStaff, signInWithGoogle, authError, clearAuthError } = useApp();
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();
    setSubmitting(true);
    try {
      await signInStaff({ email: email.trim(), password });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = localError || authError;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <BrandLogo variant="main" size="md" showTagline />

      {badgeText && (
        <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
          {badgeText}
        </p>
      )}

      <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
        {heading || t('auth.educatorHeading')}
      </h1>
      <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
        {description ||
          'Sign in with the institutional email and password issued by your school or university IT administrator.'}
      </p>

      {displayError && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {displayError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label
            htmlFor="staff-login-email"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5"
          >
            {t('auth.emailLabel')}
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
            <input
              id="staff-login-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('auth.emailPlaceholder')}
              className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="staff-login-password"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5"
          >
            {t('auth.passwordLabel')}
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
            <input
              id="staff-login-password"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('auth.passwordPlaceholder')}
              className="w-full pl-9 pr-10 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
              className="absolute right-2.5 top-2.5 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            {t('auth.forgotPassword')}
          </p>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 dark:hover:bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          <span>{submitting ? t('auth.signingIn') : t('auth.signInBtn')}</span>
        </button>
      </form>

      <div className="relative my-5">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-slate-200 dark:border-slate-800" />
        </div>
        <div className="relative flex justify-center text-xs">
          <span className="bg-white dark:bg-slate-900 px-2.5 text-slate-500">
            {t('auth.orGoogleSso')}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          setLocalError(null);
          void signInWithGoogle().catch(() => {});
        }}
        className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
      >
        <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400" />
        <span>{t('auth.googleBtn')}</span>
      </button>

      <p className="mt-4 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
        {t('auth.provisionedNote')}
      </p>
    </div>
  );
};

export const StaffPasswordChangeCard: React.FC = () => {
  const { staffIdentity, changeStaffPassword, signOutAll } = useApp();
  const { t } = useI18n();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const strength = useMemo(() => evaluatePasswordStrengthLevel(newPassword), [newPassword]);

  if (!staffIdentity) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    const check = validatePasswordStrength(newPassword);
    if (!check.valid) {
      setError(check.reason || 'Choose a stronger password.');
      return;
    }
    setSubmitting(true);
    try {
      await changeStaffPassword({ currentPassword, newPassword });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
        <KeyRound className="h-5 w-5" />
      </div>
      <h1 className="mt-4 font-display text-xl font-bold text-slate-900 dark:text-white">
        {t('auth.setPersonalPwTitle')}
      </h1>
      <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
        Welcome, <strong>{staffIdentity.fullName}</strong> ({staffIdentity.email}). Your school or
        university IT administrator issued a temporary password—choose a personal password to unlock
        your workspace.
      </p>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label
            htmlFor="pw-change-current"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5"
          >
            {t('auth.tempPwLabel')}
          </label>
          <div className="relative">
            <input
              id="pw-change-current"
              type={showCurrent ? 'text' : 'password'}
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter temporary password from IT"
              className="w-full px-3 pr-10 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={() => setShowCurrent((v) => !v)}
              aria-label={showCurrent ? t('auth.hidePassword') : t('auth.showPassword')}
              className="absolute right-2.5 top-2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <label
            htmlFor="pw-change-new"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5"
          >
            {t('auth.newPwLabel')}
          </label>
          <div className="relative">
            <input
              id="pw-change-new"
              type={showNew ? 'text' : 'password'}
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 8 characters with letters & numbers"
              className="w-full px-3 pr-10 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={() => setShowNew((v) => !v)}
              aria-label={showNew ? t('auth.hidePassword') : t('auth.showPassword')}
              className="absolute right-2.5 top-2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {newPassword.length > 0 && (
            <div className="mt-2 space-y-1">
              <div className="grid grid-cols-3 gap-1 h-1.5">
                {[1, 2, 3].map((step) => (
                  <div
                    key={step}
                    className={`rounded-full transition-colors ${
                      strength.score >= step
                        ? strength.barClass
                        : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                  />
                ))}
              </div>
              <p className={`text-[11px] font-medium ${strength.toneClass}`}>
                {t(strength.labelKey)}
              </p>
            </div>
          )}
        </div>

        <div>
          <label
            htmlFor="pw-change-confirm"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5"
          >
            {t('auth.confirmPwLabel')}
          </label>
          <div className="relative">
            <input
              id="pw-change-confirm"
              type={showConfirm ? 'text' : 'password'}
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="w-full px-3 pr-10 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              aria-label={showConfirm ? t('auth.hidePassword') : t('auth.showPassword')}
              className="absolute right-2.5 top-2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-50 cursor-pointer"
        >
          {submitting ? 'Updating Password…' : t('auth.savePwBtn')}
        </button>
      </form>

      <button
        type="button"
        onClick={() => void signOutAll()}
        className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-rose-600 cursor-pointer"
      >
        <LogOut className="h-3.5 w-3.5" /> {t('nav.signOut')}
      </button>
    </div>
  );
};
