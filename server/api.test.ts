import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

// Configure isolated temporary SQLite database before importing server modules
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'driveease-test-'));
process.env.DRIVEEASE_DB_PATH = path.join(tmpDir, 'test.db');

const { initSchema, db } = await import('./db.ts');
const { seedInitialCatalogIfEmpty } = await import('./seed.ts');
const { attachUser, hashPassword } = await import('./auth.ts');
const { publicRouter } = await import('./routes/publicRoutes.ts');
const { authRouter } = await import('./routes/authRoutes.ts');
const { customerRouter } = await import('./routes/customerRoutes.ts');
const { adminRouter } = await import('./routes/adminRoutes.ts');

initSchema();
seedInitialCatalogIfEmpty();

// Seed one test admin dynamically in test DB only (never in production code)
const now = new Date().toISOString();
db.prepare(
  'INSERT INTO users (id, full_name, email, phone, password_hash, role, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)',
).run('adm-test-1', 'Test Admin', 'testadmin@driveease.in', '+919800000001', hashPassword('AdminTest@2026'), 'ADMIN', now, now);

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(attachUser);
app.use('/api', publicRouter);
app.use('/api/auth', authRouter);
app.use('/api', customerRouter);
app.use('/api/admin', adminRouter);

const server = app.listen(0);
const address = server.address();
const baseUrl = typeof address === 'object' && address ? `http://127.0.0.1:${address.port}` : '';

test.after(() => {
  server.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function jsonReq(urlPath: string, opts: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers ?? {}) },
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data };
}

test('End-to-end SmartFit AI, FairFare, Compare, Availability Alternatives, 6-Stage Lifecycle, Digital Passport RBAC, ReturnGuard & Insights', async () => {
  // 1. Register two customers (test role isolation + inspection photo RBAC)
  const reg = await jsonReq('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'Priya Menon',
      email: 'priya.test@example.in',
      phone: '9876543210',
      password: 'Customer@2026',
      confirmPassword: 'Customer@2026',
      acceptTerms: true,
      role: 'ADMIN',
    }),
  });
  assert.equal(reg.status, 201);
  const customerUser = reg.data.user as { id: string; role: string };
  assert.equal(customerUser.role, 'CUSTOMER');
  const customerToken = String(reg.data.token);

  const regOther = await jsonReq('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'Rohan Das',
      email: 'rohan.other@example.in',
      phone: '9876543219',
      password: 'Customer@2026',
      confirmPassword: 'Customer@2026',
      acceptTerms: true,
    }),
  });
  assert.equal(regOther.status, 201);
  const otherToken = String(regOther.data.token);

  // 2. Security: Customer must NOT login on ADMIN portal or call /api/admin/*
  const adminLoginAttempt = await jsonReq('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'priya.test@example.in',
      password: 'Customer@2026',
      portal: 'ADMIN',
    }),
  });
  assert.equal(adminLoginAttempt.status, 403);

  const adminStatsAsCust = await jsonReq('/api/admin/stats', {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(adminStatsAsCust.status, 403);

  // 3. Browse vehicles + SmartFit AI (top 3 + persisted to customer history)
  const vehList = await jsonReq('/api/vehicles');
  assert.equal(vehList.status, 200);
  const vehicles = vehList.data.vehicles as Array<{ id: string; locationId: string }>;
  assert.ok(vehicles.length >= 6);

  const aiRes = await jsonReq('/api/recommendations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      tripPurpose: 'Family trip',
      budgetPerDay: 4000,
      categorySlug: 'suvs',
      passengers: 5,
      luggageCapacity: 'Large',
      fuelPreference: 'Diesel',
      transmissionPreference: 'Automatic',
      locationId: 'loc-blr-ind',
    }),
  });
  assert.equal(aiRes.status, 200);
  const recs = aiRes.data.recommendations as Array<{ totalScore: number; summarySentence: string }>;
  assert.ok(Array.isArray(recs) && recs.length > 0 && recs.length <= 3);
  assert.ok(recs[0].summarySentence.startsWith('Recommended'));

  // 4. Compare 2 vehicles
  const cmpRes = await jsonReq('/api/compare', {
    method: 'POST',
    body: JSON.stringify({
      vehicleIds: ['veh-01', 'veh-02'],
      criteria: { tripPurpose: 'Family trip', passengers: 5, budgetPerDay: 4000 },
    }),
  });
  assert.equal(cmpRes.status, 200);
  assert.ok(cmpRes.data.recommendedVehicleId);

  // 5. FairFare pricing calculation
  const targetVeh = vehicles.find((v) => v.id === 'veh-02')!;
  const fairfareRes = await jsonReq('/api/pricing/fairfare', {
    method: 'POST',
    body: JSON.stringify({
      vehicleId: targetVeh.id,
      rentalDays: 3,
      optionalAddonIds: ['addon-child-seat', 'addon-fastag-pack'],
    }),
  });
  assert.equal(fairfareRes.status, 200);
  const breakdown = fairfareRes.data.breakdown as { additionalCharges: number; totalPayableAtBooking: number };
  assert.equal(breakdown.additionalCharges, 150 * 3 + 250);

  // 6. Customer Favourites
  const favAdd = await jsonReq(`/api/customer/favourites/${targetVeh.id}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(favAdd.status, 201);

  // 7. Submit Booking with FairFare add-ons + Reject overlapping booking + Verify Availability Alternatives
  const pickupAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const returnAt = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();

  const bkg = await jsonReq('/api/bookings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      vehicleId: targetVeh.id,
      pickupLocationId: targetVeh.locationId,
      pickupAt,
      returnAt,
      optionalAddonIds: ['addon-fastag-pack'],
      notes: 'Highway trip',
    }),
  });
  assert.equal(bkg.status, 201);
  const booking = bkg.data.booking as { id: string; status: string; additionalCharges: number };
  assert.equal(booking.status, 'Pending');
  assert.equal(booking.additionalCharges, 250);

  // Overlapping booking must fail with 409
  const overlapBkg = await jsonReq('/api/bookings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      vehicleId: targetVeh.id,
      pickupLocationId: targetVeh.locationId,
      pickupAt,
      returnAt,
    }),
  });
  assert.equal(overlapBkg.status, 409);

  // Availability check on overlapping dates must return available: false + availableSlots + alternatives
  const availCheck = await jsonReq(`/api/vehicles/${targetVeh.id}/availability`, {
    method: 'POST',
    body: JSON.stringify({ pickupAt, returnAt }),
  });
  assert.equal(availCheck.status, 200);
  assert.equal(availCheck.data.available, false);
  assert.ok(Array.isArray(availCheck.data.availableSlots) && availCheck.data.availableSlots.length > 0);
  assert.ok(availCheck.data.alternatives);

  // Vehicle detail endpoint must expose bookedWindows for the visual calendar picker without customer PII
  const detailWithBooked = await jsonReq(`/api/vehicles/${targetVeh.id}`);
  assert.equal(detailWithBooked.status, 200);
  const vehDetail = detailWithBooked.data.vehicle as {
    bookedWindows?: Array<{ pickupAt: string; returnAt: string }>;
  };
  assert.ok(Array.isArray(vehDetail.bookedWindows) && vehDetail.bookedWindows.length >= 1);
  assert.equal(vehDetail.bookedWindows![0].pickupAt, pickupAt);
  assert.equal(vehDetail.bookedWindows![0].returnAt, returnAt);

  // 8. Simulate UPI payment & fetch receipt
  const payRes = await jsonReq('/api/payments/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      bookingId: booking.id,
      paymentMethod: 'UPI_SIM',
      simulateOutcome: 'SUCCESS',
    }),
  });
  assert.equal(payRes.status, 200);
  const payment = payRes.data.payment as { id: string; status: string };
  assert.equal(payment.status, 'Completed');

  const receiptRes = await jsonReq(`/api/payments/${payment.id}/receipt`, {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(receiptRes.status, 200);

  // 9. Admin Login + 6-stage lifecycle: Approve -> Pickup Confirmed -> Customer Confirms Passport -> Active -> Returned -> Completed
  const admLogin = await jsonReq('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'testadmin@driveease.in',
      password: 'AdminTest@2026',
      portal: 'ADMIN',
    }),
  });
  assert.equal(admLogin.status, 200);
  const adminToken = String(admLogin.data.token);

  // Upload a tiny 1x1 PNG inspection photo
  const tinyPngBase64 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const uploadInsp = await jsonReq('/api/admin/uploads/inspection', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ imageBase64: tinyPngBase64, mimeType: 'image/png' }),
  });
  assert.equal(uploadInsp.status, 201);
  const inspPhotoUrl = String(uploadInsp.data.url);

  // Booking confirmation MUST be blocked (409) until Aadhaar Card & Driving Licence KYC are verified
  const blockedApprove = await jsonReq(`/api/admin/bookings/${booking.id}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(blockedApprove.status, 409);

  // Customer KYC Verification flow: invalid file rejected, valid Aadhaar/DL uploaded, RBAC enforced, reject + re-upload + approve
  const invalidUpload = await jsonReq('/api/customer/kyc/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      documentType: 'AADHAAR_FRONT',
      fileName: 'bad.txt',
      mimeType: 'text/plain',
      fileBase64: `data:text/plain;base64,${Buffer.from('not an image').toString('base64')}`,
      consentAccepted: true,
      maskedAadhaarLast4: '4321',
    }),
  });
  assert.equal(invalidUpload.status, 400);

  const spoofedPngUpload = await jsonReq('/api/customer/kyc/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      documentType: 'AADHAAR_FRONT',
      fileName: 'spoof.png',
      mimeType: 'image/png',
      fileBase64: `data:image/png;base64,${Buffer.from('plain text masquerading as png').toString('base64')}`,
      consentAccepted: true,
      maskedAadhaarLast4: '4321',
    }),
  });
  assert.equal(spoofedPngUpload.status, 400);

  const tinyPdfBase64 = `data:application/pdf;base64,${Buffer.from('%PDF-1.4\n%PRUVO Test KYC\n').toString('base64')}`;

  for (const docType of ['AADHAAR_FRONT', 'AADHAAR_BACK', 'DL_FRONT', 'DL_BACK'] as const) {
    const up = await jsonReq('/api/customer/kyc/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: JSON.stringify({
        documentType: docType,
        fileName: `${docType.toLowerCase()}.png`,
        mimeType: 'image/png',
        fileBase64: tinyPngBase64,
        consentAccepted: true,
        maskedAadhaarLast4: docType.startsWith('AADHAAR') ? '123456784321' : undefined,
      }),
    });
    assert.equal(up.status, 201);
  }

  // Submit all 4 mandatory KYC documents for review
  const kycSubmit = await jsonReq('/api/customer/kyc/submit', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ consentAccepted: true }),
  });
  assert.equal(kycSubmit.status, 200);
  const submittedDocs = kycSubmit.data.documents as Array<{
    documentId: string;
    documentType: string;
    maskedIdentifier: string | null;
    verificationStatus: string;
  }>;
  assert.equal(submittedDocs.length, 4);
  const aadhaarFrontDoc = submittedDocs.find((d) => d.documentType === 'AADHAAR_FRONT')!;
  assert.equal(aadhaarFrontDoc.maskedIdentifier, 'XXXX-XXXX-4321');
  assert.equal(aadhaarFrontDoc.verificationStatus, 'Under Review');

  // Private KYC file access RBAC: owner 200, unrelated customer 403, admin 200
  const ownerKycFile = await fetch(`${baseUrl}/api/files/kyc/${aadhaarFrontDoc.documentId}`, {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(ownerKycFile.status, 200);

  const otherKycFile = await fetch(`${baseUrl}/api/files/kyc/${aadhaarFrontDoc.documentId}`, {
    headers: { Authorization: `Bearer ${otherToken}` },
  });
  assert.equal(otherKycFile.status, 403);

  const adminKycFile = await fetch(`${baseUrl}/api/files/kyc/${aadhaarFrontDoc.documentId}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminKycFile.status, 200);

  // Admin rejects AADHAAR_BACK with a reason -> customer sees rejection & replaces with PDF -> admin approves all 4
  const aadhaarBackDoc = submittedDocs.find((d) => d.documentType === 'AADHAAR_BACK')!;
  const rejectKyc = await jsonReq(`/api/admin/kyc/documents/${aadhaarBackDoc.documentId}/verify`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ status: 'Rejected', rejectionReason: 'Address side is blurry' }),
  });
  assert.equal(rejectKyc.status, 200);

  const stillBlocked = await jsonReq(`/api/admin/bookings/${booking.id}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(stillBlocked.status, 409);

  const custKycRejected = await jsonReq('/api/customer/kyc', {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal((custKycRejected.data.summary as { overallStatus: string }).overallStatus, 'Rejected');

  const reuploadAadhaarBack = await jsonReq('/api/customer/kyc/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      documentType: 'AADHAAR_BACK',
      fileName: 'aadhaar_back_clear.pdf',
      mimeType: 'application/pdf',
      fileBase64: tinyPdfBase64,
      consentAccepted: true,
      maskedAadhaarLast4: '4321',
    }),
  });
  assert.equal(reuploadAadhaarBack.status, 201);

  for (const doc of submittedDocs) {
    const verifyRes = await jsonReq(`/api/admin/kyc/documents/${doc.documentId}/verify`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'Verified' }),
    });
    assert.equal(verifyRes.status, 200);
  }

  // Persistence check after fresh customer login
  const freshLogin = await jsonReq('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'priya.test@example.in',
      password: 'Customer@2026',
      portal: 'CUSTOMER',
    }),
  });
  assert.equal(freshLogin.status, 200);
  const freshToken = String(freshLogin.data.token);
  const persistedKyc = await jsonReq('/api/customer/kyc', {
    headers: { Authorization: `Bearer ${freshToken}` },
  });
  assert.equal((persistedKyc.data.summary as { overallStatus: string }).overallStatus, 'Verified');
  assert.equal((persistedKyc.data.summary as { isKycApproved: boolean }).isKycApproved, true);

  // Now booking approval MUST succeed (200)
  const approve = await jsonReq(`/api/admin/bookings/${booking.id}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(approve.status, 200);

  // Moving booking to Active MUST fail if no linked inspection record exists yet
  const prematureStartTrip = await jsonReq(`/api/admin/bookings/${booking.id}/start-trip`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(prematureStartTrip.status, 409);

  // Pickup Passport -> Pickup Confirmed
  const pickup = await jsonReq(`/api/admin/bookings/${booking.id}/pickup`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      verifiedIdentity: true,
      verifiedLicence: true,
      odometerStart: 10000,
      fuelLevelStart: 'Full',
      exteriorCondition: 'Good',
      interiorCondition: 'Clean',
      scratchesNotes: 'No visible scratches',
      photos: [inspPhotoUrl],
      customerConfirmed: false,
      activateImmediately: false,
    }),
  });
  assert.equal(pickup.status, 200);
  assert.equal(pickup.data.status, 'Pickup Confirmed');

  // RBAC check on inspection photo: owner can view (200), unrelated customer gets 403
  const ownerPhotoRes = await fetch(`${baseUrl}${inspPhotoUrl}`, {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(ownerPhotoRes.status, 200);

  const otherPhotoRes = await fetch(`${baseUrl}${inspPhotoUrl}`, {
    headers: { Authorization: `Bearer ${otherToken}` },
  });
  assert.equal(otherPhotoRes.status, 403);

  // Customer confirms Digital Pickup Passport
  const custConfirm = await jsonReq(`/api/bookings/${booking.id}/confirm-pickup-passport`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(custConfirm.status, 200);
  const confirmedBkg = custConfirm.data.booking as { pickupRecord: { customerConfirmed: boolean } };
  assert.equal(confirmedBkg.pickupRecord.customerConfirmed, true);

  // Admin transitions Pickup Confirmed -> Active
  const startTrip = await jsonReq(`/api/admin/bookings/${booking.id}/start-trip`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(startTrip.status, 200);

  // Customer Dashboard verifies favourites, recommendations, and Active booking
  const dashRes = await jsonReq('/api/customer/dashboard', {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(dashRes.status, 200);
  assert.ok(Array.isArray(dashRes.data.favourites) && dashRes.data.favourites.length === 1);
  assert.ok(Array.isArray(dashRes.data.recommendations) && dashRes.data.recommendations.length >= 1);

  // Return Inspection -> Returned
  const ret = await jsonReq(`/api/admin/bookings/${booking.id}/return`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      odometerEnd: 10350,
      fuelLevelEnd: 'Full',
      exteriorCondition: 'Good',
      interiorCondition: 'Clean',
      conditionStatus: 'Good',
      damageCharges: 0,
      additionalCharges: 0,
      finalizeImmediately: false,
    }),
  });
  assert.equal(ret.status, 200);
  assert.equal((ret.data.settlement as { status: string }).status, 'Returned');

  // Finalize -> Completed
  const comp = await jsonReq(`/api/admin/bookings/${booking.id}/complete`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(comp.status, 200);

  // 10. Smart Fleet Insights + CSV Reports
  const insightsRes = await jsonReq('/api/admin/insights', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(insightsRes.status, 200);
  const insights = insightsRes.data.insights as {
    summary: { completedBookings: number };
    forecast: { isEstimate: boolean; disclaimer: string };
  };
  assert.ok(insights.summary.completedBookings >= 1);
  assert.equal(insights.forecast.isEstimate, true);
  assert.ok(insights.forecast.disclaimer.toLowerCase().includes('estimate'));

  const csvReport = await jsonReq('/api/admin/reports?type=bookings&format=csv', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(csvReport.status, 200);
  assert.ok(String(csvReport.data.raw).includes('priya.test@example.in'));

  // 11. Pickup Location Management RBAC, Multi-Location Assignment & Strict Backend Validation
  const custLocAttempt = await jsonReq('/api/admin/locations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      name: 'Customer Hacked Hub',
      city: 'Chennai',
      address: '123 Hack Street',
      hours: '24/7',
      phone: '+91 44 0000 0000',
    }),
  });
  assert.equal(custLocAttempt.status, 403);

  const createLocRes = await jsonReq('/api/admin/locations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Chennai — T. Nagar Hub',
      city: 'Chennai',
      address: '24 North Usman Road, T. Nagar, Chennai 600017',
      hours: '06:00 AM – 11:00 PM Daily',
      phone: '+91 44 4812 5500',
      isActive: true,
    }),
  });
  assert.equal(createLocRes.status, 201);
  const newLoc = createLocRes.data.location as { id: string; name: string };

  const createTempLoc = await jsonReq('/api/admin/locations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Kochi — MG Road Hub',
      city: 'Kochi',
      address: '10 MG Road, Ernakulam, Kochi 682016',
      hours: '07:00 AM – 10:00 PM Daily',
      phone: '+91 484 221 9900',
      isActive: false,
    }),
  });
  assert.equal(createTempLoc.status, 201);
  const inactiveLoc = createTempLoc.data.location as { id: string };

  // Assign both Chennai (active) and Kochi (inactive) to veh-01; clear hubs on veh-05
  const assignMulti = await jsonReq('/api/admin/vehicles/veh-01', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      supportedLocationIds: ['loc-blr-ind', newLoc.id, inactiveLoc.id],
    }),
  });
  assert.equal(assignMulti.status, 200);

  const clearHubs = await jsonReq('/api/admin/vehicles/veh-05', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ supportedLocationIds: [] }),
  });
  assert.equal(clearHubs.status, 200);

  // Public vehicle details only returns ACTIVE supportedLocations
  const pubVeh01 = await jsonReq('/api/vehicles/veh-01');
  assert.equal(pubVeh01.status, 200);
  const pubVeh01Locs = (pubVeh01.data.vehicle as { supportedLocations: Array<{ id: string }> }).supportedLocations;
  assert.deepEqual(
    pubVeh01Locs.map((l) => l.id).sort(),
    ['loc-blr-ind', newLoc.id].sort(),
  );

  const pubVeh05 = await jsonReq('/api/vehicles/veh-05');
  assert.equal(pubVeh05.status, 200);
  assert.equal((pubVeh05.data.vehicle as { supportedLocations: unknown[] }).supportedLocations.length, 0);

  const futStart = new Date(Date.now() + 96 * 60 * 60 * 1000).toISOString();
  const futEnd = new Date(Date.now() + 120 * 60 * 60 * 1000).toISOString();

  // Reject manual/forged text location
  const manualLocBkg = await jsonReq('/api/bookings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      vehicleId: 'veh-01',
      pickupLocationId: 'My Custom Doorstep Address',
      pickupAt: futStart,
      returnAt: futEnd,
    }),
  });
  assert.equal(manualLocBkg.status, 400);

  // Reject inactive hub
  const inactiveLocBkg = await jsonReq('/api/bookings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      vehicleId: 'veh-01',
      pickupLocationId: inactiveLoc.id,
      pickupAt: futStart,
      returnAt: futEnd,
    }),
  });
  assert.equal(inactiveLocBkg.status, 400);

  // Reject valid active hub NOT supported by veh-01
  const unsupportedLocBkg = await jsonReq('/api/bookings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      vehicleId: 'veh-01',
      pickupLocationId: 'loc-hyd-jh',
      pickupAt: futStart,
      returnAt: futEnd,
    }),
  });
  assert.equal(unsupportedLocBkg.status, 400);

  // Reject vehicle with 0 supported pickup locations
  const noHubBkg = await jsonReq('/api/bookings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      vehicleId: 'veh-05',
      pickupLocationId: 'loc-pun-kp',
      pickupAt: futStart,
      returnAt: futEnd,
    }),
  });
  assert.equal(noHubBkg.status, 400);
  assert.equal(noHubBkg.data.error, 'No pickup locations available for this vehicle.');

  // Accept valid selected supported hub (newly added Chennai hub)
  const validMultiBkg = await jsonReq('/api/bookings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      vehicleId: 'veh-01',
      pickupLocationId: newLoc.id,
      pickupAt: futStart,
      returnAt: futEnd,
    }),
  });
  assert.equal(validMultiBkg.status, 201);
  const createdMultiBooking = validMultiBkg.data.booking as { pickupLocationId: string; pickupLocationName: string };
  assert.equal(createdMultiBooking.pickupLocationId, newLoc.id);
  assert.equal(createdMultiBooking.pickupLocationName, 'Chennai — T. Nagar Hub');

  // Cannot delete location referenced by booking (409), CAN delete unreferenced inactive location (200)
  const deleteReferenced = await jsonReq(`/api/admin/locations/${newLoc.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(deleteReferenced.status, 409);

  const deleteUnused = await jsonReq(`/api/admin/locations/${inactiveLoc.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(deleteUnused.status, 200);

  // 12. 30-day Vehicle Price History API & admin price update synchronization
  const histRes = await jsonReq('/api/vehicles/veh-01/price-history');
  assert.equal(histRes.status, 200);
  assert.equal(histRes.data.vehicleId, 'veh-01');
  assert.equal(histRes.data.days, 30);
  const histPoints = histRes.data.points as Array<{ date: string; pricePerDay: number; dayType: string }>;
  const histSummary = histRes.data.summary as {
    currentPrice: number;
    minPrice: number;
    maxPrice: number;
    averagePrice: number;
  };
  assert.equal(histPoints.length, 30);
  assert.equal(histSummary.currentPrice, 1850);
  assert.ok(histSummary.minPrice <= histSummary.averagePrice && histSummary.averagePrice <= histSummary.maxPrice);

  const missingHist = await jsonReq('/api/vehicles/veh-does-not-exist/price-history');
  assert.equal(missingHist.status, 404);

  const updateRate = await jsonReq('/api/admin/vehicles/veh-01', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ pricePerDay: 1990 }),
  });
  assert.equal(updateRate.status, 200);

  const syncedHist = await jsonReq('/api/vehicles/veh-01/price-history');
  assert.equal(syncedHist.status, 200);
  assert.equal((syncedHist.data.summary as { currentPrice: number }).currentPrice, 1990);

  // 13. Customer Reviews: public fetch, auth gate, validation, create/update, verified-renter flag, RBAC delete
  const initialRevRes = await jsonReq('/api/vehicles/veh-01/reviews');
  assert.equal(initialRevRes.status, 200);
  const initialSummary = initialRevRes.data.summary as { totalReviews: number; averageRating: number };
  assert.ok(initialSummary.totalReviews >= 1);

  const unauthReview = await jsonReq('/api/vehicles/veh-01/reviews', {
    method: 'POST',
    body: JSON.stringify({ rating: 5, comment: 'Should require sign in.' }),
  });
  assert.equal(unauthReview.status, 401);

  const badReview = await jsonReq('/api/vehicles/veh-01/reviews', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ rating: 6, comment: 'Short' }),
  });
  assert.equal(badReview.status, 400);

  // Priya completed a trip on targetVeh (veh-02), so her review on veh-02 must be flagged isVerifiedRenter: true
  const createVerifiedRev = await jsonReq(`/api/vehicles/${targetVeh.id}/reviews`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      rating: 5,
      title: 'Fantastic family SUV',
      comment: 'Completed a 3-day trip with zero issues. Spotless cabin and smooth pickup.',
    }),
  });
  assert.equal(createVerifiedRev.status, 201);
  const priyaRev = createVerifiedRev.data.review as { id: string; isVerifiedRenter: boolean; rating: number };
  assert.equal(priyaRev.isVerifiedRenter, true);
  assert.equal(priyaRev.rating, 5);

  // Update existing review (200)
  const updateVerifiedRev = await jsonReq(`/api/vehicles/${targetVeh.id}/reviews`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      rating: 4,
      title: 'Very good family SUV',
      comment: 'Updated comment after return settlement: fast deposit release and clean return.',
    }),
  });
  assert.equal(updateVerifiedRev.status, 200);
  assert.equal((updateVerifiedRev.data.review as { rating: number }).rating, 4);

  // Another customer cannot delete Priya's review (403)
  const otherDeleteAttempt = await jsonReq(`/api/vehicles/${targetVeh.id}/reviews/${priyaRev.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${otherToken}` },
  });
  assert.equal(otherDeleteAttempt.status, 403);

  // Owner can delete her own review (200)
  const ownerDelete = await jsonReq(`/api/vehicles/${targetVeh.id}/reviews/${priyaRev.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(ownerDelete.status, 200);

  // 14. Refer a Friend: unique referral code, validation, friend sign-up, unlock on first rental completion, and redemption
  const priyaRefRes = await jsonReq('/api/customer/referrals', {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(priyaRefRes.status, 200);
  const priyaRefCode = String(priyaRefRes.data.referralCode);
  assert.ok(priyaRefCode.startsWith('PRUVO-'));

  const validateCodeRes = await jsonReq(`/api/referrals/validate?code=${encodeURIComponent(priyaRefCode)}`);
  assert.equal(validateCodeRes.status, 200);
  assert.equal(validateCodeRes.data.valid, true);

  const invalidRefReg = await jsonReq('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'Bad Ref User',
      email: 'badref@example.in',
      phone: '+91 99999 00001',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      acceptTerms: true,
      referralCode: 'PRUVO-NOPE-0000',
    }),
  });
  assert.equal(invalidRefReg.status, 400);

  // Register friend with Priya's referral code
  const friendReg = await jsonReq('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'Vikram Referred',
      email: 'vikram.ref@example.in',
      phone: '+91 98111 22334',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      acceptTerms: true,
      referralCode: priyaRefCode,
    }),
  });
  assert.equal(friendReg.status, 201);
  const friendToken = String(friendReg.data.token);
  const friendId = String((friendReg.data.user as { id: string }).id);

  // Before friend completes first rental, Priya sees Pending referral and 0 available credit
  const pendingRefDash = await jsonReq('/api/customer/referrals', {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(pendingRefDash.status, 200);
  const pendingSummary = pendingRefDash.data.summary as {
    totalReferred: number;
    pendingCount: number;
    availableCreditAmount: number;
  };
  assert.equal(pendingSummary.totalReferred, 1);
  assert.equal(pendingSummary.pendingCount, 1);
  assert.equal(pendingSummary.availableCreditAmount, 0);

  // Upload & verify friend's KYC so friend can complete a booking
  const friendDocIds: string[] = [];
  for (const docType of ['AADHAAR_FRONT', 'AADHAAR_BACK', 'DL_FRONT', 'DL_BACK']) {
    const up = await jsonReq('/api/customer/kyc/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${friendToken}` },
      body: JSON.stringify({
        documentType: docType,
        fileName: `${docType.toLowerCase()}.png`,
        mimeType: 'image/png',
        fileBase64: tinyPngBase64,
        consentAccepted: true,
        maskedAadhaarLast4: docType.startsWith('AADHAAR') ? '123456784321' : undefined,
      }),
    });
    assert.equal(up.status, 201);
    friendDocIds.push(String((up.data.document as { documentId: string }).documentId));
  }
  const fSubmit = await jsonReq('/api/customer/kyc/submit', {
    method: 'POST',
    headers: { Authorization: `Bearer ${friendToken}` },
    body: JSON.stringify({ consentAccepted: true }),
  });
  assert.equal(fSubmit.status, 200);
  for (const docId of friendDocIds) {
    const ver = await jsonReq(`/api/admin/kyc/documents/${docId}/verify`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'Verified' }),
    });
    assert.equal(ver.status, 200);
  }

  // Friend books veh-03 and completes first rental
  const veh03Res = await jsonReq('/api/vehicles/veh-03');
  assert.equal(veh03Res.status, 200);
  const veh03LocId = String(
    ((veh03Res.data.vehicle as { supportedLocationIds?: string[] }).supportedLocationIds ?? [])[0] ||
      'loc-blr-ind',
  );
  const fStart = new Date(Date.now() + 144 * 60 * 60 * 1000).toISOString();
  const fEnd = new Date(Date.now() + 168 * 60 * 60 * 1000).toISOString();
  const fBkgRes = await jsonReq('/api/bookings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${friendToken}` },
    body: JSON.stringify({
      vehicleId: 'veh-03',
      pickupLocationId: veh03LocId,
      pickupAt: fStart,
      returnAt: fEnd,
    }),
  });
  assert.equal(fBkgRes.status, 201);
  const fBookingId = String((fBkgRes.data.booking as { id: string }).id);
  assert.ok(friendId);

  const fApprove = await jsonReq(`/api/admin/bookings/${fBookingId}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(fApprove.status, 200);

  const fPickup = await jsonReq(`/api/admin/bookings/${fBookingId}/pickup`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      odometerStart: 4200,
      fuelLevelStart: 'Full',
      exteriorCondition: 'Good',
      interiorCondition: 'Clean',
      verifiedIdentity: true,
      verifiedLicence: true,
      activateImmediately: true,
    }),
  });
  assert.equal(fPickup.status, 200);

  // Returning with finalizeImmediately completes the booking and unlocks Priya's ₹500 referral reward
  const fReturn = await jsonReq(`/api/admin/bookings/${fBookingId}/return`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      odometerEnd: 4320,
      fuelLevelEnd: 'Full',
      exteriorCondition: 'Good',
      interiorCondition: 'Clean',
      conditionStatus: 'Good',
      finalizeImmediately: true,
    }),
  });
  assert.equal(fReturn.status, 200);

  const unlockedRefDash = await jsonReq('/api/customer/referrals', {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(unlockedRefDash.status, 200);
  const unlockedSummary = unlockedRefDash.data.summary as {
    completedCount: number;
    availableRewardsCount: number;
    availableCreditAmount: number;
  };
  assert.equal(unlockedSummary.completedCount, 1);
  assert.equal(unlockedSummary.availableRewardsCount, 1);
  assert.equal(unlockedSummary.availableCreditAmount, 500);

  // Priya previews FairFare with referral credit enabled on veh-03
  const pStart = new Date(Date.now() + 192 * 60 * 60 * 1000).toISOString();
  const pEnd = new Date(Date.now() + 216 * 60 * 60 * 1000).toISOString();
  const availWithRef = await jsonReq('/api/vehicles/veh-03/availability', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      pickupAt: pStart,
      returnAt: pEnd,
      applyReferralCredit: true,
    }),
  });
  assert.equal(availWithRef.status, 200);
  const refPreview = availWithRef.data.breakdown as {
    referralDiscountAmount: number;
    discountAmount: number;
    totalPayableAtBooking: number;
  };
  assert.equal(refPreview.referralDiscountAmount, 500);
  assert.equal(refPreview.discountAmount, 500);

  // Priya books with applyReferralCredit: true -> ₹500 deducted and reward marked Redeemed
  const priyaNextBkg = await jsonReq('/api/bookings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      vehicleId: 'veh-03',
      pickupLocationId: veh03LocId,
      pickupAt: pStart,
      returnAt: pEnd,
      applyReferralCredit: true,
    }),
  });
  assert.equal(priyaNextBkg.status, 201);
  const createdWithRef = priyaNextBkg.data.booking as {
    id: string;
    discountAmount: number;
    totalEstimatedAmount: number;
  };
  assert.equal(createdWithRef.discountAmount, 500);
  assert.equal(createdWithRef.totalEstimatedAmount, refPreview.totalPayableAtBooking);

  // Cannot double-spend redeemed referral reward
  const afterRedeemDash = await jsonReq('/api/customer/referrals', {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  const afterSummary = afterRedeemDash.data.summary as {
    availableCreditAmount: number;
    redeemedCount: number;
  };
  assert.equal(afterSummary.availableCreditAmount, 0);
  assert.equal(afterSummary.redeemedCount, 1);

  // If Priya cancels that booking, her ₹500 reward is cleanly restored to Available
  const cancelRefBkg = await jsonReq(`/api/bookings/${createdWithRef.id}/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(cancelRefBkg.status, 200);
  const restoredDash = await jsonReq('/api/customer/referrals', {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal((restoredDash.data.summary as { availableCreditAmount: number }).availableCreditAmount, 500);

  // 15. Verify live hub counts, seat/rating filters, receipt bookingStatus, contact message, and admin pendingLicenceVerifications
  const locsRes = await jsonReq('/api/locations');
  assert.equal(locsRes.status, 200);
  const locs = locsRes.data.locations as Array<{ id: string; availableVehicleCount: number }>;
  assert.ok(locs.length >= 4);
  assert.ok(typeof locs[0].availableVehicleCount === 'number');

  const ratedSortRes = await jsonReq('/api/vehicles?seatsMin=5&minRating=3&sort=rating_desc');
  assert.equal(ratedSortRes.status, 200);
  const ratedVehicles = ratedSortRes.data.vehicles as Array<{ seatingCapacity: number; averageRating: number }>;
  assert.ok(ratedVehicles.length >= 1);
  assert.ok(ratedVehicles.every((v) => v.seatingCapacity >= 5 && v.averageRating >= 3));

  const contactBadPhone = await jsonReq('/api/contact', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Priya Menon',
      email: 'priya@example.in',
      phone: '123',
      subject: 'Test phone check',
      message: 'Checking phone validation cleanly.',
    }),
  });
  assert.equal(contactBadPhone.status, 400);

  const contactOk = await jsonReq('/api/contact', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Priya Menon',
      email: 'priya@example.in',
      phone: '+91 98765 43210',
      subject: 'Hub availability question',
      message: 'Checking weekend pickup hours at Indiranagar hub.',
    }),
  });
  assert.equal(contactOk.status, 201);
  assert.equal(contactOk.data.message, 'Your inquiry has been submitted successfully.');

  const statsRes = await jsonReq('/api/admin/stats', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(statsRes.status, 200);
  assert.equal(typeof (statsRes.data.stats as { pendingLicenceVerifications: number }).pendingLicenceVerifications, 'number');
  assert.ok((receiptRes.data.receipt as { bookingStatus: string }).bookingStatus);

  // 16. Verify real-time nearby vehicles endpoint with geolocation & radius filtering
  const blrNearbyRes = await jsonReq('/api/vehicles/nearby?lat=12.9784&lng=77.6408&radiusKm=25');
  assert.equal(blrNearbyRes.status, 200);
  const blrNearby = blrNearbyRes.data.nearbyVehicles as Array<{
    vehicle: { id: string; status: string };
    hub: { city: string };
    distanceKm: number;
  }>;
  assert.ok(blrNearby.length >= 2);
  assert.ok(blrNearby.every((i) => i.vehicle.status === 'Available' && i.distanceKm <= 25));
  assert.equal(blrNearby[0].hub.city, 'Bengaluru');

  const mumNearbyRes = await jsonReq('/api/vehicles/nearby?lat=19.0653&lng=72.8685&radiusKm=25');
  assert.equal(mumNearbyRes.status, 200);
  const mumNearby = mumNearbyRes.data.nearbyVehicles as Array<{
    hub: { city: string };
    distanceKm: number;
  }>;
  assert.ok(mumNearby.length >= 2);
  assert.equal(mumNearby[0].hub.city, 'Mumbai');

  const allNearbyRes = await jsonReq('/api/vehicles/nearby?lat=19.0653&lng=72.8685&radiusKm=all');
  assert.equal(allNearbyRes.status, 200);
  assert.ok(
    (allNearbyRes.data.nearbyVehicles as unknown[]).length >= mumNearby.length,
  );

  // 17. Phases 1-15 API checks: categories counts, scooter asset, compliance, maintenance downtime,
  //     accessories + damage claims, rental extensions, KYC access logs + deletion, support inbox, & hubPerformance
  const catsRes = await jsonReq('/api/categories');
  assert.equal(catsRes.status, 200);
  const categoriesList = catsRes.data.categories as Array<{
    slug: string;
    vehicleCount: number;
    availableVehicleCount: number;
  }>;
  assert.ok(categoriesList.length >= 7);
  assert.ok(typeof categoriesList[0].vehicleCount === 'number');
  assert.ok(typeof categoriesList[0].availableVehicleCount === 'number');

  const scooterRes = await jsonReq('/api/vehicles/veh-08');
  assert.equal(scooterRes.status, 200);
  const scooter = scooterRes.data.vehicle as { images: string[]; variant: string; luggageCapacity: string };
  assert.ok(scooter.images[0].includes('vehicle_scooter_ev'));
  assert.ok(Boolean(scooter.variant));
  assert.equal(scooter.luggageCapacity, 'light');

  // Maintenance downtimeHours & nextServiceDue syncing on Completion
  const mntCreate = await jsonReq('/api/admin/maintenance', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      vehicleId: 'veh-09',
      title: '30,000 km Major Inspection',
      description: 'Brake pads and AC filter check',
      cost: 2800,
      scheduledDate: '2026-11-28',
      nextServiceDue: '2027-02-28',
      downtimeHours: 6.5,
      markVehicleUnavailable: true,
    }),
  });
  assert.equal(mntCreate.status, 201);

  const mntList = await jsonReq('/api/admin/maintenance', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const mntRecords = mntList.data.records as Array<{ id: string; vehicleId: string; downtimeHours: number }>;
  const createdMnt = mntRecords.find((m) => m.vehicleId === 'veh-09')!;
  assert.equal(createdMnt.downtimeHours, 6.5);

  const mntDone = await jsonReq(`/api/admin/maintenance/${createdMnt.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      status: 'Completed',
      nextServiceDue: '2027-03-15',
      restoreVehicleAvailability: true,
    }),
  });
  assert.equal(mntDone.status, 200);
  const syncedVeh09 = await jsonReq('/api/vehicles/veh-09');
  assert.equal((syncedVeh09.data.vehicle as { nextServiceDue: string }).nextServiceDue, '2027-03-15');

  // Rental Extension Request: overlap guard + approve updating booking & payment totals
  const extStart = new Date(Date.now() + 240 * 60 * 60 * 1000).toISOString();
  const extEnd = new Date(Date.now() + 288 * 60 * 60 * 1000).toISOString();
  const extNewEnd = new Date(Date.now() + 336 * 60 * 60 * 1000).toISOString();

  const bkgExtRes = await jsonReq('/api/bookings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      vehicleId: 'veh-09',
      pickupLocationId: 'loc-hyd-jh',
      pickupAt: extStart,
      returnAt: extEnd,
    }),
  });
  assert.equal(bkgExtRes.status, 201);
  const extBooking = bkgExtRes.data.booking as { id: string; totalEstimatedAmount: number };

  await jsonReq(`/api/admin/bookings/${extBooking.id}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });

  // Create overlapping reservation on veh-09 right after extEnd with another customer -> extension MUST return 409
  const conflictStart = new Date(Date.now() + 300 * 60 * 60 * 1000).toISOString();
  const conflictEnd = new Date(Date.now() + 324 * 60 * 60 * 1000).toISOString();
  const blockerBkg = await jsonReq('/api/bookings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${otherToken}` },
    body: JSON.stringify({
      vehicleId: 'veh-09',
      pickupLocationId: 'loc-hyd-jh',
      pickupAt: conflictStart,
      returnAt: conflictEnd,
    }),
  });
  assert.equal(blockerBkg.status, 201);

  const blockedExtReq = await jsonReq(`/api/bookings/${extBooking.id}/extension-request`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ requestedReturnAt: extNewEnd, reason: 'Client meeting extended' }),
  });
  assert.equal(blockedExtReq.status, 409);

  // Cancel blocker -> extension succeeds & admin approval updates booking + payment amount
  await jsonReq(`/api/bookings/${(blockerBkg.data.booking as { id: string }).id}/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${otherToken}` },
  });

  const extReqOk = await jsonReq(`/api/bookings/${extBooking.id}/extension-request`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ requestedReturnAt: extNewEnd, reason: 'Weekend family extend' }),
  });
  assert.equal(extReqOk.status, 201);
  const extId = String((extReqOk.data.extensionRequest as { id: string }).id);

  const extApprove = await jsonReq(`/api/admin/extensions/${extId}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ adminNotes: 'Slot cleared for 2-day extend' }),
  });
  assert.equal(extApprove.status, 200);

  const updatedExtBkg = await jsonReq(`/api/bookings/${extBooking.id}`, {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  const extBookingAfter = updatedExtBkg.data.booking as {
    rentalDays: number;
    totalEstimatedAmount: number;
    payment: { finalAmount: number };
  };
  assert.equal(extBookingAfter.rentalDays, 4);
  assert.ok(extBookingAfter.totalEstimatedAmount > extBooking.totalEstimatedAmount);
  assert.equal(extBookingAfter.payment.finalAmount, extBookingAfter.totalEstimatedAmount);

  // Handover accessories + Return accessories + Damage claim workflow
  const extPickup = await jsonReq(`/api/admin/bookings/${extBooking.id}/pickup`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      odometerStart: 5000,
      fuelLevelStart: 'Full',
      exteriorCondition: 'Good',
      interiorCondition: 'Clean',
      accessories: ['Spare Tyre', 'Active FASTag'],
      verifiedIdentity: true,
      verifiedLicence: true,
      activateImmediately: true,
    }),
  });
  assert.equal(extPickup.status, 200);

  const extReturn = await jsonReq(`/api/admin/bookings/${extBooking.id}/return`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      odometerEnd: 5210,
      fuelLevelEnd: 'Full',
      exteriorCondition: 'Minor Wear',
      interiorCondition: 'Clean',
      conditionStatus: 'Minor Wear',
      accessories: ['Spare Tyre'],
      damageCharges: 500,
      damageClaimStatus: 'Pending Review',
      finalizeImmediately: true,
    }),
  });
  assert.equal(extReturn.status, 200);

  const claimPatch = await jsonReq(`/api/admin/bookings/${extBooking.id}/damage-claim`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ damageClaimStatus: 'Settled', damageNotes: 'Resolved at hub counter' }),
  });
  assert.equal(claimPatch.status, 200);

  const bkgWithClaim = await jsonReq(`/api/bookings/${extBooking.id}`, {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(
    (bkgWithClaim.data.booking as { returnRecord: { damageClaimStatus: string } }).returnRecord.damageClaimStatus,
    'Settled',
  );

  // KYC Audit Logs + Document Delete
  const kycLogsRes = await jsonReq('/api/admin/kyc/logs', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(kycLogsRes.status, 200);
  const kycLogs = kycLogsRes.data.logs as Array<{ action: string; documentType?: string }>;
  assert.ok(kycLogs.some((l) => l.action === 'VIEW'));
  assert.ok(kycLogs.some((l) => l.action === 'VERIFY'));

  const extraKycUp = await jsonReq('/api/customer/kyc/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      documentType: 'PAN_CARD',
      fileName: 'pan_temp.png',
      mimeType: 'image/png',
      fileBase64: tinyPngBase64,
      consentAccepted: true,
    }),
  });
  assert.equal(extraKycUp.status, 201);
  const panDocId = String((extraKycUp.data.document as { documentId: string }).documentId);

  const kycDeleteRes = await jsonReq(`/api/admin/kyc/documents/${panDocId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(kycDeleteRes.status, 200);

  const logsAfterDelete = await jsonReq('/api/admin/kyc/logs', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.ok((logsAfterDelete.data.logs as Array<{ action: string }>).some((l) => l.action === 'DELETE'));

  // Authenticated Contact Inquiry -> Customer Tracker -> Admin Support Reply
  const custInquiry = await jsonReq('/api/contact', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      name: 'Priya Menon',
      email: 'priya.test@example.in',
      phone: '9876543210',
      subject: 'Invoice GST copy query',
      message: 'Please share confirmation of GST breakdown on my trip.',
    }),
  });
  assert.equal(custInquiry.status, 201);

  const myInqRes = await jsonReq('/api/customer/inquiries', {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(myInqRes.status, 200);
  const myInquiries = myInqRes.data.inquiries as Array<{ id: string; status: string }>;
  assert.ok(myInquiries.length >= 1);

  const adminInqPatch = await jsonReq(`/api/admin/inquiries/${myInquiries[0].id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      status: 'Resolved',
      adminResponse: 'GST breakdown is included directly inside your Digital Receipt and Agreement.',
    }),
  });
  assert.equal(adminInqPatch.status, 200);
  assert.equal((adminInqPatch.data.inquiry as { status: string }).status, 'Resolved');

  // Insights Hub Performance shape check
  const insightsHubCheck = await jsonReq('/api/admin/insights', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(insightsHubCheck.status, 200);
  const hubPerf = (insightsHubCheck.data.insights as {
    hubPerformance: Array<{ locationName: string; fleetCount: number; completedCount: number; utilizationPct: number }>;
  }).hubPerformance;
  assert.ok(hubPerf.length >= 4);
  assert.ok(typeof hubPerf[0].locationName === 'string');
  assert.ok(typeof hubPerf[0].fleetCount === 'number');
  assert.ok(typeof hubPerf[0].utilizationPct === 'number');

  // 18. Dynamic SQL-backed /api/vehicles querying (price, fuel, transmission, sorting & facets)
  const dynQueryRes = await jsonReq(
    '/api/vehicles?fuel=Electric&transmission=Automatic&priceMin=500&priceMax=5000&sort=price_asc&limit=10',
  );
  assert.equal(dynQueryRes.status, 200);
  const dynList = dynQueryRes.data.vehicles as Array<{
    id: string;
    fuelType: string;
    transmission: string;
    pricePerDay: number;
  }>;
  assert.ok(dynList.length >= 2);
  for (let i = 0; i < dynList.length; i += 1) {
    assert.equal(dynList[i].fuelType, 'Electric');
    assert.equal(dynList[i].transmission, 'Automatic');
    assert.ok(dynList[i].pricePerDay >= 500 && dynList[i].pricePerDay <= 5000);
    if (i > 0) assert.ok(dynList[i].pricePerDay >= dynList[i - 1].pricePerDay);
  }
  const facets = dynQueryRes.data.facets as {
    fuels: string[];
    transmissions: string[];
    minPricePerDay: number;
    maxPricePerDay: number;
  };
  assert.ok(facets.fuels.includes('Electric'));
  assert.ok(facets.transmissions.includes('Automatic'));
  assert.ok(facets.minPricePerDay > 0 && facets.maxPricePerDay >= facets.minPricePerDay);

  // 19. MaintenanceTracker compliance dates + automatic exclusion of Maintenance vehicles from user-facing booking engine
  const maintStartRes = await jsonReq('/api/admin/maintenance', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      vehicleId: 'veh-08',
      title: 'Battery & Brake Calibration',
      description: 'Hub workshop diagnostic and tyre tread rotation',
      cost: 1950,
      scheduledDate: '2026-11-29',
      nextServiceDue: '2027-05-01',
      downtimeHours: 5,
      markVehicleUnavailable: true,
    }),
  });
  assert.equal(maintStartRes.status, 201);

  // Update insurance and PUC dates via MaintenanceTracker edit-dates payload
  const complianceUpdate = await jsonReq('/api/admin/vehicles/veh-08', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      nextServiceDue: '2027-05-01',
      insuranceExpiry: '2027-11-30',
      pollutionCertExpiry: '2027-06-30',
    }),
  });
  assert.equal(complianceUpdate.status, 200);
  const updatedVeh08 = complianceUpdate.data.vehicle as {
    status: string;
    insuranceExpiry: string;
    pollutionCertExpiry: string;
  };
  assert.equal(updatedVeh08.status, 'Maintenance');
  assert.equal(updatedVeh08.insuranceExpiry, '2027-11-30');
  assert.equal(updatedVeh08.pollutionCertExpiry, '2027-06-30');

  // Verify veh-08 is automatically filtered out of customer listing, facets, recommendations, nearby, compare, and rejected on booking
  const catalogDuringMaint = await jsonReq('/api/vehicles?limit=50');
  assert.equal(catalogDuringMaint.status, 200);
  assert.equal(
    (catalogDuringMaint.data.vehicles as Array<{ id: string }>).some((v) => v.id === 'veh-08'),
    false,
  );
  assert.equal(
    (catalogDuringMaint.data.facets as { statuses: string[] }).statuses.includes('Maintenance'),
    false,
  );

  const recDuringMaint = await jsonReq('/api/recommendations', {
    method: 'POST',
    body: JSON.stringify({
      budgetPerDay: 2000,
      categorySlug: 'scooters',
      passengers: 1,
      fuelPreference: 'Any',
      transmissionPreference: 'Any',
      locationId: 'any',
    }),
  });
  assert.equal(recDuringMaint.status, 200);
  assert.equal(
    (recDuringMaint.data.recommendations as Array<{ vehicle: { id: string } }>).some(
      (r) => r.vehicle.id === 'veh-08',
    ),
    false,
  );

  const compareDuringMaint = await jsonReq('/api/compare', {
    method: 'POST',
    body: JSON.stringify({ vehicleIds: ['veh-08', 'veh-01'] }),
  });
  assert.equal(compareDuringMaint.status, 200);
  assert.equal(
    (compareDuringMaint.data.vehicles as Array<{ id: string }>).some((v) => v.id === 'veh-08'),
    false,
  );

  const nearbyDuringMaint = await jsonReq('/api/vehicles/nearby?includeUnavailable=1');
  assert.equal(nearbyDuringMaint.status, 200);
  assert.equal(
    (nearbyDuringMaint.data.nearbyVehicles as Array<{ vehicle: { id: string } }>).some(
      (n) => n.vehicle.id === 'veh-08',
    ),
    false,
  );

  const maintBookAttempt = await jsonReq('/api/bookings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({
      vehicleId: 'veh-08',
      pickupLocationId: 'loc-blr-ind',
      pickupAt: new Date(Date.now() + 360 * 60 * 60 * 1000).toISOString(),
      returnAt: new Date(Date.now() + 384 * 60 * 60 * 1000).toISOString(),
    }),
  });
  assert.equal(maintBookAttempt.status, 409);

  // Restore veh-08 back to Available via PUT /api/admin/vehicles/:id and verify it reappears
  const restoreRes = await jsonReq('/api/admin/vehicles/veh-08', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ status: 'Available' }),
  });
  assert.equal(restoreRes.status, 200);

  const catalogAfterRestore = await jsonReq('/api/vehicles?limit=50');
  assert.equal(
    (catalogAfterRestore.data.vehicles as Array<{ id: string }>).some((v) => v.id === 'veh-08'),
    true,
  );

  // 14. Verify GET /api/bookings?scope=history returns only past bookings with vehicle specs and receipt IDs
  const historyRes = await jsonReq('/api/bookings?scope=history', {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(historyRes.status, 200);
  const historyList = historyRes.data.bookings as Array<{
    id: string;
    status: string;
    vehicleFuelType?: string;
    vehicleTransmission?: string;
    vehicleSeatingCapacity?: number;
    categoryName?: string;
    payment?: { id: string; finalAmount: number } | null;
  }>;
  assert.ok(historyList.length >= 1, 'Expected at least 1 past booking in history');
  assert.equal(
    historyList.every((b) => ['Completed', 'Returned', 'Cancelled', 'Rejected'].includes(b.status)),
    true,
  );
  const completedItem = historyList.find((b) => b.status === 'Completed');
  assert.ok(completedItem, 'Expected completed booking in history');
  assert.ok(completedItem.vehicleFuelType, 'Expected vehicleFuelType on booking history');
  assert.ok(completedItem.vehicleTransmission, 'Expected vehicleTransmission on booking history');
  assert.ok(typeof completedItem.vehicleSeatingCapacity === 'number', 'Expected vehicleSeatingCapacity on booking history');
  assert.ok(completedItem.categoryName, 'Expected categoryName on booking history');
  assert.ok(completedItem.payment?.id, 'Expected payment.id for receipt link');

  // 15. Verify GET /api/vehicles/suggestions returns real-time popular category suggestions
  const sugRes = await jsonReq('/api/vehicles/suggestions?q=ev&limit=5');
  assert.equal(sugRes.status, 200);
  const sugList = sugRes.data.suggestions as Array<{
    category: { slug: string; name: string };
    isDirectMatch: boolean;
    isPopular: boolean;
  }>;
  assert.ok(sugList.length >= 3, 'Expected multiple category suggestions');
  assert.equal(sugList[0].category.slug, 'electric');
  assert.equal(sugList[0].isDirectMatch, true);
});

test('Authentication session persistence across HTTPS iframe cookies, /api/auth/me Bearer restoration, logout, and RBAC', async () => {
  // 1. Unauthenticated requests to protected endpoints return 401
  const unauthDash = await jsonReq('/api/customer/dashboard');
  assert.equal(unauthDash.status, 401);
  const unauthBookings = await jsonReq('/api/bookings');
  assert.equal(unauthBookings.status, 401);
  const unauthAdmin = await jsonReq('/api/admin/stats');
  assert.equal(unauthAdmin.status, 401);

  // 2. Register a customer simulating an HTTPS proxy request (x-forwarded-proto: https)
  const regRaw = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Forwarded-Proto': 'https',
    },
    body: JSON.stringify({
      fullName: 'Ananya Kulkarni',
      email: 'ananya.auth@example.in',
      phone: '9876501234',
      password: 'Customer@2026',
      confirmPassword: 'Customer@2026',
      acceptTerms: true,
    }),
  });
  assert.equal(regRaw.status, 201);
  const setCookieHeader = regRaw.headers.get('set-cookie') ?? '';
  assert.ok(setCookieHeader.includes('driveease_session='), 'Expected session cookie');
  assert.ok(setCookieHeader.includes('HttpOnly'), 'Expected HttpOnly flag');
  assert.ok(setCookieHeader.includes('SameSite=None'), 'Expected SameSite=None on HTTPS iframe proxy');
  assert.ok(setCookieHeader.includes('Secure'), 'Expected Secure flag on HTTPS');
  assert.ok(setCookieHeader.includes('Partitioned'), 'Expected Partitioned CHIPS attribute on HTTPS');

  const regJson = (await regRaw.json()) as { user: { id: string; role: string }; token: string };
  assert.equal(regJson.user.role, 'CUSTOMER');
  assert.ok(regJson.token.length > 20);

  const cookiePair = setCookieHeader.split(';')[0];

  // 3. Simulate page refresh: /api/auth/me with cookie restores user AND provides fresh Bearer token
  const meWithCookie = await jsonReq('/api/auth/me', {
    headers: { Cookie: cookiePair },
  });
  assert.equal(meWithCookie.status, 200);
  assert.equal((meWithCookie.data.user as { id: string }).id, regJson.user.id);
  const restoredToken = String(meWithCookie.data.token);
  assert.ok(restoredToken.length > 20);

  // 4. Protected customer endpoints succeed with restored Bearer token
  const dashRes = await jsonReq('/api/customer/dashboard', {
    headers: { Authorization: `Bearer ${restoredToken}` },
  });
  assert.equal(dashRes.status, 200);
  assert.equal((dashRes.data.profile as { id: string }).id, regJson.user.id);
  const dashLoyalty = dashRes.data.loyalty as {
    currentBalance: number;
    currentTier: { name: string };
    nextTier: { name: string } | null;
  };
  assert.equal(dashLoyalty.currentBalance, 0);
  assert.equal(dashLoyalty.currentTier.name, 'Bronze');
  assert.equal(dashLoyalty.nextTier?.name, 'Silver');

  const loyaltyRes = await jsonReq('/api/customer/loyalty', {
    headers: { Authorization: `Bearer ${restoredToken}` },
  });
  assert.equal(loyaltyRes.status, 200);
  assert.equal((loyaltyRes.data.loyalty as { currentTier: { name: string } }).currentTier.name, 'Bronze');

  const kycRes = await jsonReq('/api/customer/kyc', {
    headers: { Authorization: `Bearer ${restoredToken}` },
  });
  assert.equal(kycRes.status, 200);

  const favRes = await jsonReq('/api/customer/favourites', {
    headers: { Authorization: `Bearer ${restoredToken}` },
  });
  assert.equal(favRes.status, 200);

  const bookingsRes = await jsonReq('/api/bookings', {
    headers: { Authorization: `Bearer ${restoredToken}` },
  });
  assert.equal(bookingsRes.status, 200);

  // 5. Role separation: Admin cannot login via CUSTOMER portal; Customer cannot access /api/admin/*
  const custOnAdminEndpoint = await jsonReq('/api/admin/stats', {
    headers: { Authorization: `Bearer ${restoredToken}` },
  });
  assert.equal(custOnAdminEndpoint.status, 403);

  const adminOnCustomerPortal = await jsonReq('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'testadmin@driveease.in',
      password: 'AdminTest@2026',
      portal: 'CUSTOMER',
    }),
  });
  assert.equal(adminOnCustomerPortal.status, 403);

  // 6. Logout clears cookie with matching HTTPS attributes and subsequent /api/auth/me returns null
  const logoutRaw = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: {
      Cookie: cookiePair,
      'X-Forwarded-Proto': 'https',
      'X-Requested-With': 'PRUVO-App',
    },
  });
  assert.equal(logoutRaw.status, 200);
  const clearHeader = logoutRaw.headers.get('set-cookie') ?? '';
  assert.ok(clearHeader.includes('driveease_session=;'));
  assert.ok(clearHeader.includes('Max-Age=0'));
  assert.ok(clearHeader.includes('SameSite=None'));
  assert.ok(clearHeader.includes('Partitioned'));

  const meAnon = await jsonReq('/api/auth/me');
  assert.equal(meAnon.status, 200);
  assert.equal(meAnon.data.user, null);
  assert.equal(meAnon.data.token, null);

  // 7. Customer login again succeeds and issues new valid token
  const loginAgain = await jsonReq('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'ananya.auth@example.in',
      password: 'Customer@2026',
      portal: 'CUSTOMER',
      rememberMe: true,
    }),
  });
  assert.equal(loginAgain.status, 200);
  assert.ok(String(loginAgain.data.token).length > 20);
});

test('Pan-India location states, cities, branches, and state/city vehicle filtering APIs', async () => {
  // 1. All 36 Indian States & Union Territories are returned with activeBranchCount metadata
  const statesRes = await jsonReq('/api/locations/states');
  assert.equal(statesRes.status, 200);
  const states = statesRes.data.states as Array<{
    code: string;
    name: string;
    unionTerritory: boolean;
    activeBranchCount: number;
    hasActiveBranches: boolean;
  }>;
  assert.equal(states.length, 36);

  const karnataka = states.find((s) => s.name === 'Karnataka');
  const maharashtra = states.find((s) => s.name === 'Maharashtra');
  const goa = states.find((s) => s.name === 'Goa');
  assert.ok(karnataka && karnataka.hasActiveBranches && karnataka.activeBranchCount >= 1);
  assert.ok(maharashtra && maharashtra.hasActiveBranches && maharashtra.activeBranchCount >= 2);
  assert.ok(goa && !goa.hasActiveBranches && goa.activeBranchCount === 0);

  // 2. Cities endpoint distinguishes supported cities with vs without active pickup branches
  const mhCitiesRes = await jsonReq('/api/locations/cities?state=Maharashtra');
  assert.equal(mhCitiesRes.status, 200);
  const mhCities = mhCitiesRes.data.cities as Array<{
    city: string;
    state: string;
    hasActiveBranches: boolean;
    activeBranchCount: number;
  }>;
  assert.ok(mhCities.length >= 4);
  const mumbai = mhCities.find((c) => c.city === 'Mumbai');
  const nagpur = mhCities.find((c) => c.city === 'Nagpur');
  assert.ok(mumbai && mumbai.hasActiveBranches && mumbai.activeBranchCount >= 1);
  assert.ok(nagpur && !nagpur.hasActiveBranches && nagpur.activeBranchCount === 0);

  // 3. /api/locations filters active branches by state and city
  const mumBranchesRes = await jsonReq('/api/locations?state=Maharashtra&city=Mumbai');
  assert.equal(mumBranchesRes.status, 200);
  const mumBranches = mumBranchesRes.data.locations as Array<{ id: string; state: string; city: string }>;
  assert.ok(mumBranches.length >= 1);
  assert.ok(mumBranches.every((b) => b.state === 'Maharashtra' && b.city === 'Mumbai'));

  // 4. /api/vehicles filters dynamically by state and city
  const mumVehiclesRes = await jsonReq('/api/vehicles?state=Maharashtra&city=Mumbai&limit=50');
  assert.equal(mumVehiclesRes.status, 200);
  const mumVehicles = mumVehiclesRes.data.vehicles as Array<{
    id: string;
    supportedLocations?: Array<{ state?: string; city: string }>;
  }>;
  assert.ok(mumVehicles.length >= 1);
  assert.ok(
    mumVehicles.every((v) =>
      (v.supportedLocations ?? []).some((l) => l.state === 'Maharashtra' && l.city === 'Mumbai'),
    ),
  );

  // 5. Supported city without active branches returns empty fleet cleanly
  const goaVehiclesRes = await jsonReq('/api/vehicles?state=Goa&city=Panaji');
  assert.equal(goaVehiclesRes.status, 200);
  assert.equal(goaVehiclesRes.data.total, 0);
  assert.deepEqual(goaVehiclesRes.data.vehicles, []);

  // 6. GPS coordinates sort /api/locations nearest-first with distanceKm and respect radiusKm filter
  const mumGpsLocs = await jsonReq('/api/locations?lat=19.076&lng=72.8777&sort=distance');
  assert.equal(mumGpsLocs.status, 200);
  assert.equal(mumGpsLocs.data.sortedByDistance, true);
  const sortedLocs = mumGpsLocs.data.locations as Array<{
    id: string;
    city: string;
    distanceKm: number;
  }>;
  assert.ok(sortedLocs.length >= 4);
  assert.equal(sortedLocs[0].city, 'Mumbai');
  assert.ok(typeof sortedLocs[0].distanceKm === 'number' && sortedLocs[0].distanceKm < 10);
  for (let i = 1; i < sortedLocs.length; i += 1) {
    assert.ok(sortedLocs[i].distanceKm >= sortedLocs[i - 1].distanceKm);
  }

  const nearbyLocs25 = await jsonReq('/api/locations?lat=19.076&lng=72.8777&radiusKm=25');
  assert.equal(nearbyLocs25.status, 200);
  const locs25 = nearbyLocs25.data.locations as Array<{ city: string; distanceKm: number }>;
  assert.ok(locs25.length >= 1);
  assert.ok(locs25.every((l) => l.distanceKm <= 25));

  // Partial GPS params reject cleanly with 400
  const halfGpsRes = await jsonReq('/api/locations?lat=19.076');
  assert.equal(halfGpsRes.status, 400);

  // /api/vehicles filters by GPS radiusKm cleanly
  const mumGpsVehs = await jsonReq('/api/vehicles?lat=19.076&lng=72.8777&radiusKm=25&limit=50');
  assert.equal(mumGpsVehs.status, 200);
  const gpsVehs = mumGpsVehs.data.vehicles as Array<{
    supportedLocations?: Array<{ city: string }>;
  }>;
  assert.ok(gpsVehs.length >= 1);
  assert.ok(
    gpsVehs.every((v) => (v.supportedLocations ?? []).some((l) => l.city === 'Mumbai')),
  );
});

test('Admin Pan-India hub creation, supported city creation, search, status PATCH, and archive-on-conflict', async () => {
  const adminLogin = await jsonReq('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'testadmin@driveease.in',
      password: 'AdminTest@2026',
      portal: 'ADMIN',
    }),
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = String(adminLogin.data.token);

  // 1. Search distinguishes supported city without active hubs
  const searchJaipurBefore = await jsonReq('/api/locations/search?keyword=Jaipur');
  assert.equal(searchJaipurBefore.status, 200);
  const jBranchesBefore = searchJaipurBefore.data.branches as Array<{ id: string }>;
  const jCitiesBefore = searchJaipurBefore.data.cities as Array<{
    city: string;
    state: string;
    hasActiveBranches: boolean;
  }>;
  assert.equal(jBranchesBefore.length, 0);
  assert.ok(jCitiesBefore.some((c) => c.city === 'Jaipur' && c.state === 'Rajasthan' && !c.hasActiveBranches));

  // 2. Admin adds a new supported city in a Union Territory
  const addCityRes = await jsonReq('/api/admin/locations/cities', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      state: 'Puducherry',
      city: 'Karaikal',
      major: false,
    }),
  });
  assert.equal(addCityRes.status, 201);

  const pyCitiesRes = await jsonReq('/api/locations/cities?state=Puducherry');
  assert.equal(pyCitiesRes.status, 200);
  const pyCities = pyCitiesRes.data.cities as Array<{ city: string; hasActiveBranches: boolean }>;
  assert.ok(pyCities.some((c) => c.city === 'Karaikal' && !c.hasActiveBranches));

  // 3. Admin creates an active hub in Jaipur, Rajasthan with PIN code
  const createHubRes = await jsonReq('/api/admin/locations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Jaipur — MI Road Hub',
      state: 'Rajasthan',
      city: 'Jaipur',
      pinCode: '302001',
      address: '14 Mirza Ismail Road, Panch Batti, Jaipur 302001',
      hours: '06:00 AM – 11:00 PM Daily',
      phone: '+91 141 400 9900',
      isActive: true,
    }),
  });
  assert.equal(createHubRes.status, 201);
  const createdHub = createHubRes.data.location as {
    id: string;
    state: string;
    city: string;
    pinCode: string;
    isActive: boolean;
  };
  assert.equal(createdHub.state, 'Rajasthan');
  assert.equal(createdHub.city, 'Jaipur');
  assert.equal(createdHub.pinCode, '302001');
  assert.equal(createdHub.isActive, true);

  // Verify states & cities & search immediately reflect Jaipur hub
  const rjCitiesRes = await jsonReq('/api/locations/cities?state=Rajasthan');
  assert.equal(rjCitiesRes.status, 200);
  const jaipurCity = (rjCitiesRes.data.cities as Array<{ city: string; hasActiveBranches: boolean; activeBranchCount: number }>).find(
    (c) => c.city === 'Jaipur',
  );
  assert.ok(jaipurCity && jaipurCity.hasActiveBranches && jaipurCity.activeBranchCount === 1);

  const searchJaipurAfter = await jsonReq('/api/locations/search?keyword=302001');
  assert.equal(searchJaipurAfter.status, 200);
  const jBranchesAfter = searchJaipurAfter.data.branches as Array<{ id: string; name: string }>;
  assert.ok(jBranchesAfter.some((b) => b.id === createdHub.id && b.name === 'Jaipur — MI Road Hub'));

  // 4. PATCH /api/admin/locations/:id/status toggles active status
  const deactivateRes = await jsonReq(`/api/admin/locations/${createdHub.id}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ isActive: false }),
  });
  assert.equal(deactivateRes.status, 200);
  assert.equal((deactivateRes.data.location as { isActive: boolean }).isActive, false);

  const publicAfterDeactivate = await jsonReq('/api/locations?state=Rajasthan&city=Jaipur');
  assert.equal(publicAfterDeactivate.status, 200);
  assert.equal((publicAfterDeactivate.data.locations as unknown[]).length, 0);

  // Clean up test hub
  const cleanupRes = await jsonReq(`/api/admin/locations/${createdHub.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(cleanupRes.status, 200);
});

test('India-wide Hub APIs: Jabalpur/Delhi hubs, PIN search, fleet assignment, inter-hub transfer, and hub bookings', async () => {
  const adminLogin = await jsonReq('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'testadmin@driveease.in',
      password: 'AdminTest@2026',
      portal: 'ADMIN',
    }),
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = String(adminLogin.data.token);

  // 1. Jabalpur (MP) & New Delhi (DL) verified demo hubs exist with hubCode & isDemo=true
  const mpCitiesRes = await jsonReq('/api/hubs/cities?state=Madhya%20Pradesh');
  assert.equal(mpCitiesRes.status, 200);
  const jabalpurCity = (mpCitiesRes.data.cities as Array<{ city: string; hasActiveBranches: boolean }>).find(
    (c) => c.city === 'Jabalpur',
  );
  assert.ok(jabalpurCity && jabalpurCity.hasActiveBranches);

  const searchJbp = await jsonReq('/api/hubs/search?city=Jabalpur&state=Madhya%20Pradesh&pincode=482001');
  assert.equal(searchJbp.status, 200);
  const jbpHubs = searchJbp.data.hubs as Array<{ id: string; hubCode: string; isDemo: boolean; lat: number; lng: number }>;
  assert.equal(jbpHubs.length, 1);
  assert.equal(jbpHubs[0].hubCode, 'PRV-JBP-01');
  assert.equal(jbpHubs[0].isDemo, true);
  assert.ok(typeof jbpHubs[0].lat === 'number' && typeof jbpHubs[0].lng === 'number');

  // Invalid PIN code rejected cleanly
  const badPin = await jsonReq('/api/hubs/search?pincode=01234');
  assert.equal(badPin.status, 400);

  // Nearby hubs sorted nearest-first around New Delhi
  const nearbyDel = await jsonReq('/api/hubs/nearby?latitude=28.6139&longitude=77.2090&radiusKm=30');
  assert.equal(nearbyDel.status, 200);
  const delHubs = nearbyDel.data.hubs as Array<{ id: string; city: string; distanceKm: number }>;
  assert.ok(delHubs.some((h) => h.id === 'loc-del-cp'));

  // 2. Creating a hub without lat/lng must NOT invent coordinates
  const noCoordsHubRes = await jsonReq('/api/admin/hubs', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      hubName: 'Bhopal — Arera Colony Hub',
      hubCode: 'PRV-BHO-TEST',
      state: 'Madhya Pradesh',
      city: 'Bhopal',
      district: 'Bhopal',
      completeAddress: 'E-4 Arera Colony, Bhopal 462016',
      pinCode: '462016',
      contactNumber: '+91 755 246 8800',
      openingTime: '07:00',
      closingTime: '22:00',
      availableVehicleCategories: ['cars', 'suvs'],
      isActive: true,
      isDemo: false,
    }),
  });
  assert.equal(noCoordsHubRes.status, 201);
  const createdNoCoords = noCoordsHubRes.data.hub as { id: string; lat: number | null; lng: number | null; hubCode: string };
  assert.equal(createdNoCoords.hubCode, 'PRV-BHO-TEST');
  assert.equal(createdNoCoords.lat, null);
  assert.equal(createdNoCoords.lng, null);

  // 3. Assign fleet vehicle & transfer between hubs
  const assignRes = await jsonReq(`/api/admin/hubs/${createdNoCoords.id}/assign-vehicle`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ vehicleIds: ['veh-06'] }),
  });
  assert.equal(assignRes.status, 200);
  assert.ok(Number(assignRes.data.total) >= 1);

  const transferRes = await jsonReq('/api/admin/hubs/transfer-vehicle', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      vehicleId: 'veh-06',
      fromHubId: 'loc-mum-bkc',
      toHubId: createdNoCoords.id,
      reason: 'Festival fleet deployment to Bhopal',
    }),
  });
  assert.equal(transferRes.status, 200);
  const transfer = transferRes.data.transfer as { fromLocationId: string; toLocationId: string };
  assert.equal(transfer.toLocationId, createdNoCoords.id);

  const logsRes = await jsonReq(`/api/admin/hubs/transfers?hubId=${createdNoCoords.id}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(logsRes.status, 200);
  assert.ok((logsRes.data.transfers as unknown[]).length >= 1);

  // Transfer back to Mumbai before deleting test hub
  const revertTransfer = await jsonReq('/api/admin/hubs/transfer-vehicle', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      vehicleId: 'veh-06',
      fromHubId: createdNoCoords.id,
      toHubId: 'loc-mum-bkc',
      reason: 'End of test deployment',
    }),
  });
  assert.equal(revertTransfer.status, 200);

  // Hub bookings summary endpoint
  const hubBookingsRes = await jsonReq('/api/admin/hubs/loc-blr-ind/bookings', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(hubBookingsRes.status, 200);
  assert.ok(Array.isArray(hubBookingsRes.data.bookings));

  // Cleanup test hub
  const delRes = await jsonReq(`/api/admin/hubs/${createdNoCoords.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(delRes.status, 200);
});

test('Live Voice WebSocket server surfaces missing GEMINI_API_KEY honestly and tool queries return seeded catalog', async () => {
  const { WebSocket } = await import('ws');
  const { attachLiveVoiceWebSocket, queryLivePruvoVehicles, queryLivePruvoHubs } = await import(
    './liveVoiceServer.ts'
  );

  const vehicles = queryLivePruvoVehicles({ city: 'Bengaluru' });
  assert.ok(vehicles.length > 0, 'Expected Bengaluru available vehicles for live voice tool');

  const hubs = queryLivePruvoHubs({ city: 'Mumbai' });
  assert.ok(hubs.length > 0, 'Expected Mumbai active hubs for live voice tool');

  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  attachLiveVoiceWebSocket(server);

  const port = typeof address === 'object' && address ? address.port : 0;
  const msg = await new Promise<Record<string, unknown>>((resolve, reject) => {
    const client = new WebSocket(`ws://127.0.0.1:${port}/api/live-voice?voice=Zephyr`);
    const timer = setTimeout(() => {
      client.terminate();
      reject(new Error('Timed out waiting for Live Voice WebSocket response'));
    }, 4000);

    client.on('message', (data) => {
      clearTimeout(timer);
      const parsed = JSON.parse(data.toString()) as Record<string, unknown>;
      client.close();
      resolve(parsed);
    });
    client.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  if (prevKey !== undefined) {
    process.env.GEMINI_API_KEY = prevKey;
  }

  assert.equal(msg.type, 'error');
  assert.equal(msg.code, 'MISSING_API_KEY');
});

test('POST /api/maps/grounding validates queries and surfaces missing GEMINI_API_KEY honestly', async () => {
  const emptyRes = await jsonReq('/api/maps/grounding', {
    method: 'POST',
    body: JSON.stringify({ query: '   ' }),
  });
  assert.equal(emptyRes.status, 400);
  assert.equal(emptyRes.data.code, 'INVALID_QUERY');

  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;

  const missingKeyRes = await jsonReq('/api/maps/grounding', {
    method: 'POST',
    body: JSON.stringify({
      query: 'Nearby EV fast chargers',
      locationId: 'loc-blr-ind',
    }),
  });

  if (prevKey !== undefined) {
    process.env.GEMINI_API_KEY = prevKey;
  }

  assert.equal(missingKeyRes.status, 503);
  assert.equal(missingKeyRes.data.code, 'MISSING_API_KEY');
});

test('POST /api/maps/route-distance validates coordinates, hub lookup, and missing Maps API key', async () => {
  const invalidOrigin = await jsonReq('/api/maps/route-distance', {
    method: 'POST',
    body: JSON.stringify({
      originLat: 200,
      originLng: 77.5,
      locationId: 'loc-blr-ind',
    }),
  });
  assert.equal(invalidOrigin.status, 400);
  assert.equal(invalidOrigin.data.code, 'INVALID_ORIGIN');

  const unknownHub = await jsonReq('/api/maps/route-distance', {
    method: 'POST',
    body: JSON.stringify({
      originLat: 12.9716,
      originLng: 77.5946,
      locationId: 'loc-non-existent',
    }),
  });
  assert.equal(unknownHub.status, 404);
  assert.equal(unknownHub.data.code, 'HUB_NOT_FOUND');

  const prevServerKey = process.env.GOOGLE_MAPS_API_KEY;
  const prevViteKey = process.env.VITE_GOOGLE_MAPS_API_KEY;
  delete process.env.GOOGLE_MAPS_API_KEY;
  delete process.env.VITE_GOOGLE_MAPS_API_KEY;

  const missingKeyRes = await jsonReq('/api/maps/route-distance', {
    method: 'POST',
    body: JSON.stringify({
      originLat: 12.9716,
      originLng: 77.5946,
      locationId: 'loc-blr-ind',
      travelMode: 'DRIVING',
    }),
  });

  if (prevServerKey !== undefined) {
    process.env.GOOGLE_MAPS_API_KEY = prevServerKey;
  }
  if (prevViteKey !== undefined) {
    process.env.VITE_GOOGLE_MAPS_API_KEY = prevViteKey;
  }

  assert.equal(missingKeyRes.status, 503);
  assert.equal(missingKeyRes.data.code, 'MISSING_API_KEY');
});

test('Hub entity and APIs validate, persist, and expose operational business hours and operatingDays', async () => {
  const hubsRes = await jsonReq('/api/hubs');
  assert.equal(hubsRes.status, 200);
  const hubs = hubsRes.data.hubs as Array<{
    id: string;
    openingTime: string;
    closingTime: string;
    operatingDays: string;
    businessHours: string;
    isOpenNow: boolean;
  }>;
  assert.ok(hubs.length >= 6);
  for (const h of hubs) {
    assert.match(h.openingTime, /^([01]\d|2[0-3]):[0-5]\d$/);
    assert.match(h.closingTime, /^([01]\d|2[0-3]):[0-5]\d$/);
    assert.ok(h.operatingDays.length >= 3);
    assert.ok(h.businessHours.includes('AM') || h.businessHours.includes('PM'));
    assert.equal(typeof h.isOpenNow, 'boolean');
  }

  const admLogin = await jsonReq('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'testadmin@driveease.in', password: 'AdminTest@2026' }),
  });
  const adminToken = String(admLogin.data.token);

  const invalidHoursRes = await jsonReq('/api/admin/hubs', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Mysuru — Palace Road Hub',
      state: 'Karnataka',
      city: 'Mysuru',
      address: '21 Albert Victor Road, Mysuru 570001',
      pinCode: '570001',
      phone: '+91 821 400 1122',
      openingTime: '22:00',
      closingTime: '06:00',
      operatingDays: 'Mon – Sat',
    }),
  });
  assert.equal(invalidHoursRes.status, 400);

  const createRes = await jsonReq('/api/admin/hubs', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Mysuru — Palace Road Hub',
      state: 'Karnataka',
      city: 'Mysuru',
      address: '21 Albert Victor Road, Mysuru 570001',
      pinCode: '570001',
      phone: '+91 821 400 1122',
      openingTime: '07:30',
      closingTime: '21:30',
      operatingDays: 'Mon – Sat',
    }),
  });
  assert.equal(createRes.status, 201);
  const createdHub = createRes.data.hub as {
    id: string;
    openingTime: string;
    closingTime: string;
    operatingDays: string;
    businessHours: string;
  };
  assert.equal(createdHub.openingTime, '07:30');
  assert.equal(createdHub.closingTime, '21:30');
  assert.equal(createdHub.operatingDays, 'Mon – Sat');
  assert.equal(createdHub.businessHours, '07:30 AM – 09:30 PM (Mon – Sat)');

  const updateRes = await jsonReq(`/api/admin/hubs/${createdHub.id}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      openingTime: '08:00',
      closingTime: '22:00',
      operatingDays: 'Mon – Sun',
    }),
  });
  assert.equal(updateRes.status, 200);
  const updatedHub = updateRes.data.hub as {
    openingTime: string;
    closingTime: string;
    operatingDays: string;
    businessHours: string;
  };
  assert.equal(updatedHub.openingTime, '08:00');
  assert.equal(updatedHub.closingTime, '22:00');
  assert.equal(updatedHub.operatingDays, 'Mon – Sun');
  assert.equal(updatedHub.businessHours, '08:00 AM – 10:00 PM Daily (Mon – Sun)');

  const delRes = await jsonReq(`/api/admin/hubs/${createdHub.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(delRes.status, 200);
});
