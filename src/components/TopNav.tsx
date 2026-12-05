import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { BrandLogo } from './BrandLogo';

export const TopNav: React.FC = () => {
  const location = useLocation();
  const { isTeacherAuthenticated, isStudentAuthenticated, isAdminAuthenticated } = useApp();

  const isActive = (prefix: string) =>
    prefix === '/' ? location.pathname === '/' : location.pathname.startsWith(prefix);

  return (
    <header className="no-print sticky top-0 z-30 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
        <Link
          to="/"
          className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600 rounded shrink-0"
        >
          <BrandLogo variant="horizontal" size="md" />
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300"
        >
          <Link
            to="/professor"
            className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-indigo-700 dark:hover:text-indigo-400 ${
              isActive('/professor') || isActive('/teacher')
                ? 'text-indigo-700 dark:text-indigo-400 underline underline-offset-8 decoration-2'
                : ''
            }`}
          >
            Professor Portal
          </Link>
          <Link
            to="/student"
            className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-teal-700 dark:hover:text-teal-400 ${
              isActive('/student')
                ? 'text-teal-700 dark:text-teal-400 underline underline-offset-8 decoration-2'
                : ''
            }`}
          >
            Student Portal
          </Link>
          <Link
            to="/join"
            className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-indigo-700 dark:hover:text-indigo-400 ${
              isActive('/join') || isActive('/classroom')
                ? 'text-indigo-700 dark:text-indigo-400 underline underline-offset-8 decoration-2'
                : ''
            }`}
          >
            Join Live Quiz
          </Link>
          {isAdminAuthenticated && (
            <Link
              to="/admin"
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-indigo-700 dark:hover:text-indigo-400 ${
                isActive('/admin')
                  ? 'text-indigo-700 dark:text-indigo-400 underline underline-offset-8 decoration-2'
                  : ''
              }`}
            >
              IT Admin Console
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            to="/student"
            className="hidden sm:inline-flex items-center justify-center px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            {isStudentAuthenticated ? 'My Student Courses' : 'Student Login'}
          </Link>
          <Link
            to="/professor"
            className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-[#1E1B4B] hover:bg-indigo-900 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap"
          >
            {isTeacherAuthenticated ? 'Professor Workspace' : 'Professor Login'}
          </Link>
        </div>
      </div>
    </header>
  );
};
