import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BookOpen, GraduationCap, Menu as MenuIcon, QrCode } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandLogo } from './BrandLogo';
import { useT } from '../i18n/t';
import { Button } from '../design/ui/Button';
import { DialogCloseButton, DialogRoot, DialogTitle, SheetContent } from '../design/ui/Dialog';
import { cn } from '../design/ui/cn';
import { LanguageMenu, ThemeButton } from '../design/shell/AppShell';

export const TopNav: React.FC = () => {
  const location = useLocation();
  const { isTeacherAuthenticated, isStudentAuthenticated } = useApp();
  const t = useT();
  const [menuOpen, setMenuOpen] = useState(false);

  const isActive = (prefix: string) =>
    prefix === '/' ? location.pathname === '/' : location.pathname.startsWith(prefix);

  const links = [
    {
      to: '/professor',
      label: t('Professor Portal'),
      icon: <BookOpen aria-hidden />,
      active: isActive('/professor') || isActive('/teacher'),
    },
    {
      to: '/student',
      label: t('Student Portal'),
      icon: <GraduationCap aria-hidden />,
      active: isActive('/student'),
    },
    {
      to: '/join',
      label: t('Join Live Quiz'),
      icon: <QrCode aria-hidden />,
      active: isActive('/join') || isActive('/classroom'),
    },
  ];

  const studentLabel = isStudentAuthenticated ? t('My Student Courses') : t('Student Login');
  const professorLabel = isTeacherAuthenticated ? t('Professor Workspace') : t('Professor Login');

  return (
    <header className="no-print sticky top-0 z-30 border-b border-line bg-surface/85 backdrop-blur-md supports-[backdrop-filter]:bg-surface/75">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          to="/"
          aria-label="ConceptLens"
          className="shrink-0 rounded-control focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
        >
          <BrandLogo variant="horizontal" size="md" />
        </Link>

        <nav aria-label={t('Primary navigation')} className="hidden items-center gap-1 lg:flex">
          {links.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              aria-current={link.active ? 'page' : undefined}
              className={cn(
                'relative inline-flex h-9 shrink-0 items-center rounded-control px-3 text-sm font-medium whitespace-nowrap transition-colors duration-120',
                link.active ? 'bg-accent-soft text-accent-text' : 'text-muted hover:bg-hover hover:text-ink',
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5">
          <div className="hidden items-center gap-1 sm:flex">
            <LanguageMenu />
            <ThemeButton />
          </div>
          <Link
            to="/student"
            className="hidden h-9 items-center justify-center rounded-control border border-line bg-surface px-3.5 text-sm font-medium whitespace-nowrap text-ink transition-colors hover:bg-hover sm:inline-flex"
          >
            {studentLabel}
          </Link>
          <Link
            to="/professor"
            className="hidden h-9 items-center justify-center rounded-control bg-accent px-3.5 text-sm font-medium whitespace-nowrap text-accent-fg transition-colors hover:bg-accent-hover sm:inline-flex"
          >
            {professorLabel}
          </Link>

          <DialogRoot open={menuOpen} onOpenChange={setMenuOpen}>
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label={t('Open navigation')}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <MenuIcon aria-hidden />
            </Button>
            <SheetContent side="right" label={t('Primary navigation')}>
              <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-4">
                <DialogTitle className="m-0 text-sm font-semibold text-ink">{t('Menu')}</DialogTitle>
                <DialogCloseButton label={t('Close')} />
              </div>
              <nav aria-label={t('Primary navigation')} className="flex flex-col gap-1 p-3">
                {links.map((link) => (
                  <Link
                    key={link.to}
                    to={link.to}
                    aria-current={link.active ? 'page' : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      'flex min-h-12 items-center gap-3 rounded-control px-3 text-[15px] font-medium transition-colors [&_svg]:size-[18px] [&_svg]:shrink-0',
                      link.active ? 'bg-accent-soft text-accent-text' : 'text-ink hover:bg-hover',
                    )}
                  >
                    <span className={link.active ? 'text-accent-text' : 'text-faint'}>{link.icon}</span>
                    {link.label}
                  </Link>
                ))}
              </nav>
              <div className="mt-auto space-y-2 border-t border-line p-4">
                <Link
                  to="/professor"
                  onClick={() => setMenuOpen(false)}
                  className="flex h-11 w-full items-center justify-center rounded-control bg-accent px-4 text-sm font-semibold text-accent-fg transition-colors hover:bg-accent-hover"
                >
                  {professorLabel}
                </Link>
                <Link
                  to="/student"
                  onClick={() => setMenuOpen(false)}
                  className="flex h-11 w-full items-center justify-center rounded-control border border-line bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-hover"
                >
                  {studentLabel}
                </Link>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs text-faint">{t('Language & theme')}</span>
                  <div className="flex items-center gap-1">
                    <LanguageMenu />
                    <ThemeButton />
                  </div>
                </div>
              </div>
            </SheetContent>
          </DialogRoot>
        </div>
      </div>
    </header>
  );
};
