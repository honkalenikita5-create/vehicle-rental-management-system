-- Joined-table inheritance tables for Customer and Admin subclasses extending abstract User.
-- Compatible with PostgreSQL and H2 (MODE=PostgreSQL).

CREATE TABLE IF NOT EXISTS customers (
    user_id VARCHAR(64) PRIMARY KEY,
    driving_licence_number VARCHAR(40),
    kyc_status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    loyalty_points INTEGER NOT NULL DEFAULT 0 CHECK (loyalty_points >= 0),
    preferred_city VARCHAR(100),
    CONSTRAINT fk_customers_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS admins (
    user_id VARCHAR(64) PRIMARY KEY,
    employee_code VARCHAR(40),
    department VARCHAR(80) NOT NULL DEFAULT 'Operations',
    hub_scope VARCHAR(120) NOT NULL DEFAULT 'PAN_INDIA',
    can_manage_locations BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT fk_admins_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

INSERT INTO customers (user_id, kyc_status, loyalty_points)
SELECT u.id, 'PENDING', 0
FROM users u
WHERE u.role = 'CUSTOMER'
  AND NOT EXISTS (SELECT 1 FROM customers c WHERE c.user_id = u.id);

INSERT INTO admins (user_id, department, hub_scope, can_manage_locations)
SELECT u.id, 'Operations', 'PAN_INDIA', TRUE
FROM users u
WHERE u.role = 'ADMIN'
  AND NOT EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id);
