import { Pool, QueryResultRow, types } from 'pg';
import { config } from './config';

// Return DATE columns as 'YYYY-MM-DD' strings (avoids timezone shifts) and NUMERIC as numbers
types.setTypeParser(1082, (v) => v);
types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
types.setTypeParser(20, (v) => Number(v));

export const pool = new Pool({ connectionString: config.databaseUrl, max: 10 });

export async function query<T extends QueryResultRow = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await pool.query<T>(text, params);
  return res.rows;
}

export async function one<T extends QueryResultRow = any>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

export async function logIntegration(
  system: 'D365' | 'BC',
  direction: 'push' | 'pull' | 'post',
  entity: string,
  status: 'success' | 'error' | 'demo',
  message: string,
) {
  await query(
    'INSERT INTO integration_logs (system, direction, entity, status, message) VALUES ($1,$2,$3,$4,$5)',
    [system, direction, entity, status, message.slice(0, 2000)],
  );
}
