import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, Gift } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { normalizeReferralCode } from '../shared/referrals.ts';
import {
  validateEmail,
  validateIndianPhone,
  validatePasswordStrength,
} from '../shared/validation.ts';
import type { UserPublic } from '../shared/types.ts';
import { PruvoLogo } from '../components/PruvoLogo.tsx';

export function RegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { setSession } = useAuth();
  const { showToast } = useToast();

  const initialRef = normalizeReferralCode(searchParams.get('ref') ?? '');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [referralCode, setReferralCode] = useState(initialRef);
  const [referralStatus, setReferralStatus] = useState<{
    checkedCode: string;
    valid: boolean;
    referrerFirstName?: string;
  } | null>(null);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [showPass, setShowPass] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const validateReferralInput = async (rawCode: string) => {
    const cleaned = normalizeReferralCode(rawCode);
    if (!cleaned) {
      setReferralStatus(null);
      return;
    }
    try {
      const res = await apiFetch<{ valid: boolean; code?: string; referrerFirstName?: string }>(
        `/api/referrals/validate?code=${encodeURIComponent(cleaned)}`,
      );
      setReferralStatus({
        checkedCode: cleaned,
        valid: res.valid,
        referrerFirstName: res.referrerFirstName,
      });
    } catch {
      setReferralStatus(null);
    }
  };

  useEffect(() => {
    if (initialRef) {
      void validateReferralInput(initialRef);
    }
  }, [initialRef]);

  const passwordRules = [
    { label: 'At least 8 characters', ok: password.length >= 8 },
    { label: 'One uppercase letter', ok: /[A-Z]/.test(password) },
    { label: 'One lowercase letter', ok: /[a-z]/.test(password) },
    { label: 'One number', ok: /[0-9]/.test(password) },
    { label: 'One special character', ok: /[^A-Za-z0-9]/.test(password) },
  ];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    const emailCheck = validateEmail(email);
    if (!emailCheck.valid) {
      setError(emailCheck.error ?? 'Invalid email.');
      return;
    }
    const phoneCheck = validateIndianPhone(phone);
    if (!phoneCheck.valid) {
      setError(phoneCheck.error ?? 'Invalid Indian phone number.');
      return;
    }
    const passCheck = validatePasswordStrength(password);
    if (!passCheck.valid) {
      setError(passCheck.error ?? 'Password is too weak.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and Confirm Password must match.');
      return;
    }
    if (!acceptTerms) {
      setError('Please accept the Terms and Conditions to continue.');
      return;
    }

    setBusy(true);
    try {
      const cleanedRef = normalizeReferralCode(referralCode);
      const res = await apiFetch<{ user: UserPublic; token?: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email,
          phone,
          password,
          confirmPassword,
          acceptTerms,
          referralCode: cleanedRef || undefined,
        }),
      });
      setSession(res.user, res.token);
      showToast(`Account created! Welcome to PRUVO, ${res.user.fullName}.`, 'success');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-10rem)] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm">
        <div>
          <PruvoLogo variant="dark" size="sm" />
          <h1 className="mt-3 text-2xl font-bold text-slate-900">Join PRUVO</h1>
          <p className="mt-1 text-sm text-slate-600">
            Your Journey. Your Choice. Your PRUVO. Create an account to reserve vehicles, upload your driving licence, and manage your rentals.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="reg-name" className="block text-xs font-semibold text-slate-700 mb-1">
              Full Name
            </label>
            <input
              id="reg-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Aarav Sharma"
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-2 focus:outline-blue-700"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="reg-email" className="block text-xs font-semibold text-slate-700 mb-1">
                Email Address
              </label>
              <input
                id="reg-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="aarav@example.in"
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-2 focus:outline-blue-700"
              />
            </div>

            <div>
              <label htmlFor="reg-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                Indian Mobile Number
              </label>
              <input
                id="reg-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-2 focus:outline-blue-700"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-xs font-semibold text-slate-700 mb-1">
              Password
            </label>
            <div className="relative">
              <input
                id="reg-password"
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
            <ul className="mt-2 grid grid-cols-2 gap-1 text-[11px] text-slate-500">
              {passwordRules.map((rule) => (
                <li key={rule.label} className={`flex items-center gap-1.5 ${rule.ok ? 'text-emerald-700 font-medium' : ''}`}>
                  <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${rule.ok ? 'text-emerald-700' : 'text-slate-300'}`} aria-hidden="true" />
                  <span>{rule.label}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <label htmlFor="reg-confirm" className="block text-xs font-semibold text-slate-700 mb-1">
              Confirm Password
            </label>
            <input
              id="reg-confirm"
              type={showPass ? 'text' : 'password'}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-2 focus:outline-blue-700"
            />
          </div>

          <div>
            <label htmlFor="reg-referral" className="block text-xs font-semibold text-slate-700 mb-1">
              Referral Code <span className="font-normal text-slate-500">(Optional)</span>
            </label>
            <div className="relative">
              <Gift className="w-4 h-4 text-slate-400 absolute left-3 top-3" aria-hidden="true" />
              <input
                id="reg-referral"
                type="text"
                value={referralCode}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  setReferralCode(val);
                  if (!val.trim()) setReferralStatus(null);
                }}
                onBlur={() => {
                  void validateReferralInput(referralCode);
                }}
                placeholder="PRUVO-NAME-1A2B"
                className="w-full h-10 pl-9 pr-3 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-2 focus:outline-blue-700"
              />
            </div>
            {referralStatus && referralStatus.checkedCode === normalizeReferralCode(referralCode) && (
              <p
                className={`mt-1 text-xs ${
                  referralStatus.valid ? 'text-emerald-700 font-medium' : 'text-amber-700'
                }`}
              >
                {referralStatus.valid
                  ? `Valid referral code from ${referralStatus.referrerFirstName}. Complete your first rental to unlock their ₹500 reward.`
                  : 'Referral code not found. Double-check the code or leave blank.'}
              </p>
            )}
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 accent-blue-700"
            />
            <span>
              I accept the PRUVO Self-Drive Rental Terms &amp; Conditions, pickup-only hub policy, and driving licence verification rules.
            </span>
          </label>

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
            {busy ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-600">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-blue-700 hover:underline">
            Sign in here
          </Link>
        </p>
      </div>
    </div>
  );
}

