-- Horizon Hub schema (idempotent)

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ PROPERTY MANAGEMENT (core - MRI Horizon equivalent) ============
CREATE TABLE IF NOT EXISTS lands (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  title_number TEXT,
  address TEXT,
  area_hectares NUMERIC(12,3),
  tenure TEXT DEFAULT 'Freehold',
  acquisition_date DATE,
  value NUMERIC(14,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS buildings (
  id SERIAL PRIMARY KEY,
  land_id INT REFERENCES lands(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  address TEXT,
  city TEXT,
  postcode TEXT,
  building_type TEXT DEFAULT 'Office',
  floors INT,
  year_built INT,
  gross_area_sqm NUMERIC(12,2),
  status TEXT DEFAULT 'Operational',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS units (
  id SERIAL PRIMARY KEY,
  building_id INT REFERENCES buildings(id) ON DELETE CASCADE,
  unit_code TEXT NOT NULL,
  floor TEXT,
  area_sqm NUMERIC(12,2),
  use_type TEXT DEFAULT 'Office',
  status TEXT DEFAULT 'Vacant',
  market_rent NUMERIC(14,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ CRM (Dynamics 365 Sales - replaces Salesforce) ============
CREATE TABLE IF NOT EXISTS crm_accounts (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  account_number TEXT,
  industry TEXT,
  phone TEXT,
  email TEXT,
  website TEXT,
  address_line1 TEXT,
  city TEXT,
  postcode TEXT,
  country TEXT DEFAULT 'GB',
  d365_id TEXT UNIQUE,
  bc_customer_id TEXT,
  synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm_contacts (
  id SERIAL PRIMARY KEY,
  account_id INT REFERENCES crm_accounts(id) ON DELETE SET NULL,
  first_name TEXT,
  last_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  job_title TEXT,
  d365_id TEXT UNIQUE,
  synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm_tasks (
  id SERIAL PRIMARY KEY,
  subject TEXT NOT NULL,
  account_id INT REFERENCES crm_accounts(id) ON DELETE SET NULL,
  due_date DATE,
  priority TEXT DEFAULT 'Normal',
  status TEXT DEFAULT 'Open',
  owner TEXT,
  d365_id TEXT UNIQUE,
  synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm_opportunities (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  account_id INT REFERENCES crm_accounts(id) ON DELETE SET NULL,
  unit_id INT REFERENCES units(id) ON DELETE SET NULL,
  stage TEXT DEFAULT 'Qualify',
  estimated_value NUMERIC(14,2),
  probability INT DEFAULT 20,
  close_date DATE,
  d365_id TEXT UNIQUE,
  synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm_cases (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  account_id INT REFERENCES crm_accounts(id) ON DELETE SET NULL,
  contact_id INT REFERENCES crm_contacts(id) ON DELETE SET NULL,
  case_type TEXT DEFAULT 'Query',
  priority TEXT DEFAULT 'Normal',
  status TEXT DEFAULT 'Open',
  description TEXT,
  d365_id TEXT UNIQUE,
  synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS client_surveys (
  id SERIAL PRIMARY KEY,
  account_id INT REFERENCES crm_accounts(id) ON DELETE CASCADE,
  survey_date DATE DEFAULT CURRENT_DATE,
  nps_score INT CHECK (nps_score BETWEEN 0 AND 10),
  satisfaction INT CHECK (satisfaction BETWEEN 1 AND 5),
  comments TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ LEASES, INSURANCE, RISK ============
CREATE TABLE IF NOT EXISTS leases (
  id SERIAL PRIMARY KEY,
  lease_ref TEXT NOT NULL,
  unit_id INT REFERENCES units(id) ON DELETE SET NULL,
  account_id INT REFERENCES crm_accounts(id) ON DELETE SET NULL,
  start_date DATE,
  end_date DATE,
  break_date DATE,
  review_date DATE,
  annual_rent NUMERIC(14,2) DEFAULT 0,
  rent_frequency TEXT DEFAULT 'Quarterly',
  deposit NUMERIC(14,2),
  status TEXT DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS insurance_policies (
  id SERIAL PRIMARY KEY,
  building_id INT REFERENCES buildings(id) ON DELETE CASCADE,
  insurer TEXT NOT NULL,
  policy_number TEXT,
  cover_type TEXT DEFAULT 'Buildings',
  sum_insured NUMERIC(14,2),
  premium NUMERIC(14,2),
  start_date DATE,
  end_date DATE,
  status TEXT DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS risks (
  id SERIAL PRIMARY KEY,
  building_id INT REFERENCES buildings(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT DEFAULT 'Health & Safety',
  likelihood INT DEFAULT 3 CHECK (likelihood BETWEEN 1 AND 5),
  impact INT DEFAULT 3 CHECK (impact BETWEEN 1 AND 5),
  owner TEXT,
  mitigation TEXT,
  status TEXT DEFAULT 'Open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ FINANCE (Business Central) ============
CREATE TABLE IF NOT EXISTS gl_accounts (
  id SERIAL PRIMARY KEY,
  number TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  category TEXT,
  sub_category TEXT,
  blocked BOOLEAN DEFAULT false,
  bc_id TEXT,
  synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bank_accounts (
  id SERIAL PRIMARY KEY,
  number TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  bank_name TEXT,
  iban TEXT,
  currency TEXT DEFAULT 'GBP',
  balance NUMERIC(14,2) DEFAULT 0,
  bc_id TEXT,
  synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS budgets (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  fiscal_year INT NOT NULL,
  gl_account_no TEXT NOT NULL,
  building_id INT REFERENCES buildings(id) ON DELETE CASCADE,
  amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gl_transactions (
  id SERIAL PRIMARY KEY,
  posting_date DATE NOT NULL DEFAULT CURRENT_DATE,
  document_no TEXT NOT NULL,
  gl_account_no TEXT NOT NULL,
  balancing_account_no TEXT,
  description TEXT,
  amount NUMERIC(14,2) NOT NULL,
  building_id INT REFERENCES buildings(id) ON DELETE SET NULL,
  lease_id INT REFERENCES leases(id) ON DELETE SET NULL,
  source TEXT DEFAULT 'Manual',
  bc_status TEXT DEFAULT 'Pending',
  bc_reference TEXT,
  bc_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ WORKPLACE MANAGEMENT (Planon equivalent) ============
CREATE TABLE IF NOT EXISTS assets (
  id SERIAL PRIMARY KEY,
  building_id INT REFERENCES buildings(id) ON DELETE CASCADE,
  asset_tag TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT DEFAULT 'HVAC',
  manufacturer TEXT,
  install_date DATE,
  condition TEXT DEFAULT 'Good',
  next_service_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS suppliers (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  vat_number TEXT,
  email TEXT,
  phone TEXT,
  category TEXT DEFAULT 'Maintenance',
  address_line1 TEXT,
  city TEXT,
  postcode TEXT,
  status TEXT DEFAULT 'Approved',
  bc_vendor_id TEXT,
  synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS work_orders (
  id SERIAL PRIMARY KEY,
  wo_number TEXT,
  building_id INT REFERENCES buildings(id) ON DELETE CASCADE,
  asset_id INT REFERENCES assets(id) ON DELETE SET NULL,
  supplier_id INT REFERENCES suppliers(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  work_type TEXT DEFAULT 'Reactive',
  priority TEXT DEFAULT 'Medium',
  status TEXT DEFAULT 'Open',
  assigned_to TEXT,
  due_date DATE,
  cost NUMERIC(14,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS energy_readings (
  id SERIAL PRIMARY KEY,
  building_id INT REFERENCES buildings(id) ON DELETE CASCADE,
  period_month DATE NOT NULL,
  electricity_kwh NUMERIC(14,2) DEFAULT 0,
  gas_kwh NUMERIC(14,2) DEFAULT 0,
  water_m3 NUMERIC(14,2) DEFAULT 0,
  co2_kg NUMERIC(14,2) DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ OPERATIONS / SERVICE DESK (ServiceNow equivalent) ============
CREATE TABLE IF NOT EXISTS service_tickets (
  id SERIAL PRIMARY KEY,
  ticket_number TEXT,
  ticket_type TEXT DEFAULT 'Incident',
  category TEXT DEFAULT 'Facilities',
  title TEXT NOT NULL,
  description TEXT,
  priority TEXT DEFAULT 'P3',
  status TEXT DEFAULT 'New',
  building_id INT REFERENCES buildings(id) ON DELETE SET NULL,
  reported_by TEXT,
  assigned_to TEXT,
  work_order_id INT REFERENCES work_orders(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS knowledge_articles (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT,
  body TEXT,
  published BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ PROCURE-TO-PAY (Proactis equivalent) ============
CREATE TABLE IF NOT EXISTS supplier_contracts (
  id SERIAL PRIMARY KEY,
  supplier_id INT REFERENCES suppliers(id) ON DELETE CASCADE,
  building_id INT REFERENCES buildings(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  start_date DATE,
  end_date DATE,
  annual_value NUMERIC(14,2),
  status TEXT DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id SERIAL PRIMARY KEY,
  po_number TEXT,
  supplier_id INT REFERENCES suppliers(id) ON DELETE SET NULL,
  building_id INT REFERENCES buildings(id) ON DELETE SET NULL,
  order_date DATE DEFAULT CURRENT_DATE,
  description TEXT,
  amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  gl_account_no TEXT,
  status TEXT DEFAULT 'Draft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ INTEGRATION LOG ============
CREATE TABLE IF NOT EXISTS integration_logs (
  id SERIAL PRIMARY KEY,
  system TEXT NOT NULL,
  direction TEXT NOT NULL,
  entity TEXT NOT NULL,
  status TEXT NOT NULL,
  message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_leases_unit ON leases(unit_id);
CREATE INDEX IF NOT EXISTS idx_units_building ON units(building_id);
CREATE INDEX IF NOT EXISTS idx_gl_status ON gl_transactions(bc_status);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON service_tickets(status);
CREATE INDEX IF NOT EXISTS idx_logs_created ON integration_logs(created_at DESC);
