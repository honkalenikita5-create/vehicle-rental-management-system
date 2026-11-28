-- Optional MySQL 8+ bootstrap script for PRUVO (pruvo_db)
-- Demonstrates the JOINED inheritance table layout for User -> Customer / Admin
-- plus India-wide pickup_locations, vehicle_transfer_logs, and initial verified demo hubs.
-- Note: With application.properties (spring.jpa.hibernate.ddl-auto=update),
-- Hibernate also auto-creates/updates all entity tables upon startup.

CREATE DATABASE IF NOT EXISTS pruvo_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE pruvo_db;

CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(64) PRIMARY KEY,
    full_name VARCHAR(160) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    phone VARCHAR(32) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    INDEX idx_users_role (role)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS customers (
    user_id VARCHAR(64) PRIMARY KEY,
    driving_licence_number VARCHAR(40),
    kyc_status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    loyalty_points INT NOT NULL DEFAULT 0,
    preferred_city VARCHAR(100),
    CONSTRAINT fk_customers_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS admins (
    user_id VARCHAR(64) PRIMARY KEY,
    employee_code VARCHAR(40),
    department VARCHAR(80) NOT NULL DEFAULT 'Operations',
    hub_scope VARCHAR(120) NOT NULL DEFAULT 'PAN_INDIA',
    can_manage_locations BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT fk_admins_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS pickup_locations (
    location_id VARCHAR(64) PRIMARY KEY,
    hub_code VARCHAR(32) NOT NULL UNIQUE,
    state VARCHAR(100) NOT NULL,
    city VARCHAR(100) NOT NULL,
    district VARCHAR(100) NOT NULL,
    branch_name VARCHAR(160) NOT NULL,
    complete_address VARCHAR(500) NOT NULL,
    pin_code VARCHAR(10) NOT NULL,
    contact_number VARCHAR(32) NOT NULL,
    latitude DOUBLE,
    longitude DOUBLE,
    opening_time VARCHAR(16) NOT NULL,
    closing_time VARCHAR(16) NOT NULL,
    operating_days VARCHAR(64) NOT NULL DEFAULT 'Mon – Sun',
    business_hours VARCHAR(120) NOT NULL DEFAULT '06:00 AM – 11:00 PM Daily (Mon – Sun)',
    available_vehicle_categories VARCHAR(255) NOT NULL DEFAULT 'cars,suvs,electric,luxury,bikes,scooters,vans',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    INDEX idx_pickup_locations_state_city_active (state, city, is_active),
    INDEX idx_pickup_locations_pin_code (pin_code),
    INDEX idx_pickup_locations_hub_code (hub_code)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS vehicle_transfer_logs (
    id VARCHAR(64) PRIMARY KEY,
    vehicle_id VARCHAR(64) NOT NULL,
    vehicle_name VARCHAR(160) NOT NULL,
    registration_number VARCHAR(32) NOT NULL,
    from_location_id VARCHAR(64),
    from_hub_name VARCHAR(160),
    to_location_id VARCHAR(64) NOT NULL,
    to_hub_name VARCHAR(160) NOT NULL,
    transferred_by_admin_id VARCHAR(64),
    reason VARCHAR(500),
    transferred_at DATETIME(6) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    INDEX idx_transfer_vehicle (vehicle_id, transferred_at),
    INDEX idx_transfer_from_loc (from_location_id),
    INDEX idx_transfer_to_loc (to_location_id)
) ENGINE=InnoDB;

-- Verified initial demo hub records (marked is_demo = TRUE; non-hub cities stay unseeded)
INSERT IGNORE INTO pickup_locations (
    location_id, hub_code, state, city, district, branch_name, complete_address,
    pin_code, contact_number, latitude, longitude, opening_time, closing_time,
    operating_days, business_hours, available_vehicle_categories, is_active, is_demo,
    is_archived, created_at, updated_at
) VALUES
    ('loc-blr-ind', 'PRV-BLR-01', 'Karnataka', 'Bengaluru', 'Bengaluru Urban', 'Bengaluru - Indiranagar Hub', '100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru', '560038', '+91 80 4123 7801', 12.9784, 77.6408, '06:00', '23:00', 'Mon – Sun', '06:00 AM – 11:00 PM Daily (Mon – Sun)', 'cars,suvs,electric,luxury,bikes,scooters', TRUE, TRUE, FALSE, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6)),
    ('loc-mum-bkc', 'PRV-BOM-01', 'Maharashtra', 'Mumbai', 'Mumbai Suburban', 'Mumbai - Bandra Kurla Complex', 'G Block, Bandra Kurla Complex, Bandra East, Mumbai', '400051', '+91 22 4123 7802', 19.0653, 72.8685, '06:00', '23:00', 'Mon – Sun', '06:00 AM – 11:00 PM Daily (Mon – Sun)', 'cars,suvs,electric,luxury,vans', TRUE, TRUE, FALSE, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6)),
    ('loc-pun-kp', 'PRV-PNQ-01', 'Maharashtra', 'Pune', 'Pune', 'Pune - Koregaon Park Hub', 'Lane 7, Koregaon Park, Pune', '411001', '+91 20 4123 7803', 18.5362, 73.8940, '07:00', '22:00', 'Mon – Sun', '07:00 AM – 10:00 PM Daily (Mon – Sun)', 'cars,suvs,bikes,scooters', TRUE, TRUE, FALSE, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6)),
    ('loc-hyd-jh', 'PRV-HYD-01', 'Telangana', 'Hyderabad', 'Hyderabad', 'Hyderabad - Jubilee Hills Hub', 'Road No. 36, Jubilee Hills, Hyderabad', '500033', '+91 40 4123 7804', 17.4325, 78.4070, '06:30', '22:30', 'Mon – Sun', '06:30 AM – 10:30 PM Daily (Mon – Sun)', 'cars,suvs,electric,luxury', TRUE, TRUE, FALSE, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6)),
    ('loc-del-cp', 'PRV-DEL-01', 'Delhi', 'New Delhi', 'New Delhi', 'New Delhi - Connaught Place Hub', 'Block B, Outer Circle, Connaught Place, New Delhi', '110001', '+91 11 4123 7805', 28.6315, 77.2167, '06:00', '23:30', 'Mon – Sun', '06:00 AM – 11:30 PM Daily (Mon – Sun)', 'cars,suvs,electric,luxury,vans', TRUE, TRUE, FALSE, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6)),
    ('loc-tn-maa', 'PRV-MAA-01', 'Tamil Nadu', 'Chennai', 'Chennai', 'Chennai - T. Nagar Hub', 'North Usman Road, T. Nagar, Chennai', '600017', '+91 44 4123 7806', 13.0418, 80.2341, '06:30', '22:30', 'Mon – Sun', '06:30 AM – 10:30 PM Daily (Mon – Sun)', 'cars,suvs,electric,bikes', TRUE, TRUE, FALSE, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6));
