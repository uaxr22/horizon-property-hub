/**
 * Resource registry for the generic CRUD API.
 * Only columns listed here can be written through the API (prevents SQL injection
 * via column names and protects integration-managed fields).
 */
export interface ResourceDef {
  table: string;
  columns: string[]; // writable columns
  readOnly?: string[]; // extra columns returned but never written by the client
  orderBy: string;
  search?: string[]; // columns used by ?q=
  autoNumber?: { column: string; prefix: string };
}

export const resources: Record<string, ResourceDef> = {
  // Property management
  lands: { table: 'lands', columns: ['name', 'title_number', 'address', 'area_hectares', 'tenure', 'acquisition_date', 'value'], orderBy: 'name', search: ['name', 'address', 'title_number'] },
  buildings: { table: 'buildings', columns: ['land_id', 'name', 'address', 'city', 'postcode', 'building_type', 'floors', 'year_built', 'gross_area_sqm', 'status'], orderBy: 'name', search: ['name', 'city', 'postcode'] },
  units: { table: 'units', columns: ['building_id', 'unit_code', 'floor', 'area_sqm', 'use_type', 'status', 'market_rent'], orderBy: 'building_id, unit_code', search: ['unit_code', 'use_type'] },
  leases: { table: 'leases', columns: ['lease_ref', 'unit_id', 'account_id', 'start_date', 'end_date', 'break_date', 'review_date', 'annual_rent', 'rent_frequency', 'deposit', 'status'], orderBy: 'end_date', search: ['lease_ref'], autoNumber: { column: 'lease_ref', prefix: 'LSE-' } },
  insurance: { table: 'insurance_policies', columns: ['building_id', 'insurer', 'policy_number', 'cover_type', 'sum_insured', 'premium', 'start_date', 'end_date', 'status'], orderBy: 'end_date', search: ['insurer', 'policy_number'] },
  risks: { table: 'risks', columns: ['building_id', 'title', 'category', 'likelihood', 'impact', 'owner', 'mitigation', 'status'], orderBy: '(likelihood*impact) DESC', search: ['title', 'owner'] },

  // CRM - Dynamics 365
  accounts: { table: 'crm_accounts', columns: ['name', 'account_number', 'industry', 'phone', 'email', 'website', 'address_line1', 'city', 'postcode', 'country'], readOnly: ['d365_id', 'bc_customer_id', 'synced_at'], orderBy: 'name', search: ['name', 'email', 'city'] },
  contacts: { table: 'crm_contacts', columns: ['account_id', 'first_name', 'last_name', 'email', 'phone', 'job_title'], readOnly: ['d365_id', 'synced_at'], orderBy: 'last_name', search: ['first_name', 'last_name', 'email'] },
  tasks: { table: 'crm_tasks', columns: ['subject', 'account_id', 'due_date', 'priority', 'status', 'owner'], readOnly: ['d365_id', 'synced_at'], orderBy: 'due_date', search: ['subject', 'owner'] },
  opportunities: { table: 'crm_opportunities', columns: ['name', 'account_id', 'unit_id', 'stage', 'estimated_value', 'probability', 'close_date'], readOnly: ['d365_id', 'synced_at'], orderBy: 'close_date', search: ['name'] },
  cases: { table: 'crm_cases', columns: ['title', 'account_id', 'contact_id', 'case_type', 'priority', 'status', 'description'], readOnly: ['d365_id', 'synced_at'], orderBy: 'created_at DESC', search: ['title', 'description'] },
  surveys: { table: 'client_surveys', columns: ['account_id', 'survey_date', 'nps_score', 'satisfaction', 'comments'], orderBy: 'survey_date DESC', search: ['comments'] },

  // Finance - Business Central
  'gl-accounts': { table: 'gl_accounts', columns: ['number', 'name', 'category', 'sub_category', 'blocked'], readOnly: ['bc_id', 'synced_at'], orderBy: 'number', search: ['number', 'name'] },
  'bank-accounts': { table: 'bank_accounts', columns: ['number', 'name', 'bank_name', 'iban', 'currency', 'balance'], readOnly: ['bc_id', 'synced_at'], orderBy: 'number', search: ['number', 'name'] },
  budgets: { table: 'budgets', columns: ['name', 'fiscal_year', 'gl_account_no', 'building_id', 'amount'], orderBy: 'fiscal_year DESC, gl_account_no', search: ['name', 'gl_account_no'] },
  'gl-transactions': { table: 'gl_transactions', columns: ['posting_date', 'document_no', 'gl_account_no', 'balancing_account_no', 'description', 'amount', 'building_id', 'lease_id', 'source'], readOnly: ['bc_status', 'bc_reference', 'bc_error'], orderBy: 'posting_date DESC, id DESC', search: ['document_no', 'description', 'gl_account_no'], autoNumber: { column: 'document_no', prefix: 'HZN-' } },

  // Workplace - Planon equivalent
  assets: { table: 'assets', columns: ['building_id', 'asset_tag', 'name', 'category', 'manufacturer', 'install_date', 'condition', 'next_service_date'], orderBy: 'next_service_date', search: ['asset_tag', 'name'], autoNumber: { column: 'asset_tag', prefix: 'AST-' } },
  'work-orders': { table: 'work_orders', columns: ['wo_number', 'building_id', 'asset_id', 'supplier_id', 'title', 'description', 'work_type', 'priority', 'status', 'assigned_to', 'due_date', 'cost'], orderBy: 'created_at DESC', search: ['wo_number', 'title', 'assigned_to'], autoNumber: { column: 'wo_number', prefix: 'WO-' } },
  energy: { table: 'energy_readings', columns: ['building_id', 'period_month', 'electricity_kwh', 'gas_kwh', 'water_m3', 'co2_kg'], orderBy: 'period_month DESC', search: [] },

  // Operations - ServiceNow equivalent
  tickets: { table: 'service_tickets', columns: ['ticket_number', 'ticket_type', 'category', 'title', 'description', 'priority', 'status', 'building_id', 'reported_by', 'assigned_to', 'work_order_id'], readOnly: ['resolved_at'], orderBy: 'created_at DESC', search: ['ticket_number', 'title', 'reported_by'], autoNumber: { column: 'ticket_number', prefix: 'INC-' } },
  knowledge: { table: 'knowledge_articles', columns: ['title', 'category', 'body', 'published'], orderBy: 'title', search: ['title', 'body'] },

  // Procure-to-pay - Proactis equivalent
  suppliers: { table: 'suppliers', columns: ['name', 'vat_number', 'email', 'phone', 'category', 'address_line1', 'city', 'postcode', 'status'], readOnly: ['bc_vendor_id', 'synced_at'], orderBy: 'name', search: ['name', 'email'] },
  contracts: { table: 'supplier_contracts', columns: ['supplier_id', 'building_id', 'title', 'start_date', 'end_date', 'annual_value', 'status'], orderBy: 'end_date', search: ['title'] },
  'purchase-orders': { table: 'purchase_orders', columns: ['po_number', 'supplier_id', 'building_id', 'order_date', 'description', 'amount', 'gl_account_no', 'status'], orderBy: 'order_date DESC, id DESC', search: ['po_number', 'description'], autoNumber: { column: 'po_number', prefix: 'PO-' } },
};
