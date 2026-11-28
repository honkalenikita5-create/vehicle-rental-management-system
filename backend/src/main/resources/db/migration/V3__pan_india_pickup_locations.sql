-- Pan-India pickup locations, states/UTs, major cities coverage, and booking pickup/return location references.
-- Compatible with both PostgreSQL and H2 (MODE=PostgreSQL).

CREATE TABLE IF NOT EXISTS indian_states (
    code VARCHAR(10) PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    is_union_territory BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS indian_cities (
    id VARCHAR(64) PRIMARY KEY,
    state_name VARCHAR(100) NOT NULL,
    city_name VARCHAR(100) NOT NULL,
    is_major BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_indian_cities_state_city UNIQUE (state_name, city_name),
    CONSTRAINT fk_indian_cities_state FOREIGN KEY (state_name) REFERENCES indian_states(name)
);

CREATE TABLE IF NOT EXISTS pickup_locations (
    location_id VARCHAR(64) PRIMARY KEY,
    state VARCHAR(100) NOT NULL,
    city VARCHAR(100) NOT NULL,
    branch_name VARCHAR(160) NOT NULL,
    complete_address VARCHAR(500) NOT NULL,
    pin_code VARCHAR(10) NOT NULL,
    contact_number VARCHAR(32) NOT NULL,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    opening_time VARCHAR(16) NOT NULL,
    closing_time VARCHAR(16) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);

-- Migrate any pre-existing legacy rental_locations rows safely before rewiring foreign keys.
INSERT INTO pickup_locations (
    location_id,
    state,
    city,
    branch_name,
    complete_address,
    pin_code,
    contact_number,
    latitude,
    longitude,
    opening_time,
    closing_time,
    is_active,
    is_archived,
    created_at,
    updated_at
)
SELECT
    rl.id,
    CASE LOWER(TRIM(rl.city))
        WHEN 'bengaluru' THEN 'Karnataka'
        WHEN 'bangalore' THEN 'Karnataka'
        WHEN 'mysuru' THEN 'Karnataka'
        WHEN 'mumbai' THEN 'Maharashtra'
        WHEN 'pune' THEN 'Maharashtra'
        WHEN 'hyderabad' THEN 'Telangana'
        WHEN 'chennai' THEN 'Tamil Nadu'
        WHEN 'new delhi' THEN 'Delhi'
        WHEN 'delhi' THEN 'Delhi'
        WHEN 'kochi' THEN 'Kerala'
        WHEN 'ahmedabad' THEN 'Gujarat'
        WHEN 'jaipur' THEN 'Rajasthan'
        WHEN 'kolkata' THEN 'West Bengal'
        WHEN 'panaji' THEN 'Goa'
        ELSE 'Karnataka'
    END,
    rl.city,
    rl.name,
    rl.address,
    '560001',
    rl.phone,
    rl.lat,
    rl.lng,
    '06:00',
    '23:00',
    rl.is_active,
    FALSE,
    rl.created_at,
    rl.updated_at
FROM rental_locations rl
WHERE NOT EXISTS (
    SELECT 1 FROM pickup_locations pl WHERE pl.location_id = rl.id
);

ALTER TABLE vehicles DROP CONSTRAINT IF EXISTS fk_vehicles_location;
ALTER TABLE vehicle_locations DROP CONSTRAINT IF EXISTS fk_vehicle_locations_location;
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS fk_bookings_location;

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS return_location_id VARCHAR(64);
UPDATE bookings SET return_location_id = pickup_location_id WHERE return_location_id IS NULL;

ALTER TABLE vehicles
    ADD CONSTRAINT fk_vehicles_pickup_location
    FOREIGN KEY (location_id) REFERENCES pickup_locations(location_id);

ALTER TABLE vehicle_locations
    ADD CONSTRAINT fk_vehicle_locations_pickup_location
    FOREIGN KEY (location_id) REFERENCES pickup_locations(location_id) ON DELETE CASCADE;

ALTER TABLE bookings
    ADD CONSTRAINT fk_bookings_pickup_location
    FOREIGN KEY (pickup_location_id) REFERENCES pickup_locations(location_id);

ALTER TABLE bookings
    ADD CONSTRAINT fk_bookings_return_location
    FOREIGN KEY (return_location_id) REFERENCES pickup_locations(location_id);

DROP TABLE IF EXISTS rental_locations;

CREATE INDEX IF NOT EXISTS idx_indian_cities_state ON indian_cities(state_name);
CREATE INDEX IF NOT EXISTS idx_pickup_locations_state_city_active ON pickup_locations(state, city, is_active);
CREATE INDEX IF NOT EXISTS idx_pickup_locations_pin_code ON pickup_locations(pin_code);
CREATE INDEX IF NOT EXISTS idx_bookings_pickup_location ON bookings(pickup_location_id);
CREATE INDEX IF NOT EXISTS idx_bookings_return_location ON bookings(return_location_id);

-- Seed all 28 Indian States and 8 Union Territories (36 total).
INSERT INTO indian_states (code, name, is_union_territory) VALUES
    ('AP', 'Andhra Pradesh', FALSE),
    ('AR', 'Arunachal Pradesh', FALSE),
    ('AS', 'Assam', FALSE),
    ('BR', 'Bihar', FALSE),
    ('CG', 'Chhattisgarh', FALSE),
    ('GA', 'Goa', FALSE),
    ('GJ', 'Gujarat', FALSE),
    ('HR', 'Haryana', FALSE),
    ('HP', 'Himachal Pradesh', FALSE),
    ('JH', 'Jharkhand', FALSE),
    ('KA', 'Karnataka', FALSE),
    ('KL', 'Kerala', FALSE),
    ('MP', 'Madhya Pradesh', FALSE),
    ('MH', 'Maharashtra', FALSE),
    ('MN', 'Manipur', FALSE),
    ('ML', 'Meghalaya', FALSE),
    ('MZ', 'Mizoram', FALSE),
    ('NL', 'Nagaland', FALSE),
    ('OD', 'Odisha', FALSE),
    ('PB', 'Punjab', FALSE),
    ('RJ', 'Rajasthan', FALSE),
    ('SK', 'Sikkim', FALSE),
    ('TN', 'Tamil Nadu', FALSE),
    ('TS', 'Telangana', FALSE),
    ('TR', 'Tripura', FALSE),
    ('UP', 'Uttar Pradesh', FALSE),
    ('UK', 'Uttarakhand', FALSE),
    ('WB', 'West Bengal', FALSE),
    ('AN', 'Andaman and Nicobar Islands', TRUE),
    ('CH', 'Chandigarh', TRUE),
    ('DN', 'Dadra and Nagar Haveli and Daman and Diu', TRUE),
    ('DL', 'Delhi', TRUE),
    ('JK', 'Jammu and Kashmir', TRUE),
    ('LA', 'Ladakh', TRUE),
    ('LD', 'Lakshadweep', TRUE),
    ('PY', 'Puducherry', TRUE);

-- Seed major Indian cities across all 28 States and 8 Union Territories (no fake pickup branches created).
INSERT INTO indian_cities (id, state_name, city_name, is_major) VALUES
    -- Karnataka
    ('city-ka-blr', 'Karnataka', 'Bengaluru', TRUE),
    ('city-ka-mys', 'Karnataka', 'Mysuru', TRUE),
    ('city-ka-mng', 'Karnataka', 'Mangaluru', TRUE),
    ('city-ka-hub', 'Karnataka', 'Hubballi', TRUE),
    ('city-ka-bel', 'Karnataka', 'Belagavi', TRUE),
    -- Maharashtra
    ('city-mh-bom', 'Maharashtra', 'Mumbai', TRUE),
    ('city-mh-pnq', 'Maharashtra', 'Pune', TRUE),
    ('city-mh-nag', 'Maharashtra', 'Nagpur', TRUE),
    ('city-mh-nsk', 'Maharashtra', 'Nashik', TRUE),
    ('city-mh-klh', 'Maharashtra', 'Kolhapur', TRUE),
    -- Delhi
    ('city-dl-del', 'Delhi', 'New Delhi', TRUE),
    -- Telangana
    ('city-ts-hyd', 'Telangana', 'Hyderabad', TRUE),
    ('city-ts-wgl', 'Telangana', 'Warangal', TRUE),
    -- Tamil Nadu
    ('city-tn-maa', 'Tamil Nadu', 'Chennai', TRUE),
    ('city-tn-cjb', 'Tamil Nadu', 'Coimbatore', TRUE),
    ('city-tn-ixm', 'Tamil Nadu', 'Madurai', TRUE),
    -- Kerala
    ('city-kl-cok', 'Kerala', 'Kochi', TRUE),
    ('city-kl-trv', 'Kerala', 'Thiruvananthapuram', TRUE),
    ('city-kl-ccj', 'Kerala', 'Kozhikode', TRUE),
    -- Andhra Pradesh
    ('city-ap-vtz', 'Andhra Pradesh', 'Visakhapatnam', TRUE),
    ('city-ap-vga', 'Andhra Pradesh', 'Vijayawada', TRUE),
    ('city-ap-tir', 'Andhra Pradesh', 'Tirupati', TRUE),
    -- Goa
    ('city-ga-pan', 'Goa', 'Panaji', TRUE),
    ('city-ga-mrg', 'Goa', 'Margao', TRUE),
    -- Gujarat
    ('city-gj-amd', 'Gujarat', 'Ahmedabad', TRUE),
    ('city-gj-stv', 'Gujarat', 'Surat', TRUE),
    ('city-gj-bdq', 'Gujarat', 'Vadodara', TRUE),
    -- Rajasthan
    ('city-rj-jai', 'Rajasthan', 'Jaipur', TRUE),
    ('city-rj-udr', 'Rajasthan', 'Udaipur', TRUE),
    ('city-rj-jdh', 'Rajasthan', 'Jodhpur', TRUE),
    -- Uttar Pradesh
    ('city-up-lko', 'Uttar Pradesh', 'Lucknow', TRUE),
    ('city-up-noi', 'Uttar Pradesh', 'Noida', TRUE),
    ('city-up-knu', 'Uttar Pradesh', 'Kanpur', TRUE),
    ('city-up-vns', 'Uttar Pradesh', 'Varanasi', TRUE),
    -- West Bengal
    ('city-wb-ccu', 'West Bengal', 'Kolkata', TRUE),
    ('city-wb-ixb', 'West Bengal', 'Siliguri', TRUE),
    -- Madhya Pradesh
    ('city-mp-bho', 'Madhya Pradesh', 'Bhopal', TRUE),
    ('city-mp-idr', 'Madhya Pradesh', 'Indore', TRUE),
    ('city-mp-gwl', 'Madhya Pradesh', 'Gwalior', TRUE),
    -- Punjab
    ('city-pb-chd', 'Punjab', 'Chandigarh', TRUE),
    ('city-pb-atq', 'Punjab', 'Amritsar', TRUE),
    ('city-pb-luh', 'Punjab', 'Ludhiana', TRUE),
    -- Haryana
    ('city-hr-ggn', 'Haryana', 'Gurugram', TRUE),
    ('city-hr-fdb', 'Haryana', 'Faridabad', TRUE),
    ('city-hr-pck', 'Haryana', 'Panchkula', TRUE),
    -- Odisha
    ('city-od-bbi', 'Odisha', 'Bhubaneswar', TRUE),
    ('city-od-ctc', 'Odisha', 'Cuttack', TRUE),
    -- Bihar
    ('city-br-pat', 'Bihar', 'Patna', TRUE),
    ('city-br-gay', 'Bihar', 'Gaya', TRUE),
    -- Assam
    ('city-as-gau', 'Assam', 'Guwahati', TRUE),
    ('city-as-dib', 'Assam', 'Dibrugarh', TRUE),
    -- Himachal Pradesh
    ('city-hp-slv', 'Himachal Pradesh', 'Shimla', TRUE),
    ('city-hp-mnl', 'Himachal Pradesh', 'Manali', TRUE),
    -- Uttarakhand
    ('city-uk-ded', 'Uttarakhand', 'Dehradun', TRUE),
    ('city-uk-rsk', 'Uttarakhand', 'Rishikesh', TRUE),
    -- Jammu and Kashmir
    ('city-jk-sxr', 'Jammu and Kashmir', 'Srinagar', TRUE),
    ('city-jk-ixj', 'Jammu and Kashmir', 'Jammu', TRUE),
    -- Remaining States & Union Territories
    ('city-ar-ita', 'Arunachal Pradesh', 'Itanagar', TRUE),
    ('city-cg-rpr', 'Chhattisgarh', 'Raipur', TRUE),
    ('city-cg-bsp', 'Chhattisgarh', 'Bilaspur', TRUE),
    ('city-jh-ixr', 'Jharkhand', 'Ranchi', TRUE),
    ('city-jh-ixw', 'Jharkhand', 'Jamshedpur', TRUE),
    ('city-mn-imf', 'Manipur', 'Imphal', TRUE),
    ('city-ml-shl', 'Meghalaya', 'Shillong', TRUE),
    ('city-mz-ajl', 'Mizoram', 'Aizawl', TRUE),
    ('city-nl-khm', 'Nagaland', 'Kohima', TRUE),
    ('city-nl-dmu', 'Nagaland', 'Dimapur', TRUE),
    ('city-sk-gkt', 'Sikkim', 'Gangtok', TRUE),
    ('city-tr-ixa', 'Tripura', 'Agartala', TRUE),
    ('city-an-ixz', 'Andaman and Nicobar Islands', 'Port Blair', TRUE),
    ('city-ch-chd', 'Chandigarh', 'Chandigarh', TRUE),
    ('city-dn-slv', 'Dadra and Nagar Haveli and Daman and Diu', 'Silvassa', TRUE),
    ('city-dn-dmn', 'Dadra and Nagar Haveli and Daman and Diu', 'Daman', TRUE),
    ('city-la-ixl', 'Ladakh', 'Leh', TRUE),
    ('city-ld-agx', 'Lakshadweep', 'Kavaratti', TRUE),
    ('city-py-pny', 'Puducherry', 'Puducherry', TRUE);
