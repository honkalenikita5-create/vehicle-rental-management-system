import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  EyeOff,
  Plus,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import {
  computeFleetMaintenanceOverview,
  filterVehicleMaintenanceOverviews,
  getComplianceDateStatus,
  type ComplianceDateStatus,
} from '../../shared/maintenance.ts';
import { formatINR } from '../../shared/validation.ts';
import type { MaintenanceRecord, Vehicle } from '../../shared/types.ts';
import { StatusBadge } from '../../components/StatusBadge.tsx';

interface MaintenanceTrackerProps {
  vehicles: Vehicle[];
  maintenance: MaintenanceRecord[];
  onRefresh: () => Promise<void>;
}

function ComplianceCell({ status }: { status: ComplianceDateStatus }) {
  const toneClass =
    status.tone === 'expired'
      ? 'text-red-700 bg-red-50 border-red-200'
      : status.tone === 'soon'
        ? 'text-amber-800 bg-amber-50 border-amber-200'
        : status.tone === 'missing'
          ? 'text-slate-600 bg-slate-100 border-slate-200'
          : 'text-emerald-800 bg-emerald-50 border-emerald-200';

  return (
    <div className="space-y-1">
      <p className="font-mono text-slate-800 tabular-nums">{status.formattedDate}</p>
      <span
        className={`inline-block px-1.5 py-0.5 text-[10px] font-semibold border rounded ${toneClass}`}
      >
        {status.hint}
      </span>
    </div>
  );
}

export function MaintenanceTracker({
  vehicles,
  maintenance,
  onRefresh,
}: MaintenanceTrackerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [healthFilter, setHealthFilter] = useState('All');
  const [logStatusFilter, setLogStatusFilter] = useState('All');

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Log maintenance expense modal state
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [maintVehId, setMaintVehId] = useState('');
  const [maintTitle, setMaintTitle] = useState('');
  const [maintDesc, setMaintDesc] = useState('');
  const [maintCost, setMaintCost] = useState(1500);
  const [maintDate, setMaintDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [maintNextServiceDue, setMaintNextServiceDue] = useState('');
  const [maintDowntimeHours, setMaintDowntimeHours] = useState(4);
  const [markUnavail, setMarkUnavail] = useState(true);

  // Edit compliance / service dates modal state
  const [datesTarget, setDatesTarget] = useState<Vehicle | null>(null);
  const [editNextService, setEditNextService] = useState('');
  const [editInsuranceExpiry, setEditInsuranceExpiry] = useState('');
  const [editPucExpiry, setEditPucExpiry] = useState('');
  const [editRegExpiry, setEditRegExpiry] = useState('');

  const { summary, vehicleOverviews } = useMemo(
    () => computeFleetMaintenanceOverview(vehicles, maintenance),
    [vehicles, maintenance],
  );

  const filteredVehicles = useMemo(
    () =>
      filterVehicleMaintenanceOverviews(vehicleOverviews, {
        query: searchQuery,
        statusFilter,
        healthFilter,
      }),
    [vehicleOverviews, searchQuery, statusFilter, healthFilter],
  );

  const filteredRecords = useMemo(
    () =>
      maintenance.filter(
        (m) => logStatusFilter === 'All' || m.status === logStatusFilter,
      ),
    [maintenance, logStatusFilter],
  );

  const activeVehiclesForSelect = useMemo(
    () => vehicles.filter((v) => v.status !== 'Inactive'),
    [vehicles],
  );

  const openLogModal = (preferredVehicleId?: string) => {
    setErr(null);
    setMaintVehId(preferredVehicleId ?? activeVehiclesForSelect[0]?.id ?? '');
    setMaintTitle('');
    setMaintDesc('');
    setMaintCost(1500);
    setMaintDate(new Date().toISOString().slice(0, 10));
    setMaintNextServiceDue('');
    setMaintDowntimeHours(4);
    setMarkUnavail(true);
    setLogModalOpen(true);
  };

  const openDatesModal = (vehicle: Vehicle) => {
    setErr(null);
    setDatesTarget(vehicle);
    setEditNextService(vehicle.nextServiceDue?.slice(0, 10) ?? '');
    setEditInsuranceExpiry(vehicle.insuranceExpiry?.slice(0, 10) ?? '');
    setEditPucExpiry(vehicle.pollutionCertExpiry?.slice(0, 10) ?? '');
    setEditRegExpiry(vehicle.registrationExpiry?.slice(0, 10) ?? '');
  };

  const handleToggleVehicleMaintenance = async (vehicle: Vehicle) => {
    if (vehicle.status === 'Rented') {
      setErr(`${vehicle.name} is currently Rented. Complete the active trip return before placing it under maintenance.`);
      return;
    }
    const targetStatus = vehicle.status === 'Maintenance' ? 'Available' : 'Maintenance';
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await apiFetch(`/api/admin/vehicles/${vehicle.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: targetStatus }),
      });
      setMsg(
        targetStatus === 'Maintenance'
          ? `${vehicle.name} marked Under Maintenance and removed from the customer booking catalog.`
          : `${vehicle.name} restored to Available and published back to the booking catalog.`,
      );
      await onRefresh();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Unable to update vehicle maintenance status.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveComplianceDates = async (e: FormEvent) => {
    e.preventDefault();
    if (!datesTarget) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await apiFetch(`/api/admin/vehicles/${datesTarget.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          nextServiceDue: editNextService || null,
          insuranceExpiry: editInsuranceExpiry || null,
          pollutionCertExpiry: editPucExpiry || null,
          registrationExpiry: editRegExpiry || null,
        }),
      });
      setMsg(`Service & compliance dates updated for ${datesTarget.name}.`);
      setDatesTarget(null);
      await onRefresh();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to update service and compliance dates.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMaintenance = async (e: FormEvent) => {
    e.preventDefault();
    const chosenId = maintVehId || activeVehiclesForSelect[0]?.id;
    if (!chosenId) {
      setErr('Select a fleet vehicle first.');
      return;
    }
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await apiFetch('/api/admin/maintenance', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: chosenId,
          title: maintTitle,
          description: maintDesc,
          cost: maintCost,
          scheduledDate: maintDate,
          nextServiceDue: maintNextServiceDue || null,
          downtimeHours: maintDowntimeHours,
          markVehicleUnavailable: markUnavail,
        }),
      });
      setLogModalOpen(false);
      setMsg(
        markUnavail
          ? 'Maintenance expense logged and vehicle placed Under Maintenance (hidden from booking).'
          : 'Scheduled maintenance expense logged.',
      );
      await onRefresh();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to log maintenance expense.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateMaint = async (id: string, status: 'In Progress' | 'Completed') => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await apiFetch(`/api/admin/maintenance/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, restoreVehicleAvailability: true }),
      });
      setMsg(
        status === 'In Progress'
          ? 'Maintenance work started — vehicle marked Under Maintenance and removed from booking.'
          : 'Maintenance completed — vehicle availability restored and next service due synced.',
      );
      await onRefresh();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Unable to update maintenance job.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="text-xl font-bold text-slate-900">
            Maintenance &amp; Compliance Tracker
          </h2>
          <p className="text-xs text-slate-500">
            Monitor service due dates, insurance and pollution (PUC) expiries, log maintenance expenses, and automatically withhold maintenance vehicles from the booking engine.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openLogModal()}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Log Maintenance Expense
        </button>
      </div>

      {msg && (
        <div
          role="status"
          className="p-3 text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{msg}</span>
        </div>
      )}
      {err && (
        <div
          role="alert"
          className="p-3 text-xs bg-red-50 border border-red-200 text-red-900 rounded-xl flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" aria-hidden="true" />
          <span>{err}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Active Fleet Tracked</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {summary.totalFleetCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {summary.totalFleetCount - summary.underMaintenanceCount} active in catalog
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Under Maintenance</p>
          <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
            {summary.underMaintenanceCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 inline-flex items-center gap-1">
            <EyeOff className="w-3 h-3 text-amber-700" aria-hidden="true" />
            Hidden from customer booking
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Service / Compliance Due</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {summary.attentionDueCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {summary.overdueCount} overdue · due within 30 days
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total Maintenance Spend</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatINR(summary.totalMaintenanceSpend)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {summary.activeServiceJobsCount} open job(s) · {summary.totalDowntimeHours}h downtime
          </p>
        </div>
      </div>

      {/* Fleet Service & Compliance Status Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-blue-700" aria-hidden="true" />
              Vehicle Service &amp; Statutory Compliance Status
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Vehicles set to Under Maintenance are automatically filtered out of customer search, recommendations, comparison, and booking.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <label htmlFor="mnt-vehicle-search" className="sr-only">
                Search fleet vehicles
              </label>
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" aria-hidden="true" />
              <input
                id="mnt-vehicle-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search vehicle or reg no..."
                className="h-9 pl-8 pr-3 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <select
              aria-label="Filter by vehicle status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="All">All Statuses</option>
              <option value="Available">Available</option>
              <option value="Maintenance">Under Maintenance</option>
              <option value="Rented">Rented</option>
            </select>

            <select
              aria-label="Filter by service health"
              value={healthFilter}
              onChange={(e) => setHealthFilter(e.target.value)}
              className="h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="All">All Compliance Health</option>
              <option value="Attention">Due Soon / Overdue</option>
              <option value="Under Maintenance">Under Maintenance</option>
              <option value="Healthy">Healthy</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Vehicle &amp; Hub</th>
                <th className="py-3 px-4 font-semibold">Booking Status</th>
                <th className="py-3 px-4 font-semibold">Next Service Due</th>
                <th className="py-3 px-4 font-semibold">Insurance Expiry</th>
                <th className="py-3 px-4 font-semibold">Pollution (PUC) Expiry</th>
                <th className="py-3 px-4 font-semibold text-right">Expenses Logged</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredVehicles.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No fleet vehicles match your current maintenance filters.
                  </td>
                </tr>
              ) : (
                filteredVehicles.map((item) => {
                  const { vehicle } = item;
                  const nextSvc = getComplianceDateStatus(vehicle.nextServiceDue);
                  const insurance = getComplianceDateStatus(vehicle.insuranceExpiry);
                  const puc = getComplianceDateStatus(vehicle.pollutionCertExpiry);
                  const isMaint = vehicle.status === 'Maintenance';
                  const isRented = vehicle.status === 'Rented';

                  return (
                    <tr
                      key={vehicle.id}
                      className={isMaint ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-slate-50'}
                    >
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{vehicle.name}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {vehicle.registrationNumber} · {vehicle.locationCity ?? 'Hub'}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <div className="space-y-1">
                          <StatusBadge status={vehicle.status} />
                          {isMaint && (
                            <p className="text-[10px] font-medium text-amber-800">
                              Hidden from booking engine
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <ComplianceCell status={nextSvc} />
                      </td>
                      <td className="py-3 px-4">
                        <ComplianceCell status={insurance} />
                      </td>
                      <td className="py-3 px-4">
                        <ComplianceCell status={puc} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <p className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatINR(item.totalExpense)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {item.serviceCount} job{item.serviceCount === 1 ? '' : 's'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openLogModal(vehicle.id)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer disabled:opacity-50"
                          >
                            Log Expense
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openDatesModal(vehicle)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer disabled:opacity-50"
                          >
                            Edit Dates
                          </button>
                          <button
                            type="button"
                            disabled={busy || isRented}
                            title={
                              isRented
                                ? 'Cannot mark Rented vehicle under maintenance until returned'
                                : undefined
                            }
                            onClick={() => {
                              void handleToggleVehicleMaintenance(vehicle);
                            }}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                              isMaint
                                ? 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                                : 'text-amber-800 bg-amber-50 hover:bg-amber-100 border-amber-200'
                            }`}
                          >
                            {isMaint ? 'Restore Available' : 'Mark Maintenance'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Maintenance Expense Log */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Wrench className="w-4 h-4 text-blue-700" aria-hidden="true" />
              Maintenance Expense &amp; Work Order Log
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Track logged repairs, service expenses, workshop downtime, and release vehicles after service completion.
            </p>
          </div>
          <select
            aria-label="Filter maintenance work orders by status"
            value={logStatusFilter}
            onChange={(e) => setLogStatusFilter(e.target.value)}
            className="h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="All">All Work Orders</option>
            <option value="Scheduled">Scheduled</option>
            <option value="In Progress">In Progress</option>
            <option value="Completed">Completed</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Vehicle</th>
                <th className="py-3 px-4 font-semibold">Service / Expense Details</th>
                <th className="py-3 px-4 font-semibold">Scheduled &amp; Next Due</th>
                <th className="py-3 px-4 font-semibold text-right">Downtime</th>
                <th className="py-3 px-4 font-semibold text-right">Expense</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No maintenance expense records logged yet.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{m.vehicleName}</p>
                      <p className="font-mono text-slate-500">{m.registrationNumber}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{m.title}</p>
                      <p className="text-slate-500">{m.description}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">
                      <p>{m.scheduledDate}</p>
                      {m.nextServiceDue && (
                        <p className="text-[11px] text-slate-400">Next: {m.nextServiceDue}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {m.downtimeHours ?? 0} hrs
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {formatINR(m.cost)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={m.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      {m.status === 'Scheduled' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            void handleUpdateMaint(m.id, 'In Progress');
                          }}
                          className="text-blue-700 font-semibold hover:underline cursor-pointer disabled:opacity-50"
                        >
                          Start Work
                        </button>
                      )}
                      {m.status !== 'Completed' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            void handleUpdateMaint(m.id, 'Completed');
                          }}
                          className="text-emerald-700 font-semibold hover:underline cursor-pointer disabled:opacity-50"
                        >
                          Complete &amp; Restore
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Log Maintenance Expense Modal */}
      {logModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="log-maint-heading"
        >
          <form
            onSubmit={handleAddMaintenance}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 id="log-maint-heading" className="text-base font-bold text-slate-900">
                Log Maintenance Expense
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setLogModalOpen(false)}
                className="text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label htmlFor="mnt-veh-select" className="block text-xs font-semibold text-slate-700 mb-1">
                Vehicle
              </label>
              <select
                id="mnt-veh-select"
                value={maintVehId}
                onChange={(e) => setMaintVehId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {activeVehiclesForSelect.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.registrationNumber}) — {v.status}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="mnt-title" className="block text-xs font-semibold text-slate-700 mb-1">
                Service / Expense Title
              </label>
              <input
                id="mnt-title"
                type="text"
                required
                value={maintTitle}
                onChange={(e) => setMaintTitle(e.target.value)}
                placeholder="e.g. 20,000 km periodic service & brake pads"
                className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="mnt-desc" className="block text-xs font-semibold text-slate-700 mb-1">
                Workshop Notes / Parts Replaced
              </label>
              <textarea
                id="mnt-desc"
                rows={2}
                value={maintDesc}
                onChange={(e) => setMaintDesc(e.target.value)}
                placeholder="Engine oil, oil filter, brake pad inspection..."
                className="w-full p-2.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="mnt-cost" className="block text-xs font-semibold text-slate-700 mb-1">
                  Expense Cost (INR)
                </label>
                <input
                  id="mnt-cost"
                  type="number"
                  min={0}
                  required
                  value={maintCost}
                  onChange={(e) => setMaintCost(Number(e.target.value))}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="mnt-date" className="block text-xs font-semibold text-slate-700 mb-1">
                  Service Date
                </label>
                <input
                  id="mnt-date"
                  type="date"
                  required
                  value={maintDate}
                  onChange={(e) => setMaintDate(e.target.value)}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="mnt-downtime" className="block text-xs font-semibold text-slate-700 mb-1">
                  Downtime (Hours)
                </label>
                <input
                  id="mnt-downtime"
                  type="number"
                  min={0}
                  step="0.5"
                  value={maintDowntimeHours}
                  onChange={(e) => setMaintDowntimeHours(Number(e.target.value))}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="mnt-next-due" className="block text-xs font-semibold text-slate-700 mb-1">
                  Next Service Due
                </label>
                <input
                  id="mnt-next-due"
                  type="date"
                  value={maintNextServiceDue}
                  onChange={(e) => setMaintNextServiceDue(e.target.value)}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={markUnavail}
                onChange={(e) => setMarkUnavail(e.target.checked)}
                className="accent-blue-700"
              />
              Mark vehicle Under Maintenance immediately (excluded from booking)
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLogModalOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Save Maintenance Expense'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Update Service & Statutory Compliance Dates Modal */}
      {datesTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-dates-heading"
        >
          <form
            onSubmit={handleSaveComplianceDates}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 id="edit-dates-heading" className="text-base font-bold text-slate-900">
                  Update Service &amp; Compliance Dates
                </h3>
                <p className="text-xs text-slate-500">
                  {datesTarget.name} · {datesTarget.registrationNumber}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setDatesTarget(null)}
                className="text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-next-service" className="block text-xs font-semibold text-slate-700 mb-1">
                  Next Service Due
                </label>
                <input
                  id="edit-next-service"
                  type="date"
                  value={editNextService}
                  onChange={(e) => setEditNextService(e.target.value)}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="edit-insurance-exp" className="block text-xs font-semibold text-slate-700 mb-1">
                  Insurance Expiry
                </label>
                <input
                  id="edit-insurance-exp"
                  type="date"
                  value={editInsuranceExpiry}
                  onChange={(e) => setEditInsuranceExpiry(e.target.value)}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="edit-puc-exp" className="block text-xs font-semibold text-slate-700 mb-1">
                  Pollution (PUC) Expiry
                </label>
                <input
                  id="edit-puc-exp"
                  type="date"
                  value={editPucExpiry}
                  onChange={(e) => setEditPucExpiry(e.target.value)}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="edit-reg-exp" className="block text-xs font-semibold text-slate-700 mb-1">
                  Registration (RC) Expiry
                </label>
                <input
                  id="edit-reg-exp"
                  type="date"
                  value={editRegExpiry}
                  onChange={(e) => setEditRegExpiry(e.target.value)}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDatesTarget(null)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Save Dates'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
