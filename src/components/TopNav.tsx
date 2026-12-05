import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LogIn, LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LanguageSelectorPills } from '../i18n/LanguageToggle';
import { useI18n } from '../i18n/translations';
import { BrandLogo } from './BrandLogo';

export const TopNav: React.FC = () => {
  const location = useLocation();
  const {
    staffIdentity,
    isStaffAuthenticated,
    studentIdentity,
    isStudentAuthenticated,
    parentIdentity,
    isParentAuthenticated,
    signOutAll,
    signOutStudent,
    signOutParent,
    theme,
    toggleTheme,
  } = useApp();
  const { t } = useI18n();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const isActive = (prefix: string) =>
    prefix === '/' ? location.pathname === '/' : location.pathname.startsWith(prefix);

  const activeSessionSummary = (() => {
    if (isStaffAuthenticated && staffIdentity) {
      const roleKey =
        staffIdentity.role === 'platform_admin'
          ? 'role.platform_admin'
          : staffIdentity.role === 'institution_admin'
          ? 'role.institution_admin'
          : staffIdentity.role === 'academic_dean'
          ? 'role.academic_dean'
          : 'role.professor';
      return {
        name: staffIdentity.fullName,
        roleBadge: t(roleKey),
        badgeTone:
          'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
        onSignOut: () => void signOutAll(),
      };
    }
    if (isStudentAuthenticated && studentIdentity) {
      return {
        name: `${studentIdentity.firstName} ${studentIdentity.lastName}`.trim(),
        roleBadge: t('role.student'),
        badgeTone:
          'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
        onSignOut: () => void signOutStudent(),
      };
    }
    if (isParentAuthenticated && parentIdentity) {
      return {
        name: parentIdentity.fullName,
        roleBadge: t('role.parent'),
        badgeTone:
          'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
        onSignOut: () => void signOutParent(),
      };
    }
    return null;
  })();

  const navLinks = [
    {
      to: '/professor',
      label: t('nav.educatorPortal'),
      active: isActive('/professor') || isActive('/live-studio') || isActive('/teacher'),
    },
    {
      to: '/student',
      label: t('nav.studentPortal'),
      active: isActive('/student') || isActive('/s/'),
    },
    {
      to: '/parent',
      label: t('nav.parentPortal'),
      active: isActive('/parent'),
    },
    {
      to: '/join',
      label: t('nav.liveQuiz'),
      active: isActive('/join') || isActive('/classroom'),
    },
    {
      to: '/admin',
      label: t('nav.adminConsole'),
      active: isActive('/admin'),
    },
  ];

  return (
    <header className="no-print sticky top-0 z-30 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <Link
          to="/"
          className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600 rounded shrink-0"
        >
          <BrandLogo variant="horizontal" size="md" />
        </Link>

        {/* Desktop Primary Navigation */}
        <nav
          aria-label={t('nav.primary')}
          className="hidden md:flex items-center gap-2.5 xl:gap-4 text-xs lg:text-sm font-medium text-slate-600 dark:text-slate-300 min-w-0"
        >
          {navLinks.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-indigo-700 dark:hover:text-indigo-400 ${
                item.active
                  ? 'text-indigo-700 dark:text-indigo-400 font-semibold underline underline-offset-8 decoration-2'
                  : ''
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        {/* Desktop Preferences + Auth Controls */}
        <div className="hidden md:flex items-center gap-1.5 xl:gap-2 shrink-0">
          <LanguageSelectorPills compact />

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t('nav.toggleThemeLight') : t('nav.toggleThemeDark')}
            title={theme === 'dark' ? t('nav.themeLight') : t('nav.themeDark')}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>

          {activeSessionSummary ? (
            <div className="flex items-center gap-1.5 pl-0.5 shrink-0">
              <div className="hidden 2xl:flex flex-col items-end leading-tight max-w-[140px]">
                <span className="text-xs font-semibold text-slate-900 dark:text-white truncate w-full text-right">
                  {activeSessionSummary.name}
                </span>
              </div>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border whitespace-nowrap max-w-[130px] truncate ${activeSessionSummary.badgeTone}`}
              >
                {activeSessionSummary.roleBadge}
              </span>
              <button
                type="button"
                onClick={activeSessionSummary.onSignOut}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:border-rose-300 hover:text-rose-700 dark:hover:text-rose-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t('nav.signOut')}</span>
              </button>
            </div>
          ) : (
            <Link
              to="/professor"
              className="inline-flex items-center gap-1.5 justify-center px-3.5 py-2 text-xs lg:text-sm font-semibold text-white bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{t('nav.educatorSignIn')}</span>
            </Link>
          )}
        </div>

        {/* Mobile Theme + Hamburger Button (< md) */}
        <div className="flex md:hidden items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t('nav.toggleThemeLight') : t('nav.toggleThemeDark')}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="topnav-mobile-drawer"
            aria-label={mobileOpen ? t('nav.closeMenu') : t('nav.openMenu')}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Hamburger Drawer (< md) */}
      {mobileOpen && (
        <div
          id="topnav-mobile-drawer"
          className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-4 space-y-4 shadow-lg"
        >
          {activeSessionSummary && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {activeSessionSummary.name}
                </p>
                <span
                  className={`inline-block mt-1 text-[11px] font-semibold px-2 py-0.5 rounded border ${activeSessionSummary.badgeTone}`}
                >
                  {activeSessionSummary.roleBadge}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  activeSessionSummary.onSignOut();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t('nav.signOut')}</span>
              </button>
            </div>
          )}

          <nav aria-label={t('nav.primary')} className="flex flex-col space-y-1">
            {navLinks.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={`px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  item.active
                    ? 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 font-semibold'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <LanguageSelectorPills />

            {!activeSessionSummary && (
              <Link
                to="/professor"
                onClick={() => setMobileOpen(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 rounded-lg"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{t('nav.educatorSignIn')}</span>
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
