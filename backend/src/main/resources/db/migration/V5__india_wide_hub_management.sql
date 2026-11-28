-- India-wide rental hub management upgrade:
-- Adds hub_code, district, available_vehicle_categories, is_demo on pickup_locations,
-- creates vehicle_transfer_logs audit table, and ensures Jabalpur is registered in indian_cities.
-- Compatible with H2 (MODE=PostgreSQL) and PostgreSQL.

ALTER TABLE pickup_locations ADD COLUMN IF NOT EXISTS hub_code VARCHAR(32);
ALTER TABLE pickup_locations ADD COLUMN IF NOT EXISTS district VARCHAR(100);
ALTER TABLE pickup_locations ADD COLUMN IF NOT EXISTS available_vehicle_categories VARCHAR(255) NOT NULL DEFAULT 'cars,suvs,electric,luxury,bikes,scooters,vans';
ALTER TABLE pickup_locations ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE pickup_locations
SET hub_code = UPPER(CONCAT('PRV-', SUBSTR(REPLACE(location_id, '-', ''), 1, 12)))
WHERE hub_code IS NULL OR TRIM(hub_code) = '';

UPDATE pickup_locations
SET district = city
WHERE district IS NULL OR TRIM(district) = '';

UPDATE pickup_locations
SET available_vehicle_categories = 'cars,suvs,electric,luxury,bikes,scooters,vans'
WHERE available_vehicle_categories IS NULL OR TRIM(available_vehicle_categories) = '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_pickup_locations_hub_code ON pickup_locations(hub_code);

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
    transferred_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_transfer_vehicle ON vehicle_transfer_logs(vehicle_id, transferred_at);
CREATE INDEX IF NOT EXISTS idx_transfer_from_loc ON vehicle_transfer_logs(from_location_id);
CREATE INDEX IF NOT EXISTS idx_transfer_to_loc ON vehicle_transfer_logs(to_location_id);

INSERT INTO indian_cities (id, state_name, city_name, is_major)
SELECT 'city-mp-jbp', 'Madhya Pradesh', 'Jabalpur', TRUE
WHERE NOT EXISTS (
    SELECT 1 FROM indian_cities WHERE state_name = 'Madhya Pradesh' AND city_name = 'Jabalpur'
);
