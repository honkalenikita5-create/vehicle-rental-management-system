import type { MaintenanceRecord, Vehicle } from './types.ts';
import {
  evaluateVehicleComplianceAlerts,
  type VehicleComplianceAlert,
} from './validation.ts';

export type VehicleServiceHealth =
  | 'Under Maintenance'
  | 'Overdue'
  | 'Due Soon'
  | 'Healthy';

export interface VehicleMaintenanceOverview {
  vehicle: Vehicle;
  complianceAlerts: VehicleComplianceAlert[];
  serviceHealth: VehicleServiceHealth;
  totalExpense: number;
  totalDowntimeHours: number;
  serviceCount: number;
  activeRecord: MaintenanceRecord | null;
  lastServiceDate: string | null;
}

export interface FleetMaintenanceSummary {
  totalFleetCount: number;
  underMaintenanceCount: number;
  attentionDueCount: number;
  overdueCount: number;
  totalMaintenanceSpend: number;
  activeServiceJobsCount: number;
  totalDowntimeHours: number;
}

export interface ComplianceDateStatus {
  formattedDate: string;
  tone: 'expired' | 'soon' | 'ok' | 'missing';
  hint: string;
}

export function getComplianceDateStatus(
  dateStr: string | null | undefined,
  referenceDateIso: string = new Date().toISOString().slice(0, 10),
): ComplianceDateStatus {
  if (!dateStr || !dateStr.trim()) {
    return { formattedDate: 'Not set', tone: 'missing', hint: 'Schedule required' };
  }
  const isoDay = dateStr.slice(0, 10);
  const dueMs = Date.parse(`${isoDay}T00:00:00Z`);
  const refMs = Date.parse(`${referenceDateIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(dueMs) || !Number.isFinite(refMs)) {
    return { formattedDate: isoDay, tone: 'ok', hint: '' };
  }
  const daysRemaining = Math.ceil((dueMs - refMs) / (24 * 60 * 60 * 1000));
  if (daysRemaining < 0) {
    const overdueDays = Math.abs(daysRemaining);
    return {
      formattedDate: isoDay,
      tone: 'expired',
      hint: `${overdueDays}d overdue`,
    };
  }
  if (daysRemaining === 0) {
    return { formattedDate: isoDay, tone: 'soon', hint: 'Due today' };
  }
  if (daysRemaining <= 30) {
    return {
      formattedDate: isoDay,
      tone: 'soon',
      hint: `Due in ${daysRemaining}d`,
    };
  }
  return { formattedDate: isoDay, tone: 'ok', hint: `${daysRemaining}d left` };
}

export function computeFleetMaintenanceOverview(
  vehicles: Vehicle[],
  maintenanceRecords: MaintenanceRecord[],
  referenceDateIso: string = new Date().toISOString().slice(0, 10),
): {
  summary: FleetMaintenanceSummary;
  vehicleOverviews: VehicleMaintenanceOverview[];
} {
  const activeFleet = vehicles.filter((v) => v.status !== 'Inactive');
  const recordsByVehicle = new Map<string, MaintenanceRecord[]>();

  for (const rec of maintenanceRecords) {
    const list = recordsByVehicle.get(rec.vehicleId) ?? [];
    list.push(rec);
    recordsByVehicle.set(rec.vehicleId, list);
  }

  let underMaintenanceCount = 0;
  let attentionDueCount = 0;
  let overdueCount = 0;

  const vehicleOverviews: VehicleMaintenanceOverview[] = activeFleet.map((vehicle) => {
    const recs = recordsByVehicle.get(vehicle.id) ?? [];
    const complianceAlerts = evaluateVehicleComplianceAlerts(vehicle, referenceDateIso);
    const hasExpired = complianceAlerts.some((a) => a.severity === 'expired');
    const hasSoon = complianceAlerts.some((a) => a.severity === 'soon');

    let serviceHealth: VehicleServiceHealth = 'Healthy';
    if (vehicle.status === 'Maintenance') {
      serviceHealth = 'Under Maintenance';
      underMaintenanceCount += 1;
    } else if (hasExpired) {
      serviceHealth = 'Overdue';
    } else if (hasSoon) {
      serviceHealth = 'Due Soon';
    }

    if (hasExpired || hasSoon) {
      attentionDueCount += 1;
    }
    if (hasExpired) {
      overdueCount += 1;
    }

    const activeRecord =
      recs.find((r) => r.status === 'In Progress') ??
      recs.find((r) => r.status === 'Scheduled') ??
      null;

    const completedDates = recs
      .filter((r) => r.status === 'Completed')
      .map((r) => (r.completedAt ?? r.scheduledDate).slice(0, 10))
      .sort((a, b) => b.localeCompare(a));

    const totalExpense = recs.reduce((acc, r) => acc + Math.max(0, Number(r.cost) || 0), 0);
    const totalDowntimeHours = recs.reduce(
      (acc, r) => acc + Math.max(0, Number(r.downtimeHours) || 0),
      0,
    );

    return {
      vehicle,
      complianceAlerts,
      serviceHealth,
      totalExpense,
      totalDowntimeHours,
      serviceCount: recs.length,
      activeRecord,
      lastServiceDate: completedDates[0] ?? null,
    };
  });

  // Order most urgent first: Under Maintenance -> Overdue -> Due Soon -> Healthy
  const rank: Record<VehicleServiceHealth, number> = {
    'Under Maintenance': 0,
    Overdue: 1,
    'Due Soon': 2,
    Healthy: 3,
  };
  vehicleOverviews.sort(
    (a, b) =>
      rank[a.serviceHealth] - rank[b.serviceHealth] ||
      b.complianceAlerts.length - a.complianceAlerts.length ||
      a.vehicle.name.localeCompare(b.vehicle.name),
  );

  const totalMaintenanceSpend = maintenanceRecords.reduce(
    (acc, r) => acc + Math.max(0, Number(r.cost) || 0),
    0,
  );
  const activeServiceJobsCount = maintenanceRecords.filter(
    (r) => r.status !== 'Completed',
  ).length;
  const totalDowntimeHours = maintenanceRecords.reduce(
    (acc, r) => acc + Math.max(0, Number(r.downtimeHours) || 0),
    0,
  );

  return {
    summary: {
      totalFleetCount: activeFleet.length,
      underMaintenanceCount,
      attentionDueCount,
      overdueCount,
      totalMaintenanceSpend,
      activeServiceJobsCount,
      totalDowntimeHours,
    },
    vehicleOverviews,
  };
}

export function filterVehicleMaintenanceOverviews(
  overviews: VehicleMaintenanceOverview[],
  filters: {
    query?: string;
    statusFilter?: string;
    healthFilter?: string;
  },
): VehicleMaintenanceOverview[] {
  const q = (filters.query ?? '').trim().toLowerCase();
  const statusFilter = filters.statusFilter ?? 'All';
  const healthFilter = filters.healthFilter ?? 'All';

  return overviews.filter((item) => {
    const { vehicle, serviceHealth, complianceAlerts } = item;
    if (statusFilter !== 'All' && vehicle.status !== statusFilter) {
      return false;
    }
    if (healthFilter === 'Under Maintenance' && serviceHealth !== 'Under Maintenance') {
      return false;
    }
    if (healthFilter === 'Attention' && complianceAlerts.length === 0) {
      return false;
    }
    if (healthFilter === 'Healthy' && (serviceHealth !== 'Healthy' || complianceAlerts.length > 0)) {
      return false;
    }
    if (q) {
      const hay = `${vehicle.name} ${vehicle.brand} ${vehicle.model} ${vehicle.registrationNumber} ${vehicle.locationCity ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
