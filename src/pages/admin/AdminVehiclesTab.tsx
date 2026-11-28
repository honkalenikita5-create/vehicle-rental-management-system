import { useState, type ChangeEvent, type FormEvent } from 'react';
import { AlertTriangle, Plus, Upload, X } from 'lucide-react';
import { apiFetch, readFileAsBase64 } from '../../lib/api.ts';
import { evaluateVehicleComplianceAlerts, formatINR } from '../../shared/validation.ts';
import type { RentalLocation, Vehicle, VehicleCategory, VehicleStatus } from '../../shared/types.ts';
import { StatusBadge } from '../../components/StatusBadge.tsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';

interface AdminVehiclesTabProps {
  vehicles: Vehicle[];
  categories: VehicleCategory[];
  locations: RentalLocation[];
  onRefresh: () => Promise<void>;
}

const DEFAULT_IMG = '/src/assets/images/vehicle_car_royal_1795184661941.jpg';

export function AdminVehiclesTab({
  vehicles,
  categories,
  locations,
  onRefresh,
}: AdminVehiclesTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<Vehicle | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [variant, setVariant] = useState('');
  const [year, setYear] = useState(2025);
  const [categorySlug, setCategorySlug] = useState('cars');
  const [fuelType, setFuelType] = useState('Petrol');
  const [transmission, setTransmission] = useState('Automatic');
  const [seatingCapacity, setSeatingCapacity] = useState(5);
  const [luggageCapacity, setLuggageCapacity] = useState<'light' | 'medium' | 'heavy'>('medium');
  const [pricePerDay, setPricePerDay] = useState(2000);
  const [securityDeposit, setSecurityDeposit] = useState(3000);
  const [supportedLocationIds, setSupportedLocationIds] = useState<string[]>([]);
  const [status, setStatus] = useState<VehicleStatus>('Available');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [mileageKmplOrRange, setMileageKmplOrRange] = useState('18 km/l');
  const [nextServiceDue, setNextServiceDue] = useState('');
  const [insuranceExpiry, setInsuranceExpiry] = useState('');
  const [registrationExpiry, setRegistrationExpiry] = useState('');
  const [pollutionCertExpiry, setPollutionCertExpiry] = useState('');
  const [description, setDescription] = useState('');
  const [engineOrBattery, setEngineOrBattery] = useState('1.5L Turbo');
  const [airbags, setAirbags] = useState('6 Airbags');
  const [bootSpace, setBootSpace] = useState('380 L');
  const [imageUrl, setImageUrl] = useState(DEFAULT_IMG);
  const [isFeatured, setIsFeatured] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setBrand('');
    setModel('');
    setVariant('');
    setYear(2025);
    setCategorySlug(categories[0]?.slug ?? 'cars');
    setFuelType('Petrol');
    setTransmission('Automatic');
    setSeatingCapacity(5);
    setLuggageCapacity('medium');
    setPricePerDay(2200);
    setSecurityDeposit(3500);
    const firstActive = locations.find((l) => l.isActive) ?? locations[0];
    setSupportedLocationIds(firstActive ? [firstActive.id] : []);
    setStatus('Available');
    setRegistrationNumber('');
    setMileageKmplOrRange('18 km/l');
    setNextServiceDue('');
    setInsuranceExpiry('');
    setRegistrationExpiry('');
    setPollutionCertExpiry('');
    setDescription('');
    setEngineOrBattery('1.2L Petrol');
    setAirbags('6 Airbags');
    setBootSpace('350 L');
    setImageUrl(DEFAULT_IMG);
    setIsFeatured(false);
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (v: Vehicle) => {
    setEditing(v);
    setName(v.name);
    setBrand(v.brand);
    setModel(v.model);
    setVariant(v.variant ?? '');
    setYear(v.year);
    setCategorySlug(v.categorySlug);
    setFuelType(v.fuelType);
    setTransmission(v.transmission);
    setSeatingCapacity(v.seatingCapacity);
    const normLug = String(v.luggageCapacity ?? 'medium').toLowerCase();
    setLuggageCapacity(normLug === 'light' || normLug === 'heavy' ? normLug : normLug === 'large' ? 'heavy' : 'medium');
    setPricePerDay(v.pricePerDay);
    setSecurityDeposit(v.securityDeposit);
    setSupportedLocationIds(
      v.supportedLocationIds ?? (v.locationId ? [v.locationId] : []),
    );
    setStatus(v.status);
    setRegistrationNumber(v.registrationNumber);
    setMileageKmplOrRange(v.mileageKmplOrRange);
    setNextServiceDue(v.nextServiceDue ? v.nextServiceDue.slice(0, 10) : '');
    setInsuranceExpiry(v.insuranceExpiry ? v.insuranceExpiry.slice(0, 10) : '');
    setRegistrationExpiry(v.registrationExpiry ? v.registrationExpiry.slice(0, 10) : '');
    setPollutionCertExpiry(v.pollutionCertExpiry ? v.pollutionCertExpiry.slice(0, 10) : '');
    setDescription(v.description);
    setEngineOrBattery(v.specs.engineOrBattery);
    setAirbags(v.specs.airbags);
    setBootSpace(v.specs.bootSpace);
    setImageUrl(v.images[0] ?? DEFAULT_IMG);
    setIsFeatured(v.isFeatured);
    setError(null);
    setModalOpen(true);
  };

  const toggleSupportedLocation = (locId: string) => {
    setSupportedLocationIds((prev) =>
      prev.includes(locId) ? prev.filter((id) => id !== locId) : [...prev, locId],
    );
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const b64 = await readFileAsBase64(file);
      const res = await apiFetch<{ url: string }>('/api/admin/uploads/vehicle', {
        method: 'POST',
        body: JSON.stringify({ imageBase64: b64, mimeType: file.type }),
      });
      setImageUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const payload = {
      name,
      brand,
      model,
      variant: variant.trim() || null,
      year,
      categorySlug,
      fuelType,
      transmission,
      seatingCapacity,
      luggageCapacity,
      pricePerDay,
      securityDeposit,
      locationId: supportedLocationIds[0] ?? editing?.locationId ?? locations[0]?.id ?? '',
      supportedLocationIds,
      status,
      registrationNumber,
      mileageKmplOrRange,
      nextServiceDue: nextServiceDue || null,
      insuranceExpiry: insuranceExpiry || null,
      registrationExpiry: registrationExpiry || null,
      pollutionCertExpiry: pollutionCertExpiry || null,
      description,
      isFeatured,
      images: [imageUrl],
      specs: {
        engineOrBattery,
        mileageOrRange: mileageKmplOrRange,
        airbags,
        bootSpace,
        ac: true,
        gps: true,
        abs: true,
      },
    };

    try {
      if (editing) {
        await apiFetch(`/api/admin/vehicles/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/admin/vehicles', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickStatus = async (v: Vehicle, nextStatus: VehicleStatus) => {
    try {
      await apiFetch(`/api/admin/vehicles/${v.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update vehicle status.');
    }
  };

  const handleDeactivate = async () => {
    if (!deactivateTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/admin/vehicles/${deactivateTarget.id}`, { method: 'DELETE' });
      setDeactivateTarget(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deactivation failed.');
      setDeactivateTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const complianceQueue = vehicles
    .filter((v) => v.status !== 'Inactive')
    .map((v) => ({ vehicle: v, alerts: evaluateVehicleComplianceAlerts(v) }))
    .filter((entry) => entry.alerts.length > 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Fleet &amp; Vehicle Management</h2>
          <p className="text-xs text-slate-500">Add, edit, upload studio photos, track compliance renewals, set daily rates, or place units in maintenance.</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add Vehicle
        </button>
      </div>

      {complianceQueue.length > 0 && (
        <section className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-amber-900 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-700" aria-hidden="true" />
              Fleet Compliance &amp; Service Due Alerts ({complianceQueue.length} vehicle{complianceQueue.length === 1 ? '' : 's'})
            </h3>
            <span className="text-[11px] text-amber-800">Within 30 days or overdue</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {complianceQueue.map(({ vehicle, alerts }) => (
              <div key={vehicle.id} className="bg-white border border-amber-200 rounded-lg p-3 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-slate-900">
                    {vehicle.name}{' '}
                    <span className="font-mono text-[11px] text-slate-500">({vehicle.registrationNumber})</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {alerts.map((a) => (
                      <span
                        key={a.field}
                        className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded border ${
                          a.severity === 'expired'
                            ? 'bg-red-50 border-red-200 text-red-800'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                      >
                        {a.label}: {a.daysRemaining < 0 ? `Overdue (${Math.abs(a.daysRemaining)}d)` : `Due in ${a.daysRemaining}d (${a.dueDate})`}
                      </span>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openEdit(vehicle)}
                  className="text-[11px] font-semibold text-blue-700 hover:underline shrink-0 cursor-pointer"
                >
                  Update Dates
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {error && (
        <div className="p-3 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">{error}</div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Vehicle</th>
                <th className="py-3 px-4 font-semibold">Reg No</th>
                <th className="py-3 px-4 font-semibold">Category &amp; Spec</th>
                <th className="py-3 px-4 font-semibold">Hub</th>
                <th className="py-3 px-4 font-semibold text-right">Daily Rate</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vehicles.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-semibold text-slate-900">{v.name}</td>
                  <td className="py-3 px-4 font-mono text-slate-600">{v.registrationNumber}</td>
                  <td className="py-3 px-4 text-slate-600">
                    {v.categoryName} · {v.fuelType} · {v.transmission}
                  </td>
                  <td className="py-3 px-4 text-slate-600">
                    {(v.supportedLocations?.length ?? 0) === 0 ? (
                      <span className="text-red-700 font-medium">No hub assigned</span>
                    ) : (
                      <span>
                        {Array.from(new Set(v.supportedLocations!.map((l) => l.city))).join(', ')}
                        <span className="text-slate-400"> ({v.supportedLocations!.length})</span>
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">{formatINR(v.pricePerDay)}</td>
                  <td className="py-3 px-4"><StatusBadge status={v.status} /></td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-2">
                      <select
                        aria-label={`Change availability for ${v.name}`}
                        value={v.status}
                        onChange={(e) => {
                          void handleQuickStatus(v, e.target.value as VehicleStatus);
                        }}
                        className="h-7 px-2 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-800 cursor-pointer"
                      >
                        <option value="Available">Available</option>
                        <option value="Rented">Rented</option>
                        <option value="Maintenance">Maintenance</option>
                        <option value="Inactive">Inactive</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => openEdit(v)}
                        className="text-blue-700 font-semibold hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                      {v.status !== 'Inactive' && (
                        <button
                          type="button"
                          onClick={() => setDeactivateTarget(v)}
                          className="text-red-700 font-semibold hover:underline cursor-pointer"
                        >
                          Deactivate
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900">
                {editing ? `Edit ${editing.name}` : 'Add New Fleet Vehicle'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close vehicle modal" className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Display Name</label>
                  <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Tata Nexon EV Max" className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Registration Number</label>
                  <input type="text" required disabled={Boolean(editing)} value={registrationNumber} onChange={(e) => setRegistrationNumber(e.target.value)} placeholder="KA01DE9001" className="w-full h-9 px-3 text-xs font-mono uppercase border border-slate-300 rounded-lg disabled:bg-slate-100" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Brand</label>
                  <input type="text" required value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Tata" className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Model</label>
                  <input type="text" required value={model} onChange={(e) => setModel(e.target.value)} placeholder="Nexon EV" className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <select value={categorySlug} onChange={(e) => setCategorySlug(e.target.value)} className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white">
                    {categories.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vehicle Status</label>
                  <select value={status} onChange={(e) => setStatus(e.target.value as VehicleStatus)} className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white">
                    <option value="Available">Available</option>
                    <option value="Rented">Rented</option>
                    <option value="Maintenance">Maintenance</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Fuel Type</label>
                  <select value={fuelType} onChange={(e) => setFuelType(e.target.value)} className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white">
                    <option value="Petrol">Petrol</option>
                    <option value="Diesel">Diesel</option>
                    <option value="Electric">Electric</option>
                    <option value="Hybrid">Hybrid</option>
                    <option value="CNG">CNG</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Transmission</label>
                  <select value={transmission} onChange={(e) => setTransmission(e.target.value)} className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white">
                    <option value="Automatic">Automatic</option>
                    <option value="Manual">Manual</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Daily Price (INR)</label>
                  <input type="number" min={100} required value={pricePerDay} onChange={(e) => setPricePerDay(Number(e.target.value))} className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Security Deposit (INR)</label>
                  <input type="number" min={0} required value={securityDeposit} onChange={(e) => setSecurityDeposit(Number(e.target.value))} className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Variant / Trim</label>
                  <input type="text" value={variant} onChange={(e) => setVariant(e.target.value)} placeholder="AX7 Luxury Pack" className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Luggage Capacity</label>
                  <select value={luggageCapacity} onChange={(e) => setLuggageCapacity(e.target.value as 'light' | 'medium' | 'heavy')} className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white">
                    <option value="light">Light (Backpack / 1 Cabin Bag)</option>
                    <option value="medium">Medium (2–3 Suitcases)</option>
                    <option value="heavy">Heavy (4+ Large Bags / Tour)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Seats</label>
                  <input type="number" min={1} max={15} required value={seatingCapacity} onChange={(e) => setSeatingCapacity(Number(e.target.value))} className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mileage / Range</label>
                  <input type="text" required value={mileageKmplOrRange} onChange={(e) => setMileageKmplOrRange(e.target.value)} className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Next Service Due</label>
                  <input type="date" value={nextServiceDue} onChange={(e) => setNextServiceDue(e.target.value)} className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Insurance Expiry</label>
                  <input type="date" value={insuranceExpiry} onChange={(e) => setInsuranceExpiry(e.target.value)} className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Registration (RC) Expiry</label>
                  <input type="date" value={registrationExpiry} onChange={(e) => setRegistrationExpiry(e.target.value)} className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">PUC / Emission Cert Expiry</label>
                  <input type="date" value={pollutionCertExpiry} onChange={(e) => setPollutionCertExpiry(e.target.value)} className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Supported Pickup Locations ({supportedLocationIds.length} selected)
                  </label>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        setSupportedLocationIds(locations.filter((l) => l.isActive).map((l) => l.id))
                      }
                      className="text-blue-700 font-semibold hover:underline cursor-pointer"
                    >
                      Select All Active
                    </button>
                    <button
                      type="button"
                      onClick={() => setSupportedLocationIds([])}
                      className="text-slate-600 font-semibold hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg max-h-40 overflow-y-auto">
                  {locations.map((loc) => (
                    <label
                      key={loc.id}
                      className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={supportedLocationIds.includes(loc.id)}
                        onChange={() => toggleSupportedLocation(loc.id)}
                        className="mt-0.5 accent-blue-700"
                      />
                      <span>
                        <span className="font-medium text-slate-900">{loc.name}</span>
                        {!loc.isActive && (
                          <span className="ml-1 text-[10px] text-amber-700 font-semibold">(Inactive)</span>
                        )}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea rows={2} required value={description} onChange={(e) => setDescription(e.target.value)} className="w-full p-2.5 text-xs border border-slate-300 rounded-lg" />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="flex items-center gap-3">
                  <img src={imageUrl} alt="Vehicle preview" className="w-16 h-12 object-cover rounded border border-slate-200" />
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline cursor-pointer">
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    Upload Photo
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageUpload} className="sr-only" />
                  </label>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} className="accent-blue-700" />
                  Feature on Home Page
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer">
                  {busy ? 'Saving...' : editing ? 'Save Changes' : 'Create Vehicle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        title="Deactivate Vehicle"
        description={deactivateTarget ? `Deactivate ${deactivateTarget.name} (${deactivateTarget.registrationNumber}) from customer search?` : ''}
        confirmLabel="Deactivate"
        variant="danger"
        loading={busy}
        onConfirm={handleDeactivate}
        onCancel={() => setDeactivateTarget(null)}
      />
    </div>
  );
}
