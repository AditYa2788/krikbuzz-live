import pg from 'pg';
import { config } from '../config.js';

// Postgres returns BIGINT as a string. Our seq values stay far below 2^53,
// so parsing them as numbers is safe and keeps "seq" an integer in the JSON.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export const pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: 10 });
// Without a listener, a Postgres restart would crash this process. The pool reconnects by itself.
pool.on('error', (err) => console.error('postgres:', err.message));
