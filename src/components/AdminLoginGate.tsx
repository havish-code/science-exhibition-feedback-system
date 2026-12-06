import { useState } from 'react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import { AlertCircle, Loader2, Lock, LogOut, ShieldAlert } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';

interface AdminLoginGateProps {
  user: User | null;
  authReady: boolean;
  isAuthorizedAdmin: boolean;
  checkingAdmin: boolean;
}

export function AdminLoginGate({
  user,
  authReady,
  isAuthorizedAdmin,
  checkingAdmin,
}: AdminLoginGateProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState('');

  async function handleGoogleSignIn() {
    setError('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg =
        err instanceof Error && err.message.includes('popup-closed-by-user')
          ? 'Sign-in was cancelled. Please try again.'
          : 'Could not complete Google Sign-In. Please allow popups and try again.';
      setError(msg);
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    setError('');
    await signOut(auth);
  }

  if (!authReady || checkingAdmin) {
    return (
      <main className="max-w-lg mx-auto px-4 py-20 text-center">
        <div className="bg-white border border-slate-200 rounded-2xl p-10 flex flex-col items-center">
          <Loader2 className="w-7 h-7 text-[#2563EB] animate-spin mb-3" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-600">Verifying administrator session...</p>
        </div>
      </main>
    );
  }

  // Signed in, but NOT an authorized Science Teacher admin
  if (user && !isAuthorizedAdmin) {
    return (
      <main className="max-w-lg mx-auto px-4 py-14 sm:py-20">
        <div
          data-testid="admin-access-restricted"
          className="bg-white border border-slate-200 rounded-2xl p-8 text-center"
        >
          <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-[#0B1528] mb-2">
            Access Restricted
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">
            The account <span className="font-mono font-medium text-slate-900">{user.email}</span> is not authorized to view visitor feedback records. Only the designated Science Teacher administrator can access this dashboard.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#0B1528] hover:bg-slate-800 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Sign Out and Switch Account
          </button>
        </div>
      </main>
    );
  }

  // Signed out — show clean Teacher Sign-In Gate
  return (
    <main className="max-w-lg mx-auto px-4 py-14 sm:py-20">
      <div
        data-testid="admin-login-gate"
        className="bg-white border border-slate-200 rounded-2xl p-7 sm:p-9"
      >
        <div className="w-12 h-12 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center mb-5">
          <Lock className="w-6 h-6" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold text-[#0B1528] mb-2">
          Science Teacher Dashboard
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed mb-6">
          Sign in with the authorized Science Teacher Google account to view exhibition ratings, retry email alerts, export CSV reports, and download the stall QR poster.
        </p>

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-sm text-rose-800 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={signingIn}
          className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#0B1528] hover:bg-slate-800 disabled:bg-slate-400 text-white font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#2563EB] focus-visible:outline-offset-2"
        >
          {signingIn ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              Signing in...
            </>
          ) : (
            'Sign in with Google'
          )}
        </button>

        <p className="mt-5 pt-4 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
          Protected by Firebase Authentication and Firestore Security Rules. Public exhibition visitors cannot read or modify stored feedback.
        </p>
      </div>
    </main>
  );
}
