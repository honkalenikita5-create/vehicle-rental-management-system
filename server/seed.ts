import { db, ensureVehiclePriceHistory } from './db.ts';
import { INDIAN_STATES, SEEDED_INDIAN_CITIES } from '../src/shared/indiaLocations.ts';
import { DEFAULT_OPERATING_DAYS, formatBusinessHours } from '../src/shared/hubHours.ts';

const IMG_SUV = '/src/assets/images/vehicle_suv_navy_1795184662040.jpg';
const IMG_EV = '/src/assets/images/vehicle_ev_white_1795184661821.jpg';
const IMG_CAR = '/src/assets/images/vehicle_car_royal_1795184661941.jpg';
const IMG_BIKE = '/src/assets/images/vehicle_bike_touring_1795184661281.jpg';
const IMG_SCOOTER = '/src/assets/images/vehicle_scooter_ev_1795444149926.jpg';
const IMG_VAN = '/src/assets/images/vehicle_van_executive_1795184661753.jpg';
const IMG_HERO = '/src/assets/images/hero_driveease_fleet_1795184661272.jpg';

function daysFromNowDate(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function seedInitialCatalogIfEmpty(): void {
  const now = new Date().toISOString();

  const insertStateStmt = db.prepare(
    'INSERT OR IGNORE INTO indian_states (code, name, is_union_territory, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
  );
  for (const st of INDIAN_STATES) {
    insertStateStmt.run(st.code, st.name, st.unionTerritory ? 1 : 0, now, now);
  }

  const insertCityStmt = db.prepare(
    'INSERT OR IGNORE INTO indian_cities (id, state_name, city_name, is_major, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  );
  for (const city of SEEDED_INDIAN_CITIES) {
    insertCityStmt.run(city.id, city.stateName, city.cityName, city.major ? 1 : 0, now, now);
  }

  const catCount = db.prepare('SELECT COUNT(*) as cnt FROM vehicle_categories').get() as { cnt: number };
  if (catCount.cnt === 0) {
    const categories = [
      { id: 'cat-cars', name: 'Cars', slug: 'cars', description: 'Agile hatchbacks and executive sedans for daily commutes and city drives.', sortOrder: 1 },
      { id: 'cat-suvs', name: 'SUVs', slug: 'suvs', description: 'Spacious 5 to 7-seater SUVs built for highway tours and family road trips.', sortOrder: 2 },
      { id: 'cat-ev', name: 'Electric Vehicles', slug: 'electric', description: 'Zero-emission electric cars and scooters with fast-charging support.', sortOrder: 3 },
      { id: 'cat-luxury', name: 'Luxury Vehicles', slug: 'luxury', description: 'Flagship executive sedans and premium SUVs for milestone occasions.', sortOrder: 4 },
      { id: 'cat-bikes', name: 'Bikes', slug: 'bikes', description: 'Touring and street motorcycles engineered for weekend mountain and coastal runs.', sortOrder: 5 },
      { id: 'cat-scooters', name: 'Scooters', slug: 'scooters', description: 'Lightweight automatic urban scooters for quick, traffic-smart errands.', sortOrder: 6 },
      { id: 'cat-vans', name: 'Vans', slug: 'vans', description: 'Executive multi-purpose vans with generous luggage and group seating.', sortOrder: 7 },
    ];
    const stmt = db.prepare(
      'INSERT INTO vehicle_categories (id, name, slug, description, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    for (const c of categories) {
      stmt.run(c.id, c.name, c.slug, c.description, c.sortOrder, now, now);
    }
  }

  const verifiedDemoHubs = [
    {
      id: 'loc-blr-ind',
      hubCode: 'PRV-BLR-01',
      state: 'Karnataka',
      name: 'Bengaluru — Indiranagar Hub',
      city: 'Bengaluru',
      district: 'Bengaluru Urban',
      address: '100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru 560038',
      pinCode: '560038',
      hours: '06:00 AM – 11:00 PM Daily',
      openingTime: '06:00',
      closingTime: '23:00',
      phone: '+91 80 4123 7800',
      categories: 'cars,suvs,electric,luxury,bikes,scooters',
      lat: 12.9784,
      lng: 77.6408,
    },
    {
      id: 'loc-mum-bkc',
      hubCode: 'PRV-BOM-01',
      state: 'Maharashtra',
      name: 'Mumbai — Bandra Kurla Hub',
      city: 'Mumbai',
      district: 'Mumbai Suburban',
      address: 'G Block, Bandra Kurla Complex, Bandra East, Mumbai 400051',
      pinCode: '400051',
      hours: '06:00 AM – 11:30 PM Daily',
      openingTime: '06:00',
      closingTime: '23:30',
      phone: '+91 22 4890 3210',
      categories: 'cars,suvs,electric,luxury,vans',
      lat: 19.0653,
      lng: 72.8685,
    },
    {
      id: 'loc-pun-kp',
      hubCode: 'PRV-PNQ-01',
      state: 'Maharashtra',
      name: 'Pune — Koregaon Park Hub',
      city: 'Pune',
      district: 'Pune',
      address: 'Lane 7, Koregaon Park, Pune 411001',
      pinCode: '411001',
      hours: '07:00 AM – 10:30 PM Daily',
      openingTime: '07:00',
      closingTime: '22:30',
      phone: '+91 20 6721 4400',
      categories: 'cars,suvs,bikes,scooters',
      lat: 18.5362,
      lng: 73.8940,
    },
    {
      id: 'loc-hyd-jh',
      hubCode: 'PRV-HYD-01',
      state: 'Telangana',
      name: 'Hyderabad — Jubilee Hills Hub',
      city: 'Hyderabad',
      district: 'Hyderabad',
      address: 'Road No. 36, Jubilee Hills, Hyderabad 500033',
      pinCode: '500033',
      hours: '06:30 AM – 11:00 PM Daily',
      openingTime: '06:30',
      closingTime: '23:00',
      phone: '+91 40 4912 8850',
      categories: 'cars,suvs,electric,luxury',
      lat: 17.4325,
      lng: 78.4070,
    },
    {
      id: 'loc-del-cp',
      hubCode: 'PRV-DEL-01',
      state: 'Delhi',
      name: 'New Delhi — Connaught Place Hub',
      city: 'New Delhi',
      district: 'New Delhi',
      address: 'Block B, Outer Circle, Connaught Place, New Delhi 110001',
      pinCode: '110001',
      hours: '06:00 AM – 11:30 PM Daily',
      openingTime: '06:00',
      closingTime: '23:30',
      phone: '+91 11 4123 7805',
      categories: 'cars,suvs,electric,luxury,vans',
      lat: 28.6315,
      lng: 77.2167,
    },
    {
      id: 'loc-wb-ccu',
      hubCode: 'PRV-CCU-01',
      state: 'West Bengal',
      name: 'Kolkata — Park Street Hub',
      city: 'Kolkata',
      district: 'Kolkata',
      address: '42 Park Street, Mullick Bazar, Kolkata 700016',
      pinCode: '700016',
      hours: '06:30 AM – 10:30 PM Daily',
      openingTime: '06:30',
      closingTime: '22:30',
      phone: '+91 33 4123 7807',
      categories: 'cars,suvs,electric',
      lat: 22.5535,
      lng: 88.3527,
    },
    {
      id: 'loc-gj-amd',
      hubCode: 'PRV-AMD-01',
      state: 'Gujarat',
      name: 'Ahmedabad — SG Highway Hub',
      city: 'Ahmedabad',
      district: 'Ahmedabad',
      address: 'Sarkhej - Gandhinagar Highway, Bodakdev, Ahmedabad 380054',
      pinCode: '380054',
      hours: '06:30 AM – 10:30 PM Daily',
      openingTime: '06:30',
      closingTime: '22:30',
      phone: '+91 79 4123 7808',
      categories: 'cars,suvs,electric,luxury',
      lat: 23.0258,
      lng: 72.5078,
    },
    {
      id: 'loc-mp-jbp',
      hubCode: 'PRV-JBP-01',
      state: 'Madhya Pradesh',
      name: 'Jabalpur — Civil Lines Hub',
      city: 'Jabalpur',
      district: 'Jabalpur',
      address: 'South Civil Lines, Near Station Road, Jabalpur 482001',
      pinCode: '482001',
      hours: '07:00 AM – 10:00 PM Daily',
      openingTime: '07:00',
      closingTime: '22:00',
      phone: '+91 761 240 1100',
      categories: 'cars,suvs,electric',
      lat: 23.1686,
      lng: 79.9339,
    },
  ];

  const locCount = db.prepare('SELECT COUNT(*) as cnt FROM rental_locations').get() as { cnt: number };
  const insertHubStmt = db.prepare(
    `INSERT OR IGNORE INTO rental_locations (
      id, hub_code, state, name, city, district, address, pin_code,
      hours, opening_time, closing_time, operating_days, business_hours,
      phone, available_vehicle_categories,
      lat, lng, is_active, is_demo, is_archived, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 0, ?, ?)`,
  );

  if (locCount.cnt === 0) {
    for (const l of verifiedDemoHubs) {
      const businessHours = formatBusinessHours({
        openingTime: l.openingTime,
        closingTime: l.closingTime,
        operatingDays: DEFAULT_OPERATING_DAYS,
      });
      insertHubStmt.run(
        l.id,
        l.hubCode,
        l.state,
        l.name,
        l.city,
        l.district,
        l.address,
        l.pinCode,
        l.hours,
        l.openingTime,
        l.closingTime,
        DEFAULT_OPERATING_DAYS,
        businessHours,
        l.phone,
        l.categories,
        l.lat,
        l.lng,
        now,
        now,
      );
    }
  } else {
    const panIndiaHubsMigrated = db
      .prepare("SELECT id FROM schema_migrations WHERE id = 'india_demo_hubs_v2'")
      .get();
    if (!panIndiaHubsMigrated) {
      for (const l of verifiedDemoHubs) {
        const businessHours = formatBusinessHours({
          openingTime: l.openingTime,
          closingTime: l.closingTime,
          operatingDays: DEFAULT_OPERATING_DAYS,
        });
        insertHubStmt.run(
          l.id,
          l.hubCode,
          l.state,
          l.name,
          l.city,
          l.district,
          l.address,
          l.pinCode,
          l.hours,
          l.openingTime,
          l.closingTime,
          DEFAULT_OPERATING_DAYS,
          businessHours,
          l.phone,
          l.categories,
          l.lat,
          l.lng,
          now,
          now,
        );
      }
      db.prepare('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)').run(
        'india_demo_hubs_v2',
        now,
      );
    }
  }

  const complianceDefaults: Record<
    string,
    {
      variant: string;
      luggageCapacity: 'light' | 'medium' | 'heavy';
      nextServiceDue: string;
      insuranceExpiry: string;
      registrationExpiry: string;
      pollutionCertExpiry: string;
    }
  > = {
    'veh-01': {
      variant: 'GT Line DSG',
      luggageCapacity: 'medium',
      nextServiceDue: daysFromNowDate(75),
      insuranceExpiry: daysFromNowDate(240),
      registrationExpiry: '2035-06-15',
      pollutionCertExpiry: daysFromNowDate(120),
    },
    'veh-02': {
      variant: 'AX7 Luxury Pack',
      luggageCapacity: 'heavy',
      nextServiceDue: daysFromNowDate(60),
      insuranceExpiry: daysFromNowDate(210),
      registrationExpiry: '2035-08-20',
      pollutionCertExpiry: daysFromNowDate(150),
    },
    'veh-03': {
      variant: 'Performance AWD',
      luggageCapacity: 'medium',
      nextServiceDue: daysFromNowDate(110),
      insuranceExpiry: daysFromNowDate(290),
      registrationExpiry: '2036-02-10',
      pollutionCertExpiry: '2036-02-10',
    },
    'veh-04': {
      variant: 'Marco Polo Executive',
      luggageCapacity: 'heavy',
      nextServiceDue: daysFromNowDate(48),
      insuranceExpiry: daysFromNowDate(195),
      registrationExpiry: '2035-05-12',
      pollutionCertExpiry: daysFromNowDate(95),
    },
    'veh-05': {
      variant: 'Hanle Black Kamet',
      luggageCapacity: 'light',
      nextServiceDue: daysFromNowDate(6),
      insuranceExpiry: daysFromNowDate(180),
      registrationExpiry: '2035-09-01',
      pollutionCertExpiry: daysFromNowDate(18),
    },
    'veh-06': {
      variant: 'ZX e:HEV Sensing',
      luggageCapacity: 'medium',
      nextServiceDue: daysFromNowDate(82),
      insuranceExpiry: daysFromNowDate(260),
      registrationExpiry: '2035-07-19',
      pollutionCertExpiry: daysFromNowDate(140),
    },
    'veh-07': {
      variant: 'xDrive60 M Sport',
      luggageCapacity: 'heavy',
      nextServiceDue: daysFromNowDate(135),
      insuranceExpiry: daysFromNowDate(310),
      registrationExpiry: '2036-03-01',
      pollutionCertExpiry: '2036-03-01',
    },
    'veh-08': {
      variant: '450X Pro 3.7 kWh',
      luggageCapacity: 'light',
      nextServiceDue: daysFromNowDate(90),
      insuranceExpiry: daysFromNowDate(225),
      registrationExpiry: '2035-10-15',
      pollutionCertExpiry: '2035-10-15',
    },
    'veh-09': {
      variant: 'SX(O) Knight',
      luggageCapacity: 'medium',
      nextServiceDue: daysFromNowDate(55),
      insuranceExpiry: daysFromNowDate(200),
      registrationExpiry: '2035-11-11',
      pollutionCertExpiry: daysFromNowDate(110),
    },
  };

  const vehCount = db.prepare('SELECT COUNT(*) as cnt FROM vehicles').get() as { cnt: number };
  if (vehCount.cnt === 0) {
    const demoVehicles = [
      {
        id: 'veh-01',
        name: 'Volkswagen Polo GT TSI',
        brand: 'Volkswagen',
        model: 'Polo GT',
        year: 2025,
        categorySlug: 'cars',
        fuelType: 'Petrol',
        transmission: 'Automatic',
        seatingCapacity: 5,
        pricePerDay: 1850,
        securityDeposit: 3000,
        locationId: 'loc-blr-ind',
        supportedLocationIds: ['loc-blr-ind', 'loc-pun-kp'],
        status: 'Available',
        registrationNumber: 'KA03DE4101',
        mileageKmplOrRange: '18.2 km/l',
        description: 'Demo fleet unit: Nimble turbocharged urban hatchback with dual-clutch DSG automatic transmission, crisp cornering stability, and wireless smartphone integration.',
        specs: { engineOrBattery: '1.0L TSI Turbo Petrol', mileageOrRange: '18.2 km/l', airbags: '4 Airbags', bootSpace: '280 L', ac: true, gps: true, abs: true },
        images: [IMG_CAR, IMG_HERO],
        isFeatured: 1,
      },
      {
        id: 'veh-02',
        name: 'Mahindra XUV700 AX7',
        brand: 'Mahindra',
        model: 'XUV700',
        year: 2025,
        categorySlug: 'suvs',
        fuelType: 'Diesel',
        transmission: 'Automatic',
        seatingCapacity: 7,
        pricePerDay: 3600,
        securityDeposit: 5000,
        locationId: 'loc-blr-ind',
        supportedLocationIds: ['loc-blr-ind', 'loc-hyd-jh', 'loc-mum-bkc', 'loc-del-cp', 'loc-mp-jbp'],
        status: 'Available',
        registrationNumber: 'KA03DE4102',
        mileageKmplOrRange: '15.4 km/l',
        description: 'Demo fleet unit: Flagship 7-seater highway SUV equipped with ADAS safety suite, panoramic sunroof, dual-zone climate control, and ample touring luggage space.',
        specs: { engineOrBattery: '2.2L mHawk Diesel', mileageOrRange: '15.4 km/l', airbags: '7 Airbags', bootSpace: '480 L (5-seat)', ac: true, gps: true, abs: true },
        images: [IMG_SUV, IMG_HERO],
        isFeatured: 1,
      },
      {
        id: 'veh-03',
        name: 'BYD Seal Executive EV',
        brand: 'BYD',
        model: 'Seal Performance',
        year: 2026,
        categorySlug: 'electric',
        fuelType: 'Electric',
        transmission: 'Automatic',
        seatingCapacity: 5,
        pricePerDay: 4200,
        securityDeposit: 6000,
        locationId: 'loc-blr-ind',
        supportedLocationIds: ['loc-blr-ind', 'loc-hyd-jh', 'loc-del-cp'],
        status: 'Available',
        registrationNumber: 'KA03DE4103',
        mileageKmplOrRange: '520 km/charge',
        description: 'Demo fleet unit: Whisper-quiet long-range electric fastback featuring 82.5 kWh Blade Battery, 150 kW DC fast charging, and adaptive cruise control.',
        specs: { engineOrBattery: '82.5 kWh Blade LFP', mileageOrRange: '520 km range', airbags: '8 Airbags', bootSpace: '400 L + 50 L Frunk', ac: true, gps: true, abs: true },
        images: [IMG_EV, IMG_HERO],
        isFeatured: 1,
      },
      {
        id: 'veh-04',
        name: 'Mercedes-Benz V-Class Executive',
        brand: 'Mercedes-Benz',
        model: 'V-Class Marco',
        year: 2025,
        categorySlug: 'vans',
        fuelType: 'Diesel',
        transmission: 'Automatic',
        seatingCapacity: 7,
        pricePerDay: 6800,
        securityDeposit: 10000,
        locationId: 'loc-mum-bkc',
        status: 'Available',
        registrationNumber: 'MH02DE5201',
        mileageKmplOrRange: '13.5 km/l',
        description: 'Demo fleet unit: Executive multi-purpose tourer with captain seats, dual electric sliding doors, conference seating, and generous airport luggage bay.',
        specs: { engineOrBattery: '2.0L OM654 Diesel', mileageOrRange: '13.5 km/l', airbags: '6 Airbags', bootSpace: '1,030 L', ac: true, gps: true, abs: true },
        images: [IMG_VAN, IMG_HERO],
        isFeatured: 1,
      },
      {
        id: 'veh-05',
        name: 'Royal Enfield Himalayan 450',
        brand: 'Royal Enfield',
        model: 'Himalayan 450',
        year: 2025,
        categorySlug: 'bikes',
        fuelType: 'Petrol',
        transmission: 'Manual',
        seatingCapacity: 2,
        pricePerDay: 1450,
        securityDeposit: 2500,
        locationId: 'loc-pun-kp',
        status: 'Available',
        registrationNumber: 'MH12DE3301',
        mileageKmplOrRange: '30.5 km/l',
        description: 'Demo fleet unit: Liquid-cooled adventure tourer fitted with pannier racks, switchable rear ABS, and Tripper navigation dash for Western Ghats trips.',
        specs: { engineOrBattery: '452cc Sherpa Liquid-Cooled', mileageOrRange: '30.5 km/l', airbags: 'N/A (Dual-Channel ABS)', bootSpace: 'Dual 26L Panniers', ac: false, gps: true, abs: true },
        images: [IMG_BIKE],
        isFeatured: 0,
      },
      {
        id: 'veh-06',
        name: 'Honda City e:HEV Hybrid',
        brand: 'Honda',
        model: 'City ZX Hybrid',
        year: 2025,
        categorySlug: 'cars',
        fuelType: 'Hybrid',
        transmission: 'Automatic',
        seatingCapacity: 5,
        pricePerDay: 2400,
        securityDeposit: 4000,
        locationId: 'loc-mum-bkc',
        supportedLocationIds: ['loc-mum-bkc', 'loc-gj-amd'],
        status: 'Available',
        registrationNumber: 'MH02DE5202',
        mileageKmplOrRange: '26.5 km/l',
        description: 'Demo fleet unit: Refined self-charging petrol-electric sedan delivering exceptional city efficiency and rear-seat executive legroom.',
        specs: { engineOrBattery: '1.5L Atkinson i-MMD Hybrid', mileageOrRange: '26.5 km/l', airbags: '6 Airbags', bootSpace: '410 L', ac: true, gps: true, abs: true },
        images: [IMG_EV, IMG_CAR],
        isFeatured: 0,
      },
      {
        id: 'veh-07',
        name: 'BMW i7 Luxury Flagship',
        brand: 'BMW',
        model: 'i7 xDrive60',
        year: 2026,
        categorySlug: 'luxury',
        fuelType: 'Electric',
        transmission: 'Automatic',
        seatingCapacity: 5,
        pricePerDay: 11500,
        securityDeposit: 15000,
        locationId: 'loc-hyd-jh',
        status: 'Available',
        registrationNumber: 'TS09DE7101',
        mileageKmplOrRange: '590 km/charge',
        description: 'Demo fleet unit: Ultra-refined all-electric luxury saloon with lounge seating, air suspension, Bowers & Wilkins audio, and zero-noise highway cruising.',
        specs: { engineOrBattery: '101.7 kWh Dual-Motor AWD', mileageOrRange: '590 km range', airbags: '8 Airbags', bootSpace: '500 L', ac: true, gps: true, abs: true },
        images: [IMG_EV, IMG_HERO],
        isFeatured: 1,
      },
      {
        id: 'veh-08',
        name: 'Ather 450X Pro Electric Scooter',
        brand: 'Ather',
        model: '450X 3.7 kWh',
        year: 2025,
        categorySlug: 'scooters',
        fuelType: 'Electric',
        transmission: 'Automatic',
        seatingCapacity: 2,
        pricePerDay: 650,
        securityDeposit: 1500,
        locationId: 'loc-pun-kp',
        status: 'Available',
        registrationNumber: 'MH12DE3302',
        mileageKmplOrRange: '130 km/charge',
        description: 'Demo fleet unit: Smart urban electric scooter with turn-by-turn navigation touchscreen cluster, reverse assist, and complimentary helmet kit.',
        specs: { engineOrBattery: '3.7 kWh Li-Ion Pack', mileageOrRange: '130 km range', airbags: 'N/A (CBS Braking)', bootSpace: '22 L Underseat', ac: false, gps: true, abs: false },
        images: [IMG_SCOOTER],
        isFeatured: 0,
      },
      {
        id: 'veh-09',
        name: 'Hyundai Creta SX(O) Turbo',
        brand: 'Hyundai',
        model: 'Creta',
        year: 2025,
        categorySlug: 'suvs',
        fuelType: 'Petrol',
        transmission: 'Manual',
        seatingCapacity: 5,
        pricePerDay: 2650,
        securityDeposit: 4000,
        locationId: 'loc-hyd-jh',
        supportedLocationIds: ['loc-hyd-jh', 'loc-wb-ccu', 'loc-mp-jbp'],
        status: 'Available',
        registrationNumber: 'TS09DE7102',
        mileageKmplOrRange: '17.4 km/l',
        description: 'Demo fleet unit: Popular mid-size crossover SUV with ventilated front seats, 360-degree camera, and balanced suspension for city and highway.',
        specs: { engineOrBattery: '1.5L MPi Petrol', mileageOrRange: '17.4 km/l', airbags: '6 Airbags', bootSpace: '433 L', ac: true, gps: true, abs: true },
        images: [IMG_SUV, IMG_CAR],
        isFeatured: 0,
      },
    ];

    const stmt = db.prepare(`
      INSERT INTO vehicles (
        id, name, brand, model, variant, year, category_slug, fuel_type, transmission,
        seating_capacity, luggage_capacity, price_per_day, security_deposit, location_id, status,
        registration_number, mileage_kmpl_or_range, next_service_due, insurance_expiry,
        registration_expiry, pollution_cert_expiry, description, specs_json,
        images_json, is_featured, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);

    const locStmt = db.prepare(
      'INSERT OR IGNORE INTO vehicle_locations (vehicle_id, location_id, created_at) VALUES (?, ?, ?)',
    );

    for (const v of demoVehicles) {
      const comp = complianceDefaults[v.id];
      stmt.run(
        v.id,
        v.name,
        v.brand,
        v.model,
        comp?.variant ?? null,
        v.year,
        v.categorySlug,
        v.fuelType,
        v.transmission,
        v.seatingCapacity,
        comp?.luggageCapacity ?? 'medium',
        v.pricePerDay,
        v.securityDeposit,
        v.locationId,
        v.status,
        v.registrationNumber,
        v.mileageKmplOrRange,
        comp?.nextServiceDue ?? null,
        comp?.insuranceExpiry ?? null,
        comp?.registrationExpiry ?? null,
        comp?.pollutionCertExpiry ?? null,
        v.description,
        JSON.stringify(v.specs),
        JSON.stringify(v.images),
        v.isFeatured,
        now,
        now,
      );
      const hubIds = 'supportedLocationIds' in v && Array.isArray(v.supportedLocationIds)
        ? v.supportedLocationIds
        : [v.locationId];
      for (const hubId of hubIds) {
        locStmt.run(v.id, hubId, now);
      }
    }
  } else {
    const panIndiaFleetLinked = db
      .prepare("SELECT id FROM schema_migrations WHERE id = 'india_demo_hubs_fleet_v2'")
      .get();
    if (!panIndiaFleetLinked) {
      const linkStmt = db.prepare(
        'INSERT OR IGNORE INTO vehicle_locations (vehicle_id, location_id, created_at) VALUES (?, ?, ?)',
      );
      const extraAssignments: Array<[string, string]> = [
        ['veh-02', 'loc-del-cp'],
        ['veh-02', 'loc-mp-jbp'],
        ['veh-03', 'loc-del-cp'],
        ['veh-06', 'loc-gj-amd'],
        ['veh-09', 'loc-wb-ccu'],
        ['veh-09', 'loc-mp-jbp'],
      ];
      for (const [vehId, hubId] of extraAssignments) {
        const vehExists = db.prepare('SELECT id FROM vehicles WHERE id = ?').get(vehId);
        const hubExists = db.prepare('SELECT id FROM rental_locations WHERE id = ?').get(hubId);
        if (vehExists && hubExists) {
          linkStmt.run(vehId, hubId, now);
        }
      }
      db.prepare('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)').run(
        'india_demo_hubs_fleet_v2',
        now,
      );
    }
  }

  // Safely upgrade veh-08 from the shared motorcycle placeholder to the dedicated electric scooter asset
  db.prepare('UPDATE vehicles SET images_json = ?, updated_at = ? WHERE id = ? AND images_json = ?').run(
    JSON.stringify([IMG_SCOOTER]),
    now,
    'veh-08',
    JSON.stringify([IMG_BIKE]),
  );

  db.prepare(
    'UPDATE vehicles SET description = ?, updated_at = ? WHERE id = ? AND description LIKE ?',
  ).run(
    'Demo fleet unit: Smart urban electric scooter with turn-by-turn navigation touchscreen cluster, reverse assist, and complimentary helmet kit.',
    now,
    'veh-08',
    '%Google Maps touchscreen cluster%',
  );

  // Backfill compliance/variant defaults on pre-existing seeded vehicles once
  const complianceMigrated = db
    .prepare("SELECT id FROM schema_migrations WHERE id = 'vehicle_compliance_backfill_v1'")
    .get();
  if (!complianceMigrated) {
    const updateCompStmt = db.prepare(`
      UPDATE vehicles
      SET variant = COALESCE(variant, ?),
          luggage_capacity = COALESCE(luggage_capacity, ?),
          next_service_due = COALESCE(next_service_due, ?),
          insurance_expiry = COALESCE(insurance_expiry, ?),
          registration_expiry = COALESCE(registration_expiry, ?),
          pollution_cert_expiry = COALESCE(pollution_cert_expiry, ?)
      WHERE id = ?
    `);
    for (const [vehId, comp] of Object.entries(complianceDefaults)) {
      updateCompStmt.run(
        comp.variant,
        comp.luggageCapacity,
        comp.nextServiceDue,
        comp.insuranceExpiry,
        comp.registrationExpiry,
        comp.pollutionCertExpiry,
        vehId,
      );
    }
    db.prepare('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)').run(
      'vehicle_compliance_backfill_v1',
      now,
    );
  }

  // Ensure all existing and newly seeded vehicles have 30-day price history records
  const allVehicles = db
    .prepare('SELECT id, price_per_day FROM vehicles')
    .all() as Array<{ id: string; price_per_day: number }>;
  for (const v of allVehicles) {
    ensureVehiclePriceHistory(v.id, Number(v.price_per_day));
  }

  // Seed initial customer reviews for demo vehicles if none exist yet
  const reviewCount = db.prepare('SELECT COUNT(*) as cnt FROM vehicle_reviews').get() as { cnt: number };
  if (reviewCount.cnt === 0) {
    const existingIds = new Set(allVehicles.map((v) => v.id));
    const daysAgoIso = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    const seedReviews = [
      {
        id: 'rev-seed-01',
        vehicleId: 'veh-01',
        authorName: 'Ananya Rao',
        rating: 5,
        title: 'Crisp DSG shifts and effortless city driving',
        comment: 'Picked up from Indiranagar Hub in under 10 minutes. Cabin was spotless, AC cooled fast in afternoon traffic, and the turbo engine made the Mysuru highway run genuinely fun.',
        daysAgo: 4,
      },
      {
        id: 'rev-seed-02',
        vehicleId: 'veh-01',
        authorName: 'Karthik Nair',
        rating: 5,
        title: 'Ideal hatchback for a 3-day work trip',
        comment: 'Very steady at highway speeds and surprisingly frugal on fuel. Handover inspection with photos gave full peace of mind.',
        daysAgo: 11,
      },
      {
        id: 'rev-seed-03',
        vehicleId: 'veh-01',
        authorName: 'Vikram Kulkarni',
        rating: 4,
        title: 'Clean interior and smooth suspension',
        comment: 'Great car for two people with weekend bags. Boot is compact for four large suitcases, so pack light for longer family trips.',
        daysAgo: 19,
      },
      {
        id: 'rev-seed-04',
        vehicleId: 'veh-02',
        authorName: 'Meera Iyer',
        rating: 5,
        title: 'Commanding highway SUV for family road trips',
        comment: 'Took all six of us comfortably to Coorg. ADAS cruise assist and dual-zone climate control kept everyone relaxed on the 5-hour drive.',
        daysAgo: 3,
      },
      {
        id: 'rev-seed-05',
        vehicleId: 'veh-02',
        authorName: 'Siddharth Deshmukh',
        rating: 4,
        title: 'Spacious 7-seater with strong diesel torque',
        comment: 'Effortless overtaking on ghats even with full passenger load. Pickup staff walked us through every feature before departure.',
        daysAgo: 14,
      },
      {
        id: 'rev-seed-06',
        vehicleId: 'veh-03',
        authorName: 'Rohan Verma',
        rating: 5,
        title: 'Silent acceleration and dependable real-world range',
        comment: 'Covered 390 km on a single charge with 22% battery remaining. Quiet cabin and quick DC top-up at the highway station.',
        daysAgo: 6,
      },
      {
        id: 'rev-seed-07',
        vehicleId: 'veh-04',
        authorName: 'Neha Chawla',
        rating: 5,
        title: 'Executive comfort for outstation team travel',
        comment: 'Captain chairs and sliding electric doors made airport transfers seamless for our visiting leadership team.',
        daysAgo: 8,
      },
      {
        id: 'rev-seed-08',
        vehicleId: 'veh-05',
        authorName: 'Arjun Shetty',
        rating: 5,
        title: 'Built for Western Ghats curves and bad patches',
        comment: 'Suspension soaked up broken tarmac effortlessly. Pannier racks fit all our riding gear cleanly.',
        daysAgo: 9,
      },
      {
        id: 'rev-seed-09',
        vehicleId: 'veh-06',
        authorName: 'Pooja Joshi',
        rating: 5,
        title: 'Unmatched city fuel efficiency',
        comment: 'Averaged over 24 km/l across Mumbai traffic. Very quiet at low speeds in EV mode.',
        daysAgo: 7,
      },
      {
        id: 'rev-seed-10',
        vehicleId: 'veh-09',
        authorName: 'Devansh Patel',
        rating: 4,
        title: 'Balanced ride quality and ventilated seats',
        comment: 'Ventilated front seats were a lifesaver during peak afternoon drives. Easy return check-in at Jubilee Hills Hub.',
        daysAgo: 12,
      },
    ];

    const revStmt = db.prepare(
      `INSERT INTO vehicle_reviews (
        id, vehicle_id, user_id, author_name, rating, title, comment, is_verified_renter, created_at, updated_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, 1, ?, ?)`,
    );

    for (const r of seedReviews) {
      if (existingIds.has(r.vehicleId)) {
        const ts = daysAgoIso(r.daysAgo);
        revStmt.run(r.id, r.vehicleId, r.authorName, r.rating, r.title, r.comment, ts, ts);
      }
    }
  }
}
