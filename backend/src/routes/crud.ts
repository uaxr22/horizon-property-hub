import { Router } from 'express';
import { query, one } from '../db';
import { resources, ResourceDef } from '../resources';

const clean = (v: unknown) => (v === '' || v === undefined ? null : v);

function pickWritable(def: ResourceDef, body: Record<string, unknown>) {
  const cols: string[] = [];
  const vals: unknown[] = [];
  for (const c of def.columns) {
    if (Object.prototype.hasOwnProperty.call(body, c)) {
      cols.push(c);
      vals.push(clean(body[c]));
    }
  }
  return { cols, vals };
}

async function applyAutoNumber(def: ResourceDef, row: any) {
  if (!def.autoNumber || row[def.autoNumber.column]) return row;
  const value = `${def.autoNumber.prefix}${String(row.id).padStart(5, '0')}`;
  return one(`UPDATE ${def.table} SET ${def.autoNumber.column}=$1 WHERE id=$2 RETURNING *`, [value, row.id]);
}

export const crudRouter = Router();

crudRouter.get('/:resource', async (req, res, next) => {
  try {
    const def = resources[req.params.resource];
    if (!def) return res.status(404).json({ error: 'Unknown resource' });
    const params: unknown[] = [];
    const where: string[] = [];
    const q = String(req.query.q ?? '').trim();
    if (q && def.search?.length) {
      params.push(`%${q}%`);
      where.push('(' + def.search.map((c) => `${c}::text ILIKE $1`).join(' OR ') + ')');
    }
    // simple equality filters: ?building_id=3
    for (const col of def.columns) {
      if (req.query[col] !== undefined && req.query[col] !== '') {
        params.push(req.query[col]);
        where.push(`${col} = $${params.length}`);
      }
    }
    const sql = `SELECT * FROM ${def.table} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${def.orderBy} NULLS LAST LIMIT 2000`;
    res.json(await query(sql, params));
  } catch (e) {
    next(e);
  }
});

crudRouter.get('/:resource/:id', async (req, res, next) => {
  try {
    const def = resources[req.params.resource];
    if (!def) return res.status(404).json({ error: 'Unknown resource' });
    const row = await one(`SELECT * FROM ${def.table} WHERE id=$1`, [req.params.id]);
    if (!row) return res.status(404).json({ error: 'Not found' });
    res.json(row);
  } catch (e) {
    next(e);
  }
});

crudRouter.post('/:resource', async (req, res, next) => {
  try {
    const def = resources[req.params.resource];
    if (!def) return res.status(404).json({ error: 'Unknown resource' });
    const { cols, vals } = pickWritable(def, req.body ?? {});
    if (!cols.length) return res.status(400).json({ error: 'No valid fields supplied' });
    const placeholders = cols.map((_, i) => `$${i + 1}`).join(',');
    const row = await one(`INSERT INTO ${def.table} (${cols.join(',')}) VALUES (${placeholders}) RETURNING *`, vals);
    res.status(201).json(await applyAutoNumber(def, row));
  } catch (e) {
    next(e);
  }
});

crudRouter.put('/:resource/:id', async (req, res, next) => {
  try {
    const def = resources[req.params.resource];
    if (!def) return res.status(404).json({ error: 'Unknown resource' });
    const { cols, vals } = pickWritable(def, req.body ?? {});
    if (!cols.length) return res.status(400).json({ error: 'No valid fields supplied' });
    const sets = cols.map((c, i) => `${c}=$${i + 1}`);
    if (def.table === 'service_tickets' && req.body.status) {
      sets.push(`resolved_at = CASE WHEN $${cols.indexOf('status') + 1} IN ('Resolved','Closed') THEN COALESCE(resolved_at, now()) ELSE NULL END`);
    }
    // Editing a GL transaction that failed to post re-queues it for Business Central
    if (def.table === 'gl_transactions') sets.push(`bc_status = CASE WHEN bc_status='Posted' THEN bc_status ELSE 'Pending' END`);
    vals.push(req.params.id);
    const row = await one(`UPDATE ${def.table} SET ${sets.join(',')} WHERE id=$${vals.length} RETURNING *`, vals);
    if (!row) return res.status(404).json({ error: 'Not found' });
    res.json(row);
  } catch (e) {
    next(e);
  }
});

crudRouter.delete('/:resource/:id', async (req, res, next) => {
  try {
    const def = resources[req.params.resource];
    if (!def) return res.status(404).json({ error: 'Unknown resource' });
    await query(`DELETE FROM ${def.table} WHERE id=$1`, [req.params.id]);
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});
