import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  BarChart3,
  CalendarCheck,
  Car,
  ClipboardCheck,
  CreditCard,
  KeyRound,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
  TrendingUp,
  Users,
  Wrench,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import type {
  AdminDashboardStats,
  Booking,
  MaintenanceRecord,
  Payment,
  RentalLocation,
  UserPublic,
  Vehicle,
  VehicleCategory,
} from '../../shared/types.ts';
import { AdminOverviewTab } from './AdminOverviewTab.tsx';
import { AdminVehiclesTab } from './AdminVehiclesTab.tsx';
import { AdminCustomersTab, type AdminCustomerRow } from './AdminCustomersTab.tsx';
import { AdminOperationsTab } from './AdminOperationsTab.tsx';
import { AdminFinanceReportsTab } from './AdminFinanceReportsTab.tsx';
import { MaintenanceTracker } from './MaintenanceTracker.tsx';
import { AdminInsightsTab } from './AdminInsightsTab.tsx';
import { AdminInspectionsTab } from './AdminInspectionsTab.tsx';
import { AdminKycTab } from './AdminKycTab.tsx';
import { AdminLocationsTab } from './AdminLocationsTab.tsx';
import { AdminSupportTab } from './AdminSupportTab.tsx';
import { PruvoLogo } from '../../components/PruvoLogo.tsx';

type AdminTab =
  | 'overview'
  | 'vehicles'
  | 'locations'
  | 'customers'
  | 'kyc'
  | 'bookings'
  | 'inspections'
  | 'pickups'
  | 'returns'
  | 'payments'
  | 'maintenance'
  | 'reports'
  | 'insights'
  | 'support';

const NAV_ITEMS: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'vehicles', label: 'Vehicles', icon: Car },
  { id: 'locations', label: 'Pickup Locations', icon: MapPin },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'kyc', label: 'KYC Verification', icon: ShieldCheck },
  { id: 'bookings', label: 'Bookings', icon: CalendarCheck },
  { id: 'inspections', label: 'Inspections', icon: ClipboardCheck },
  { id: 'pickups', label: 'Pickups', icon: KeyRound },
  { id: 'returns', label: 'Returns', icon: RotateCcw },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'maintenance', label: 'Maintenance', icon: Wrench },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'insights', label: 'Fleet Insights', icon: TrendingUp },
  { id: 'support', label: 'Support Inbox', icon: MessageSquare },
];

export function AdminPortalPage() {
  const { user, loading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [recentBookings, setRecentBookings] = useState<Booking[]>([]);
  const [recentCustomers, setRecentCustomers] = useState<UserPublic[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [categories, setCategories] = useState<VehicleCategory[]>([]);
  const [locations, setLocations] = useState<RentalLocation[]>([]);
  const [customers, setCustomers] = useState<AdminCustomerRow[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [maintenance, setMaintenance] = useState<MaintenanceRecord[]>([]);

  const loadAllAdminData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsRes, vehRes, catRes, locRes, custRes, bkgRes, payRes, mntRes] = await Promise.all([
        apiFetch<{ stats: AdminDashboardStats; recentBookings: Booking[]; recentCustomers: UserPublic[] }>('/api/admin/stats'),
        apiFetch<{ vehicles: Vehicle[] }>('/api/admin/vehicles'),
        apiFetch<{ categories: VehicleCategory[] }>('/api/categories'),
        apiFetch<{ locations: RentalLocation[] }>('/api/admin/locations'),
        apiFetch<{ customers: AdminCustomerRow[] }>('/api/admin/customers'),
        apiFetch<{ bookings: Booking[] }>('/api/admin/bookings'),
        apiFetch<{ payments: Payment[] }>('/api/admin/payments'),
        apiFetch<{ records: MaintenanceRecord[] }>('/api/admin/maintenance'),
      ]);
      setStats(statsRes.stats);
      setRecentBookings(statsRes.recentBookings);
      setRecentCustomers(statsRes.recentCustomers);
      setVehicles(vehRes.vehicles);
      setCategories(catRes.categories);
      setLocations(locRes.locations);
      setCustomers(custRes.customers);
      setBookings(bkgRes.bookings);
      setPayments(payRes.payments);
      setMaintenance(mntRes.records);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Admin Portal.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user && user.role === 'ADMIN') {
      void loadAllAdminData();
    }
  }, [user, loadAllAdminData]);

  if (authLoading) {
    return <div className="max-w-7xl mx-auto p-8 text-sm text-slate-500">Verifying PRUVO administrator session...</div>;
  }
  if (!user) {
    return <Navigate to="/login?portal=admin&redirect=/admin" replace />;
  }
  if (user.role !== 'ADMIN') {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-900">Access Restricted</h1>
        <p className="mt-2 text-sm text-slate-600">
          Administrator credentials are required to open the PRUVO Administration Portal.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Sidebar Navigation */}
        <aside className="w-full lg:w-60 shrink-0 bg-slate-900 text-white rounded-xl p-3">
          <div className="px-3 py-3 border-b border-slate-800 mb-2 space-y-2">
            <PruvoLogo variant="light" size="sm" />
            <div>
              <p className="text-[11px] text-blue-300 font-medium">PRUVO Administration</p>
              <p className="text-sm font-bold truncate">{user.fullName}</p>
            </div>
          </div>
          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0" aria-label="Admin sections">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 min-w-0 w-full space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-5 py-3.5">
            <p className="text-xs font-medium text-slate-500">
              PRUVO Administration / <span className="text-slate-900 font-semibold">{NAV_ITEMS.find((i) => i.id === activeTab)?.label}</span>
            </p>
            <button
              type="button"
              onClick={loadAllAdminData}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Refresh Live Data
            </button>
          </div>

          {error && (
            <div className="p-4 text-xs bg-red-50 border border-red-200 text-red-800 rounded-xl">{error}</div>
          )}

          {loading && !stats ? (
            <div className="h-72 bg-slate-200/70 rounded-xl animate-pulse" />
          ) : (
            <>
              {activeTab === 'overview' && stats && (
                <AdminOverviewTab
                  stats={stats}
                  recentBookings={recentBookings}
                  recentCustomers={recentCustomers}
                  onNavigateTab={(t) => setActiveTab(t)}
                />
              )}
              {activeTab === 'vehicles' && (
                <AdminVehiclesTab
                  vehicles={vehicles}
                  categories={categories}
                  locations={locations}
                  onRefresh={loadAllAdminData}
                />
              )}
              {activeTab === 'locations' && (
                <AdminLocationsTab
                  locations={locations}
                  vehicles={vehicles}
                  onRefresh={loadAllAdminData}
                />
              )}
              {activeTab === 'customers' && (
                <AdminCustomersTab customers={customers} onRefresh={loadAllAdminData} />
              )}
              {activeTab === 'kyc' && (
                <AdminKycTab onRefresh={loadAllAdminData} />
              )}
              {(activeTab === 'bookings' || activeTab === 'pickups' || activeTab === 'returns') && (
                <AdminOperationsTab
                  mode={activeTab}
                  bookings={bookings}
                  onRefresh={loadAllAdminData}
                  onNavigateTab={(t) => setActiveTab(t)}
                />
              )}
              {activeTab === 'inspections' && (
                <AdminInspectionsTab
                  bookings={bookings}
                  onRefresh={loadAllAdminData}
                  onNavigateTab={(t) => setActiveTab(t)}
                />
              )}
              {activeTab === 'maintenance' && (
                <MaintenanceTracker
                  vehicles={vehicles}
                  maintenance={maintenance}
                  onRefresh={loadAllAdminData}
                />
              )}
              {(activeTab === 'payments' || activeTab === 'reports') && (
                <AdminFinanceReportsTab
                  mode={activeTab}
                  payments={payments}
                  onRefresh={loadAllAdminData}
                />
              )}
              {activeTab === 'insights' && <AdminInsightsTab />}
              {activeTab === 'support' && <AdminSupportTab />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
