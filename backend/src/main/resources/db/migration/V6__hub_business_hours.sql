-- Adds structured operational business hours columns on pickup_locations.
-- Compatible with H2 (MODE=PostgreSQL), PostgreSQL, and MySQL 8+.

ALTER TABLE pickup_locations ADD COLUMN IF NOT EXISTS operating_days VARCHAR(64) NOT NULL DEFAULT 'Mon – Sun';
ALTER TABLE pickup_locations ADD COLUMN IF NOT EXISTS business_hours VARCHAR(120);

UPDATE pickup_locations
SET operating_days = 'Mon – Sun'
WHERE operating_days IS NULL OR TRIM(operating_days) = '';

UPDATE pickup_locations
SET business_hours = CONCAT(opening_time, ' – ', closing_time, ' Daily (', operating_days, ')')
WHERE business_hours IS NULL OR TRIM(business_hours) = '';
