/**
 * Dynamics 365 Business Central (API v2.0) connector - the Finance system.
 *  - Chart of accounts   <- accounts
 *  - Bank accounts       <- bankAccounts
 *  - Tenants (CRM accounts with leases) -> customers
 *  - Suppliers           -> vendors
 *  - GL transactions     -> general journal lines (balanced pairs) in journal BC_JOURNAL_CODE, optionally posted
 *  - Budgets are held in Horizon and compared to actuals (BC API v2.0 has no budget endpoint)
 */
import { config, bcConfigured } from '../config';
import { query, logIntegration } from '../db';
import { getToken, msFetch } from './entra';

const SCOPE = 'https://api.businesscentral.dynamics.com/.default';
const root = () => `https://api.businesscentral.dynamics.com/v2.0/${config.azure.tenantId}/${encodeURIComponent(config.bc.environment)}/api/v2.0`;
const isReal = (id?: string | null) => Boolean(id && !id.startsWith('demo-'));

let companyIdCache = '';
async function companyUrl(): Promise<string> {
  if (!companyIdCache) {
    if (config.bc.companyId) companyIdCache = config.bc.companyId;
    else {
      const res = await msFetch(`${root()}/companies`, await getToken(SCOPE));
      if (!res.value?.length) throw new Error('No companies found in Business Central environment');
      companyIdCache = res.value[0].id;
    }
  }
  return `${root()}/companies(${companyIdCache})`;
}

export async function listCompanies() {
  if (!bcConfigured()) return [];
  const res = await msFetch(`${root()}/companies`, await getToken(SCOPE));
  return res.value.map((c: any) => ({ id: c.id, name: c.name, displayName: c.displayName }));
}

export async function testBC() {
  if (!bcConfigured()) return { ok: false, mode: 'demo', message: 'Set AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET and BC_ENVIRONMENT to connect.' };
  try {
    const companies = await listCompanies();
    const using = config.bc.companyId ? companies.find((c: any) => c.id === config.bc.companyId) : companies[0];
    return { ok: true, mode: 'live', message: `Connected to environment "${config.bc.environment}". Company: ${using?.name ?? 'not found'}`, companies };
  } catch (e: any) {
    return { ok: false, mode: 'live', message: e.message };
  }
}

export async function pullChartOfAccounts() {
  if (!bcConfigured()) {
    await logIntegration('BC', 'pull', 'accounts', 'demo', '[DEMO - BC not configured] using local chart of accounts');
    return { entity: 'gl-accounts', created: 0, updated: 0 };
  }
  const t = await getToken(SCOPE);
  const res = await msFetch(`${await companyUrl()}/accounts?$select=id,number,displayName,category,subCategory,blocked`, t);
  let created = 0, updated = 0;
  for (const a of res.value) {
    const r = await query(
      `INSERT INTO gl_accounts (number,name,category,sub_category,blocked,bc_id,synced_at) VALUES ($1,$2,$3,$4,$5,$6,now())
       ON CONFLICT (number) DO UPDATE SET name=EXCLUDED.name, category=EXCLUDED.category, sub_category=EXCLUDED.sub_category,
       blocked=EXCLUDED.blocked, bc_id=EXCLUDED.bc_id, synced_at=now() RETURNING (xmax = 0) AS inserted`,
      [a.number, a.displayName, a.category, a.subCategory, a.blocked, a.id]);
    r[0]?.inserted ? created++ : updated++;
  }
  await logIntegration('BC', 'pull', 'accounts', 'success', `chart of accounts: +${created} ~${updated}`);
  return { entity: 'gl-accounts', created, updated };
}

export async function pullBankAccounts() {
  if (!bcConfigured()) {
    await logIntegration('BC', 'pull', 'bankAccounts', 'demo', '[DEMO - BC not configured] using local bank accounts');
    return { entity: 'bank-accounts', created: 0, updated: 0 };
  }
  const res = await msFetch(`${await companyUrl()}/bankAccounts`, await getToken(SCOPE));
  let created = 0, updated = 0;
  for (const b of res.value) {
    const r = await query(
      `INSERT INTO bank_accounts (number,name,bank_name,iban,currency,bc_id,synced_at) VALUES ($1,$2,$3,$4,$5,$6,now())
       ON CONFLICT (number) DO UPDATE SET name=EXCLUDED.name, iban=EXCLUDED.iban, currency=EXCLUDED.currency, bc_id=EXCLUDED.bc_id, synced_at=now()
       RETURNING (xmax = 0) AS inserted`,
      [b.number, b.displayName, b.bankAccountNumber || null, b.iban || null, b.currencyCode || 'GBP', b.id]);
    r[0]?.inserted ? created++ : updated++;
  }
  await logIntegration('BC', 'pull', 'bankAccounts', 'success', `bank accounts: +${created} ~${updated}`);
  return { entity: 'bank-accounts', created, updated };
}

async function pushRecords(opts: { entity: string; entitySet: string; table: string; idColumn: string; sql: string; map: (r: any) => any }) {
  let created = 0, updated = 0, failed = 0;
  const errors: string[] = [];
  const rows = await query(opts.sql);
  const live = bcConfigured();
  const t = live ? await getToken(SCOPE) : '';
  const url = live ? await companyUrl() : '';
  for (const r of rows) {
    try {
      let id = r[opts.idColumn];
      if (!live) id = id || `demo-${opts.entity}-${r.id}`;
      else if (isReal(id)) await msFetch(`${url}/${opts.entitySet}(${id})`, t, { method: 'PATCH', body: JSON.stringify(opts.map(r)), headers: { 'If-Match': '*' } });
      else id = (await msFetch(`${url}/${opts.entitySet}`, t, { method: 'POST', body: JSON.stringify(opts.map(r)) })).id;
      await query(`UPDATE ${opts.table} SET ${opts.idColumn}=$1, synced_at=now() WHERE id=$2`, [id, r.id]);
      isReal(r[opts.idColumn]) ? updated++ : created++;
    } catch (e: any) {
      failed++;
      if (errors.length < 5) errors.push(e.message);
    }
  }
  const status = !live ? 'demo' : failed ? 'error' : 'success';
  await logIntegration('BC', 'push', opts.entitySet, status, `${!live ? '[DEMO - BC not configured] ' : ''}created ${created}, updated ${updated}, failed ${failed}${errors.length ? ' | ' + errors.join(' | ') : ''}`);
  return { entity: opts.entity, created, updated, failed, errors };
}

const clip = (s: unknown, n: number) => (s ? String(s).slice(0, n) : undefined);

/** Tenants (accounts with at least one lease) become BC customers so rent can be invoiced. */
export function pushCustomers() {
  return pushRecords({
    entity: 'customers', entitySet: 'customers', table: 'crm_accounts', idColumn: 'bc_customer_id',
    sql: 'SELECT * FROM crm_accounts a WHERE EXISTS (SELECT 1 FROM leases l WHERE l.account_id=a.id) ORDER BY id',
    map: (a) => ({
      displayName: clip(a.name, 100), email: clip(a.email, 80), phoneNumber: clip(a.phone, 30), website: clip(a.website, 80),
      addressLine1: clip(a.address_line1, 100), city: clip(a.city, 30), postalCode: clip(a.postcode, 20), country: clip(a.country, 10),
    }),
  });
}

export function pushVendors() {
  return pushRecords({
    entity: 'vendors', entitySet: 'vendors', table: 'suppliers', idColumn: 'bc_vendor_id',
    sql: "SELECT * FROM suppliers WHERE status <> 'Blocked' ORDER BY id",
    map: (s) => ({
      displayName: clip(s.name, 100), email: clip(s.email, 80), phoneNumber: clip(s.phone, 30), taxRegistrationNumber: clip(s.vat_number, 20),
      addressLine1: clip(s.address_line1, 100), city: clip(s.city, 30), postalCode: clip(s.postcode, 20),
    }),
  });
}

async function getOrCreateJournal(url: string, t: string): Promise<string> {
  const code = config.bc.journalCode;
  const res = await msFetch(`${url}/journals?$filter=code eq '${code.replace(/'/g, "''")}'`, t);
  if (res.value?.length) return res.value[0].id;
  const created = await msFetch(`${url}/journals`, t, { method: 'POST', body: JSON.stringify({ code, displayName: 'Horizon Hub postings' }) });
  return created.id;
}

/** Sends every Pending/Failed GL transaction to Business Central as a balanced pair of journal lines. */
export async function postGlTransactions() {
  const rows = await query(`SELECT * FROM gl_transactions WHERE bc_status IN ('Pending','Failed') ORDER BY posting_date, id LIMIT 500`);
  if (!rows.length) {
    await logIntegration('BC', 'post', 'journalLines', 'success', 'Nothing to post');
    return { sent: 0, failed: 0, posted: false };
  }
  if (!bcConfigured()) {
    await query(`UPDATE gl_transactions SET bc_status='Posted', bc_reference='demo-' || document_no, bc_error=NULL WHERE id = ANY($1)`, [rows.map((r) => r.id)]);
    await logIntegration('BC', 'post', 'journalLines', 'demo', `[DEMO - BC not configured] simulated posting of ${rows.length} transactions`);
    return { sent: rows.length, failed: 0, posted: false, demo: true };
  }

  const t = await getToken(SCOPE);
  const url = await companyUrl();
  const journalId = await getOrCreateJournal(url, t);
  let sent = 0, failed = 0;
  const errors: string[] = [];
  const sentIds: number[] = [];
  for (const r of rows) {
    const date = new Date(r.posting_date).toISOString().slice(0, 10);
    const line = (accountNumber: string, amount: number) => ({
      accountNumber, postingDate: date, documentNumber: clip(r.document_no, 20), amount, description: clip(r.description || r.source, 100),
    });
    try {
      const first = await msFetch(`${url}/journals(${journalId})/journalLines`, t, { method: 'POST', body: JSON.stringify(line(r.gl_account_no, Number(r.amount))) });
      if (r.balancing_account_no) {
        await msFetch(`${url}/journals(${journalId})/journalLines`, t, { method: 'POST', body: JSON.stringify(line(r.balancing_account_no, -Number(r.amount))) });
      }
      await query(`UPDATE gl_transactions SET bc_status=$1, bc_reference=$2, bc_error=NULL WHERE id=$3`, [config.bc.autoPostJournal ? 'Posted' : 'Sent', `${config.bc.journalCode}:${first.lineNumber}`, r.id]);
      sent++;
      sentIds.push(r.id);
    } catch (e: any) {
      failed++;
      if (errors.length < 5) errors.push(`${r.document_no}: ${e.message}`);
      await query(`UPDATE gl_transactions SET bc_status='Failed', bc_error=$1 WHERE id=$2`, [e.message.slice(0, 1000), r.id]);
    }
  }

  let posted = false;
  if (config.bc.autoPostJournal && sent) {
    try {
      await msFetch(`${url}/journals(${journalId})/Microsoft.NAV.post`, t, { method: 'POST', body: '{}' });
      posted = true;
    } catch (e: any) {
      errors.push(`Journal post failed (lines remain in journal ${config.bc.journalCode} for review): ${e.message}`);
      await query(`UPDATE gl_transactions SET bc_status='Sent' WHERE id = ANY($1)`, [sentIds]);
    }
  }
  await logIntegration('BC', 'post', 'journalLines', failed ? 'error' : 'success',
    `sent ${sent}, failed ${failed}${posted ? ', journal posted' : ` - review & post journal ${config.bc.journalCode} in Business Central`}${errors.length ? ' | ' + errors.join(' | ') : ''}`);
  return { sent, failed, posted, errors };
}

export async function syncBCAll() {
  const out: any[] = [];
  for (const fn of [pullChartOfAccounts, pullBankAccounts, pushCustomers, pushVendors, postGlTransactions]) {
    try { out.push({ step: fn.name, ...(await fn()) }); } catch (e: any) {
      await logIntegration('BC', 'push', fn.name, 'error', e.message);
      out.push({ step: fn.name, error: e.message });
    }
  }
  return out;
}
