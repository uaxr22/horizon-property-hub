import { Router } from 'express';
import { query, one } from '../db';
import { resources } from '../resources';

export const opsRouter = Router();

/** Generate a rent charge GL transaction for a lease (queued for posting to Business Central). */
opsRouter.post('/leases/:id/rent-charge', async (req, res, next) => {
  try {
    const lease = await one(
      `SELECT l.*, u.building_id, a.name AS tenant FROM leases l
       LEFT JOIN units u ON u.id=l.unit_id LEFT JOIN crm_accounts a ON a.id=l.account_id WHERE l.id=$1`,
      [req.params.id],
    );
    if (!lease) return res.status(404).json({ error: 'Lease not found' });
    const divisor = lease.rent_frequency === 'Monthly' ? 12 : lease.rent_frequency === 'Annually' ? 1 : 4;
    const amount = Math.round((Number(lease.annual_rent) / divisor) * 100) / 100;
    const postingDate = req.body?.posting_date || new Date().toISOString().slice(0, 10);
    const row = await one(
      `INSERT INTO gl_transactions (posting_date,document_no,gl_account_no,balancing_account_no,description,amount,building_id,lease_id,source)
       VALUES ($1,'TMP',$2,$3,$4,$5,$6,$7,'Rent Charge') RETURNING *`,
      [postingDate, req.body?.receivable_account || '13100', req.body?.income_account || '40100',
        `${lease.rent_frequency} rent ${lease.lease_ref} - ${lease.tenant ?? 'Tenant'}`, amount, lease.building_id, lease.id],
    );
    const updated = await one(`UPDATE gl_transactions SET document_no=$1 WHERE id=$2 RETURNING *`, [`HZN-${String(row.id).padStart(5, '0')}`, row.id]);
    res.status(201).json(updated);
  } catch (e) { next(e); }
});

/** Generate rent charges for every active lease in one go. */
opsRouter.post('/leases/run-billing', async (req, res, next) => {
  try {
    const postingDate = req.body?.posting_date || new Date().toISOString().slice(0, 10);
    const rows = await query(
      `WITH src AS (
         SELECT l.id, l.lease_ref, l.rent_frequency, u.building_id, a.name AS tenant,
                round(l.annual_rent / CASE l.rent_frequency WHEN 'Monthly' THEN 12 WHEN 'Annually' THEN 1 ELSE 4 END, 2) AS amt
         FROM leases l LEFT JOIN units u ON u.id=l.unit_id LEFT JOIN crm_accounts a ON a.id=l.account_id
         WHERE l.status='Active' AND l.annual_rent > 0)
       INSERT INTO gl_transactions (posting_date,document_no,gl_account_no,balancing_account_no,description,amount,building_id,lease_id,source)
       SELECT $1, 'TMP', '13100', '40100', rent_frequency || ' rent ' || lease_ref || ' - ' || coalesce(tenant,'Tenant'), amt, building_id, id, 'Rent Charge' FROM src
       RETURNING id`, [postingDate]);
    await query(`UPDATE gl_transactions SET document_no='HZN-' || lpad(id::text,5,'0') WHERE document_no='TMP'`);
    res.json({ created: rows.length });
  } catch (e) { next(e); }
});

/** Raise a work order from a service ticket (ServiceNow -> Planon style hand-off). */
opsRouter.post('/tickets/:id/create-work-order', async (req, res, next) => {
  try {
    const t = await one('SELECT * FROM service_tickets WHERE id=$1', [req.params.id]);
    if (!t) return res.status(404).json({ error: 'Ticket not found' });
    if (t.work_order_id) return res.status(409).json({ error: 'Ticket already has a work order' });
    const wo = await one(
      `INSERT INTO work_orders (building_id,title,description,work_type,priority,status,wo_number)
       VALUES ($1,$2,$3,'Reactive',$4,'Open','TMP') RETURNING *`,
      [t.building_id, t.title, `From ${t.ticket_number}: ${t.description ?? ''}`, { P1: 'Critical', P2: 'High', P3: 'Medium' }[t.priority as string] ?? 'Low'],
    );
    await query(`UPDATE work_orders SET wo_number=$1 WHERE id=$2`, [`WO-${String(wo.id).padStart(5, '0')}`, wo.id]);
    await query(`UPDATE service_tickets SET work_order_id=$1, status=CASE WHEN status='New' THEN 'Assigned' ELSE status END WHERE id=$2`, [wo.id, t.id]);
    res.status(201).json({ ...wo, wo_number: `WO-${String(wo.id).padStart(5, '0')}` });
  } catch (e) { next(e); }
});

/** Turn a received purchase order into a cost GL transaction (Procure-to-pay -> Finance). */
opsRouter.post('/purchase-orders/:id/invoice', async (req, res, next) => {
  try {
    const po = await one('SELECT p.*, s.name AS supplier FROM purchase_orders p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.id=$1', [req.params.id]);
    if (!po) return res.status(404).json({ error: 'PO not found' });
    if (po.status === 'Invoiced') return res.status(409).json({ error: 'PO already invoiced' });
    const gl = await one(
      `INSERT INTO gl_transactions (posting_date,document_no,gl_account_no,balancing_account_no,description,amount,building_id,source)
       VALUES (CURRENT_DATE,$1,$2,'10100',$3,$4,$5,'Purchase') RETURNING *`,
      [po.po_number, po.gl_account_no || '60100', `${po.supplier ?? 'Supplier'} - ${po.description ?? ''}`.slice(0, 100), po.amount, po.building_id],
    );
    await query(`UPDATE purchase_orders SET status='Invoiced' WHERE id=$1`, [po.id]);
    res.status(201).json(gl);
  } catch (e) { next(e); }
});

/** Dashboard KPIs - the "data warehouse / reporting" layer. */
opsRouter.get('/dashboard', async (_req, res, next) => {
  try {
    const [occupancy] = await query(`SELECT count(*)::int AS units, count(*) FILTER (WHERE status='Let')::int AS let,
      coalesce(sum(area_sqm),0)::float AS area, coalesce(sum(area_sqm) FILTER (WHERE status='Let'),0)::float AS let_area FROM units`);
    const [rent] = await query(`SELECT coalesce(sum(annual_rent),0)::float AS rent_roll, count(*)::int AS active FROM leases WHERE status='Active'`);
    const expiries = await query(`SELECT l.id, l.lease_ref, l.end_date, l.annual_rent::float, a.name AS tenant, u.unit_code, b.name AS building
      FROM leases l LEFT JOIN crm_accounts a ON a.id=l.account_id LEFT JOIN units u ON u.id=l.unit_id LEFT JOIN buildings b ON b.id=u.building_id
      WHERE l.status='Active' AND l.end_date <= CURRENT_DATE + interval '12 months' ORDER BY l.end_date LIMIT 10`);
    const tickets = await query(`SELECT priority, count(*)::int AS count FROM service_tickets WHERE status NOT IN ('Resolved','Closed') GROUP BY priority ORDER BY priority`);
    const workOrders = await query(`SELECT status, count(*)::int AS count FROM work_orders GROUP BY status ORDER BY status`);
    const [pipeline] = await query(`SELECT coalesce(sum(estimated_value),0)::float AS value, coalesce(sum(estimated_value*probability/100.0),0)::float AS weighted, count(*)::int AS count FROM crm_opportunities`);
    const [nps] = await query(`SELECT count(*)::int AS responses,
      coalesce(round(100.0*(count(*) FILTER (WHERE nps_score>=9) - count(*) FILTER (WHERE nps_score<=6))/nullif(count(*),0)),0)::int AS nps,
      coalesce(round(avg(satisfaction),1),0)::float AS satisfaction FROM client_surveys`);
    const byBuilding = await query(`SELECT b.id, b.name, count(u.id)::int AS units, count(u.id) FILTER (WHERE u.status='Let')::int AS let,
      coalesce((SELECT sum(l.annual_rent) FROM leases l JOIN units u2 ON u2.id=l.unit_id WHERE u2.building_id=b.id AND l.status='Active'),0)::float AS rent
      FROM buildings b LEFT JOIN units u ON u.building_id=b.id GROUP BY b.id ORDER BY b.name`);
    const energy = await query(`SELECT to_char(period_month,'YYYY-MM') AS month, sum(electricity_kwh)::float AS electricity, sum(gas_kwh)::float AS gas, sum(co2_kg)::float AS co2
      FROM energy_readings GROUP BY 1 ORDER BY 1 DESC LIMIT 12`);
    const [gl] = await query(`SELECT count(*) FILTER (WHERE bc_status='Pending')::int AS pending, count(*) FILTER (WHERE bc_status='Failed')::int AS failed FROM gl_transactions`);
    const [risks] = await query(`SELECT count(*) FILTER (WHERE likelihood*impact>=12 AND status<>'Closed')::int AS high FROM risks`);
    const [insurance] = await query(`SELECT count(*)::int AS expiring FROM insurance_policies WHERE status='Active' AND end_date <= CURRENT_DATE + interval '90 days'`);
    res.json({ occupancy, rent, expiries, tickets, workOrders, pipeline, nps, byBuilding, energy: energy.reverse(), gl, risks, insurance });
  } catch (e) { next(e); }
});

/** Budget vs actual by GL account for a fiscal year (actuals from GL transactions). */
opsRouter.get('/finance/budget-vs-actual', async (req, res, next) => {
  try {
    const year = Number(req.query.year) || new Date().getFullYear();
    const rows = await query(`
      WITH bud AS (SELECT gl_account_no, sum(amount) AS budget FROM budgets WHERE fiscal_year=$1 GROUP BY 1),
           moves AS (SELECT gl_account_no AS acct, amount FROM gl_transactions WHERE extract(year FROM posting_date)=$1
                     UNION ALL
                     SELECT balancing_account_no, -amount FROM gl_transactions WHERE extract(year FROM posting_date)=$1 AND balancing_account_no IS NOT NULL),
           act AS (SELECT acct AS gl_account_no, sum(amount) AS actual FROM moves GROUP BY 1)
      SELECT coalesce(b.gl_account_no,a.gl_account_no) AS gl_account_no, g.name, g.category,
             coalesce(b.budget,0)::float AS budget,
             -- debits positive; income & liability balances shown as positive credits
             (coalesce(a.actual,0) * CASE WHEN g.category IN ('Income','Liabilities','Equity') THEN -1 ELSE 1 END)::float AS actual
      FROM bud b FULL OUTER JOIN act a ON a.gl_account_no=b.gl_account_no
      LEFT JOIN gl_accounts g ON g.number=coalesce(b.gl_account_no,a.gl_account_no)
      ORDER BY 1`, [year]);
    res.json({ year, rows });
  } catch (e) { next(e); }
});

/** CSV export of any resource - feeds a data warehouse (e.g. Amazon Redshift COPY from S3). */
opsRouter.get('/export/:resource.csv', async (req, res, next) => {
  try {
    const def = resources[req.params.resource];
    if (!def) return res.status(404).json({ error: 'Unknown resource' });
    const rows = await query(`SELECT * FROM ${def.table} ORDER BY id`);
    const cols = rows.length ? Object.keys(rows[0]) : ['id', ...def.columns];
    const esc = (v: unknown) => {
      if (v === null || v === undefined) return '';
      const s = v instanceof Date ? v.toISOString() : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${req.params.resource}.csv"`);
    res.send([cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n'));
  } catch (e) { next(e); }
});
