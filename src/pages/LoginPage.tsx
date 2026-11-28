import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { UserPublic } from '../shared/types.ts';
import { PruvoLogo } from '../components/PruvoLogo.tsx';

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { setSession } = useAuth();
  const { showToast } = useToast();

  const initialPortal = searchParams.get('portal')?.toLowerCase() === 'admin' ? 'ADMIN' : 'CUSTOMER';
  const [portal, setPortal] = useState<'CUSTOMER' | 'ADMIN'>(initialPortal);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPass, setShowPass] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Forgot password state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotMsg, setForgotMsg] = useState<string | null>(null);

  // Initial admin status (never hardcodes credentials)
  const [hasAdmin, setHasAdmin] = useState(true);
  const [bootstrapOpen, setBootstrapOpen] = useState(false);
  const [bootstrapToken, setBootstrapToken] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [adminPass, setAdminPass] = useState('');
  const [bootstrapErr, setBootstrapErr] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ hasAdmin: boolean }>('/api/auth/admin-status')
      .then((res) => setHasAdmin(res.hasAdmin))
      .catch(() => setHasAdmin(true));
  }, []);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ user: UserPublic; token?: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, portal, rememberMe }),
      });
      setSession(res.user, res.token);
      showToast(`Signed in as ${res.user.fullName}.`, 'success');
      const redirect = searchParams.get('redirect');
      if (res.user.role === 'ADMIN') {
        navigate('/admin', { replace: true });
      } else {
        navigate(redirect && redirect.startsWith('/') ? redirect : '/dashboard', { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: FormEvent) => {
    e.preventDefault();
    setForgotMsg(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail }),
      });
      setForgotMsg(res.message);
    } catch (err) {
      setForgotMsg(err instanceof Error ? err.message : 'Unable to process request.');
    }
  };

  const handleBootstrapAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setBootstrapErr(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ user: UserPublic; token?: string }>('/api/auth/bootstrap-admin', {
        method: 'POST',
        body: JSON.stringify({
          bootstrapToken,
          fullName: adminName,
          email: adminEmail,
          phone: adminPhone,
          password: adminPass,
        }),
      });
      setSession(res.user, res.token);
      setHasAdmin(true);
      showToast(`Administrator portal initialized for ${res.user.fullName}.`, 'success');
      navigate('/admin', { replace: true });
    } catch (err) {
      setBootstrapErr(err instanceof Error ? err.message : 'Admin setup failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-10rem)] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm">
        <div>
          <PruvoLogo variant="dark" size="sm" />
          <h1 className="mt-3 text-2xl font-bold text-slate-900">
            {portal === 'ADMIN' ? 'PRUVO Administration' : 'Welcome to PRUVO'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {portal === 'ADMIN'
              ? 'Authorized fleet administrators only. Separate role-verified portal.'
              : 'Sign in to manage bookings, driving licence verification, and trips.'}
          </p>
        </div>

        {/* Segmented Portal Switch */}
        <div className="mt-6 grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg" role="tablist" aria-label="Login Portal">
          <button
            type="button"
            role="tab"
            aria-selected={portal === 'CUSTOMER'}
            onClick={() => {
              setPortal('CUSTOMER');
              setError(null);
            }}
            className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              portal === 'CUSTOMER' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Customer Login
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={portal === 'ADMIN'}
            onClick={() => {
              setPortal('ADMIN');
              setError(null);
            }}
            className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              portal === 'ADMIN' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Admin Login
          </button>
        </div>

        {searchParams.get('redirect') && !error && (
          <p className="mt-4 p-2.5 text-xs bg-blue-50 border border-blue-200 text-blue-900 rounded-lg">
            Please sign in with your {portal === 'ADMIN' ? 'administrator' : 'customer'} account to continue.
          </p>
        )}

        <form onSubmit={handleLogin} className="mt-5 space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700 mb-1">
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={portal === 'ADMIN' ? 'admin@pruvo.in' : 'you@example.in'}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-2 focus:outline-blue-700"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 mb-1">
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPass ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full h-10 pl-3 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-2 focus:outline-blue-700"
              />
              <button
                type="button"
                onClick={() => setShowPass((s) => !s)}
                aria-label={showPass ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-2.5 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs">
            <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded border-slate-300 accent-blue-700"
              />
              <span>Remember Me</span>
            </label>

            {portal === 'CUSTOMER' && (
              <button
                type="button"
                onClick={() => setForgotOpen((v) => !v)}
                className="font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Forgot Password?
              </button>
            )}
          </div>

          {error && (
            <div role="alert" className="p-3 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Signing In...' : portal === 'ADMIN' ? 'Sign In to Admin Portal' : 'Sign In'}
          </button>
        </form>

        {forgotOpen && portal === 'CUSTOMER' && (
          <form onSubmit={handleForgot} className="mt-5 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
            <p className="text-xs font-semibold text-slate-900">Reset Customer Password</p>
            <input
              type="email"
              required
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              placeholder="Enter registered email"
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
            />
            <button type="submit" className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer">
              Send Reset Request
            </button>
            {forgotMsg && <p className="text-xs text-slate-700">{forgotMsg}</p>}
          </form>
        )}

        {portal === 'ADMIN' && !hasAdmin && (
          <div className="mt-6 p-4 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-950 space-y-2">
            <div className="flex items-start gap-2 font-semibold">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Initial Administrator Setup Required</span>
            </div>
            <p className="text-amber-900 leading-relaxed">
              No administrator account exists yet. Create the first admin via CLI (<code className="font-mono bg-amber-100 px-1 rounded">npm run create-admin</code>) or use the one-time server bootstrap token logged at startup.
            </p>
            <button
              type="button"
              onClick={() => setBootstrapOpen((o) => !o)}
              className="font-semibold text-blue-800 underline cursor-pointer"
            >
              {bootstrapOpen ? 'Hide Bootstrap Form' : 'Open One-Time Admin Setup'}
            </button>

            {bootstrapOpen && (
              <form onSubmit={handleBootstrapAdmin} className="pt-2 space-y-2.5 border-t border-amber-200">
                <input
                  type="password"
                  required
                  value={bootstrapToken}
                  onChange={(e) => setBootstrapToken(e.target.value)}
                  placeholder="Server ADMIN_BOOTSTRAP_TOKEN"
                  className="w-full h-9 px-2.5 text-xs bg-white border border-amber-300 rounded-lg"
                />
                <input
                  type="text"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  placeholder="Administrator Name"
                  className="w-full h-9 px-2.5 text-xs bg-white border border-amber-300 rounded-lg"
                />
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="Admin Email"
                  className="w-full h-9 px-2.5 text-xs bg-white border border-amber-300 rounded-lg"
                />
                <input
                  type="tel"
                  required
                  value={adminPhone}
                  onChange={(e) => setAdminPhone(e.target.value)}
                  placeholder="Indian Mobile (+91...)"
                  className="w-full h-9 px-2.5 text-xs bg-white border border-amber-300 rounded-lg"
                />
                <input
                  type="password"
                  required
                  value={adminPass}
                  onChange={(e) => setAdminPass(e.target.value)}
                  placeholder="Strong Admin Password"
                  className="w-full h-9 px-2.5 text-xs bg-white border border-amber-300 rounded-lg"
                />
                {bootstrapErr && <p className="text-red-700 font-medium">{bootstrapErr}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
                >
                  Create First Administrator
                </button>
              </form>
            )}
          </div>
        )}

        {portal === 'CUSTOMER' && (
          <p className="mt-6 text-center text-xs text-slate-600">
            New to PRUVO?{' '}
            <Link to="/register" className="font-semibold text-blue-700 hover:underline">
              Create Account
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
