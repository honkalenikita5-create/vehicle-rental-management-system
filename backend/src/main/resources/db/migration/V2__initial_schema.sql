-- Initial core PRUVO schema for users, vehicle categories, rental locations, vehicles, and bookings.
-- Compatible with both PostgreSQL and H2 (MODE=PostgreSQL).

CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(64) PRIMARY KEY,
    full_name VARCHAR(160) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    phone VARCHAR(32) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('CUSTOMER', 'ADMIN')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE TABLE IF NOT EXISTS vehicle_categories (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(64) NOT NULL UNIQUE,
    description TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE TABLE IF NOT EXISTS rental_locations (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(160) NOT NULL,
    city VARCHAR(100) NOT NULL,
    address VARCHAR(500) NOT NULL,
    hours VARCHAR(120) NOT NULL,
    phone VARCHAR(32) NOT NULL,
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE TABLE IF NOT EXISTS vehicles (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(160) NOT NULL,
    brand VARCHAR(100) NOT NULL,
    model VARCHAR(100) NOT NULL,
    variant VARCHAR(120),
    year INTEGER NOT NULL,
    category_slug VARCHAR(64) NOT NULL,
    fuel_type VARCHAR(32) NOT NULL CHECK (fuel_type IN ('Petrol', 'Diesel', 'Electric', 'Hybrid', 'CNG')),
    transmission VARCHAR(32) NOT NULL CHECK (transmission IN ('Manual', 'Automatic')),
    seating_capacity INTEGER NOT NULL CHECK (seating_capacity > 0),
    luggage_capacity VARCHAR(32),
    price_per_day NUMERIC(12, 2) NOT NULL,
    security_deposit NUMERIC(12, 2) NOT NULL,
    location_id VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL CHECK (status IN ('Available', 'Rented', 'Maintenance', 'Inactive')),
    registration_number VARCHAR(32) NOT NULL UNIQUE,
    mileage_kmpl_or_range VARCHAR(64) NOT NULL,
    next_service_due VARCHAR(32),
    insurance_expiry VARCHAR(32),
    registration_expiry VARCHAR(32),
    pollution_cert_expiry VARCHAR(32),
    description TEXT NOT NULL,
    specs_json TEXT NOT NULL,
    images_json TEXT NOT NULL,
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT fk_vehicles_category FOREIGN KEY (category_slug) REFERENCES vehicle_categories(slug),
    CONSTRAINT fk_vehicles_location FOREIGN KEY (location_id) REFERENCES rental_locations(id)
);

CREATE TABLE IF NOT EXISTS vehicle_locations (
    vehicle_id VARCHAR(64) NOT NULL,
    location_id VARCHAR(64) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (vehicle_id, location_id),
    CONSTRAINT fk_vehicle_locations_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
    CONSTRAINT fk_vehicle_locations_location FOREIGN KEY (location_id) REFERENCES rental_locations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bookings (
    id VARCHAR(64) PRIMARY KEY,
    booking_code VARCHAR(40) NOT NULL UNIQUE,
    customer_id VARCHAR(64) NOT NULL,
    vehicle_id VARCHAR(64) NOT NULL,
    pickup_location_id VARCHAR(64) NOT NULL,
    pickup_at TIMESTAMP WITH TIME ZONE NOT NULL,
    return_at TIMESTAMP WITH TIME ZONE NOT NULL,
    rental_days INTEGER NOT NULL CHECK (rental_days > 0),
    base_amount NUMERIC(12, 2) NOT NULL,
    security_deposit NUMERIC(12, 2) NOT NULL,
    discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    additional_charges NUMERIC(12, 2) NOT NULL DEFAULT 0,
    optional_charges_json TEXT NOT NULL DEFAULT '[]',
    total_estimated_amount NUMERIC(12, 2) NOT NULL,
    status VARCHAR(32) NOT NULL CHECK (
        status IN (
            'Pending',
            'Approved',
            'Pickup Confirmed',
            'Active',
            'Returned',
            'Completed',
            'Rejected',
            'Cancelled'
        )
    ),
    notes TEXT,
    rejection_reason TEXT,
    pickup_confirmed_at TIMESTAMP WITH TIME ZONE,
    customer_pickup_confirmed_at TIMESTAMP WITH TIME ZONE,
    returned_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT chk_bookings_dates CHECK (return_at > pickup_at),
    CONSTRAINT fk_bookings_customer FOREIGN KEY (customer_id) REFERENCES users(id),
    CONSTRAINT fk_bookings_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id),
    CONSTRAINT fk_bookings_location FOREIGN KEY (pickup_location_id) REFERENCES rental_locations(id)
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_vehicles_category ON vehicles(category_slug);
CREATE INDEX IF NOT EXISTS idx_vehicles_location ON vehicles(location_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_status ON vehicles(status);
CREATE INDEX IF NOT EXISTS idx_vehicle_locations_veh ON vehicle_locations(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_locations_loc ON vehicle_locations(location_id);
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings(customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_vehicle_dates ON bookings(vehicle_id, pickup_at, return_at);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
