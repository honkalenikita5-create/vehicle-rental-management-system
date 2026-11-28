import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api.ts';
import type { RentalLocation } from '../shared/types.ts';
import { PruvoLogo } from './PruvoLogo.tsx';

export function Footer() {
  const [hubs, setHubs] = useState<Array<{ id: string; label: string }>>([]);
  const [loadingHubs, setLoadingHubs] = useState(true);

  useEffect(() => {
    let active = true;
    apiFetch<{ locations: RentalLocation[] }>('/api/locations')
      .then((res) => {
        if (!active) return;
        setHubs(
          res.locations.map((loc) => ({
            id: loc.id,
            label: loc.name.includes('—') ? loc.name.replace('—', '·') : `${loc.city} · ${loc.name}`,
          })),
        );
      })
      .catch(() => {
        if (active) setHubs([]);
      })
      .finally(() => {
        if (active) setLoadingHubs(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <footer className="bg-slate-950 text-slate-300 border-t border-slate-800 print:hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
        <div>
          <Link to="/" className="inline-flex">
            <PruvoLogo variant="light" size="md" showTagline />
          </Link>
          <p className="mt-4 text-sm text-slate-400 leading-relaxed">
            Multi-vehicle self-drive rental platform connecting drivers with active pickup hubs across India.
          </p>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-white">Explore</h4>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link to="/vehicles" className="hover:text-white transition-colors">All Vehicles</Link></li>
            <li><Link to="/vehicles?category=suvs" className="hover:text-white transition-colors">SUVs</Link></li>
            <li><Link to="/vehicles?category=electric" className="hover:text-white transition-colors">Electric Vehicles</Link></li>
            <li><Link to="/compare" className="hover:text-white transition-colors">Compare Vehicles</Link></li>
            <li><Link to="/find-my-ride" className="hover:text-white transition-colors">PRUVO SmartFit AI</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-white">Portals &amp; Support</h4>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link to="/register" className="hover:text-white transition-colors">Customer Registration</Link></li>
            <li><Link to="/login" className="hover:text-white transition-colors">Customer &amp; Admin Login</Link></li>
            <li><Link to="/dashboard" className="hover:text-white transition-colors">Customer Dashboard</Link></li>
            <li><Link to="/profile#kyc" className="hover:text-white transition-colors">Licence &amp; KYC Verification</Link></li>
            <li><a href="/#contact" className="hover:text-white transition-colors">Contact Support</a></li>
          </ul>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-white">Pickup Hubs</h4>
          <ul className="mt-3 space-y-2 text-sm text-slate-400">
            {loadingHubs ? (
              <li className="text-slate-500">Loading active hubs...</li>
            ) : hubs.length === 0 ? (
              <li className="text-slate-500">No active pickup hubs listed</li>
            ) : (
              hubs.map((hub) => (
                <li key={hub.id}>
                  <Link
                    to={`/vehicles?locationId=${encodeURIComponent(hub.id)}`}
                    className="hover:text-white transition-colors"
                  >
                    {hub.label}
                  </Link>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>

      <div className="border-t border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <p>&copy; {new Date().getFullYear()} PRUVO Self-Drive Mobility. Your Journey. Your Choice. Your PRUVO.</p>
          <p>Pickup-only stations · Payments &amp; licence verification run in Demo Prototype mode</p>
        </div>
      </div>
    </footer>
  );
}

