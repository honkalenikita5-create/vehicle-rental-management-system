import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFleetMaintenanceOverview,
  filterVehicleMaintenanceOverviews,
  getComplianceDateStatus,
} from './maintenance.ts';
import type { MaintenanceRecord, Vehicle } from './types.ts';

function makeVehicle(overrides: Partial<Vehicle>): Vehicle {
  return {
    id: 'veh-1',
    name: 'Maruti Swift ZXI',
    brand: 'Maruti',
    model: 'Swift',
    year: 2025,
    categorySlug: 'cars',
    fuelType: 'Petrol',
    transmission: 'Automatic',
    seatingCapacity: 5,
    pricePerDay: 1800,
    securityDeposit: 3000,
    locationId: 'loc-blr',
    locationCity: 'Bengaluru',
    status: 'Available',
    registrationNumber: 'KA01AB1234',
    mileageKmplOrRange: '20 km/l',
    description: 'City hatchback',
    specs: {
      engineOrBattery: '1.2L',
      mileageOrRange: '20 km/l',
      airbags: '6 Airbags',
      bootSpace: '268 L',
      ac: true,
      gps: true,
      abs: true,
    },
    images: [],
    isFeatured: false,
    isDemo: true,
    nextServiceDue: '2027-06-01',
    insuranceExpiry: '2027-06-01',
    registrationExpiry: '2035-06-01',
    pollutionCertExpiry: '2027-06-01',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeMaintRecord(overrides: Partial<MaintenanceRecord>): MaintenanceRecord {
  return {
    id: 'mnt-1',
    vehicleId: 'veh-1',
    title: 'Brake Inspection',
    description: 'Pads and fluid',
    cost: 2400,
    status: 'Completed',
    scheduledDate: '2026-10-01',
    nextServiceDue: '2027-04-01',
    downtimeHours: 4,
    completedAt: '2026-10-02T10:00:00Z',
    createdBy: 'adm-1',
    createdAt: '2026-10-01T09:00:00Z',
    updatedAt: '2026-10-02T10:00:00Z',
    ...overrides,
  };
}

test('getComplianceDateStatus classifies expired, soon, ok, and missing dates accurately', () => {
  assert.deepEqual(getComplianceDateStatus(null, '2026-11-20'), {
    formattedDate: 'Not set',
    tone: 'missing',
    hint: 'Schedule required',
  });
  assert.deepEqual(getComplianceDateStatus('2026-11-10', '2026-11-20'), {
    formattedDate: '2026-11-10',
    tone: 'expired',
    hint: '10d overdue',
  });
  assert.deepEqual(getComplianceDateStatus('2026-12-05', '2026-11-20'), {
    formattedDate: '2026-12-05',
    tone: 'soon',
    hint: 'Due in 15d',
  });
  assert.deepEqual(getComplianceDateStatus('2027-05-01', '2026-11-20'), {
    formattedDate: '2027-05-01',
    tone: 'ok',
    hint: '162d left',
  });
});

test('computeFleetMaintenanceOverview aggregates maintenance spend, status health, and compliance alerts', () => {
  const vehicles: Vehicle[] = [
    makeVehicle({
      id: 'veh-ok',
      name: 'Healthy Hatch',
      status: 'Available',
      nextServiceDue: '2027-08-01',
      insuranceExpiry: '2027-08-01',
      pollutionCertExpiry: '2027-08-01',
    }),
    makeVehicle({
      id: 'veh-soon',
      name: 'PUC Due SUV',
      status: 'Available',
      pollutionCertExpiry: '2026-12-01',
    }),
    makeVehicle({
      id: 'veh-maint',
      name: 'Service Bay Sedan',
      status: 'Maintenance',
      nextServiceDue: '2026-11-01',
    }),
    makeVehicle({
      id: 'veh-inactive',
      name: 'Retired Van',
      status: 'Inactive',
    }),
  ];

  const records: MaintenanceRecord[] = [
    makeMaintRecord({ id: 'm1', vehicleId: 'veh-maint', cost: 4500, downtimeHours: 8, status: 'In Progress', completedAt: null }),
    makeMaintRecord({ id: 'm2', vehicleId: 'veh-ok', cost: 1500, downtimeHours: 2.5, status: 'Completed' }),
  ];

  const { summary, vehicleOverviews } = computeFleetMaintenanceOverview(
    vehicles,
    records,
    '2026-11-20',
  );

  assert.equal(summary.totalFleetCount, 3);
  assert.equal(summary.underMaintenanceCount, 1);
  assert.equal(summary.attentionDueCount, 2);
  assert.equal(summary.overdueCount, 1);
  assert.equal(summary.totalMaintenanceSpend, 6000);
  assert.equal(summary.activeServiceJobsCount, 1);
  assert.equal(summary.totalDowntimeHours, 10.5);

  // Urgent ordering: Under Maintenance -> Due Soon -> Healthy
  assert.deepEqual(
    vehicleOverviews.map((o) => o.vehicle.id),
    ['veh-maint', 'veh-soon', 'veh-ok'],
  );
  assert.equal(vehicleOverviews[0].serviceHealth, 'Under Maintenance');
  assert.equal(vehicleOverviews[0].activeRecord?.id, 'm1');
  assert.equal(vehicleOverviews[1].serviceHealth, 'Due Soon');
  assert.equal(vehicleOverviews[2].lastServiceDate, '2026-10-02');
});

test('filterVehicleMaintenanceOverviews filters by search query, status, and compliance health', () => {
  const vehicles: Vehicle[] = [
    makeVehicle({ id: 'v1', name: 'Creta SX', registrationNumber: 'KA03MN1111', status: 'Available', pollutionCertExpiry: '2026-12-01' }),
    makeVehicle({ id: 'v2', name: 'City ZX', registrationNumber: 'MH01CD2222', status: 'Maintenance' }),
    makeVehicle({ id: 'v3', name: 'Nexon EV', registrationNumber: 'KA05EV3333', status: 'Rented' }),
  ];
  const { vehicleOverviews } = computeFleetMaintenanceOverview(vehicles, [], '2026-11-20');

  assert.deepEqual(
    filterVehicleMaintenanceOverviews(vehicleOverviews, { statusFilter: 'Maintenance' }).map((x) => x.vehicle.id),
    ['v2'],
  );
  assert.deepEqual(
    filterVehicleMaintenanceOverviews(vehicleOverviews, { healthFilter: 'Attention' }).map((x) => x.vehicle.id),
    ['v1'],
  );
  assert.deepEqual(
    filterVehicleMaintenanceOverviews(vehicleOverviews, { query: 'mh01cd' }).map((x) => x.vehicle.id),
    ['v2'],
  );
});
