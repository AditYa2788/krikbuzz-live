import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { pool } from './pool.js';

const dir = fileURLToPath(new URL('../../migrations/', import.meta.url));

/** Applies every *.up.sql file that has not run yet, in name order. */
export async function migrateUp(): Promise<void> {
  const client = await pool.connect();
  try {
    // Two processes may start together. The lock makes the second one wait.
    await client.query('SELECT pg_advisory_lock(727001)');
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    const done = await client.query<{ name: string }>('SELECT name FROM schema_migrations');
    const applied = new Set(done.rows.map((row) => row.name));
    const files = (await readdir(dir)).filter((file) => file.endsWith('.up.sql')).sort();
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await readFile(dir + file, 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
      console.log(`applied ${file}`);
    }
  } finally {
    // Ignore unlock errors so they do not hide the real one.
    await client.query('SELECT pg_advisory_unlock(727001)').catch(() => {});
    client.release();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await migrateUp();
  await pool.end();
}
