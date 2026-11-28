import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRightLeft,
  CalendarCheck,
  Car,
  History,
  MapPin,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import {
  HUB_CATEGORY_OPTIONS,
  filterHubsByCriteria,
  hasValidCoordinates,
} from '../../shared/hubMap.ts';
import {
  DEFAULT_OPERATING_DAYS,
  computeHubOperationalStatus,
  formatBusinessHours,
} from '../../shared/hubHours.ts';
import { formatINR } from '../../shared/validation.ts';
import type {
  HubBookingSummary,
  IndianStateSummary,
  RentalLocation,
  Vehicle,
  VehicleTransferLog,
} from '../../shared/types.ts';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';

interface AdminLocationsTabProps {
  locations: RentalLocation[];
  vehicles?: Vehicle[];
  onRefresh: () => Promise<void>;
}

export function AdminLocationsTab({
  locations,
  vehicles = [],
  onRefresh,
}: AdminLocationsTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RentalLocation | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RentalLocation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Filters
  const [filterKeyword, setFilterKeyword] = useState('');
  const [filterState, setFilterState] = useState('all');
  const [filterCity, setFilterCity] = useState('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'inactive'>('all');

  // Form states for Create / Edit Hub
  const [states, setStates] = useState<IndianStateSummary[]>([]);
  const [name, setName] = useState('');
  const [hubCode, setHubCode] = useState('');
  const [stateName, setStateName] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [address, setAddress] = useState('');
  const [openingTime, setOpeningTime] = useState('06:00');
  const [closingTime, setClosingTime] = useState('23:00');
  const [operatingDays, setOperatingDays] = useState(DEFAULT_OPERATING_DAYS);
  const [hours, setHours] = useState('06:00 AM – 11:00 PM Daily (Mon – Sun)');
  const [phone, setPhone] = useState('');
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([
    'cars',
    'suvs',
    'electric',
  ]);
  const [isDemo, setIsDemo] = useState(false);
  const [isActive, setIsActive] = useState(true);

  // Assign Fleet Modal
  const [assignTarget, setAssignTarget] = useState<RentalLocation | null>(null);
  const [assignVehicleIds, setAssignVehicleIds] = useState<string[]>([]);
  const [replaceExistingAssign, setReplaceExistingAssign] = useState(false);

  // Transfer Vehicle Modal
  const [transferSourceHub, setTransferSourceHub] = useState<RentalLocation | null>(null);
  const [transferVehicleId, setTransferVehicleId] = useState('');
  const [transferToHubId, setTransferToHubId] = useState('');
  const [transferReason, setTransferReason] = useState('');

  // Movement History Modal
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [transfers, setTransfers] = useState<VehicleTransferLog[]>([]);

  // Hub Bookings Modal
  const [bookingsTarget, setBookingsTarget] = useState<RentalLocation | null>(null);
  const [hubBookingsLoading, setHubBookingsLoading] = useState(false);
  const [hubBookings, setHubBookings] = useState<HubBookingSummary[]>([]);

  useEffect(() => {
    let active = true;
    apiFetch<{ states: IndianStateSummary[] }>('/api/locations/states')
      .then((res) => {
        if (active && Array.isArray(res.states)) {
          setStates(res.states);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const cityFilterOptions = useMemo(() => {
    const subset =
      filterState === 'all'
        ? locations
        : locations.filter((l) => (l.state ?? '').toLowerCase() === filterState.toLowerCase());
    return Array.from(new Set(subset.map((l) => l.city).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b),
    );
  }, [locations, filterState]);

  const filteredLocations = useMemo(() => {
    const base = filterHubsByCriteria(locations, {
      state: filterState,
      city: filterCity,
      keyword: filterKeyword,
      includeInactive: true,
    });
    if (filterStatus === 'active') {
      return base.filter((l) => l.isActive && !l.isArchived);
    }
    if (filterStatus === 'inactive') {
      return base.filter((l) => !l.isActive || l.isArchived);
    }
    return base;
  }, [locations, filterState, filterCity, filterKeyword, filterStatus]);

  const activeHubsForTransfer = useMemo(
    () => locations.filter((l) => l.isActive && !l.isArchived),
    [locations],
  );

  const openCreate = () => {
    setEditing(null);
    setName('');
    setHubCode('');
    setStateName('');
    setCity('');
    setDistrict('');
    setPinCode('');
    setAddress('');
    setOpeningTime('06:00');
    setClosingTime('23:00');
    setOperatingDays(DEFAULT_OPERATING_DAYS);
    setHours(
      formatBusinessHours({
        openingTime: '06:00',
        closingTime: '23:00',
        operatingDays: DEFAULT_OPERATING_DAYS,
      }),
    );
    setPhone('');
    setLatInput('');
    setLngInput('');
    setSelectedCategories(['cars', 'suvs', 'electric']);
    setIsDemo(false);
    setIsActive(true);
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (loc: RentalLocation) => {
    setEditing(loc);
    setName(loc.name);
    setHubCode(loc.hubCode ?? '');
    setStateName(loc.state ?? '');
    setCity(loc.city);
    setDistrict(loc.district ?? loc.city);
    setPinCode(loc.pinCode ?? '');
    setAddress(loc.address);
    const nextOpen = loc.openingTime ?? '06:00';
    const nextClose = loc.closingTime ?? '23:00';
    const nextDays = loc.operatingDays ?? DEFAULT_OPERATING_DAYS;
    setOpeningTime(nextOpen);
    setClosingTime(nextClose);
    setOperatingDays(nextDays);
    setHours(loc.businessHours ?? loc.hours);
    setPhone(loc.phone);
    setLatInput(typeof loc.lat === 'number' ? String(loc.lat) : '');
    setLngInput(typeof loc.lng === 'number' ? String(loc.lng) : '');
    setSelectedCategories(
      loc.availableVehicleCategories && loc.availableVehicleCategories.length > 0
        ? loc.availableVehicleCategories
        : ['cars', 'suvs'],
    );
    setIsDemo(Boolean(loc.isDemo));
    setIsActive(loc.isActive);
    setError(null);
    setModalOpen(true);
  };

  const toggleCategoryOption = (slug: string) => {
    setSelectedCategories((prev) =>
      prev.includes(slug) ? prev.filter((item) => item !== slug) : [...prev, slug],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    const hasLat = latInput.trim().length > 0;
    const hasLng = lngInput.trim().length > 0;
    if (hasLat !== hasLng) {
      setError('Both latitude and longitude must be provided together, or leave both blank.');
      return;
    }

    const parsedLat = hasLat ? Number(latInput.trim()) : null;
    const parsedLng = hasLng ? Number(lngInput.trim()) : null;
    if (
      (parsedLat !== null && (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90)) ||
      (parsedLng !== null && (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180))
    ) {
      setError('Enter valid latitude (-90..90) and longitude (-180..180) coordinates.');
      return;
    }

    setBusy(true);
    const payload = {
      name: name.trim(),
      hubCode: hubCode.trim() ? hubCode.trim().toUpperCase() : undefined,
      state: stateName.trim() || undefined,
      city: city.trim(),
      district: district.trim() || city.trim(),
      pinCode: pinCode.trim() || undefined,
      address: address.trim(),
      openingTime: openingTime.trim() || '06:00',
      closingTime: closingTime.trim() || '23:00',
      operatingDays: operatingDays.trim() || DEFAULT_OPERATING_DAYS,
      businessHours: formatBusinessHours({
        openingTime: openingTime.trim() || '06:00',
        closingTime: closingTime.trim() || '23:00',
        operatingDays: operatingDays.trim() || DEFAULT_OPERATING_DAYS,
      }),
      hours: hours.trim(),
      phone: phone.trim(),
      lat: parsedLat,
      lng: parsedLng,
      availableVehicleCategories:
        selectedCategories.length > 0 ? selectedCategories : ['cars'],
      isDemo,
      isActive,
    };

    try {
      if (editing) {
        await apiFetch(`/api/admin/locations/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setFeedback(`Updated pickup hub "${payload.name}".`);
      } else {
        await apiFetch('/api/admin/locations', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback(`Added pickup hub "${payload.name}".`);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save pickup location.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (loc: RentalLocation) => {
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      await apiFetch(`/api/admin/locations/${loc.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !loc.isActive }),
      });
      setFeedback(
        `${loc.name} is now ${!loc.isActive ? 'active and selectable by customers' : 'inactive'}.`,
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update location status.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setError(null);
    setFeedback(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/admin/locations/${deleteTarget.id}?archiveOnConflict=1`,
        {
          method: 'DELETE',
        },
      );
      setFeedback(res.message);
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete pickup location.');
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const openAssignModal = (loc: RentalLocation) => {
    const currentlyAssigned = vehicles
      .filter(
        (v) =>
          v.locationId === loc.id ||
          (v.supportedLocationIds ?? []).includes(loc.id) ||
          (v.supportedLocations ?? []).some((sl) => sl.id === loc.id),
      )
      .map((v) => v.id);
    setAssignTarget(loc);
    setAssignVehicleIds(currentlyAssigned);
    setReplaceExistingAssign(false);
    setError(null);
  };

  const handleAssignSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!assignTarget) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ total: number }>(
        `/api/admin/hubs/${assignTarget.id}/assign-vehicle`,
        {
          method: 'POST',
          body: JSON.stringify({
            vehicleIds: assignVehicleIds,
            replaceExisting: replaceExistingAssign,
          }),
        },
      );
      setFeedback(`Updated fleet assignments for "${assignTarget.name}" (${res.total} vehicle(s) assigned).`);
      setAssignTarget(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign vehicles to hub.');
    } finally {
      setBusy(false);
    }
  };

  const openTransferModal = (loc: RentalLocation) => {
    const candidateVehicles = vehicles.filter(
      (v) =>
        v.locationId === loc.id ||
        (v.supportedLocationIds ?? []).includes(loc.id) ||
        (v.supportedLocations ?? []).some((sl) => sl.id === loc.id),
    );
    const defaultDest = activeHubsForTransfer.find((h) => h.id !== loc.id);
    setTransferSourceHub(loc);
    setTransferVehicleId(candidateVehicles[0]?.id ?? vehicles[0]?.id ?? '');
    setTransferToHubId(defaultDest?.id ?? '');
    setTransferReason('');
    setError(null);
  };

  const handleTransferSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!transferSourceHub || !transferVehicleId || !transferToHubId) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ transfer: VehicleTransferLog }>(
        '/api/admin/hubs/transfer-vehicle',
        {
          method: 'POST',
          body: JSON.stringify({
            vehicleId: transferVehicleId,
            fromHubId: transferSourceHub.id,
            toHubId: transferToHubId,
            reason: transferReason.trim() || 'Admin fleet rebalancing',
          }),
        },
      );
      setFeedback(
        `Transferred ${res.transfer.vehicleName} to ${res.transfer.toHubName}.`,
      );
      setTransferSourceHub(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete vehicle transfer.');
    } finally {
      setBusy(false);
    }
  };

  const openMovementHistory = async () => {
    setHistoryOpen(true);
    setHistoryLoading(true);
    try {
      const res = await apiFetch<{ transfers: VehicleTransferLog[] }>('/api/admin/hubs/transfers');
      setTransfers(Array.isArray(res.transfers) ? res.transfers : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load vehicle movement history.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const openHubBookings = async (loc: RentalLocation) => {
    setBookingsTarget(loc);
    setHubBookings([]);
    setHubBookingsLoading(true);
    try {
      const res = await apiFetch<{ bookings: HubBookingSummary[] }>(
        `/api/admin/hubs/${loc.id}/bookings`,
      );
      setHubBookings(Array.isArray(res.bookings) ? res.bookings : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load hub bookings.');
    } finally {
      setHubBookingsLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">India-Wide Rental Hub Management</h2>
          <p className="text-xs text-slate-500">
            Configure operational hubs across India, manage stored coordinates &amp; vehicle categories, assign fleet, and track inter-hub transfers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void openMovementHistory();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg cursor-pointer"
          >
            <History className="w-4 h-4 text-blue-700" aria-hidden="true" />
            Movement History
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add Pickup Location
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={filterKeyword}
            onChange={(e) => setFilterKeyword(e.target.value)}
            placeholder="Search hub name, code, district, PIN..."
            aria-label="Search admin pickup hubs"
            className="w-full h-9 pl-8 pr-7 text-xs border border-slate-300 rounded-lg"
          />
          {filterKeyword && (
            <button
              type="button"
              onClick={() => setFilterKeyword('')}
              aria-label="Clear hub filter search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <select
          aria-label="Filter admin hubs by State or UT"
          value={filterState}
          onChange={(e) => {
            setFilterState(e.target.value);
            setFilterCity('all');
          }}
          className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="all">All States &amp; UTs</option>
          {states.map((st) => (
            <option key={st.code} value={st.name}>
              {st.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter admin hubs by City"
          value={filterCity}
          onChange={(e) => setFilterCity(e.target.value)}
          className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="all">All Cities</option>
          {cityFilterOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter admin hubs by status"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as 'all' | 'active' | 'inactive')}
          className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="all">All Hub Statuses ({locations.length})</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive / Archived</option>
        </select>
      </div>

      {error && (
        <div role="alert" className="p-3 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">
          {error}
        </div>
      )}
      {feedback && (
        <div role="status" className="p-3 text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg">
          {feedback}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Hub Name &amp; Code</th>
                <th className="py-3 px-4 font-semibold">City, District &amp; State</th>
                <th className="py-3 px-4 font-semibold">Address &amp; Coordinates</th>
                <th className="py-3 px-4 font-semibold">Hours &amp; Categories</th>
                <th className="py-3 px-4 font-semibold">Fleet / Bookings</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLocations.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    {locations.length === 0
                      ? 'No pickup locations configured yet. Click "Add Pickup Location" to create one.'
                      : 'No pickup hubs match your current filter criteria.'}
                  </td>
                </tr>
              ) : (
                filteredLocations.map((loc) => (
                  <tr key={loc.id} className="hover:bg-slate-50 align-top">
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      <div className="flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                        <div className="space-y-1">
                          <p>{loc.name}</p>
                          <div className="flex flex-wrap items-center gap-1">
                            {loc.hubCode && (
                              <span className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 text-slate-700 border border-slate-200 rounded">
                                {loc.hubCode}
                              </span>
                            )}
                            {loc.isDemo && (
                              <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                                Demo
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      <p className="font-medium text-slate-900">{loc.city}</p>
                      {loc.district && loc.district !== loc.city && (
                        <p className="text-[11px] text-slate-500">Dist: {loc.district}</p>
                      )}
                      {loc.state && <p className="text-[11px] text-slate-500">{loc.state}</p>}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-xs">
                      <p>{loc.address}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500">
                        {loc.pinCode && <span>PIN {loc.pinCode}</span>}
                        {hasValidCoordinates(loc) ? (
                          <span className="text-emerald-700">
                            {(loc.lat as number).toFixed(3)}, {(loc.lng as number).toFixed(3)}
                          </span>
                        ) : (
                          <span className="text-slate-400">No map coords</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {(() => {
                        const opStatus = computeHubOperationalStatus(loc);
                        return (
                          <>
                            <p className="font-medium text-slate-800 whitespace-nowrap">
                              {opStatus.formattedWindow}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {opStatus.operatingDays} ·{' '}
                              <span
                                className={
                                  opStatus.isOpenNow ? 'text-emerald-700 font-semibold' : 'text-slate-500'
                                }
                              >
                                {opStatus.statusLabel}
                              </span>
                            </p>
                          </>
                        );
                      })()}
                      <p className="font-mono text-slate-500 whitespace-nowrap">{loc.phone}</p>
                      {loc.availableVehicleCategories && loc.availableVehicleCategories.length > 0 && (
                        <p className="mt-1 text-[10px] uppercase tracking-wide text-slate-500">
                          {loc.availableVehicleCategories.join(', ')}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap tabular-nums">
                      <p>
                        {loc.vehicleCount ?? 0} vehicle{(loc.vehicleCount ?? 0) === 1 ? '' : 's'}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          void openHubBookings(loc);
                        }}
                        className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        <CalendarCheck className="w-3 h-3" aria-hidden="true" />
                        {loc.bookingCount ?? 0} booking{(loc.bookingCount ?? 0) === 1 ? '' : 's'}
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          loc.isActive && !loc.isArchived
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-slate-100 border-slate-200 text-slate-600'
                        }`}
                      >
                        {loc.isArchived ? 'Archived' : loc.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(loc)}
                          className="text-blue-700 font-semibold hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                        {loc.isActive && !loc.isArchived && (
                          <>
                            <button
                              type="button"
                              onClick={() => openAssignModal(loc)}
                              className="text-indigo-700 font-semibold hover:underline cursor-pointer"
                            >
                              Assign Fleet
                            </button>
                            <button
                              type="button"
                              onClick={() => openTransferModal(loc)}
                              className="text-slate-700 font-semibold hover:underline cursor-pointer"
                            >
                              Transfer
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleActive(loc)}
                          className="text-amber-700 font-semibold hover:underline cursor-pointer"
                        >
                          {loc.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setDeleteTarget(loc)}
                          className="text-red-700 font-semibold hover:underline cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Hub Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={editing ? `Edit ${editing.name}` : 'Add Pickup Location'}
        >
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl p-6 my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900">
                {editing ? `Edit ${editing.name}` : 'Add Pickup Location'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close pickup location modal"
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label htmlFor="loc-name" className="block text-xs font-semibold text-slate-700 mb-1">
                    Hub Name
                  </label>
                  <input
                    id="loc-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Jabalpur — Civil Lines Hub"
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="loc-hub-code" className="block text-xs font-semibold text-slate-700 mb-1">
                    Hub Code (Optional)
                  </label>
                  <input
                    id="loc-hub-code"
                    type="text"
                    maxLength={32}
                    value={hubCode}
                    onChange={(e) => setHubCode(e.target.value.toUpperCase())}
                    placeholder="PRV-JBP-01"
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg font-mono uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="loc-state" className="block text-xs font-semibold text-slate-700 mb-1">
                    State / Union Territory
                  </label>
                  <select
                    id="loc-state"
                    required
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Select Indian State / UT</option>
                    {states.map((st) => (
                      <option key={st.code} value={st.name}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="loc-city" className="block text-xs font-semibold text-slate-700 mb-1">
                    City
                  </label>
                  <input
                    id="loc-city"
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Jabalpur"
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="loc-district" className="block text-xs font-semibold text-slate-700 mb-1">
                    District
                  </label>
                  <input
                    id="loc-district"
                    type="text"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    placeholder="Jabalpur"
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="loc-pincode" className="block text-xs font-semibold text-slate-700 mb-1">
                    PIN Code
                  </label>
                  <input
                    id="loc-pincode"
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="482001"
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="loc-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                    Hub Phone
                  </label>
                  <input
                    id="loc-phone"
                    type="text"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 761 401 2200"
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="loc-address" className="block text-xs font-semibold text-slate-700 mb-1">
                  Street Address
                </label>
                <textarea
                  id="loc-address"
                  rows={2}
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="18 South Civil Lines, Near Railway Station, Jabalpur 482001"
                  className="w-full p-2.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="loc-open-time" className="block text-xs font-semibold text-slate-700 mb-1">
                    Opening Time
                  </label>
                  <input
                    id="loc-open-time"
                    type="text"
                    value={openingTime}
                    onChange={(e) => {
                      const val = e.target.value;
                      setOpeningTime(val);
                      setHours(formatBusinessHours({ openingTime: val, closingTime, operatingDays }));
                    }}
                    placeholder="06:00"
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="loc-close-time" className="block text-xs font-semibold text-slate-700 mb-1">
                    Closing Time
                  </label>
                  <input
                    id="loc-close-time"
                    type="text"
                    value={closingTime}
                    onChange={(e) => {
                      const val = e.target.value;
                      setClosingTime(val);
                      setHours(formatBusinessHours({ openingTime, closingTime: val, operatingDays }));
                    }}
                    placeholder="23:00"
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="loc-operating-days" className="block text-xs font-semibold text-slate-700 mb-1">
                    Operating Days
                  </label>
                  <input
                    id="loc-operating-days"
                    type="text"
                    list="hub-operating-days-presets"
                    value={operatingDays}
                    onChange={(e) => {
                      const val = e.target.value;
                      setOperatingDays(val);
                      setHours(formatBusinessHours({ openingTime, closingTime, operatingDays: val }));
                    }}
                    placeholder="Mon – Sun"
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                  />
                  <datalist id="hub-operating-days-presets">
                    <option value="Mon – Sun" />
                    <option value="Mon – Sat" />
                    <option value="Mon – Fri" />
                  </datalist>
                </div>
                <div>
                  <label htmlFor="loc-hours" className="block text-xs font-semibold text-slate-700 mb-1">
                    Business Hours Label
                  </label>
                  <input
                    id="loc-hours"
                    type="text"
                    required
                    value={hours}
                    onChange={(e) => setHours(e.target.value)}
                    placeholder="06:00 AM – 11:00 PM Daily (Mon – Sun)"
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="loc-lat" className="block text-xs font-semibold text-slate-700 mb-1">
                    Latitude (Optional for Map Pin)
                  </label>
                  <input
                    id="loc-lat"
                    type="number"
                    step="any"
                    value={latInput}
                    onChange={(e) => setLatInput(e.target.value)}
                    placeholder="23.1815"
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="loc-lng" className="block text-xs font-semibold text-slate-700 mb-1">
                    Longitude (Optional for Map Pin)
                  </label>
                  <input
                    id="loc-lng"
                    type="number"
                    step="any"
                    value={lngInput}
                    onChange={(e) => setLngInput(e.target.value)}
                    placeholder="79.9864"
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <p className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Available Vehicle Categories at Hub
                </p>
                <div className="flex flex-wrap gap-2">
                  {HUB_CATEGORY_OPTIONS.map((cat) => {
                    const checked = selectedCategories.includes(cat.slug);
                    return (
                      <label
                        key={cat.slug}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border cursor-pointer ${
                          checked
                            ? 'bg-blue-50 border-blue-300 text-blue-900 font-medium'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCategoryOption(cat.slug)}
                          className="accent-blue-700"
                        />
                        {cat.label}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="accent-blue-700"
                  />
                  Active (selectable by customers)
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isDemo}
                    onChange={(e) => setIsDemo(e.target.checked)}
                    className="accent-amber-600"
                  />
                  Mark as Demo Hub
                </label>
              </div>

              {error && (
                <div className="p-2.5 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  {busy ? 'Saving...' : editing ? 'Save Location' : 'Create Location'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Fleet Modal */}
      {assignTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Assign Fleet to ${assignTarget.name}`}
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Car className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <h3 className="text-base font-bold text-slate-900">
                  Assign Fleet to {assignTarget.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAssignTarget(null)}
                aria-label="Close assign fleet modal"
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAssignSubmit} className="mt-4 space-y-4">
              <p className="text-xs text-slate-600">
                Select vehicles available for pickup at this hub. Customers booking from {assignTarget.city} can reserve any assigned vehicle.
              </p>

              <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                {vehicles.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500 text-center">No vehicles found in fleet.</p>
                ) : (
                  vehicles.map((veh) => {
                    const checked = assignVehicleIds.includes(veh.id);
                    return (
                      <label
                        key={veh.id}
                        className="flex items-center justify-between gap-3 p-2.5 hover:bg-slate-50 cursor-pointer text-xs"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setAssignVehicleIds((prev) =>
                                prev.includes(veh.id)
                                  ? prev.filter((id) => id !== veh.id)
                                  : [...prev, veh.id],
                              )
                            }
                            className="accent-blue-700"
                          />
                          <span className="min-w-0">
                            <span className="font-semibold text-slate-900 block truncate">
                              {veh.name}
                            </span>
                            <span className="text-[11px] text-slate-500 font-mono">
                              {veh.registrationNumber} · {veh.categorySlug}
                            </span>
                          </span>
                        </span>
                        <span className="text-[11px] text-slate-500 shrink-0">
                          {veh.status}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceExistingAssign}
                  onChange={(e) => setReplaceExistingAssign(e.target.checked)}
                  className="accent-blue-700"
                />
                Remove unselected secondary vehicle links from this hub
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssignTarget(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  {busy ? 'Assigning...' : 'Save Fleet Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transfer Vehicle Modal */}
      {transferSourceHub && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Transfer Vehicle from ${transferSourceHub.name}`}
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <h3 className="text-base font-bold text-slate-900">
                  Transfer Vehicle Between Hubs
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTransferSourceHub(null)}
                aria-label="Close transfer modal"
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleTransferSubmit} className="mt-4 space-y-4">
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                <span className="text-slate-500">Origin Hub: </span>
                <strong className="text-slate-900">{transferSourceHub.name}</strong>
              </div>

              <div>
                <label htmlFor="transfer-veh" className="block text-xs font-semibold text-slate-700 mb-1">
                  Vehicle to Transfer
                </label>
                <select
                  id="transfer-veh"
                  required
                  value={transferVehicleId}
                  onChange={(e) => setTransferVehicleId(e.target.value)}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {vehicles.map((veh) => (
                    <option key={veh.id} value={veh.id}>
                      {veh.name} ({veh.registrationNumber})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="transfer-dest" className="block text-xs font-semibold text-slate-700 mb-1">
                  Destination Active Hub
                </label>
                <select
                  id="transfer-dest"
                  required
                  value={transferToHubId}
                  onChange={(e) => setTransferToHubId(e.target.value)}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select destination hub</option>
                  {activeHubsForTransfer
                    .filter((h) => h.id !== transferSourceHub.id)
                    .map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name} ({h.city}, {h.state})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label htmlFor="transfer-reason" className="block text-xs font-semibold text-slate-700 mb-1">
                  Transfer Reason
                </label>
                <input
                  id="transfer-reason"
                  type="text"
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  placeholder="Weekend demand rebalancing"
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferSourceHub(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || !transferVehicleId || !transferToHubId}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Transferring...' : 'Execute Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Movement History Modal */}
      {historyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Vehicle Hub Movement History"
        >
          <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl p-6 my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <h3 className="text-base font-bold text-slate-900">
                  Inter-Hub Vehicle Movement History
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                aria-label="Close movement history modal"
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 max-h-96 overflow-y-auto">
              {historyLoading ? (
                <p className="py-8 text-center text-xs text-slate-500">Loading movement logs...</p>
              ) : transfers.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No inter-hub vehicle transfers recorded yet.
                </p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Vehicle</th>
                      <th className="py-2.5 px-3 font-semibold">From Hub</th>
                      <th className="py-2.5 px-3 font-semibold">To Hub</th>
                      <th className="py-2.5 px-3 font-semibold">Reason</th>
                      <th className="py-2.5 px-3 font-semibold">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {transfers.map((tr) => (
                      <tr key={tr.id}>
                        <td className="py-2.5 px-3">
                          <p className="font-semibold text-slate-900">{tr.vehicleName}</p>
                          <p className="text-[11px] font-mono text-slate-500">
                            {tr.registrationNumber}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{tr.fromHubName ?? 'Unassigned'}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-900">{tr.toHubName}</td>
                        <td className="py-2.5 px-3 text-slate-600">{tr.reason ?? '—'}</td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {new Date(tr.transferredAt).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Hub Bookings Modal */}
      {bookingsTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Bookings at ${bookingsTarget.name}`}
        >
          <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl p-6 my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <CalendarCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <h3 className="text-base font-bold text-slate-900">
                  Bookings at {bookingsTarget.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBookingsTarget(null)}
                aria-label="Close hub bookings modal"
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 max-h-96 overflow-y-auto">
              {hubBookingsLoading ? (
                <p className="py-8 text-center text-xs text-slate-500">Loading hub bookings...</p>
              ) : hubBookings.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No bookings recorded at {bookingsTarget.name} yet.
                </p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Booking Code</th>
                      <th className="py-2.5 px-3 font-semibold">Customer</th>
                      <th className="py-2.5 px-3 font-semibold">Vehicle</th>
                      <th className="py-2.5 px-3 font-semibold">Window</th>
                      <th className="py-2.5 px-3 font-semibold">Total</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {hubBookings.map((b) => (
                      <tr key={b.id}>
                        <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">
                          {b.bookingCode}
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-medium text-slate-900">{b.customerName}</p>
                          {b.customerEmail && (
                            <p className="text-[11px] text-slate-500">{b.customerEmail}</p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{b.vehicleName}</td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-600 whitespace-nowrap">
                          {new Date(b.pickupAt).toLocaleDateString('en-IN')} –{' '}
                          {new Date(b.returnAt).toLocaleDateString('en-IN')} ({b.rentalDays}d)
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">
                          {formatINR(b.totalEstimatedAmount)}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 text-[11px] font-semibold bg-slate-100 text-slate-800 rounded-full">
                            {b.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Pickup Location"
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.name}"? Locations referenced by existing bookings cannot be deleted and will be archived instead.`
            : ''
        }
        confirmLabel="Delete Location"
        variant="danger"
        loading={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
