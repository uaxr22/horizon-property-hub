/**
 * Dynamics 365 Sales (Dataverse Web API) connector - replaces Salesforce in the Horizon landscape.
 *  - Accounts, Contacts            <-> account, contact
 *  - Tasks                          -> task (activity, regarding the account)
 *  - Opportunities                 <-> opportunity
 *  - Queries & Requests (cases)     -> incident (needs Customer Service; errors are logged if not installed)
 *  - Client surveys stay in Horizon (Dynamics 365 Customer Voice can be added later)
 */
import { randomUUID } from 'crypto';
import { config, d365Configured } from '../config';
import { query, logIntegration } from '../db';
import { getToken, msFetch } from './entra';

const base = () => `${config.d365.url}/api/data/${config.d365.apiVersion}`;
const token = () => getToken(`${config.d365.url}/.default`);
const isReal = (id?: string | null) => Boolean(id && !id.startsWith('demo-'));
const bind = (set: string, id?: string | null) => (isReal(id) ? `/${set}(${id})` : undefined);
const compact = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export interface SyncResult { entity: string; created: number; updated: number; failed: number; errors: string[] }

/** Create or update one record; returns the Dataverse id. */
async function upsert(entitySet: string, idField: string, existingId: string | null, payload: Record<string, unknown>): Promise<string> {
  const t = await token();
  if (isReal(existingId)) {
    await msFetch(`${base()}/${entitySet}(${existingId})`, t, { method: 'PATCH', body: JSON.stringify(payload), headers: { 'If-Match': '*' } });
    return existingId!;
  }
  const created = await msFetch(`${base()}/${entitySet}`, t, { method: 'POST', body: JSON.stringify(payload), headers: { Prefer: 'return=representation' } });
  return created[idField];
}

async function pushTable(opts: {
  entity: string; table: string; entitySet: string; idField: string;
  sql: string; map: (r: any) => Record<string, unknown>;
}): Promise<SyncResult> {
  const result: SyncResult = { entity: opts.entity, created: 0, updated: 0, failed: 0, errors: [] };
  const rows = await query(opts.sql);
  for (const r of rows) {
    const existed = isReal(r.d365_id);
    try {
      const id = d365Configured() ? await upsert(opts.entitySet, opts.idField, r.d365_id, compact(opts.map(r))) : r.d365_id || `demo-${randomUUID()}`;
      await query(`UPDATE ${opts.table} SET d365_id=$1, synced_at=now() WHERE id=$2`, [id, r.id]);
      existed ? result.updated++ : result.created++;
    } catch (e: any) {
      result.failed++;
      if (result.errors.length < 5) result.errors.push(e.message);
    }
  }
  const status = !d365Configured() ? 'demo' : result.failed ? 'error' : 'success';
  await logIntegration('D365', 'push', opts.entity, status,
    `${status === 'demo' ? '[DEMO - D365 not configured] ' : ''}created ${result.created}, updated ${result.updated}, failed ${result.failed}${result.errors.length ? ' | ' + result.errors.join(' | ') : ''}`);
  return result;
}

const taskPriority: Record<string, number> = { Low: 0, Normal: 1, High: 2 };
const casePriority: Record<string, number> = { High: 1, Normal: 2, Low: 3 };
const caseType: Record<string, number> = { Query: 1, Complaint: 2, Request: 3 };

export async function pushAccounts() {
  return pushTable({
    entity: 'accounts', table: 'crm_accounts', entitySet: 'accounts', idField: 'accountid',
    sql: 'SELECT * FROM crm_accounts ORDER BY id',
    map: (a) => ({
      name: a.name, accountnumber: a.account_number ?? undefined, telephone1: a.phone ?? undefined, emailaddress1: a.email ?? undefined,
      websiteurl: a.website ?? undefined, address1_line1: a.address_line1 ?? undefined, address1_city: a.city ?? undefined,
      address1_postalcode: a.postcode ?? undefined, address1_country: a.country ?? undefined,
    }),
  });
}

export async function pushContacts() {
  return pushTable({
    entity: 'contacts', table: 'crm_contacts', entitySet: 'contacts', idField: 'contactid',
    sql: 'SELECT c.*, a.d365_id AS account_d365 FROM crm_contacts c LEFT JOIN crm_accounts a ON a.id=c.account_id ORDER BY c.id',
    map: (c) => ({
      firstname: c.first_name ?? undefined, lastname: c.last_name, emailaddress1: c.email ?? undefined, telephone1: c.phone ?? undefined,
      jobtitle: c.job_title ?? undefined, 'parentcustomerid_account@odata.bind': bind('accounts', c.account_d365),
    }),
  });
}

export async function pushTasks() {
  return pushTable({
    entity: 'tasks', table: 'crm_tasks', entitySet: 'tasks', idField: 'activityid',
    sql: "SELECT t.*, a.d365_id AS account_d365 FROM crm_tasks t LEFT JOIN crm_accounts a ON a.id=t.account_id WHERE t.status <> 'Completed' OR t.d365_id IS NULL ORDER BY t.id",
    map: (t) => ({
      subject: t.subject, scheduledend: t.due_date ? new Date(t.due_date).toISOString() : undefined,
      prioritycode: taskPriority[t.priority] ?? 1, description: t.owner ? `Owner: ${t.owner}` : undefined,
      'regardingobjectid_account_task@odata.bind': bind('accounts', t.account_d365),
    }),
  });
}

export async function pushOpportunities() {
  return pushTable({
    entity: 'opportunities', table: 'crm_opportunities', entitySet: 'opportunities', idField: 'opportunityid',
    sql: 'SELECT o.*, a.d365_id AS account_d365 FROM crm_opportunities o LEFT JOIN crm_accounts a ON a.id=o.account_id ORDER BY o.id',
    map: (o) => ({
      name: o.name, estimatedvalue: o.estimated_value !== null ? Number(o.estimated_value) : undefined,
      closeprobability: o.probability ?? undefined, estimatedclosedate: o.close_date ? new Date(o.close_date).toISOString().slice(0, 10) : undefined,
      stepname: o.stage ?? undefined, 'customerid_account@odata.bind': bind('accounts', o.account_d365),
    }),
  });
}

export async function pushCases() {
  return pushTable({
    entity: 'cases', table: 'crm_cases', entitySet: 'incidents', idField: 'incidentid',
    // Dataverse requires a customer on a case, so only cases linked to a synced account are sent
    sql: 'SELECT c.*, a.d365_id AS account_d365, ct.d365_id AS contact_d365 FROM crm_cases c JOIN crm_accounts a ON a.id=c.account_id LEFT JOIN crm_contacts ct ON ct.id=c.contact_id WHERE a.d365_id IS NOT NULL ORDER BY c.id',
    map: (c) => ({
      title: c.title, description: c.description ?? undefined, prioritycode: casePriority[c.priority] ?? 2,
      casetypecode: caseType[c.case_type] ?? 1, 'customerid_account@odata.bind': bind('accounts', c.account_d365),
      'primarycontactid@odata.bind': bind('contacts', c.contact_d365),
    }),
  });
}

/** Pull accounts, contacts and opportunities created/changed in Dynamics 365 back into Horizon. */
export async function pullFromD365(): Promise<SyncResult[]> {
  if (!d365Configured()) {
    await logIntegration('D365', 'pull', 'all', 'demo', '[DEMO - D365 not configured] nothing pulled');
    return [{ entity: 'pull', created: 0, updated: 0, failed: 0, errors: ['Dynamics 365 is not configured'] }];
  }
  const t = await token();
  const results: SyncResult[] = [];

  const acc: SyncResult = { entity: 'accounts', created: 0, updated: 0, failed: 0, errors: [] };
  const accounts = await msFetch(`${base()}/accounts?$select=accountid,name,accountnumber,telephone1,emailaddress1,websiteurl,address1_line1,address1_city,address1_postalcode,address1_country&$filter=statecode eq 0&$top=1000`, t);
  for (const a of accounts.value) {
    const vals = [a.name, a.accountnumber, a.telephone1, a.emailaddress1, a.websiteurl, a.address1_line1, a.address1_city, a.address1_postalcode, a.address1_country, a.accountid];
    const upd = await query(`UPDATE crm_accounts SET name=$1, account_number=$2, phone=$3, email=$4, website=$5, address_line1=$6, city=$7, postcode=$8, country=$9, synced_at=now() WHERE d365_id=$10 RETURNING id`, vals);
    if (upd.length) acc.updated++;
    else { await query(`INSERT INTO crm_accounts (name,account_number,phone,email,website,address_line1,city,postcode,country,d365_id,synced_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now())`, vals); acc.created++; }
  }
  results.push(acc);

  const con: SyncResult = { entity: 'contacts', created: 0, updated: 0, failed: 0, errors: [] };
  const contacts = await msFetch(`${base()}/contacts?$select=contactid,firstname,lastname,emailaddress1,telephone1,jobtitle,_parentcustomerid_value&$filter=statecode eq 0&$top=2000`, t);
  for (const c of contacts.value) {
    const vals = [c.firstname, c.lastname || '(no name)', c.emailaddress1, c.telephone1, c.jobtitle, c._parentcustomerid_value, c.contactid];
    const upd = await query(`UPDATE crm_contacts SET first_name=$1, last_name=$2, email=$3, phone=$4, job_title=$5, account_id=(SELECT id FROM crm_accounts WHERE d365_id=$6), synced_at=now() WHERE d365_id=$7 RETURNING id`, vals);
    if (upd.length) con.updated++;
    else { await query(`INSERT INTO crm_contacts (first_name,last_name,email,phone,job_title,account_id,d365_id,synced_at) VALUES ($1,$2,$3,$4,$5,(SELECT id FROM crm_accounts WHERE d365_id=$6),$7,now())`, vals); con.created++; }
  }
  results.push(con);

  const opp: SyncResult = { entity: 'opportunities', created: 0, updated: 0, failed: 0, errors: [] };
  const opps = await msFetch(`${base()}/opportunities?$select=opportunityid,name,estimatedvalue,closeprobability,estimatedclosedate,stepname,_customerid_value&$filter=statecode eq 0&$top=1000`, t);
  for (const o of opps.value) {
    const vals = [o.name, o.estimatedvalue, o.closeprobability, o.estimatedclosedate, o.stepname || 'Qualify', o._customerid_value, o.opportunityid];
    const upd = await query(`UPDATE crm_opportunities SET name=$1, estimated_value=$2, probability=$3, close_date=$4, stage=$5, account_id=coalesce((SELECT id FROM crm_accounts WHERE d365_id=$6), account_id), synced_at=now() WHERE d365_id=$7 RETURNING id`, vals);
    if (upd.length) opp.updated++;
    else { await query(`INSERT INTO crm_opportunities (name,estimated_value,probability,close_date,stage,account_id,d365_id,synced_at) VALUES ($1,$2,$3,$4,$5,(SELECT id FROM crm_accounts WHERE d365_id=$6),$7,now())`, vals); opp.created++; }
  }
  results.push(opp);

  await logIntegration('D365', 'pull', 'accounts/contacts/opportunities', 'success', results.map((r) => `${r.entity}: +${r.created} ~${r.updated}`).join(', '));
  return results;
}

export async function syncD365All() {
  const results: SyncResult[] = [];
  for (const fn of [pushAccounts, pushContacts, pushTasks, pushOpportunities, pushCases]) {
    try { results.push(await fn()); } catch (e: any) { results.push({ entity: fn.name, created: 0, updated: 0, failed: 1, errors: [e.message] }); }
  }
  try { results.push(...(await pullFromD365())); } catch (e: any) {
    await logIntegration('D365', 'pull', 'all', 'error', e.message);
    results.push({ entity: 'pull', created: 0, updated: 0, failed: 1, errors: [e.message] });
  }
  return results;
}

/** Connectivity test - calls WhoAmI */
export async function testD365() {
  if (!d365Configured()) return { ok: false, mode: 'demo', message: 'Set AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET and D365_URL to connect.' };
  try {
    const who = await msFetch(`${base()}/WhoAmI`, await token());
    return { ok: true, mode: 'live', message: `Connected to ${config.d365.url} as application user ${who.UserId}` };
  } catch (e: any) {
    return { ok: false, mode: 'live', message: e.message };
  }
}
