import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bike,
  Building2,
  Bus,
  Car,
  ChevronDown,
  Clock,
  Compass,
  Crown,
  FileCheck2,
  Gauge,
  MapPin,
  ReceiptIndianRupee,
  ShieldCheck,
  Sparkles,
  Star,
  X,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useToast } from '../context/ToastContext.tsx';
import { validateBookingDates, validateEmail, validateIndianPhone } from '../shared/validation.ts';
import type { RentalLocation, Vehicle, VehicleCategory } from '../shared/types.ts';
import { buildVehicleBrowseQueryParams } from '../shared/locationSelection.ts';
import { VehicleCard } from '../components/VehicleCard.tsx';
import { PickupLocationDropdown } from '../components/PickupLocationDropdown.tsx';
import { IndiaHubMap } from '../components/IndiaHubMap.tsx';

const HERO_IMAGE = '/src/assets/images/hero_driveease_fleet_1795184661272.jpg';

const FAQS = [
  {
    q: 'How does vehicle pickup and return work?',
    a: 'PRUVO operates active self-drive pickup hubs across supported cities in India. Vehicles are collected from and returned to your selected hub after identity and driving licence verification.',
  },
  {
    q: 'What documents are required before driving?',
    a: 'You need an active PRUVO customer account along with Aadhaar Card and Driving Licence uploaded in your My Documents / KYC section. Our hub team also verifies your physical driving licence at handover.',
  },
  {
    q: 'How do refundable security deposits work?',
    a: 'Each vehicle displays its refundable security deposit upfront in the FairFare breakdown. Deposits are 100% refundable upon safe on-time return of the vehicle and hub handover clearance.',
  },
  {
    q: 'How are late returns calculated?',
    a: 'Returns include a 1-hour grace window beyond your scheduled return time. After the grace period, late fees are calculated transparently at 15% of the daily rental rate per chargeable hour.',
  },
  {
    q: 'What is the PRUVO booking cancellation policy?',
    a: 'Customers can cancel any Pending or Approved booking free of charge directly from their dashboard before pickup handover begins, triggering automatic refund processing for any completed simulated payments.',
  },
  {
    q: 'How does PRUVO SmartFit AI recommend vehicles?',
    a: 'Our explainable weighted scoring engine evaluates your trip purpose, daily budget, passenger count, luggage tier, EV/fuel preference, transmission, pickup hub, and live schedule availability to rank your top 3 matches.',
  },
  {
    q: 'What should I know about EV charging and range?',
    a: 'Electric vehicles leave the hub charged to 80–100% and include fast-charging compatibility details and estimated real-world range in the vehicle specifications so you can plan highway or city legs confidently.',
  },
  {
    q: 'What is the step-by-step booking process?',
    a: '1) Search dates & pickup hub or run SmartFit AI, 2) Check real-time availability and FairFare breakdown, 3) Upload your Aadhaar & Driving Licence in Profile, 4) Submit your booking and complete checkout, then confirm your Digital Pickup Passport at the hub.',
  },
];

function getDefaultDates() {
  const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
  start.setMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 2 * 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmtDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fmtTime = (d: Date) => `${pad(d.getHours())}:00`;
  return {
    pickupDate: fmtDate(start),
    pickupTime: fmtTime(start),
    returnDate: fmtDate(end),
    returnTime: fmtTime(end),
  };
}

function getCategoryIcon(slug: string) {
  switch (slug) {
    case 'suvs':
      return Compass;
    case 'electric':
      return Zap;
    case 'luxury':
      return Crown;
    case 'bikes':
      return Bike;
    case 'scooters':
      return Gauge;
    case 'vans':
      return Bus;
    default:
      return Car;
  }
}

export function HomePage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const defaults = getDefaultDates();

  const [locations, setLocations] = useState<RentalLocation[]>([]);
  const [categories, setCategories] = useState<VehicleCategory[]>([]);
  const [featured, setFeatured] = useState<Vehicle[]>([]);
  const [loadingFleet, setLoadingFleet] = useState(true);

  const [pickupLocation, setPickupLocation] = useState('all');
  const [pickupState, setPickupState] = useState('all');
  const [pickupCity, setPickupCity] = useState('all');
  const [pickupDate, setPickupDate] = useState(defaults.pickupDate);
  const [pickupTime, setPickupTime] = useState(defaults.pickupTime);
  const [returnDate, setReturnDate] = useState(defaults.returnDate);
  const [returnTime, setReturnTime] = useState(defaults.returnTime);
  const [categorySlug, setCategorySlug] = useState('all');
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hubMapOpen, setHubMapOpen] = useState(false);

  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactStatus, setContactStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [contactBusy, setContactBusy] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{ locations: RentalLocation[] }>('/api/locations'),
      apiFetch<{ categories: VehicleCategory[] }>('/api/categories'),
      apiFetch<{ vehicles: Vehicle[] }>('/api/vehicles?featured=1&limit=6'),
    ])
      .then(([locRes, catRes, vehRes]) => {
        if (!active) return;
        setLocations(locRes.locations);
        setCategories(catRes.categories);
        setFeatured(vehRes.vehicles);
      })
      .catch(() => {
        // handled cleanly with empty state
      })
      .finally(() => {
        if (active) setLoadingFleet(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    if (!pickupDate || !pickupTime || !returnDate || !returnTime) {
      setSearchError('Please select pickup date, pickup time, return date, and return time.');
      return;
    }

    const pickupLocalDate = new Date(`${pickupDate}T${pickupTime}`);
    const returnLocalDate = new Date(`${returnDate}T${returnTime}`);
    if (Number.isNaN(pickupLocalDate.getTime()) || Number.isNaN(returnLocalDate.getTime())) {
      setSearchError('Please enter valid pickup and return dates and times.');
      return;
    }

    const todayMidnight = new Date();
    todayMidnight.setHours(0, 0, 0, 0);
    const pickupDayMidnight = new Date(`${pickupDate}T00:00:00`);
    if (pickupDayMidnight < todayMidnight) {
      setSearchError('Pickup date cannot be in the past.');
      return;
    }

    if (returnDate < pickupDate) {
      setSearchError('Return date cannot be before pickup date.');
      return;
    }

    if (returnDate === pickupDate && returnTime <= pickupTime) {
      setSearchError('When pickup and return are on the same day, return time must be later than pickup time.');
      return;
    }

    const bookingCheck = validateBookingDates(pickupLocalDate.toISOString(), returnLocalDate.toISOString());
    if (!bookingCheck.valid) {
      setSearchError(bookingCheck.error ?? 'Please choose valid future pickup and return times.');
      return;
    }

    const params = buildVehicleBrowseQueryParams({
      state: pickupState,
      city: pickupCity,
      locationId: pickupLocation,
      categorySlug,
      pickupAt: pickupLocalDate.toISOString(),
      returnAt: returnLocalDate.toISOString(),
    });
    navigate(`/vehicles?${params.toString()}`);
  };

  const handleContactSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setContactStatus(null);

    if (contactName.trim().length < 2) {
      setContactStatus({ type: 'error', text: 'Please enter your full name (at least 2 characters).' });
      return;
    }
    const emailCheck = validateEmail(contactEmail);
    if (!emailCheck.valid) {
      setContactStatus({ type: 'error', text: emailCheck.error ?? 'Enter a valid email address.' });
      return;
    }
    if (contactPhone.trim()) {
      const phoneCheck = validateIndianPhone(contactPhone);
      if (!phoneCheck.valid) {
        setContactStatus({ type: 'error', text: phoneCheck.error ?? 'Enter a valid Indian mobile number.' });
        return;
      }
    }
    if (contactSubject.trim().length < 3) {
      setContactStatus({ type: 'error', text: 'Please enter a brief subject (at least 3 characters).' });
      return;
    }
    if (contactMessage.trim().length < 10) {
      setContactStatus({ type: 'error', text: 'Please enter a detailed message (at least 10 characters).' });
      return;
    }

    setContactBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/contact', {
        method: 'POST',
        body: JSON.stringify({
          name: contactName.trim(),
          email: contactEmail.trim(),
          phone: contactPhone.trim(),
          subject: contactSubject.trim(),
          message: contactMessage.trim(),
        }),
      });
      setContactStatus({ type: 'success', text: `✓ ${res.message}` });
      showToast(`✓ ${res.message}`, 'success');
      setContactName('');
      setContactEmail('');
      setContactPhone('');
      setContactSubject('');
      setContactMessage('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send inquiry.';
      setContactStatus({ type: 'error', text: msg });
      showToast(msg, 'error');
    } finally {
      setContactBusy(false);
    }
  };

  const handleOpenSmartFitWithSearch = () => {
    setSearchError(null);
    let pickupIso: string | undefined;
    let returnIso: string | undefined;
    if (pickupDate && pickupTime && returnDate && returnTime) {
      const pDate = new Date(`${pickupDate}T${pickupTime}`);
      const rDate = new Date(`${returnDate}T${returnTime}`);
      if (!Number.isNaN(pDate.getTime()) && !Number.isNaN(rDate.getTime()) && rDate > pDate) {
        pickupIso = pDate.toISOString();
        returnIso = rDate.toISOString();
      }
    }
    const params = buildVehicleBrowseQueryParams({
      state: pickupState,
      city: pickupCity,
      locationId: pickupLocation,
      categorySlug,
      pickupAt: pickupIso,
      returnAt: returnIso,
    });
    const qs = params.toString();
    navigate(qs ? `/find-my-ride?${qs}` : '/find-my-ride');
  };

  return (
    <div>
      {/* Hero Section */}
      <section className="relative bg-slate-950 text-white overflow-hidden">
        <img
          src={HERO_IMAGE}
          alt="PRUVO luxury SUV and electric sedan parked at a modern mobility hub"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/70 to-slate-950/30"
          aria-hidden="true"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24">
          <div className="max-w-2xl">
            <p className="text-xs sm:text-sm font-semibold uppercase tracking-widest text-blue-300">
              PRUVO SELF-DRIVE MOBILITY
            </p>
            <h1
              className="mt-3 font-bold tracking-tight text-white leading-[1.1]"
              style={{ fontSize: 'clamp(2.25rem, 4.5vw, 3.75rem)', textWrap: 'balance' }}
            >
              Your Journey. Your Choice.
            </h1>
            <p className="mt-4 text-lg text-slate-200 leading-relaxed max-w-xl">
              Discover, compare and book your perfect ride with PRUVO.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to="/vehicles"
                className="px-6 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-600 rounded-lg transition-colors whitespace-nowrap"
              >
                Explore Vehicles
              </Link>
              <Link
                to="/find-my-ride"
                className="px-6 py-3 text-sm font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/25 rounded-lg transition-colors whitespace-nowrap"
              >
                Find My Perfect Ride
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Vehicle Search Panel */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-10 relative z-10">
        <form
          onSubmit={handleSearch}
          noValidate
          className="bg-white border border-slate-200 rounded-xl shadow-md p-5 lg:p-6 space-y-4"
          aria-label="Vehicle availability search"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-3 min-w-0">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label htmlFor="home-location" className="block text-xs font-semibold text-slate-700">
                  Pickup Location
                </label>
                <button
                  type="button"
                  onClick={() => setHubMapOpen(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                >
                  <MapPin className="w-3 h-3" aria-hidden="true" />
                  <span>India Hub Map</span>
                </button>
              </div>
              <PickupLocationDropdown
                id="home-location"
                value={pickupLocation}
                stateValue={pickupState}
                cityValue={pickupCity}
                initialLocations={locations}
                onChange={(next) => {
                  setPickupLocation(next.locationId);
                  setPickupState(next.state);
                  setPickupCity(next.city);
                  setSearchError(null);
                }}
              />
            </div>

            <div className="lg:col-span-3 grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="home-pickup-date" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Pickup Date
                </label>
                <input
                  id="home-pickup-date"
                  type="date"
                  value={pickupDate}
                  onChange={(e) => {
                    setPickupDate(e.target.value);
                    setSearchError(null);
                  }}
                  className="w-full h-11 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="home-pickup-time" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Pickup Time
                </label>
                <input
                  id="home-pickup-time"
                  type="time"
                  value={pickupTime}
                  onChange={(e) => {
                    setPickupTime(e.target.value);
                    setSearchError(null);
                  }}
                  className="w-full h-11 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
            </div>

            <div className="lg:col-span-3 grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="home-return-date" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Return Date
                </label>
                <input
                  id="home-return-date"
                  type="date"
                  value={returnDate}
                  onChange={(e) => {
                    setReturnDate(e.target.value);
                    setSearchError(null);
                  }}
                  className="w-full h-11 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="home-return-time" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Return Time
                </label>
                <input
                  id="home-return-time"
                  type="time"
                  value={returnTime}
                  onChange={(e) => {
                    setReturnTime(e.target.value);
                    setSearchError(null);
                  }}
                  className="w-full h-11 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
            </div>

            <div className="lg:col-span-3 min-w-0">
              <label htmlFor="home-category" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Vehicle Category
              </label>
              <select
                id="home-category"
                value={categorySlug}
                onChange={(e) => setCategorySlug(e.target.value)}
                className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-2 focus:outline-blue-700"
              >
                <option value="all">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.slug}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-slate-100">
            <p className="text-xs text-slate-500">
              Pan-India active self-drive pickup hubs · Instant availability filtering
            </p>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="submit"
                className="flex-1 sm:flex-none h-10 px-5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Explore Vehicles
              </button>
              <button
                type="button"
                onClick={handleOpenSmartFitWithSearch}
                className="flex-1 sm:flex-none h-10 px-4 text-xs sm:text-sm font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Find My Perfect Ride
              </button>
            </div>
          </div>

          {searchError && (
            <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {searchError}
            </p>
          )}
        </form>
      </section>

      {/* Trust Indicators Strip */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6" aria-label="PRUVO trust guarantees">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              icon: Building2,
              title: loadingFleet && locations.length === 0 ? 'Pan-India Pickup Hubs' : `${locations.length} Active Pickup Hubs`,
              desc: 'Inspected pickups & same-hub returns across active Indian stations',
            },
            {
              icon: ReceiptIndianRupee,
              title: 'FairFare GST Inclusive',
              desc: '18% GST & refundable deposits itemized upfront with zero surprise surcharges',
            },
            {
              icon: ShieldCheck,
              title: 'Free Pre-Handover Cancel',
              desc: 'Cancel Pending or Approved bookings at zero fee before vehicle handover',
            },
            {
              icon: FileCheck2,
              title: 'Digital Pickup Passport',
              desc: 'Joint before-and-after odometer, fuel & accessories log at every handover',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="bg-white border border-slate-200 rounded-xl px-4 py-3.5 flex items-start gap-3"
              >
                <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4 text-blue-700" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-xs font-bold text-slate-900">{item.title}</h2>
                  <p className="mt-0.5 text-[11px] text-slate-600 leading-snug">{item.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Popular Vehicle Categories */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">Popular Vehicle Categories</h2>
            <p className="mt-1 text-sm text-slate-600">
              Select a vehicle class tailored for city errands, highway road trips, or group travel.
            </p>
          </div>
          <Link to="/vehicles" className="text-sm font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap">
            Browse full fleet &rarr;
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {categories.slice(0, 7).map((cat, idx) => {
            const Icon = getCategoryIcon(cat.slug);
            const totalUnits = cat.vehicleCount ?? 0;
            const readyUnits = cat.availableVehicleCount ?? 0;
            return (
              <Link
                key={cat.id}
                to={`/vehicles?category=${encodeURIComponent(cat.slug)}`}
                className={`p-5 bg-white border border-slate-200 rounded-xl hover:border-blue-600 transition-colors flex flex-col justify-between group ${
                  idx === 0 ? 'sm:col-span-2 lg:col-span-2' : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 group-hover:bg-blue-50 flex items-center justify-center transition-colors">
                      <Icon className="w-4 h-4 text-blue-700" aria-hidden="true" />
                    </div>
                    <span className="text-[11px] font-mono font-semibold text-slate-600 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-md tabular-nums">
                      {readyUnits} ready · {totalUnits} total
                    </span>
                  </div>
                  <h3 className="mt-3 text-lg font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                    {cat.name}
                  </h3>
                  <p className="mt-1 text-sm text-slate-600 leading-relaxed">{cat.description}</p>
                </div>
                <span className="mt-4 text-xs font-semibold text-blue-700">Explore {cat.name} &rarr;</span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Featured Vehicles */}
      <section className="bg-white border-y border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">Featured Vehicles</h2>
              <p className="mt-1 text-sm text-slate-600">
                Live inventory from our SQLite fleet database, inspected and ready for pickup.
              </p>
            </div>
            <Link to="/find-my-ride" className="text-sm font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap">
              Need help choosing? Use PRUVO SmartFit AI &rarr;
            </Link>
          </div>

          {loadingFleet ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-80 bg-slate-100 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : featured.length === 0 ? (
            <p className="text-sm text-slate-600">No featured vehicles available right now.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {featured.map((v) => (
                <VehicleCard key={v.id} vehicle={v} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Pickup Hubs Across India */}
      {locations.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">Pickup Hubs Across India</h2>
              <p className="mt-1 text-sm text-slate-600">
                Choose an active PRUVO station across India with live fleet availability counts.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setHubMapOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                View India Hub Map
              </button>
              <Link to="/vehicles" className="text-sm font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap">
                View all hubs &rarr;
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {locations.map((loc) => (
              <Link
                key={loc.id}
                to={`/vehicles?locationId=${encodeURIComponent(loc.id)}`}
                className="group p-5 bg-white border border-slate-200 rounded-xl hover:border-blue-600 transition-colors flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                      <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                      {loc.state ? `${loc.city}, ${loc.state}` : loc.city}
                    </span>
                    <span className="text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                      {loc.availableVehicleCount ?? loc.vehicleCount ?? 0} available
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {loc.hubCode && (
                      <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded">
                        {loc.hubCode}
                      </span>
                    )}
                    {loc.isDemo && (
                      <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                        Demo
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                    {loc.name}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{loc.address}</p>
                  <p className="text-[11px] text-slate-500">{loc.hours} · {loc.phone}</p>
                </div>
                <span className="mt-4 text-xs font-semibold text-blue-700">
                  Browse {loc.city} fleet &rarr;
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Why Choose PRUVO + How It Works */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5">
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">Why Choose PRUVO</h2>
            <p className="mt-3 text-base text-slate-600 leading-relaxed">
              Engineered for transparent self-drive rentals without hidden surcharges, unverified hosts, or double-booking surprises.
            </p>
            <div className="mt-8 space-y-4">
              <Link
                to="/find-my-ride"
                className="flex items-start gap-4 p-3.5 -mx-3.5 rounded-xl border border-transparent hover:border-blue-200 hover:bg-blue-50/40 transition-colors group"
              >
                <Sparkles className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="text-base font-semibold text-slate-900 group-hover:text-blue-700">
                    PRUVO SmartFit AI Matching
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">Weighted 9-factor scoring matches your trip purpose, budget, passengers, luggage, fuel, and live availability to recommend your top 3 rides.</p>
                  <span className="mt-1.5 inline-block text-xs font-semibold text-blue-700">Launch SmartFit AI &rarr;</span>
                </div>
              </Link>
              <Link
                to="/compare"
                className="flex items-start gap-4 p-3.5 -mx-3.5 rounded-xl border border-transparent hover:border-blue-200 hover:bg-blue-50/40 transition-colors group"
              >
                <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="text-base font-semibold text-slate-900 group-hover:text-blue-700">
                    FairFare Pricing &amp; Side-by-Side Compare
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">Inspect daily rates, multi-day discounts, optional add-ons, security deposits, and late-return rules upfront—and compare up to 3 vehicles side-by-side.</p>
                  <span className="mt-1.5 inline-block text-xs font-semibold text-blue-700">Compare Fleet Side-by-Side &rarr;</span>
                </div>
              </Link>
              <Link
                to="/dashboard"
                className="flex items-start gap-4 p-3.5 -mx-3.5 rounded-xl border border-transparent hover:border-blue-200 hover:bg-blue-50/40 transition-colors group"
              >
                <MapPin className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="text-base font-semibold text-slate-900 group-hover:text-blue-700">
                    Digital Pickup Passport
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">Before-and-after odometer, fuel, exterior/interior condition logs, and inspection photos verified jointly at our pickup hubs.</p>
                  <span className="mt-1.5 inline-block text-xs font-semibold text-blue-700">View Booking Passports &rarr;</span>
                </div>
              </Link>
              <Link
                to="/dashboard"
                className="flex items-start gap-4 p-3.5 -mx-3.5 rounded-xl border border-transparent hover:border-blue-200 hover:bg-blue-50/40 transition-colors group"
              >
                <Clock className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="text-base font-semibold text-slate-900 group-hover:text-blue-700">
                    ReturnGuard Live Trip Tracker
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">Real-time countdown timer, automated return reminders, return hub coordinates, and 1-hour return grace protection.</p>
                  <span className="mt-1.5 inline-block text-xs font-semibold text-blue-700">Open Customer Dashboard &rarr;</span>
                </div>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7 bg-slate-900 text-white rounded-xl p-8 lg:p-10">
            <h2 className="text-2xl font-bold">How It Works</h2>
            <p className="mt-2 text-sm text-slate-300">Four straightforward steps from browsing to hitting the road.</p>
            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-6">
              {[
                {
                  step: '01. Search & AI Match',
                  text: 'Filter by pickup hub, dates, category, and fuel — or let PRUVO SmartFit AI rank vehicles by weighted fit.',
                  to: '/find-my-ride',
                  cta: 'Try SmartFit AI',
                },
                {
                  step: '02. Upload Driving Licence',
                  text: 'Register your customer account and upload your Aadhaar & Indian driving licence for fast hub verification.',
                  to: '/profile#kyc',
                  cta: 'Open KYC & Profile',
                },
                {
                  step: '03. Reserve & Simulate Checkout',
                  text: 'Submit your booking request, review the full INR breakdown, and generate your simulated payment receipt.',
                  to: '/vehicles',
                  cta: 'Browse Vehicles',
                },
                {
                  step: '04. Hub Handover & Return',
                  text: 'Collect your vehicle at the station after ID inspection, enjoy your drive, and receive a final settlement receipt.',
                  to: '/dashboard',
                  cta: 'Go to Dashboard',
                },
              ].map((item) => (
                <Link
                  key={item.step}
                  to={item.to}
                  className="border border-slate-700/80 rounded-lg p-5 bg-slate-800/40 hover:border-blue-500 hover:bg-slate-800/70 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <h3 className="text-base font-semibold text-white">{item.step}</h3>
                    <p className="mt-2 text-sm text-slate-300 leading-relaxed">{item.text}</p>
                  </div>
                  <span className="mt-4 text-xs font-semibold text-blue-300">{item.cta} &rarr;</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Customer Testimonials */}
      <section id="about" className="bg-white border-y border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
                Sample Customer Experiences (Demo Illustrations)
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Illustrative trip scenarios demonstrating how drivers use PRUVO hubs across India. Live verified vehicle reviews appear on each vehicle page.
              </p>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                name: 'Rohan Deshmukh',
                role: 'Software Architect · Pune',
                rating: 5,
                vehicle: 'Mahindra XUV700 AX7',
                tripType: 'Family Hill Trip',
                quote:
                  'Needed a 7-seater for a family trip to Mahabaleshwar. PRUVO SmartFit AI matched the XUV700 within my ₹3,800/day budget and pickup at Koregaon Park took under 10 minutes.',
              },
              {
                name: 'Ananya Krishnan',
                role: 'Product Manager · Bengaluru',
                rating: 5,
                vehicle: 'BYD Seal Executive EV',
                tripType: '4-Day Business Travel',
                quote:
                  'Switched from ride-hailing to the BYD Seal EV for a 4-day client week. The 5% multi-day discount applied automatically and the digital receipt made expense filing effortless.',
              },
              {
                name: 'Vikramaditya Rao',
                role: 'Civil Engineer · Hyderabad',
                rating: 5,
                vehicle: 'Hyundai Creta SX(O)',
                tripType: 'Outstation Site Visit',
                quote:
                  'Having transparent odometer checks at pickup and return gave complete peace of mind. No unexpected charges when we returned the Creta inside the 1-hour grace window.',
              },
            ].map((t) => (
              <blockquote key={t.name} className="p-6 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-0.5" aria-label={`${t.rating} out of 5 stars`}>
                      {Array.from({ length: t.rating }).map((_, idx) => (
                        <Star key={idx} className="w-4 h-4 fill-amber-400 text-amber-400" aria-hidden="true" />
                      ))}
                    </div>
                    <span className="text-[11px] font-medium text-slate-500">{t.tripType}</span>
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">&ldquo;{t.quote}&rdquo;</p>
                </div>
                <footer className="mt-5 pt-4 border-t border-slate-200 space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900">{t.name}</p>
                  <p className="text-xs text-slate-600">{t.vehicle}</p>
                  <p className="text-xs text-slate-500">{t.role}</p>
                </footer>
              </blockquote>
            ))}
          </div>
        </div>
      </section>

      {/* FAQs & Contact */}
      <section id="contact" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-6">
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">Frequently Asked Questions</h2>
            <div className="mt-6 divide-y divide-slate-200 border-y border-slate-200">
              {FAQS.map((faq, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={faq.q} className="py-4">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full flex items-center justify-between gap-4 text-left font-semibold text-slate-900 text-sm sm:text-base cursor-pointer"
                    >
                      <span>{faq.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">{faq.a}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            <h2 className="text-2xl font-bold text-slate-900">Contact Support</h2>
            <p className="mt-1 text-sm text-slate-600">
              Questions about corporate rentals, hub timings, or fleet availability? Send us a note.
            </p>

            <form onSubmit={handleContactSubmit} noValidate className="mt-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="contact-name" className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Priya Nair"
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-2 focus:outline-blue-700"
                  />
                </div>
                <div>
                  <label htmlFor="contact-email" className="block text-xs font-semibold text-slate-700 mb-1">
                    Email Address
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="priya@example.in"
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-2 focus:outline-blue-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="contact-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                    Phone (Optional)
                  </label>
                  <input
                    id="contact-phone"
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-2 focus:outline-blue-700"
                  />
                </div>
                <div>
                  <label htmlFor="contact-subject" className="block text-xs font-semibold text-slate-700 mb-1">
                    Subject
                  </label>
                  <input
                    id="contact-subject"
                    type="text"
                    required
                    value={contactSubject}
                    onChange={(e) => setContactSubject(e.target.value)}
                    placeholder="Group booking inquiry"
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-2 focus:outline-blue-700"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="contact-msg" className="block text-xs font-semibold text-slate-700 mb-1">
                  Message
                </label>
                <textarea
                  id="contact-msg"
                  rows={3}
                  required
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Share your pickup hub, preferred dates, or question..."
                  className="w-full p-3 text-sm border border-slate-300 rounded-lg focus:outline-2 focus:outline-blue-700"
                />
              </div>

              {contactStatus && (
                <div
                  role="status"
                  className={`p-3 text-sm rounded-lg border ${
                    contactStatus.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {contactStatus.text}
                </div>
              )}

              <button
                type="submit"
                disabled={contactBusy}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
              >
                {contactBusy ? 'Sending...' : 'Send Inquiry'}
              </button>
            </form>
          </div>
        </div>
      </section>
      {hubMapOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/55 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="PRUVO India Pickup Hub Map"
        >
          <div className="w-full max-w-5xl bg-white rounded-xl shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-sm font-bold text-slate-900">Select Operational Pickup Hub on Map</h2>
              <button
                type="button"
                onClick={() => setHubMapOpen(false)}
                aria-label="Close India hub map"
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="p-4">
              <IndiaHubMap
                hubs={locations.length > 0 ? locations : undefined}
                selectedHubId={pickupLocation !== 'all' ? pickupLocation : null}
                onSelectHub={(hub) => {
                  setPickupLocation(hub.id);
                  setPickupState(hub.state ?? 'all');
                  setPickupCity(hub.city);
                  setSearchError(null);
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
