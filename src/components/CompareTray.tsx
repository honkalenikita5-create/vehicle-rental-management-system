import { Link, useLocation } from 'react-router-dom';
import { Scale, X } from 'lucide-react';
import { useCompare } from '../context/CompareContext.tsx';

export function CompareTray() {
  const { compareIds, notice, clearNotice, clearCompare } = useCompare();
  const location = useLocation();

  if (compareIds.length === 0 && !notice) return null;
  if (location.pathname === '/compare' && !notice) return null;

  return (
    <div className="fixed bottom-4 inset-x-0 z-40 px-4 pointer-events-none">
      <div className="max-w-3xl mx-auto pointer-events-auto space-y-2">
        {notice && (
          <div className="bg-slate-900 text-white text-xs px-4 py-2.5 rounded-lg shadow-lg flex items-center justify-between gap-3">
            <span>{notice}</span>
            <button
              type="button"
              onClick={clearNotice}
              aria-label="Dismiss notice"
              className="text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {compareIds.length > 0 && location.pathname !== '/compare' && (
          <div className="bg-slate-900 text-white border border-slate-700 rounded-xl px-4 py-2.5 shadow-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm min-w-0">
              <Scale className="w-4 h-4 text-blue-400 shrink-0" aria-hidden="true" />
              <span className="font-semibold truncate tabular-nums">
                Compare <span className="hidden sm:inline">Vehicles </span>({compareIds.length}/3<span className="hidden sm:inline"> selected</span>)
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={clearCompare}
                className="px-2.5 py-1.5 text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                Clear
              </button>
              <Link
                to="/compare"
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-600 rounded-lg whitespace-nowrap"
              >
                Compare Now
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
