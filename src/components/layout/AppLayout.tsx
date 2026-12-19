import { Navigate, Outlet, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { ToastContainer } from '../ui/Toast';
import { Navbar } from './Navbar';
import { Sidebar } from './Sidebar';
import { useAutoBackup } from '../../hooks/useAutoBackup';
import { useGlobalEscNavigation } from '../../hooks/useGlobalEscNavigation';
import { useFormPageNavigation } from '../../hooks/useFormPageNavigation';
import { SHORTCUTS } from '../../lib/shortcuts';
import { Database, LoaderCircle } from 'lucide-react';

export function AppLayout() {
  const currentUser = useAppStore((s) => s.currentUser);
  const loadLocalData = useAppStore((s) => s.loadLocalData);
  const isDataLoading = useAppStore((s) => s.isDataLoading);
  const navigate = useNavigate();
  const [localDataReady, setLocalDataReady] = useState(false);

  // Whether the shortcuts help overlay is open — passed down to Navbar
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useEffect(() => {
    let active = true;
    if (!currentUser) {
      setLocalDataReady(false);
      return () => { active = false; };
    }

    setLocalDataReady(false);
    void loadLocalData().finally(() => {
      if (active) setLocalDataReady(true);
    });

    return () => { active = false; };
  }, [currentUser, loadLocalData]);

  // ── Auto-backup (on open + on close) ─────────────────────────────────────
  useAutoBackup(localDataReady);

  // ── Global ESC navigation (child → parent → dashboard) ───────────────────
  useGlobalEscNavigation();
  useFormPageNavigation();

  // ── Direct single-key shortcut system ─────────────────────────────────────
  // Press a single letter to jump to a section — no leader key, no Ctrl combos.
  useEffect(() => {
    const isInputFocused = () => {
      const tag = (document.activeElement as HTMLElement)?.tagName?.toLowerCase();
      const editable = (document.activeElement as HTMLElement)?.isContentEditable;
      return tag === 'input' || tag === 'textarea' || tag === 'select' || editable;
    };

    // Don't hijack keys while a modal, dialog, or dropdown is open.
    const hasOverlay = () =>
      document.querySelector('[role="dialog"]') !== null ||
      document.querySelector('[data-radix-popper-content-wrapper]') !== null ||
      document.querySelector('[data-form-navigation-popup]') !== null;

    const handler = (e: KeyboardEvent) => {
      // Ignore any modifier combo so we never clash with browser/OS shortcuts.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Never intercept while typing in a field or when an overlay is open.
      if (isInputFocused() || hasOverlay()) return;

      // ── ? → toggle the shortcut help overlay ────────────────────────────
      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((o) => !o);
        return;
      }

      const key = e.key.toLowerCase();

      // 'n' is reserved for the contextual "New" action on each page
      // (handled by useNewItemShortcut), so the global navigator ignores it.
      if (key === 'n') return;

      const match = SHORTCUTS.find((s) => s.key === key);
      if (match) {
        e.preventDefault();
        navigate(match.path);
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [navigate]);

  if (!currentUser) return <Navigate to="/login" replace />;

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <Navbar shortcutsOpen={shortcutsOpen} onToggleShortcuts={() => setShortcutsOpen((o) => !o)} />
        <main className="flex-1 overflow-y-auto p-6 bg-surface">
          <Outlet />
        </main>
      </div>
      <ToastContainer />
      {(!localDataReady || isDataLoading) && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-[1px]"
          role="status"
          aria-live="polite"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-7 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Database className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="flex items-center justify-center gap-2 text-lg font-semibold text-slate-900">
              <LoaderCircle className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
              Loading your local data
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Reading the securely stored records on this PC. Your automatic backup will begin only after this is complete.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
