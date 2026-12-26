import type pg from 'pg';
import { pool } from '../db/pool.js';
import { HttpError } from '../http/errors.js';
import { inTransaction } from '../matches/repository.js';
import { BUCKETS, bucketFor, pointsFor, type Bucket, type OverRef } from './rules.js';

export interface Prediction extends OverRef { id: string; cycle: number; bucket: Bucket; points: number | null; createdAt: Date }
export interface LeaderboardRow { rank: number; userId: string; name: string; points: number }
export interface OverResult extends OverRef { cycle: number; runs: number; bucket: Bucket }

const COLUMNS = 'id, cycle, innings, over, bucket, points, created_at AS "createdAt"';

export async function predict(matchId: string, userId: string, pick: OverRef & { bucket: Bucket }): Promise<Prediction> {
  return inTransaction(async (db) => {
    // The simulator takes this same row FOR UPDATE before storing a ball. So either our
    // prediction is saved before the over's first ball, or we see that ball below and refuse.
    // FOR SHARE lets many fans predict at the same time.
    const match = await db.query<{ cycle: number }>('SELECT cycle FROM matches WHERE id = $1 FOR SHARE', [matchId]);
    const cycle = match.rows[0]!.cycle;
    const started = await db.query(
      `SELECT 1 FROM balls WHERE match_id = $1 AND cycle = $2 AND (innings > $3 OR (innings = $3 AND over >= $4)) LIMIT 1`,
      [matchId, cycle, pick.innings, pick.over],
    );
    if (started.rowCount) throw new HttpError(409, 'PREDICTION_LOCKED', 'This over has already started.');

    const { rows } = await db.query<Prediction>(
      `INSERT INTO predictions (match_id, cycle, innings, over, user_id, bucket) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (match_id, cycle, innings, over, user_id) DO NOTHING RETURNING ${COLUMNS}`,
      [matchId, cycle, pick.innings, pick.over, userId, pick.bucket],
    );
    if (!rows[0]) throw new HttpError(409, 'DUPLICATE_PREDICTION', 'You have already predicted this over.');
    return rows[0];
  });
}

/**
 * Scores one finished over. It runs in the same transaction as the over's last ball,
 * so a crash can never leave an over bowled but unscored.
 */
export async function scoreOver(db: pg.PoolClient, matchId: string, cycle: number, { innings, over }: OverRef): Promise<OverResult> {
  const total = await db.query<{ runs: number }>(
    `SELECT COALESCE(sum(runs_bat + extras), 0)::int AS runs FROM balls
     WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over = $4`,
    [matchId, cycle, innings, over],
  );
  const runs = total.rows[0]!.runs;
  const actual = bucketFor(runs);
  for (const bucket of BUCKETS) {
    // "points IS NULL" makes a second run change nothing.
    await db.query(
      `UPDATE predictions SET points = $6
       WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over = $4 AND bucket = $5 AND points IS NULL`,
      [matchId, cycle, innings, over, bucket, pointsFor(bucket, actual)],
    );
  }
  return { cycle, innings, over, runs, bucket: actual };
}

export async function leaderboard(matchId: string, limit = 1000): Promise<LeaderboardRow[]> {
  const { rows } = await pool.query<LeaderboardRow>(
    `SELECT RANK() OVER (ORDER BY COALESCE(sum(p.points), 0) DESC)::int AS rank,
            u.id AS "userId", u.name, COALESCE(sum(p.points), 0)::int AS points
     FROM predictions p JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1 GROUP BY u.id, u.name ORDER BY points DESC, u.name, u.id LIMIT $2`,
    [matchId, limit],
  );
  return rows;
}

export async function myPredictions(matchId: string, userId: string): Promise<Prediction[]> {
  const { rows } = await pool.query<Prediction>(
    `SELECT ${COLUMNS} FROM predictions WHERE match_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 50`,
    [matchId, userId],
  );
  return rows;
}
