import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ArrowLeft, Compass } from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminLoginGate } from './components/AdminLoginGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopNav, type AppRoute } from './components/TopNav';
import { VisitorFeedbackView } from './components/VisitorFeedbackView';
import { WelcomeIntro } from './components/WelcomeIntro';
import { auth } from './lib/firebase';
import {
  fetchPublicExhibitionSettings,
  getDefaultExhibitionSettings,
  verifyAdminAccess,
} from './services/feedbackService';
import type { ExhibitionSettings } from './types/feedback';

function isNotFoundPath(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname;
  return path !== '/' && path !== '/index.html';
}

function readRouteFromLocation(): AppRoute {
  if (typeof window === 'undefined') return 'visitor';
  if (
    new URLSearchParams(window.location.search).get('dev') === 'lsps-admin' ||
    window.location.hash === '#admin'
  ) {
    return 'admin';
  }
  return 'visitor';
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(readRouteFromLocation);
  const [notFound, setNotFound] = useState<boolean>(isNotFoundPath);
  const [settings, setSettings] = useState<ExhibitionSettings>(getDefaultExhibitionSettings);
  const [loadingSettings, setLoadingSettings] = useState<boolean>(true);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isAuthorizedAdmin, setIsAuthorizedAdmin] = useState<boolean>(false);
  const [checkingAdmin, setCheckingAdmin] = useState<boolean>(false);

  // Sync URL hash and popstate changes
  useEffect(() => {
    const syncLocation = () => {
      setNotFound(isNotFoundPath());
      setRoute(readRouteFromLocation());
    };
    window.addEventListener('hashchange', syncLocation);
    window.addEventListener('popstate', syncLocation);
    return () => {
      window.removeEventListener('hashchange', syncLocation);
      window.removeEventListener('popstate', syncLocation);
    };
  }, []);

  // Load public exhibition settings once on startup
  useEffect(() => {
    let active = true;
    fetchPublicExhibitionSettings()
      .then((loaded) => {
        if (active) setSettings(loaded);
      })
      .finally(() => {
        if (active) setLoadingSettings(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Track Firebase Auth state and verify admin authorization
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);

      if (!currentUser) {
        setIsAuthorizedAdmin(false);
        setCheckingAdmin(false);
        return;
      }

      setCheckingAdmin(true);
      try {
        const authorized = await verifyAdminAccess(currentUser);
        setIsAuthorizedAdmin(authorized);
      } finally {
        setCheckingAdmin(false);
      }
    });
    return unsubscribe;
  }, []);

  function handleNavigate(next: AppRoute) {
    setNotFound(false);
    setRoute(next);
    if (typeof window !== 'undefined') {
      if (next === 'admin') {
        window.history.replaceState(null, '', '/?dev=lsps-admin#admin');
      } else {
        window.history.replaceState(null, '', '/');
      }
    }
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A] relative">
        {route === 'visitor' && !notFound && (
          <WelcomeIntro
            schoolName={settings.schoolName}
            exhibitionTitle={settings.exhibitionTitle}
            projectName={settings.projectName}
          />
        )}

        <TopNav schoolName={settings.schoolName} route={route} onNavigate={handleNavigate} />

        <div className="flex-1">
          {notFound ? (
            <main className="max-w-xl mx-auto px-4 py-16 sm:py-24">
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-sm">
                <div className="w-12 h-12 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center mx-auto mb-4">
                  <Compass className="w-6 h-6" aria-hidden="true" />
                </div>
                <p className="text-xs font-mono font-semibold text-[#2563EB] uppercase tracking-widest mb-1">
                  404 · Page Not Found
                </p>
                <h1 className="text-2xl font-bold text-[#0B1528] mb-2">
                  Exhibition Page Not Found
                </h1>
                <p className="text-sm text-slate-600 mb-6">
                  The link you followed does not exist. Return to the main exhibition feedback form below.
                </p>
                <button
                  type="button"
                  onClick={() => handleNavigate('visitor')}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  Back to Feedback Form
                </button>
              </div>
            </main>
          ) : route === 'visitor' ? (
            <VisitorFeedbackView settings={settings} loadingSettings={loadingSettings} />
          ) : user && isAuthorizedAdmin ? (
            <AdminDashboard
              user={user}
              settings={settings}
              onSettingsUpdated={setSettings}
            />
          ) : (
            <AdminLoginGate
              user={user}
              authReady={authReady}
              isAuthorizedAdmin={isAuthorizedAdmin}
              checkingAdmin={checkingAdmin}
            />
          )}
        </div>

        <footer className="no-print border-t border-slate-200 bg-white mt-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              {settings.schoolName}
              {settings.exhibitionTitle ? ` · ${settings.exhibitionTitle}` : ''}
            </span>
            <span className="font-medium text-slate-600">
              Developed by Havish Trivedi
            </span>
          </div>
        </footer>
      </div>
    </ErrorBoundary>
  );
}
