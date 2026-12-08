export type FieldType = 'text' | 'number' | 'money' | 'date' | 'select' | 'textarea' | 'ref' | 'bool' | 'email';

export interface Field {
  name: string;
  label: string;
  type?: FieldType;
  options?: string[];
  ref?: string; // resource key for lookups
  required?: boolean;
  list?: boolean; // show in table (default true)
  form?: boolean; // show in form (default true)
}

export interface RowAction {
  label: string;
  endpoint: (row: any) => string;
  confirm?: string;
  show?: (row: any) => boolean;
}

export interface ResourceConfig {
  key: string;
  title: string;
  singular: string;
  module: string;
  description?: string;
  fields: Field[];
  sync?: 'd365' | 'bc';
  syncField?: string;
  actions?: RowAction[];
  toolbar?: { label: string; endpoint: string; confirm?: string }[];
}

/** How each lookup is displayed */
export const refLabel: Record<string, (r: any) => string> = {
  lands: (r) => r.name,
  buildings: (r) => r.name,
  units: (r) => r.unit_code,
  accounts: (r) => r.name,
  contacts: (r) => `${r.first_name ?? ''} ${r.last_name}`.trim(),
  suppliers: (r) => r.name,
  assets: (r) => `${r.asset_tag} ${r.name}`,
  leases: (r) => r.lease_ref,
  'work-orders': (r) => r.wo_number,
};

const building: Field = { name: 'building_id', label: 'Building', type: 'ref', ref: 'buildings' };
const account: Field = { name: 'account_id', label: 'Account', type: 'ref', ref: 'accounts' };

export const resourceList: ResourceConfig[] = [
  // ---------------- Property management ----------------
  {
    key: 'lands', title: 'Land', singular: 'Land Parcel', module: 'Property',
    fields: [
      { name: 'name', label: 'Name', required: true }, { name: 'title_number', label: 'Title No.' }, { name: 'address', label: 'Address' },
      { name: 'area_hectares', label: 'Area (ha)', type: 'number' }, { name: 'tenure', label: 'Tenure', type: 'select', options: ['Freehold', 'Leasehold'] },
      { name: 'acquisition_date', label: 'Acquired', type: 'date' }, { name: 'value', label: 'Value', type: 'money' },
    ],
  },
  {
    key: 'buildings', title: 'Buildings', singular: 'Building', module: 'Property',
    fields: [
      { name: 'name', label: 'Name', required: true }, { name: 'land_id', label: 'Land', type: 'ref', ref: 'lands' },
      { name: 'address', label: 'Address' }, { name: 'city', label: 'City' }, { name: 'postcode', label: 'Postcode' },
      { name: 'building_type', label: 'Type', type: 'select', options: ['Office', 'Retail', 'Industrial', 'Residential', 'Mixed Use'] },
      { name: 'floors', label: 'Floors', type: 'number' }, { name: 'year_built', label: 'Built', type: 'number' },
      { name: 'gross_area_sqm', label: 'GIA (m²)', type: 'number' },
      { name: 'status', label: 'Status', type: 'select', options: ['Operational', 'Under Development', 'Refurbishment', 'Disposed'] },
    ],
  },
  {
    key: 'units', title: 'Units', singular: 'Unit', module: 'Property',
    fields: [
      { name: 'unit_code', label: 'Unit', required: true }, building, { name: 'floor', label: 'Floor' },
      { name: 'area_sqm', label: 'Area (m²)', type: 'number' }, { name: 'use_type', label: 'Use', type: 'select', options: ['Office', 'Retail', 'Industrial', 'Residential', 'Storage'] },
      { name: 'status', label: 'Status', type: 'select', options: ['Vacant', 'Let', 'Under Offer', 'Not Lettable'] },
      { name: 'market_rent', label: 'Market Rent', type: 'money' },
    ],
  },
  {
    key: 'leases', title: 'Leases', singular: 'Lease', module: 'Property',
    description: 'Tenancies linked to units and CRM accounts. Generate rent charges to queue GL postings for Business Central.',
    fields: [
      { name: 'lease_ref', label: 'Lease Ref', form: true }, { name: 'unit_id', label: 'Unit', type: 'ref', ref: 'units', required: true },
      { name: 'account_id', label: 'Tenant', type: 'ref', ref: 'accounts', required: true },
      { name: 'start_date', label: 'Start', type: 'date' }, { name: 'end_date', label: 'Expiry', type: 'date' },
      { name: 'break_date', label: 'Break', type: 'date', list: false }, { name: 'review_date', label: 'Rent Review', type: 'date' },
      { name: 'annual_rent', label: 'Annual Rent', type: 'money' },
      { name: 'rent_frequency', label: 'Billing', type: 'select', options: ['Monthly', 'Quarterly', 'Annually'] },
      { name: 'deposit', label: 'Deposit', type: 'money', list: false },
      { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Pending', 'Expired', 'Terminated'] },
    ],
    actions: [{ label: 'Rent charge', endpoint: (r) => `/leases/${r.id}/rent-charge`, show: (r) => r.status === 'Active' }],
    toolbar: [{ label: 'Run rent billing', endpoint: '/leases/run-billing', confirm: 'Generate a rent charge for every active lease, dated today?' }],
  },
  {
    key: 'insurance', title: 'Insurance', singular: 'Policy', module: 'Property',
    fields: [
      building, { name: 'insurer', label: 'Insurer', required: true }, { name: 'policy_number', label: 'Policy No.' },
      { name: 'cover_type', label: 'Cover', type: 'select', options: ['Buildings', 'Terrorism', 'Public Liability', 'Engineering', 'Loss of Rent'] },
      { name: 'sum_insured', label: 'Sum Insured', type: 'money' }, { name: 'premium', label: 'Premium', type: 'money' },
      { name: 'start_date', label: 'Start', type: 'date' }, { name: 'end_date', label: 'Renewal', type: 'date' },
      { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Pending Renewal', 'Lapsed', 'Cancelled'] },
    ],
  },
  {
    key: 'risks', title: 'Risk Register', singular: 'Risk', module: 'Property',
    fields: [
      { name: 'title', label: 'Risk', required: true }, building,
      { name: 'category', label: 'Category', type: 'select', options: ['Health & Safety', 'Fire Safety', 'Compliance', 'Environmental', 'Financial', 'Asset Condition', 'Security'] },
      { name: 'likelihood', label: 'Likelihood (1-5)', type: 'number' }, { name: 'impact', label: 'Impact (1-5)', type: 'number' },
      { name: 'owner', label: 'Owner' }, { name: 'mitigation', label: 'Mitigation', type: 'textarea', list: false },
      { name: 'status', label: 'Status', type: 'select', options: ['Open', 'Mitigating', 'Accepted', 'Closed'] },
    ],
  },

  // ---------------- CRM: Dynamics 365 ----------------
  {
    key: 'accounts', title: 'Accounts', singular: 'Account', module: 'CRM', sync: 'd365', syncField: 'd365_id',
    description: 'Customers and tenants. Synced with Dynamics 365 Sales (account) and Business Central (customer).',
    fields: [
      { name: 'name', label: 'Name', required: true }, { name: 'account_number', label: 'Account No.' },
      { name: 'industry', label: 'Industry' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Phone' },
      { name: 'website', label: 'Website', list: false }, { name: 'address_line1', label: 'Address', list: false },
      { name: 'city', label: 'City' }, { name: 'postcode', label: 'Postcode', list: false }, { name: 'country', label: 'Country', list: false },
    ],
  },
  {
    key: 'contacts', title: 'Contacts', singular: 'Contact', module: 'CRM', sync: 'd365', syncField: 'd365_id',
    fields: [
      { name: 'first_name', label: 'First Name' }, { name: 'last_name', label: 'Last Name', required: true }, account,
      { name: 'job_title', label: 'Job Title' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Phone' },
    ],
  },
  {
    key: 'tasks', title: 'Tasks', singular: 'Task', module: 'CRM', sync: 'd365', syncField: 'd365_id',
    fields: [
      { name: 'subject', label: 'Subject', required: true }, account, { name: 'due_date', label: 'Due', type: 'date' },
      { name: 'priority', label: 'Priority', type: 'select', options: ['Low', 'Normal', 'High'] },
      { name: 'status', label: 'Status', type: 'select', options: ['Open', 'In Progress', 'Completed'] }, { name: 'owner', label: 'Owner' },
    ],
  },
  {
    key: 'opportunities', title: 'Opportunities', singular: 'Opportunity', module: 'CRM', sync: 'd365', syncField: 'd365_id',
    fields: [
      { name: 'name', label: 'Opportunity', required: true }, account, { name: 'unit_id', label: 'Unit', type: 'ref', ref: 'units' },
      { name: 'stage', label: 'Stage', type: 'select', options: ['Qualify', 'Develop', 'Propose', 'Close'] },
      { name: 'estimated_value', label: 'Est. Value', type: 'money' }, { name: 'probability', label: 'Probability %', type: 'number' },
      { name: 'close_date', label: 'Est. Close', type: 'date' },
    ],
  },
  {
    key: 'cases', title: 'Queries & Requests', singular: 'Case', module: 'CRM', sync: 'd365', syncField: 'd365_id',
    description: 'Client queries, requests and complaints - synced to Dynamics 365 cases (incident).',
    fields: [
      { name: 'title', label: 'Title', required: true }, account, { name: 'contact_id', label: 'Contact', type: 'ref', ref: 'contacts', list: false },
      { name: 'case_type', label: 'Type', type: 'select', options: ['Query', 'Request', 'Complaint'] },
      { name: 'priority', label: 'Priority', type: 'select', options: ['Low', 'Normal', 'High'] },
      { name: 'status', label: 'Status', type: 'select', options: ['Open', 'In Progress', 'Resolved', 'Cancelled'] },
      { name: 'description', label: 'Description', type: 'textarea', list: false },
    ],
  },
  {
    key: 'surveys', title: 'Client Surveys', singular: 'Survey Response', module: 'CRM',
    fields: [
      account, { name: 'survey_date', label: 'Date', type: 'date' }, { name: 'nps_score', label: 'NPS (0-10)', type: 'number' },
      { name: 'satisfaction', label: 'Satisfaction (1-5)', type: 'number' }, { name: 'comments', label: 'Comments', type: 'textarea' },
    ],
  },

  // ---------------- Finance: Business Central ----------------
  {
    key: 'gl-transactions', title: 'GL Transactions', singular: 'GL Transaction', module: 'Finance', sync: 'bc', syncField: 'bc_status',
    description: 'Each transaction is sent to Business Central as a balanced pair of general journal lines.',
    fields: [
      { name: 'posting_date', label: 'Date', type: 'date', required: true }, { name: 'document_no', label: 'Document No.' },
      { name: 'gl_account_no', label: 'Debit Account', required: true }, { name: 'balancing_account_no', label: 'Credit Account' },
      { name: 'description', label: 'Description' }, { name: 'amount', label: 'Amount', type: 'money', required: true },
      { ...building, list: false }, { name: 'lease_id', label: 'Lease', type: 'ref', ref: 'leases', list: false },
      { name: 'source', label: 'Source', type: 'select', options: ['Manual', 'Rent Charge', 'Purchase', 'Service Charge', 'Adjustment'] },
      { name: 'bc_status', label: 'BC Status', form: false }, { name: 'bc_error', label: 'BC Error', form: false, list: false },
    ],
    toolbar: [{ label: 'Post pending to Business Central', endpoint: '/integrations/bc/post-gl' }],
  },
  {
    key: 'gl-accounts', title: 'Chart of Accounts', singular: 'G/L Account', module: 'Finance', sync: 'bc', syncField: 'bc_id',
    fields: [
      { name: 'number', label: 'No.', required: true }, { name: 'name', label: 'Name', required: true },
      { name: 'category', label: 'Category', type: 'select', options: ['Assets', 'Liabilities', 'Equity', 'Income', 'CostOfGoodsSold', 'Expense'] },
      { name: 'sub_category', label: 'Sub-category' }, { name: 'blocked', label: 'Blocked', type: 'bool' },
    ],
    toolbar: [{ label: 'Pull from Business Central', endpoint: '/integrations/bc/pull/accounts' }],
  },
  {
    key: 'bank-accounts', title: 'Bank Accounts', singular: 'Bank Account', module: 'Finance', sync: 'bc', syncField: 'bc_id',
    fields: [
      { name: 'number', label: 'No.', required: true }, { name: 'name', label: 'Name', required: true }, { name: 'bank_name', label: 'Bank' },
      { name: 'iban', label: 'IBAN' }, { name: 'currency', label: 'Currency' }, { name: 'balance', label: 'Balance', type: 'money' },
    ],
    toolbar: [{ label: 'Pull from Business Central', endpoint: '/integrations/bc/pull/bank-accounts' }],
  },
  {
    key: 'budgets', title: 'Budgets', singular: 'Budget Line', module: 'Finance',
    fields: [
      { name: 'name', label: 'Budget', required: true }, { name: 'fiscal_year', label: 'Year', type: 'number', required: true },
      { name: 'gl_account_no', label: 'G/L Account', required: true }, building, { name: 'amount', label: 'Amount', type: 'money', required: true },
    ],
  },

  // ---------------- Workplace (Planon equivalent) ----------------
  {
    key: 'work-orders', title: 'Work Orders', singular: 'Work Order', module: 'Workplace',
    fields: [
      { name: 'wo_number', label: 'WO No.' }, { name: 'title', label: 'Title', required: true }, building,
      { name: 'asset_id', label: 'Asset', type: 'ref', ref: 'assets', list: false }, { name: 'supplier_id', label: 'Supplier', type: 'ref', ref: 'suppliers' },
      { name: 'work_type', label: 'Type', type: 'select', options: ['Reactive', 'Planned', 'Statutory', 'Project'] },
      { name: 'priority', label: 'Priority', type: 'select', options: ['Low', 'Medium', 'High', 'Critical'] },
      { name: 'status', label: 'Status', type: 'select', options: ['Open', 'Scheduled', 'In Progress', 'On Hold', 'Completed', 'Cancelled'] },
      { name: 'assigned_to', label: 'Assigned To', list: false }, { name: 'due_date', label: 'Due', type: 'date' },
      { name: 'cost', label: 'Cost', type: 'money' }, { name: 'description', label: 'Description', type: 'textarea', list: false },
    ],
  },
  {
    key: 'assets', title: 'Assets', singular: 'Asset', module: 'Workplace',
    fields: [
      { name: 'asset_tag', label: 'Tag' }, { name: 'name', label: 'Name', required: true }, building,
      { name: 'category', label: 'Category', type: 'select', options: ['HVAC', 'Lifts', 'Fire Safety', 'Electrical', 'Mechanical', 'Access Control', 'Energy', 'Plumbing'] },
      { name: 'manufacturer', label: 'Manufacturer' }, { name: 'install_date', label: 'Installed', type: 'date', list: false },
      { name: 'condition', label: 'Condition', type: 'select', options: ['Excellent', 'Good', 'Fair', 'Poor', 'Failed'] },
      { name: 'next_service_date', label: 'Next Service', type: 'date' },
    ],
  },
  {
    key: 'energy', title: 'Energy & Sustainability', singular: 'Meter Reading', module: 'Workplace',
    fields: [
      building, { name: 'period_month', label: 'Month', type: 'date', required: true },
      { name: 'electricity_kwh', label: 'Electricity (kWh)', type: 'number' }, { name: 'gas_kwh', label: 'Gas (kWh)', type: 'number' },
      { name: 'water_m3', label: 'Water (m³)', type: 'number' }, { name: 'co2_kg', label: 'CO₂e (kg)', type: 'number' },
    ],
  },

  // ---------------- Service desk (ServiceNow equivalent) ----------------
  {
    key: 'tickets', title: 'Incidents & Requests', singular: 'Ticket', module: 'Service Desk',
    fields: [
      { name: 'ticket_number', label: 'Number' }, { name: 'title', label: 'Title', required: true },
      { name: 'ticket_type', label: 'Type', type: 'select', options: ['Incident', 'Service Request'] },
      { name: 'category', label: 'Category', type: 'select', options: ['Facilities', 'Maintenance', 'Security', 'Access', 'IT', 'Cleaning'] },
      { name: 'priority', label: 'Priority', type: 'select', options: ['P1', 'P2', 'P3', 'P4'] },
      { name: 'status', label: 'Status', type: 'select', options: ['New', 'Assigned', 'In Progress', 'On Hold', 'Resolved', 'Closed'] },
      building, { name: 'reported_by', label: 'Reported By', list: false }, { name: 'assigned_to', label: 'Assigned To' },
      { name: 'work_order_id', label: 'Work Order', type: 'ref', ref: 'work-orders' },
      { name: 'description', label: 'Description', type: 'textarea', list: false },
    ],
    actions: [{ label: 'Raise work order', endpoint: (r) => `/tickets/${r.id}/create-work-order`, show: (r) => !r.work_order_id }],
  },
  {
    key: 'knowledge', title: 'Knowledge Base', singular: 'Article', module: 'Service Desk',
    fields: [
      { name: 'title', label: 'Title', required: true }, { name: 'category', label: 'Category' },
      { name: 'published', label: 'Published', type: 'bool' }, { name: 'body', label: 'Article', type: 'textarea', list: false },
    ],
  },

  // ---------------- Procure-to-pay (Proactis equivalent) ----------------
  {
    key: 'purchase-orders', title: 'Purchase Orders', singular: 'Purchase Order', module: 'Procurement',
    fields: [
      { name: 'po_number', label: 'PO No.' }, { name: 'supplier_id', label: 'Supplier', type: 'ref', ref: 'suppliers', required: true }, building,
      { name: 'order_date', label: 'Date', type: 'date' }, { name: 'description', label: 'Description' },
      { name: 'amount', label: 'Amount', type: 'money', required: true }, { name: 'gl_account_no', label: 'G/L Account' },
      { name: 'status', label: 'Status', type: 'select', options: ['Draft', 'Approved', 'Ordered', 'Received', 'Invoiced', 'Cancelled'] },
    ],
    actions: [{ label: 'Invoice → GL', endpoint: (r) => `/purchase-orders/${r.id}/invoice`, show: (r) => ['Received', 'Ordered', 'Approved'].includes(r.status), confirm: 'Create a cost GL transaction for this PO and mark it Invoiced?' }],
  },
  {
    key: 'suppliers', title: 'Suppliers', singular: 'Supplier', module: 'Procurement', sync: 'bc', syncField: 'bc_vendor_id',
    description: 'Approved suppliers - pushed to Business Central as vendors.',
    fields: [
      { name: 'name', label: 'Name', required: true }, { name: 'category', label: 'Category' }, { name: 'email', label: 'Email', type: 'email' },
      { name: 'phone', label: 'Phone' }, { name: 'vat_number', label: 'VAT No.', list: false }, { name: 'address_line1', label: 'Address', list: false },
      { name: 'city', label: 'City' }, { name: 'postcode', label: 'Postcode', list: false },
      { name: 'status', label: 'Status', type: 'select', options: ['Approved', 'Pending', 'Blocked'] },
    ],
    toolbar: [{ label: 'Push vendors to Business Central', endpoint: '/integrations/bc/push/vendors' }],
  },
  {
    key: 'contracts', title: 'Contracts', singular: 'Contract', module: 'Procurement',
    fields: [
      { name: 'title', label: 'Title', required: true }, { name: 'supplier_id', label: 'Supplier', type: 'ref', ref: 'suppliers', required: true }, building,
      { name: 'start_date', label: 'Start', type: 'date' }, { name: 'end_date', label: 'End', type: 'date' },
      { name: 'annual_value', label: 'Annual Value', type: 'money' }, { name: 'status', label: 'Status', type: 'select', options: ['Draft', 'Active', 'Expired', 'Terminated'] },
    ],
  },
];

export const resourcesByKey = Object.fromEntries(resourceList.map((r) => [r.key, r]));

export const modules: { name: string; subtitle: string; items: { to: string; label: string }[] }[] = [
  { name: 'Property', subtitle: 'Horizon core', items: ['lands', 'buildings', 'units', 'leases', 'insurance', 'risks'].map((k) => ({ to: `/r/${k}`, label: resourcesByKey[k].title })) },
  { name: 'CRM', subtitle: 'Dynamics 365 Sales', items: ['accounts', 'contacts', 'tasks', 'opportunities', 'cases', 'surveys'].map((k) => ({ to: `/r/${k}`, label: resourcesByKey[k].title })) },
  { name: 'Finance', subtitle: 'Business Central', items: [...['gl-transactions', 'gl-accounts', 'bank-accounts', 'budgets'].map((k) => ({ to: `/r/${k}`, label: resourcesByKey[k].title })), { to: '/budget-vs-actual', label: 'Budget vs Actual' }] },
  { name: 'Workplace', subtitle: 'Maintenance & assets', items: ['work-orders', 'assets', 'energy'].map((k) => ({ to: `/r/${k}`, label: resourcesByKey[k].title })) },
  { name: 'Service Desk', subtitle: 'Operations', items: ['tickets', 'knowledge'].map((k) => ({ to: `/r/${k}`, label: resourcesByKey[k].title })) },
  { name: 'Procurement', subtitle: 'Procure-to-pay', items: ['purchase-orders', 'suppliers', 'contracts'].map((k) => ({ to: `/r/${k}`, label: resourcesByKey[k].title })) },
];
