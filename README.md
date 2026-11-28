# PRUVO – Multi-Vehicle Self-Drive Rental Management System

**Tagline:** Your Journey. Your Choice. Your PRUVO.

PRUVO is a full-stack multi-vehicle self-drive rental management system built with **React 19, TypeScript, Tailwind CSS, Node.js, Express.js, and persistent SQLite (`node:sqlite`)** featuring separate Customer and Administrator portals, role-based access control (RBAC), transactional availability locking, Digital Pickup & Return Passports, ReturnGuard live countdowns, simulated payment receipts, driving licence verification, maintenance tracking, CSV reporting, Fleet Insights, and the **PRUVO SmartFit AI** vehicle recommendation engine.

> **Database Architecture Note:** Google AI Studio Firebase setup was declined during provisioning, so PRUVO implements the secure, compatible full-stack persistence alternative specified in the project brief: a persistent server-side SQLite relational database (`data/driveease.db`), server-side `scrypt` password hashing + HMAC-SHA256 signed `HttpOnly` session cookies, transactional SQLite locks (`BEGIN IMMEDIATE`), and private server-side file storage for driving licence and inspection documents (`data/uploads/`).

---

## 1. Completed Features

- **Public & Customer Portal**:
  - **Home Page**: PRUVO hero showcase (*"Your Journey. Your Choice."*), live hub/date/category search panel, popular categories, featured vehicles, Why Choose PRUVO, How It Works, testimonials, FAQs, and interactive Contact Support form.
  - **Vehicle Catalogue (`/vehicles`)**: Live search, category filter, hub filter, fuel & transmission filters, max price filter, date-range availability filter, sorting, and pagination.
  - **Vehicle Details (`/vehicles/:id`)**: Multi-image gallery, technical specifications, FairFare transparent pricing calculator with add-ons, real-time schedule & slot availability, alternative vehicle suggestions, and transactional booking submission.
  - **PRUVO SmartFit AI (`/find-my-ride`)**: Explainable weighted 9-factor scoring (`0–100`) evaluating budget, category, passenger capacity, luggage suitability, trip purpose, fuel, transmission, hub location, and live date availability.
  - **Side-by-Side Comparison (`/compare`)**: Compare up to 3 vehicles across pricing, specs, luggage capacity, safety features, and live criteria suitability scores.
  - **Customer Registration & Login (`/register`, `/login`)**: Separate Customer and PRUVO Administration login tabs, Indian mobile validation, password strength checks, duplicate protection, password visibility toggle, forgot-password flow, and strict `CUSTOMER`-only public registration.
  - **Customer Dashboard (`/dashboard`)**: ReturnGuard live rental countdown & late-fee monitor, Digital Pickup Passport confirmation, booking counts, filterable booking history, saved favourites, SmartFit AI history, notifications, and payment history.
  - **Customer Profile (`/profile`)**: Profile updates, password change, and private driving licence upload & verification status.
  - **Simulated Checkout & Receipt (`/checkout/:bookingId`, `/receipt/:paymentId`)**: Clearly labeled prototype payment simulation (UPI, Card, Cash at Hub) with server-validated transaction references and printable PRUVO receipts.

- **PRUVO Administration Portal (`/admin`)**:
  - **Live Dashboard**: Real-time KPIs, Monthly Revenue chart, Category Distribution chart, Recent Bookings, and Recent Customers.
  - **Vehicle Management**: Full CRUD, local vehicle image upload, status toggling (`Available`, `Maintenance`, `Inactive`).
  - **Customer & Licence Management**: Searchable customer list, booking history inspector, protected licence document viewer, Approve/Reject licence verification, Activate/Deactivate accounts.
  - **Pre-Trip Inspections (`Inspections` tab)**: Record odometer reading, fuel level, exterior/interior condition, and up to 4 vehicle inspection image placeholders linked directly to an approved booking before moving to `Active` status.
  - **Booking, Pickup & Return Management**: Approve/reject/cancel bookings, Digital Pickup Passport handover (`Approved` -> `Pickup Confirmed` -> `Active`), return inspection with automatic late-fee calculation (1-hour grace + 15%/hr) & damage charges (`Returned` -> `Completed`).
  - **Payments, Refunds & Maintenance**: Transaction filtering, deposit/full refund recording, maintenance scheduling, and availability restoration.
  - **Reports & Fleet Insights**: Daily Revenue, Monthly Revenue, Bookings, Customers, Vehicle Utilization, and Maintenance Expense CSV exports, plus statistical demand forecasting and fleet analytics.

---

## 2. Database Schema (`data/driveease.db`)

1. `users` — Customers and Administrators (`role`: `CUSTOMER` | `ADMIN`, `scrypt` salted password hashes)
2. `vehicle_categories` — Cars, SUVs, Electric Vehicles, Luxury Vehicles, Bikes, Scooters, Vans
3. `rental_locations` — Pickup hubs (Bengaluru, Mumbai, Pune, Hyderabad)
4. `vehicles` — Fleet units, specs JSON, images JSON, daily rates, security deposits, statuses
5. `driving_licences` — Customer licence numbers, expiry dates, private document paths, verification status
6. `bookings` — Reservations with pickup/return ISO timestamps, pricing breakdown, statuses
7. `payments` — Simulated payment transactions, charges, statuses, transaction refs
8. `refunds` — Recorded refund amounts, reasons, and audit references
9. `pickup_records` — Handover identity/licence checks, start odometer, fuel level, exterior/interior condition, photos
10. `return_records` — Return odometer, condition inspection, damage & late-fee settlement, photos
11. `maintenance_records` — Service logs, expenses, scheduled/completed timestamps
12. `notifications` — Customer alerts for booking, payment, pickup, return, and licence updates
13. `saved_vehicles` & `recommendation_history` — Customer shortlists and SmartFit AI search history

---

## 3. Environment Variables (`.env.example`)

- `APP_URL`: Public application URL
- `SESSION_SECRET`: HMAC-SHA256 signing key for session cookies (auto-generated and persisted in `data/.session_secret` if unset)
- `ADMIN_BOOTSTRAP_TOKEN`: Optional secret token for one-time initial admin creation when zero admin accounts exist
- `GEMINI_API_KEY`: Optional (not required for the deterministic PRUVO SmartFit AI recommendation engine)

---

## 4. Creating the First Administrator Account

Public registration (`/register`) strictly creates `CUSTOMER` accounts only. No administrator password is ever hardcoded in frontend or backend source code.

Create the first administrator account securely from the server shell:

```bash
npm run create-admin -- --name "Fleet Admin" --email "admin@pruvo.in" --phone "9800000000" --password "StrongAdminPassword@2026"
```

Alternatively, when zero admin accounts exist, the server logs a one-time `ADMIN_BOOTSTRAP_TOKEN` to stdout that can be used once on the **Admin Login** tab's setup form.

---

## 5. Running & Testing Locally

```bash
# Install dependencies
npm install

# Run unit & API integration tests
npm test
npx --yes tsx --test src/shared/validation.test.ts src/shared/recommendation.test.ts server/api.test.ts

# Type-check
npm run lint

# Start full-stack Express + Vite server on port 3000
npm run dev

# Build production frontend & run production server
npm run build
npm start
```
