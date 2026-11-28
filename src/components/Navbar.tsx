import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCompare } from '../context/CompareContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { PruvoLogo } from './PruvoLogo.tsx';

export function Navbar() {
  const { user, logout } = useAuth();
  const { compareIds } = useCompare();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSignOut = async () => {
    setMobileOpen(false);
    navigate('/login', { replace: true });
    await logout();
    showToast('Signed out successfully.', 'info');
  };

  const linkClass = (path: string, aliasPath?: string) => {
    const active = location.pathname === path || (aliasPath ? location.pathname === aliasPath : false);
    return `text-sm font-medium transition-colors whitespace-nowrap shrink-0 hover:text-blue-700 ${
      active ? 'text-blue-700 underline underline-offset-8 decoration-2' : 'text-slate-700'
    }`;
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200 print:hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
        {/* Zone 1: PRUVO wordmark logo */}
        <Link
          to="/"
          aria-label="PRUVO Home"
          className="whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700 rounded"
        >
          <PruvoLogo variant="dark" size="md" />
        </Link>

        {/* Zone 2: Single-line navigation links */}
        <nav className="hidden md:flex items-center gap-4 lg:gap-6" aria-label="Main navigation">
          <Link to="/" className={linkClass('/')}>
            Home
          </Link>
          <Link to="/vehicles" className={linkClass('/vehicles')}>
            Vehicles
          </Link>
          <Link to="/find-my-ride" className={linkClass('/find-my-ride', '/ai-recommend')}>
            SmartFit AI
          </Link>
          <Link to="/compare" className={linkClass('/compare')}>
            Compare{compareIds.length > 0 ? ` (${compareIds.length})` : ''}
          </Link>
          {user?.role === 'CUSTOMER' ? (
            <>
              <Link to="/dashboard" className={linkClass('/dashboard')}>
                Dashboard
              </Link>
              <Link to="/profile" className={linkClass('/profile')}>
                Profile
              </Link>
            </>
          ) : user?.role === 'ADMIN' ? (
            <Link to="/admin" className={linkClass('/admin')}>
              Admin Portal
            </Link>
          ) : (
            <a
              href="/#contact"
              className="text-sm font-medium text-slate-700 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              Contact
            </a>
          )}
        </nav>

        {/* Zone 3: Auth Actions */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign Out
            </button>
          ) : (
            <>
              <Link
                to="/register"
                className={`px-3 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  location.pathname === '/register'
                    ? 'text-blue-700 bg-blue-50'
                    : 'text-slate-700 hover:text-blue-700'
                }`}
              >
                Register
              </Link>
              <Link
                to="/login"
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Login
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileOpen}
          className="md:hidden p-2.5 text-slate-700 hover:text-slate-900 rounded-lg border border-slate-200"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3">
          <nav className="flex flex-col gap-2" aria-label="Mobile navigation">
            <Link to="/" onClick={() => setMobileOpen(false)} className="px-3 py-2.5 text-sm font-medium text-slate-800 rounded-lg hover:bg-slate-50">
              Home
            </Link>
            <Link to="/vehicles" onClick={() => setMobileOpen(false)} className="px-3 py-2.5 text-sm font-medium text-slate-800 rounded-lg hover:bg-slate-50">
              Vehicles
            </Link>
            <Link to="/find-my-ride" onClick={() => setMobileOpen(false)} className="px-3 py-2.5 text-sm font-medium text-slate-800 rounded-lg hover:bg-slate-50">
              SmartFit AI (Find My Ride)
            </Link>
            <Link to="/compare" onClick={() => setMobileOpen(false)} className="px-3 py-2.5 text-sm font-medium text-slate-800 rounded-lg hover:bg-slate-50">
              Compare Vehicles{compareIds.length > 0 ? ` (${compareIds.length})` : ''}
            </Link>
            {user?.role === 'CUSTOMER' && (
              <>
                <Link to="/dashboard" onClick={() => setMobileOpen(false)} className="px-3 py-2.5 text-sm font-medium text-slate-800 rounded-lg hover:bg-slate-50">
                  Dashboard
                </Link>
                <Link to="/profile" onClick={() => setMobileOpen(false)} className="px-3 py-2.5 text-sm font-medium text-slate-800 rounded-lg hover:bg-slate-50">
                  Profile &amp; Licence
                </Link>
              </>
            )}
            {user?.role === 'ADMIN' && (
              <Link to="/admin" onClick={() => setMobileOpen(false)} className="px-3 py-2.5 text-sm font-medium text-slate-800 rounded-lg hover:bg-slate-50">
                Admin Portal
              </Link>
            )}
            <a href="/#contact" onClick={() => setMobileOpen(false)} className="px-3 py-2.5 text-sm font-medium text-slate-800 rounded-lg hover:bg-slate-50">
              Contact Support
            </a>
          </nav>
          <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
              >
                Sign Out ({user.fullName})
              </button>
            ) : (
              <>
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="w-full text-center px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg"
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="w-full text-center px-4 py-2.5 text-sm font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg"
                >
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
