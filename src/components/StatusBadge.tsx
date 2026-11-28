import { AlertCircle, CheckCircle2, Clock, KeyRound, PackageCheck, Wrench, XCircle } from 'lucide-react';

interface StatusBadgeProps {
  status: string;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const normalized = status.trim();

  if (['Available', 'Approved', 'Completed', 'Verified', 'Processed', 'Resolved', 'Settled'].includes(normalized)) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
        {normalized}
      </span>
    );
  }

  if (normalized === 'Pickup Confirmed') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-md whitespace-nowrap">
        <KeyRound className="w-3.5 h-3.5 text-indigo-700 shrink-0" aria-hidden="true" />
        {normalized}
      </span>
    );
  }

  if (normalized === 'Returned') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md whitespace-nowrap">
        <PackageCheck className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
        {normalized}
      </span>
    );
  }

  if (['Active', 'Rented', 'In Progress', 'Submitted'].includes(normalized)) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-md whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
        {normalized}
      </span>
    );
  }

  if (['Pending', 'Pending Verification', 'Pending Review', 'Open', 'Scheduled', 'Under Review', 'Minor Wear', 'Scratched', 'Stained'].includes(normalized)) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
        {normalized}
      </span>
    );
  }

  if (normalized === 'Not Uploaded' || normalized === 'None') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-300 rounded-md whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
        {normalized}
      </span>
    );
  }

  if (normalized === 'Maintenance') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded-md whitespace-nowrap">
        <Wrench className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
        {normalized}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-md whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5 text-red-700 shrink-0" aria-hidden="true" />
      {normalized}
    </span>
  );
}
