import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { pool, one } from '../db';
import { config } from '../config';
import { seedDemoData } from './seed';

export async function migrate() {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(sql);

  const admin = await one('SELECT id FROM users LIMIT 1');
  if (!admin) {
    const hash = await bcrypt.hash(config.adminPassword, 10);
    await pool.query('INSERT INTO users (email,name,password_hash,role) VALUES ($1,$2,$3,$4)', [config.adminEmail, 'Administrator', hash, 'admin']);
    console.log(`Created admin user ${config.adminEmail}`);
    if (config.seedDemoData) {
      await seedDemoData();
      console.log('Seeded demo data');
    }
  }
}

// Allow `node dist/db/migrate.js` from the command line
if (require.main === module) {
  migrate()
    .then(() => { console.log('Migration complete'); return pool.end(); })
    .catch((e) => { console.error(e); process.exit(1); });
}
