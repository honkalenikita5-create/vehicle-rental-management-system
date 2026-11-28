import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  Heart,
  MapPin,
  Scale,
  Shield,
  Star,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, readFileAsBase64 } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useCompare } from '../context/CompareContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  formatINR,
  formatLuggageLabel,
  formatVehicleModelVariant,
  validateEmail,
  validateIndianPhone,
  type PriceBreakdown,
} from '../shared/validation.ts';
import type {
  AvailabilityAlternatives,
  AvailabilitySlot,
  Booking,
  DrivingLicence,
  KycSummary,
  ReferralDashboardData,
  UserPublic,
  Vehicle,
  VehiclePriceHistoryResponse,
} from '../shared/types.ts';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { FairFareCard } from '../components/FairFareCard.tsx';
import { PriceTrendChart } from '../components/PriceTrendChart.tsx';
import { CustomerReviews } from '../components/CustomerReviews.tsx';
import { BookingCalendarPicker } from '../components/BookingCalendarPicker.tsx';
import { IndiaHubMap } from '../components/IndiaHubMap.tsx';
import { MapsGroundingAssistant } from '../components/MapsGroundingAssistant.tsx';
import { HubGpsDistanceCard } from '../components/HubGpsDistanceCard.tsx';
import {
  defaultTravelModeForCategory,
  type HubTravelMode,
} from '../shared/routeDistance.ts';
import type { GeoPoint } from '../shared/types.ts';

function isoToLocalInput(iso: string | null, fallbackHoursOffset: number): string {
  const d =
    iso && !Number.isNaN(Date.parse(iso))
      ? new Date(iso)
      : new Date(Date.now() + fallbackHoursOffset * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
}

type BookingStep = 1 | 2 | 3 | 4;

export function VehicleDetailsPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, setUser } = useAuth();
  const { showToast } = useToast();
  const { isCompared, toggleCompare, isFavourite, toggleFavourite } = useCompare();

  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [selectedImage, setSelectedImage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const bookingSectionRef = useRef<HTMLElement | null>(null);

  const [bookingStep, setBookingStep] = useState<BookingStep>(1);
  const [pickupLocal, setPickupLocal] = useState(() => isoToLocalInput(searchParams.get('pickupAt'), 24));
  const [returnLocal, setReturnLocal] = useState(() => isoToLocalInput(searchParams.get('returnAt'), 72));
  const [selectedLocationId, setSelectedLocationId] = useState('');
  const [hubMapOpen, setHubMapOpen] = useState(false);
  const [userGpsCoords, setUserGpsCoords] = useState<GeoPoint | null>(null);
  const [routeTravelMode, setRouteTravelMode] = useState<HubTravelMode>('DRIVING');
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  // Step 2: Customer Details
  const [custName, setCustName] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [customerDetailsError, setCustomerDetailsError] = useState<string | null>(null);
  const [savingCustomerDetails, setSavingCustomerDetails] = useState(false);

  // Step 3: Licence Upload (DEMO VERIFICATION)
  const [licence, setLicence] = useState<DrivingLicence | null>(null);
  const [licenceNumber, setLicenceNumber] = useState('');
  const [issuingState, setIssuingState] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [licDocBase64, setLicDocBase64] = useState<string | null>(null);
  const [licDocMime, setLicDocMime] = useState<string | null>(null);
  const [licDocName, setLicDocName] = useState('');
  const [licSaving, setLicSaving] = useState(false);
  const [licFeedback, setLicFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [availResult, setAvailResult] = useState<{
    available: boolean;
    message: string;
    breakdown: PriceBreakdown | null;
    availableSlots: AvailabilitySlot[];
    alternatives: AvailabilityAlternatives | null;
  } | null>(null);
  const [checkingAvail, setCheckingAvail] = useState(false);
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [kycSummary, setKycSummary] = useState<KycSummary | null>(null);
  const [availableReferralCredits, setAvailableReferralCredits] = useState(0);
  const [rewardPerReferral, setRewardPerReferral] = useState(500);
  const [applyReferralCredit, setApplyReferralCredit] = useState(false);
  const [priceHistory, setPriceHistory] = useState<VehiclePriceHistoryResponse | null>(null);
  const [priceHistoryLoading, setPriceHistoryLoading] = useState(true);
  const [priceHistoryError, setPriceHistoryError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    apiFetch<{ vehicle: Vehicle }>(`/api/vehicles/${id}`)
      .then((res) => {
        setVehicle(res.vehicle);
        setRouteTravelMode(defaultTravelModeForCategory(res.vehicle.categorySlug));
        const locs = res.vehicle.supportedLocations ?? [];
        const preselected = searchParams.get('locationId');
        const matched = preselected ? locs.find((l) => l.id === preselected) : undefined;
        setSelectedLocationId(matched?.id ?? locs[0]?.id ?? '');
        setSelectedImage(0);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Vehicle not found.'))
      .finally(() => setLoading(false));
  }, [id, searchParams]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setPriceHistoryLoading(true);
    setPriceHistoryError(null);
    apiFetch<VehiclePriceHistoryResponse>(`/api/vehicles/${id}/price-history`)
      .then((res) => {
        if (!cancelled) {
          setPriceHistory(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPriceHistoryError(
            err instanceof Error ? err.message : 'Unable to load 30-day price trend.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPriceHistoryLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const checkAvailability = useCallback(
    async (
      customPickup?: string,
      customReturn?: string,
      customAddons?: string[],
      customApplyReferral?: boolean,
    ): Promise<boolean> => {
      if (!vehicle) return false;
      setCheckingAvail(true);
      setBookingError(null);
      try {
        const pVal = customPickup ?? pickupLocal;
        const rVal = customReturn ?? returnLocal;
        const addons = customAddons ?? selectedAddonIds;
        const useRefCredit = customApplyReferral ?? applyReferralCredit;
        const res = await apiFetch<{
          available: boolean;
          reason: string;
          breakdown: PriceBreakdown | null;
          availableSlots?: AvailabilitySlot[];
          alternatives?: AvailabilityAlternatives | null;
        }>(`/api/vehicles/${vehicle.id}/availability`, {
          method: 'POST',
          body: JSON.stringify({
            pickupAt: new Date(pVal).toISOString(),
            returnAt: new Date(rVal).toISOString(),
            optionalAddonIds: addons,
            applyReferralCredit: useRefCredit,
          }),
        });
        setAvailResult({
          available: res.available,
          message: res.reason,
          breakdown: res.breakdown,
          availableSlots: res.availableSlots ?? [],
          alternatives: res.alternatives ?? null,
        });
        return res.available;
      } catch (err) {
        setAvailResult({
          available: false,
          message: err instanceof Error ? err.message : 'Unable to check availability.',
          breakdown: null,
          availableSlots: [],
          alternatives: null,
        });
        return false;
      } finally {
        setCheckingAvail(false);
      }
    },
    [vehicle, pickupLocal, returnLocal, selectedAddonIds, applyReferralCredit],
  );

  useEffect(() => {
    if (user?.role === 'CUSTOMER') {
      setCustName(user.fullName);
      setCustEmail(user.email);
      setCustPhone(user.phone);
      apiFetch<{ summary: KycSummary }>('/api/customer/kyc')
        .then((res) => setKycSummary(res.summary))
        .catch(() => {});
      apiFetch<{ licence: DrivingLicence | null }>('/api/customer/licence')
        .then((res) => {
          if (res.licence) {
            setLicence(res.licence);
            setLicenceNumber(res.licence.licenceNumber);
            setIssuingState(res.licence.issuingState);
            setExpiryDate(res.licence.expiryDate);
          }
        })
        .catch(() => {});
      apiFetch<ReferralDashboardData>('/api/customer/referrals')
        .then((res) => {
          const count = res.summary.availableRewardsCount;
          setAvailableReferralCredits(count);
          setRewardPerReferral(res.summary.rewardPerReferral);
          if (count > 0) {
            setApplyReferralCredit(true);
            void checkAvailability(undefined, undefined, undefined, true);
          }
        })
        .catch(() => {});
    } else {
      setKycSummary(null);
      setLicence(null);
      setAvailableReferralCredits(0);
      setApplyReferralCredit(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, vehicle?.id]);

  useEffect(() => {
    if (vehicle) {
      void checkAvailability();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle?.id]);

  useEffect(() => {
    if (!loading && vehicle && searchParams.get('book') === '1' && bookingSectionRef.current) {
      bookingSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [loading, vehicle, searchParams]);

  const handleToggleAddon = (addonId: string) => {
    const next = selectedAddonIds.includes(addonId)
      ? selectedAddonIds.filter((x) => x !== addonId)
      : [...selectedAddonIds, addonId];
    setSelectedAddonIds(next);
    void checkAvailability(pickupLocal, returnLocal, next, applyReferralCredit);
  };

  const handleToggleReferralCredit = (apply: boolean) => {
    setApplyReferralCredit(apply);
    void checkAvailability(pickupLocal, returnLocal, selectedAddonIds, apply);
  };

  const handlePickSuggestedSlot = (slot: AvailabilitySlot) => {
    const nextP = isoToLocalInput(slot.pickupAt, 24);
    const nextR = isoToLocalInput(slot.returnAt, 72);
    setPickupLocal(nextP);
    setReturnLocal(nextR);
    void checkAvailability(nextP, nextR, selectedAddonIds, applyReferralCredit);
  };

  const handleCalendarRangeChange = (nextPickupLocal: string, nextReturnLocal: string) => {
    setPickupLocal(nextPickupLocal);
    setReturnLocal(nextReturnLocal);
    void checkAvailability(nextPickupLocal, nextReturnLocal, selectedAddonIds, applyReferralCredit);
  };

  const handleContinueFromDates = async () => {
    setBookingError(null);
    if (!selectedLocationId) {
      setBookingError('Please select a pickup location.');
      return;
    }
    const ok = await checkAvailability();
    if (ok) {
      setBookingStep(2);
    }
  };

  const handleContinueFromCustomerDetails = async () => {
    setCustomerDetailsError(null);
    if (custName.trim().length < 2) {
      setCustomerDetailsError('Enter your full name (at least 2 characters).');
      return;
    }
    const emailCheck = validateEmail(custEmail);
    if (!emailCheck.valid) {
      setCustomerDetailsError(emailCheck.error ?? 'Enter a valid email address.');
      return;
    }
    const phoneCheck = validateIndianPhone(custPhone);
    if (!phoneCheck.valid) {
      setCustomerDetailsError(phoneCheck.error ?? 'Enter a valid 10-digit Indian mobile number.');
      return;
    }

    if (
      user?.role === 'CUSTOMER' &&
      (custName.trim() !== user.fullName ||
        custEmail.trim().toLowerCase() !== user.email.toLowerCase() ||
        custPhone.trim() !== user.phone)
    ) {
      setSavingCustomerDetails(true);
      try {
        const res = await apiFetch<{ profile: UserPublic }>('/api/customer/profile', {
          method: 'PUT',
          body: JSON.stringify({
            fullName: custName.trim(),
            email: custEmail.trim(),
            phone: custPhone.trim(),
          }),
        });
        setUser(res.profile);
        showToast('Customer details saved.', 'success');
      } catch (err) {
        setCustomerDetailsError(err instanceof Error ? err.message : 'Unable to save customer details.');
        setSavingCustomerDetails(false);
        return;
      } finally {
        setSavingCustomerDetails(false);
      }
    }

    setBookingStep(3);
  };

  const handleLicenceFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLicDocName(file.name);
    setLicDocMime(file.type);
    const b64 = await readFileAsBase64(file);
    setLicDocBase64(b64);
  };

  const handleUploadLicenceInFlow = async () => {
    setLicFeedback(null);
    if (!user || user.role !== 'CUSTOMER') {
      setLicFeedback({ type: 'error', text: 'Sign in with a customer account to upload and save your licence.' });
      return;
    }
    if (!licenceNumber.trim() || !issuingState.trim() || !expiryDate) {
      setLicFeedback({ type: 'error', text: 'Enter licence number, issuing state/RTO, and expiry date.' });
      return;
    }
    setLicSaving(true);
    try {
      const res = await apiFetch<{ licence: DrivingLicence }>('/api/customer/licence', {
        method: 'POST',
        body: JSON.stringify({
          licenceNumber,
          issuingState,
          expiryDate,
          documentBase64: licDocBase64,
          documentMime: licDocMime,
        }),
      });
      setLicence(res.licence);
      setLicDocBase64(null);
      setLicFeedback({
        type: 'success',
        text: 'Driving licence uploaded for DEMO VERIFICATION (Status: Pending Verification).',
      });
      showToast('Driving licence uploaded (Demo Verification).', 'success');
    } catch (err) {
      setLicFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Licence upload failed.' });
    } finally {
      setLicSaving(false);
    }
  };

  const handleBookSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!vehicle) return;
    if (vehicle.status === 'Maintenance') {
      setBookingError('This vehicle is currently under maintenance and cannot be booked.');
      return;
    }
    if (!user) {
      navigate(`/login?redirect=${encodeURIComponent(`/vehicles/${vehicle.id}?book=1`)}`);
      return;
    }
    if (user.role !== 'CUSTOMER') {
      setBookingError('Please sign in with a customer account to submit a vehicle booking.');
      return;
    }
    const supportedLocations = vehicle.supportedLocations ?? [];
    if (supportedLocations.length === 0) {
      setBookingError('No pickup locations available for this vehicle.');
      return;
    }
    if (!selectedLocationId || !supportedLocations.some((l) => l.id === selectedLocationId)) {
      setBookingError('Please select a valid pickup location from the available options.');
      return;
    }
    setBookingError(null);
    setSubmittingBooking(true);
    try {
      const res = await apiFetch<{ booking: Booking }>('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: vehicle.id,
          pickupLocationId: selectedLocationId,
          pickupAt: new Date(pickupLocal).toISOString(),
          returnAt: new Date(returnLocal).toISOString(),
          optionalAddonIds: selectedAddonIds,
          applyReferralCredit: availableReferralCredits > 0 && applyReferralCredit,
          notes,
        }),
      });
      navigate(`/checkout/${res.booking.id}`);
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Could not submit booking.');
    } finally {
      setSubmittingBooking(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="h-96 bg-slate-200/70 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !vehicle) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-900">Vehicle Not Found</h1>
        <p className="mt-2 text-sm text-slate-600">{error ?? 'The requested vehicle could not be loaded.'}</p>
        <Link to="/vehicles" className="mt-6 inline-block px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg">
          Back to Vehicles
        </Link>
      </div>
    );
  }

  const compared = isCompared(vehicle.id);
  const saved = isFavourite(vehicle.id);
  const supportedLocations = vehicle.supportedLocations ?? [];
  const selectedLocation =
    supportedLocations.find((l) => l.id === selectedLocationId) ?? supportedLocations[0] ?? null;

  const licenceStatusDisplay = !licence
    ? 'Not Uploaded'
    : licence.status === 'Pending'
      ? 'Pending Verification'
      : licence.status;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/vehicles" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-blue-700">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Vehicle Catalogue
        </Link>

        <div className="flex items-center gap-2">
          {vehicle.status !== 'Maintenance' && (
            <button
              type="button"
              onClick={() => toggleCompare(vehicle.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                compared
                  ? 'bg-blue-50 border-blue-300 text-blue-800'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Scale className="w-3.5 h-3.5" aria-hidden="true" />
              {compared ? 'Added to Compare' : 'Compare Vehicle'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void toggleFavourite(vehicle.id);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
              saved
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${saved ? 'fill-rose-600 text-rose-600' : ''}`} aria-hidden="true" />
            {saved ? 'Favourited' : 'Save Vehicle'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Photos + Details + Alternatives */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="aspect-[16/10] bg-slate-100">
              <img
                src={vehicle.images[selectedImage] ?? vehicle.images[0]}
                alt={`${vehicle.name} view ${selectedImage + 1}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            {vehicle.images.length > 1 && (
              <div className="p-3 border-t border-slate-100 flex items-center gap-3 overflow-x-auto">
                {vehicle.images.map((img, i) => (
                  <button
                    key={img + i}
                    type="button"
                    onClick={() => setSelectedImage(i)}
                    className={`w-24 h-16 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                      selectedImage === i ? 'border-blue-700' : 'border-transparent opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={img} alt={`${vehicle.name} thumbnail ${i + 1}`} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  {vehicle.brand} · {formatVehicleModelVariant(vehicle.model, vehicle.variant)} · {vehicle.year} · Reg {vehicle.registrationNumber}
                </p>
                <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-slate-900">{vehicle.name}</h1>
                <a
                  href="#reviews"
                  className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-blue-700"
                >
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                  <span className="tabular-nums">
                    {vehicle.reviewCount && vehicle.reviewCount > 0
                      ? `${vehicle.averageRating?.toFixed(1)} (${vehicle.reviewCount} customer review${vehicle.reviewCount === 1 ? '' : 's'})`
                      : 'New listing · Read or add review'}
                  </span>
                </a>
              </div>
              <StatusBadge status={vehicle.status} />
            </div>

            <p className="mt-4 text-sm text-slate-700 leading-relaxed">{vehicle.description}</p>

            <div className="mt-6 pt-6 border-t border-slate-100">
              <h2 className="text-base font-semibold text-slate-900">Technical Specifications</h2>
              <dl className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Category</dt>
                  <dd className="font-medium text-slate-900">{vehicle.categoryName ?? vehicle.categorySlug}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Fuel / Powertrain</dt>
                  <dd className="font-medium text-slate-900">{vehicle.fuelType}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Transmission</dt>
                  <dd className="font-medium text-slate-900">{vehicle.transmission}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Seating Capacity</dt>
                  <dd className="font-medium text-slate-900 tabular-nums">{vehicle.seatingCapacity} Passengers</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Engine / Battery</dt>
                  <dd className="font-medium text-slate-900">{vehicle.specs.engineOrBattery}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Mileage / Range</dt>
                  <dd className="font-medium text-slate-900">{vehicle.mileageKmplOrRange}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Safety</dt>
                  <dd className="font-medium text-slate-900">{vehicle.specs.airbags}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Luggage / Boot</dt>
                  <dd className="font-medium text-slate-900">
                    {formatLuggageLabel(vehicle.luggageCapacity)
                      ? `${formatLuggageLabel(vehicle.luggageCapacity)} (${vehicle.specs.bootSpace})`
                      : vehicle.specs.bootSpace}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Features</dt>
                  <dd className="font-medium text-slate-900">
                    {[vehicle.specs.ac ? 'AC' : null, vehicle.specs.gps ? 'GPS' : null, vehicle.specs.abs ? 'ABS' : null]
                      .filter(Boolean)
                      .join(' · ') || 'Standard'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">Cancellation Policy &amp; Hub Rules</h2>
            <ul className="space-y-2 text-xs text-slate-600 leading-relaxed">
              <li>
                <strong className="text-slate-900">Free Cancellation:</strong> Cancel any Pending or Approved booking before pickup handover directly from your Customer Dashboard at zero fee.
              </li>
              <li>
                <strong className="text-slate-900">Refundable Deposit:</strong> 100% of the {formatINR(vehicle.securityDeposit)} security deposit is refundable upon clean return and hub inspection clearance.
              </li>
              <li>
                <strong className="text-slate-900">Return Grace Period:</strong> Includes a 1-hour return grace period; late fees apply thereafter at 15% of daily rate per hour.
              </li>
              <li>
                <strong className="text-slate-900">Return Hub Policy:</strong> Return Hub: Same as Pickup Hub — vehicles must be returned to the pickup hub selected during booking.
              </li>
            </ul>
          </div>

          <PriceTrendChart
            vehicleName={vehicle.name}
            points={priceHistory?.points ?? []}
            summary={priceHistory?.summary ?? null}
            loading={priceHistoryLoading}
            error={priceHistoryError}
          />

          <div id="reviews">
            <CustomerReviews vehicleId={vehicle.id} vehicleName={vehicle.name} />
          </div>

          {/* Availability Alternatives Panel when unavailable */}
          {availResult && !availResult.available && availResult.alternatives && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div>
                <h2 className="text-base font-bold text-slate-900">Available Alternatives for Your Dates</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  This vehicle is unavailable for your selected schedule. Explore ready-to-book vehicles below.
                </p>
              </div>

              {[
                { title: 'Similar Vehicles in Same Category', list: availResult.alternatives.sameCategory },
                { title: 'Available Within Similar Budget', list: availResult.alternatives.withinBudget },
                { title: 'Ready at Nearby Pickup Hubs', list: availResult.alternatives.otherLocations },
              ].map(
                (group) =>
                  group.list.length > 0 && (
                    <div key={group.title} className="space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        {group.title}
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {group.list.map((alt) => (
                          <Link
                            key={alt.id}
                            to={`/vehicles/${alt.id}?pickupAt=${encodeURIComponent(new Date(pickupLocal).toISOString())}&returnAt=${encodeURIComponent(new Date(returnLocal).toISOString())}`}
                            className="p-3 bg-slate-50 border border-slate-200 rounded-lg hover:border-blue-600 transition-colors flex flex-col justify-between"
                          >
                            <div>
                              <p className="text-xs font-bold text-slate-900 truncate">{alt.name}</p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {alt.fuelType} · {alt.seatingCapacity} Seats · {alt.locationCity}
                              </p>
                            </div>
                            <p className="mt-2 text-xs font-mono font-bold text-blue-700 tabular-nums">
                              {formatINR(alt.pricePerDay)}/day &rarr;
                            </p>
                          </Link>
                        ))}
                      </div>
                    </div>
                  ),
              )}
            </section>
          )}
        </div>

        {/* Right: 4-Step Guided Booking Wizard */}
        <aside
          id="booking-panel"
          ref={bookingSectionRef}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5 scroll-mt-20"
        >
          <div className="flex items-baseline justify-between border-b border-slate-100 pb-4">
            <div>
              <p className="text-xs text-slate-500">Rental Rate</p>
              <p className="text-3xl font-bold text-slate-900 tabular-nums">
                {formatINR(vehicle.pricePerDay)}
                <span className="text-sm font-normal text-slate-500"> / day</span>
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Refundable Deposit</p>
              <p className="text-base font-semibold text-slate-900 tabular-nums">{formatINR(vehicle.securityDeposit)}</p>
            </div>
          </div>

          {vehicle.status === 'Maintenance' ? (
            <div
              role="alert"
              className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-3 text-xs text-amber-950"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-bold text-sm text-amber-950">
                    Under Maintenance — Unavailable for Booking
                  </p>
                  <p className="text-amber-900">
                    This vehicle is currently undergoing scheduled inspection or repair and is
                    automatically filtered out of the booking catalog until maintenance is completed.
                  </p>
                </div>
              </div>
              <Link
                to="/vehicles"
                className="inline-flex items-center justify-center gap-1.5 w-full py-2.5 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
              >
                <span>Browse Available Fleet</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <>
              {/* 4-Step Progress Bar */}
              <nav aria-label="Booking steps" className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { step: 1 as const, label: '1. Dates' },
                    { step: 2 as const, label: '2. Details' },
                    { step: 3 as const, label: '3. Licence' },
                    { step: 4 as const, label: '4. Confirm' },
                  ] as const
                ).map((s) => {
                  const active = bookingStep === s.step;
                  const completed = bookingStep > s.step;
                  return (
                    <button
                      key={s.step}
                      type="button"
                      onClick={() => setBookingStep(s.step)}
                      aria-current={active ? 'step' : undefined}
                      className={`py-2 px-1.5 text-[11px] font-semibold rounded-lg border text-center transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-700 text-white border-blue-700'
                          : completed
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </nav>

              <form onSubmit={handleBookSubmit} className="space-y-4">
            {/* STEP 1: Dates & Pickup Location */}
            {bookingStep === 1 && (
              <div className="space-y-4">
                <div>
                  <label htmlFor="detail-pickup-location" className="block text-xs font-semibold text-slate-700 mb-1">
                    Pickup Location
                  </label>
                  {supportedLocations.length === 0 ? (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg p-3"
                    >
                      <MapPin className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <p className="font-semibold">No pickup locations available for this vehicle.</p>
                        <p className="mt-0.5 text-red-700">
                          This vehicle currently has no active pickup hub assigned by the fleet administrator.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <select
                        id="detail-pickup-location"
                        required
                        value={selectedLocationId}
                        onChange={(e) => setSelectedLocationId(e.target.value)}
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
                      >
                        {supportedLocations.map((loc) => (
                          <option key={loc.id} value={loc.id}>
                            {loc.name}
                          </option>
                        ))}
                      </select>
                      {selectedLocation && (
                        <div className="flex items-start gap-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
                          <MapPin className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                          <div className="space-y-1 flex-1 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="font-semibold text-slate-900">{selectedLocation.name}</p>
                                {selectedLocation.hubCode && (
                                  <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-white border border-slate-200 text-slate-700 rounded">
                                    {selectedLocation.hubCode}
                                  </span>
                                )}
                                {selectedLocation.isDemo && (
                                  <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 border border-amber-200 text-amber-800 rounded">
                                    Demo Hub
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => setHubMapOpen(true)}
                                className="text-[11px] font-semibold text-blue-700 hover:text-blue-900 underline cursor-pointer"
                              >
                                View Hub on Map
                              </button>
                            </div>
                            <p className="text-slate-600">{selectedLocation.address}</p>
                            <p className="text-slate-500">
                              {selectedLocation.district && selectedLocation.district !== selectedLocation.city
                                ? `${selectedLocation.district} · `
                                : ''}
                              {selectedLocation.city}
                              {selectedLocation.state ? `, ${selectedLocation.state}` : ''}
                              {selectedLocation.pinCode ? ` · PIN ${selectedLocation.pinCode}` : ''}
                            </p>
                            <p className="text-slate-500">
                              {selectedLocation.hours} · {selectedLocation.phone}
                            </p>
                            {selectedLocation.availableVehicleCategories &&
                              selectedLocation.availableVehicleCategories.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  {selectedLocation.availableVehicleCategories.map((cat) => (
                                    <span
                                      key={cat}
                                      className="px-1.5 py-0.5 text-[10px] font-medium uppercase bg-white border border-slate-200 text-slate-600 rounded"
                                    >
                                      {cat}
                                    </span>
                                  ))}
                                </div>
                              )}
                            <p className="text-[11px] font-medium text-blue-800 pt-0.5">
                              Return Hub: Same as Pickup Hub ({selectedLocation.name})
                            </p>
                          </div>
                        </div>
                      )}
                      {selectedLocation && (
                        <>
                          <HubGpsDistanceCard
                            hub={selectedLocation}
                            userCoords={userGpsCoords}
                            onUserCoordsDetected={setUserGpsCoords}
                            travelMode={routeTravelMode}
                            onTravelModeChange={setRouteTravelMode}
                          />
                          <MapsGroundingAssistant
                            hub={selectedLocation}
                            fuelType={vehicle.fuelType}
                            vehicleName={vehicle.name}
                          />
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <p className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Select Rental Dates &amp; Times
                  </p>
                  <BookingCalendarPicker
                    pickupLocal={pickupLocal}
                    returnLocal={returnLocal}
                    bookedWindows={vehicle.bookedWindows}
                    openingTime={selectedLocation?.openingTime}
                    closingTime={selectedLocation?.closingTime}
                    onChangeRange={handleCalendarRangeChange}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    void checkAvailability();
                  }}
                  disabled={checkingAvail}
                  className="w-full py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer"
                >
                  {checkingAvail ? 'Checking Schedule & FairFare...' : 'Check Real-Time Availability & FairFare'}
                </button>

                {availResult && (
                  <div
                    className={`p-3.5 rounded-lg border text-xs ${
                      availResult.available
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-red-50 border-red-200 text-red-900'
                    }`}
                  >
                    <div className="flex items-start gap-2 font-medium">
                      {availResult.available ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      <span>{availResult.message}</span>
                    </div>

                    {!availResult.available && availResult.availableSlots.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-red-200 space-y-1.5">
                        <p className="font-semibold text-red-950 flex items-center gap-1.5">
                          <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                          Next Available Time Slots for This Vehicle:
                        </p>
                        <div className="flex flex-col gap-1.5">
                          {availResult.availableSlots.map((slot) => (
                            <button
                              key={slot.pickupAt}
                              type="button"
                              onClick={() => handlePickSuggestedSlot(slot)}
                              className="text-left px-2.5 py-1.5 bg-white border border-red-200 hover:border-blue-600 rounded text-[11px] font-medium text-slate-900 cursor-pointer"
                            >
                              Use Slot: {slot.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  disabled={checkingAvail || availResult?.available === false || supportedLocations.length === 0 || !selectedLocationId}
                  onClick={() => {
                    void handleContinueFromDates();
                  }}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <span>Next: Customer Details</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* STEP 2: Customer Details */}
            {bookingStep === 2 && (
              <div className="space-y-4">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                  <p className="font-semibold text-slate-900">Step 2 of 4 · Customer Details</p>
                  <p className="text-slate-600 mt-0.5">
                    Verify the driver contact details to be attached to your Digital Pickup Passport and booking receipt.
                  </p>
                </div>

                {!user ? (
                  <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg space-y-3 text-xs text-blue-950">
                    <p className="font-semibold">Customer Account Required for Booking</p>
                    <p>Sign in or register a free PRUVO account so your reservation, driving licence, and simulated receipt are saved in your dashboard.</p>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        to={`/login?redirect=${encodeURIComponent(`/vehicles/${vehicle.id}?book=1`)}`}
                        className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                      >
                        Sign In to Continue
                      </Link>
                      <Link
                        to={`/register?redirect=${encodeURIComponent(`/vehicles/${vehicle.id}?book=1`)}`}
                        className="px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                      >
                        Create Customer Account
                      </Link>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <label htmlFor="book-cust-name" className="block text-xs font-semibold text-slate-700 mb-1">
                        Full Name
                      </label>
                      <input
                        id="book-cust-name"
                        type="text"
                        value={custName}
                        onChange={(e) => setCustName(e.target.value)}
                        className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="book-cust-email" className="block text-xs font-semibold text-slate-700 mb-1">
                        Email Address
                      </label>
                      <input
                        id="book-cust-email"
                        type="email"
                        value={custEmail}
                        onChange={(e) => setCustEmail(e.target.value)}
                        className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="book-cust-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                        Mobile Number
                      </label>
                      <input
                        id="book-cust-phone"
                        type="tel"
                        value={custPhone}
                        onChange={(e) => setCustPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </>
                )}

                {customerDetailsError && (
                  <p role="alert" className="p-2.5 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">
                    {customerDetailsError}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setBookingStep(1)}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    &larr; Back
                  </button>
                  <button
                    type="button"
                    disabled={savingCustomerDetails}
                    onClick={() => {
                      if (!user) {
                        setBookingStep(3);
                      } else {
                        void handleContinueFromCustomerDetails();
                      }
                    }}
                    className="px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <span>{savingCustomerDetails ? 'Saving...' : 'Next: Licence Upload'}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: Driving Licence Upload (DEMO VERIFICATION) */}
            {bookingStep === 3 && (
              <div className="space-y-4">
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-amber-950 uppercase tracking-wide">
                      DEMO VERIFICATION · Driving Licence
                    </span>
                    <StatusBadge status={licenceStatusDisplay} />
                  </div>
                  <p className="text-amber-900 leading-relaxed">
                    Simulated document verification only — no real government Parivahan / RTO API is used. Accepted formats: JPG, PNG, WebP, or PDF.
                  </p>
                </div>

                {user?.role === 'CUSTOMER' ? (
                  <div className="space-y-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label htmlFor="flow-lic-num" className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Licence Number
                        </label>
                        <input
                          id="flow-lic-num"
                          type="text"
                          value={licenceNumber}
                          onChange={(e) => setLicenceNumber(e.target.value)}
                          placeholder="KA03 20210012345"
                          className="w-full h-9 px-2.5 text-xs font-mono uppercase bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label htmlFor="flow-lic-state" className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Issuing State / RTO
                        </label>
                        <input
                          id="flow-lic-state"
                          type="text"
                          value={issuingState}
                          onChange={(e) => setIssuingState(e.target.value)}
                          placeholder="Karnataka (KA-03)"
                          className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                      <div>
                        <label htmlFor="flow-lic-exp" className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Expiry Date
                        </label>
                        <input
                          id="flow-lic-exp"
                          type="date"
                          value={expiryDate}
                          onChange={(e) => setExpiryDate(e.target.value)}
                          className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="flow-lic-file"
                          className="flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-semibold text-blue-700 bg-white border border-dashed border-blue-400 rounded-lg hover:bg-blue-50 cursor-pointer truncate"
                        >
                          <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{licDocName || 'Upload Image / PDF'}</span>
                        </label>
                        <input
                          id="flow-lic-file"
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf"
                          onChange={handleLicenceFileChange}
                          className="sr-only"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      {licence?.documentPath ? (
                        <a
                          href={`/api/files/licence/${user.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                          View Uploaded File
                        </a>
                      ) : (
                        <Link to="/profile#kyc" className="text-[11px] font-semibold text-blue-700 hover:underline">
                          Open Full KYC Center &rarr;
                        </Link>
                      )}
                      <button
                        type="button"
                        disabled={licSaving}
                        onClick={() => {
                          void handleUploadLicenceInFlow();
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        {licSaving ? 'Uploading...' : 'Save Licence (Demo)'}
                      </button>
                    </div>

                    {licFeedback && (
                      <p
                        className={`p-2 rounded text-[11px] border ${
                          licFeedback.type === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-red-50 border-red-200 text-red-800'
                        }`}
                      >
                        {licFeedback.text}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-600 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    Sign in as a customer in Step 2 or Step 4 to upload your driving licence image or PDF.
                  </p>
                )}

                {kycSummary && !kycSummary.isKycApproved && (
                  <p className="text-[11px] text-slate-600">
                    Overall KYC Status: <strong>{kycSummary.overallStatus}</strong> · Bookings can be submitted now and approved by hub admin before pickup.
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setBookingStep(2)}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    &larr; Back
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookingStep(4)}
                    className="px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Next: Price Breakdown</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 4: FairFare Price Breakdown & Confirm Booking */}
            {bookingStep === 4 && (
              <div className="space-y-4">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
                  <p className="font-semibold text-slate-900">
                    Step 4 of 4 · Review &amp; Confirm Booking
                  </p>
                  <p className="text-slate-600">
                    Pickup Hub: <strong className="text-slate-900">{selectedLocation?.name ?? 'PRUVO Hub'}</strong>
                  </p>
                  <p className="text-slate-600">
                    Return Hub: <strong className="text-slate-900">Same as Pickup Hub ({selectedLocation?.name ?? 'PRUVO Hub'})</strong>
                  </p>
                  <p className="text-slate-600">
                    Schedule: {new Date(pickupLocal).toLocaleString('en-IN')} &rarr; {new Date(returnLocal).toLocaleString('en-IN')}
                  </p>
                </div>

                {availResult?.breakdown && (
                  <FairFareCard
                    breakdown={availResult.breakdown}
                    selectedAddonIds={selectedAddonIds}
                    onToggleAddon={handleToggleAddon}
                    availableReferralCredits={availableReferralCredits}
                    rewardPerReferral={rewardPerReferral}
                    applyReferralCredit={applyReferralCredit}
                    onToggleReferralCredit={handleToggleReferralCredit}
                  />
                )}

                <div>
                  <label htmlFor="detail-notes" className="block text-xs font-semibold text-slate-700 mb-1">
                    Trip Notes (Optional)
                  </label>
                  <input
                    id="detail-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Highway trip, morning pickup"
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                {bookingError && (
                  <div className="p-3 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">
                    {bookingError}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBookingStep(3)}
                    className="px-4 py-3 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 shrink-0 cursor-pointer"
                  >
                    &larr; Back
                  </button>
                  <button
                    type="submit"
                    disabled={
                      submittingBooking ||
                      availResult?.available === false ||
                      supportedLocations.length === 0 ||
                      !selectedLocationId
                    }
                    className="flex-1 py-3 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {submittingBooking
                      ? 'Confirming Booking...'
                      : user
                        ? 'Confirm Booking & Pay (Demo)'
                        : 'Sign In to Confirm Booking'}
                  </button>
                </div>
              </div>
            )}
              </form>
            </>
          )}

          <p className="flex items-center gap-2 text-xs text-slate-500">
            <Shield className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
            <span>Original driving licence is verified at pickup. 1-hour return grace period included.</span>
          </p>
        </aside>
      </div>
      {hubMapOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/55 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Vehicle Pickup Hubs Map"
        >
          <div className="w-full max-w-5xl bg-white rounded-xl shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-sm font-bold text-slate-900">
                Supported Pickup Hubs for {vehicle.name}
              </h2>
              <button
                type="button"
                onClick={() => setHubMapOpen(false)}
                aria-label="Close pickup hubs map"
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="p-4">
              <IndiaHubMap
                hubs={supportedLocations}
                selectedHubId={selectedLocation?.id ?? null}
                compact
                selectActionLabel="Use This Pickup Hub"
                onSelectHub={(hub) => {
                  setSelectedLocationId(hub.id);
                  setHubMapOpen(false);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

