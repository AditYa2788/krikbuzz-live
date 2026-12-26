// The native version hashes on other threads, so many sign-ups at once do not delay the live feed.
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { HttpError } from '../http/errors.js';

export type Role = 'fan' | 'admin';
export interface User { id: string; email: string; name: string; role: Role }
interface UserRow extends User { password_hash: string }

const BCRYPT_COST = 10;
const TOKEN_LIFETIME = '7d';
// Compared against when the email is unknown, so both cases take equally long
// and response time does not reveal which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync('no-such-user', BCRYPT_COST);

const publicUser = ({ id, email, name, role }: User): User => ({ id, email, name, role });

function session(user: User) {
  const token = jwt.sign({ role: user.role, name: user.name }, config.JWT_SECRET, {
    subject: user.id,
    algorithm: 'HS256',
    expiresIn: TOKEN_LIFETIME,
  });
  return { token, user: publicUser(user) };
}

export async function signup(email: string, password: string, name: string) {
  const hash = await bcrypt.hash(password, BCRYPT_COST);
  // The role is never read from the request: everyone who signs up is a fan.
  const { rows } = await pool.query<User>(
    `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO NOTHING RETURNING id, email, name, role`,
    [email, name, hash],
  );
  if (!rows[0]) throw new HttpError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
  return session(rows[0]);
}

export async function login(email: string, password: string) {
  const { rows } = await pool.query<UserRow>(
    'SELECT id, email, name, role, password_hash FROM users WHERE email = $1',
    [email],
  );
  const user = rows[0];
  const matches = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !matches) throw new HttpError(401, 'BAD_CREDENTIALS', 'Wrong email or password.');
  return session(user);
}

export function verifyToken(token: string): { id: string; name: string; role: Role } {
  // Pinning the algorithm stops a forged token from choosing a weaker one.
  const claims = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] }) as jwt.JwtPayload;
  return { id: claims.sub!, name: claims.name, role: claims.role };
}

/** Demo-only accounts, listed in the README. */
export async function seedDemoUsers(): Promise<void> {
  const accounts = [
    ['admin@krikbuzz.demo', 'Demo Admin', 'KrikAdmin2026', 'admin'],
    ['fan@krikbuzz.demo', 'Demo Fan', 'KrikFan2026', 'fan'],
  ] as const;
  for (const [email, name, password, role] of accounts) {
    await pool.query(
      `INSERT INTO users (email, name, password_hash, role) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING`,
      [email, name, await bcrypt.hash(password, BCRYPT_COST), role],
    );
  }
}
