import type pg from 'pg';
import { pool } from '../db/pool.js';
import { formatOvers, type Ball, type Delivery } from './types.js';

export const MAX_BALLS_PER_PAGE = 5000;
const RECENT_BALLS = 500; // About two matches.

/**
 * Where to start sending from. The match never ends, so its full history grows by about 34,000 balls a day.
 * A fan with no last ball (since=0) gets the recent ones. A fan with one gets every ball after it.
 */
export function replayFrom(since: number, latest: number): number {
  if (since === 0) return Math.max(0, latest - RECENT_BALLS);
  // A seq from the future would hide every ball until the match caught up with it.
  return Math.min(since, latest);
}

export interface Match { id: string; title: string; teamA: string; teamB: string; status: string; cycle: number }

const MATCH_COLUMNS = 'id, title, team_a AS "teamA", team_b AS "teamB", status, cycle';
const BALL_COLUMNS = `match_id AS "matchId", seq, cycle, innings, over, ball_in_over AS "ballInOver", legal,
  batter, non_striker AS "nonStriker", bowler, runs_bat AS "runsBat", extras, extra_type AS "extraType",
  wicket, wicket_kind AS "wicketKind", dismissed, runs_after AS "runsAfter", wickets_after AS "wicketsAfter",
  legal_after AS "legalAfter", created_at AS "createdAt"`;
const WITH_COMMENTARY = `${BALL_COLUMNS},
  (SELECT c.text FROM commentary c WHERE c.match_id = balls.match_id AND c.seq = balls.seq) AS commentary`;

type BallRow = Delivery & {
  matchId: string; seq: number; runsAfter: number; wicketsAfter: number; legalAfter: number; createdAt: Date;
  commentary?: string | null;
};

function toBall({ runsAfter, wicketsAfter, legalAfter, createdAt, matchId, seq, commentary, ...delivery }: BallRow): Ball {
  return {
    type: 'ball', seq, matchId, ...delivery,
    runs: delivery.runsBat + delivery.extras,
    display: `${delivery.over - 1}.${delivery.ballInOver}`,
    scoreAfter: { runs: runsAfter, wickets: wicketsAfter, overs: formatOvers(legalAfter) },
    createdAt: createdAt.toISOString(),
    commentary: commentary ?? null,
  };
}

export async function listMatches(): Promise<Match[]> {
  return (await pool.query<Match>(`SELECT ${MATCH_COLUMNS} FROM matches ORDER BY created_at`)).rows;
}

export async function findMatch(id: string): Promise<Match | null> {
  return (await pool.query<Match>(`SELECT ${MATCH_COLUMNS} FROM matches WHERE id = $1`, [id])).rows[0] ?? null;
}

/** Used by both GET /balls and the WebSocket replay, so they can never disagree. */
export async function ballsSince(matchId: string, since: number, limit: number): Promise<Ball[]> {
  const { rows } = await pool.query<BallRow>(
    `SELECT ${WITH_COMMENTARY} FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq LIMIT $3`,
    [matchId, since, limit],
  );
  return rows.map(toBall);
}

export async function ballsInCycle(matchId: string, cycle: number): Promise<Ball[]> {
  const { rows } = await pool.query<BallRow>(
    `SELECT ${BALL_COLUMNS} FROM balls WHERE match_id = $1 AND cycle = $2 ORDER BY seq`,
    [matchId, cycle],
  );
  return rows.map(toBall);
}

export async function lastSeq(matchId: string): Promise<number> {
  const { rows } = await pool.query<{ seq: number }>(
    'SELECT COALESCE(max(seq), 0)::bigint AS seq FROM balls WHERE match_id = $1',
    [matchId],
  );
  return rows[0]!.seq;
}

export async function insertBall(
  db: pg.PoolClient,
  matchId: string,
  seq: number,
  ball: Delivery,
  after: { runs: number; wickets: number; legalBalls: number },
): Promise<Ball> {
  const { rows } = await db.query<BallRow>(
    `INSERT INTO balls (match_id, seq, cycle, innings, over, ball_in_over, legal, batter, non_striker, bowler,
       runs_bat, extras, extra_type, wicket, wicket_kind, dismissed, runs_after, wickets_after, legal_after)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
     RETURNING ${BALL_COLUMNS}`,
    [matchId, seq, ball.cycle, ball.innings, ball.over, ball.ballInOver, ball.legal, ball.batter, ball.nonStriker,
      ball.bowler, ball.runsBat, ball.extras, ball.extraType, ball.wicket, ball.wicketKind, ball.dismissed,
      after.runs, after.wickets, after.legalBalls],
  );
  return toBall(rows[0]!);
}

export async function startCycle(matchId: string, cycle: number, title: string, teamA: string, teamB: string): Promise<void> {
  await pool.query('UPDATE matches SET cycle = $2, title = $3, team_a = $4, team_b = $5 WHERE id = $1',
    [matchId, cycle, title, teamA, teamB]);
}

/** Runs `work` in one transaction: all of it is saved, or none of it. */
export async function inTransaction<T>(work: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const result = await work(db);
    await db.query('COMMIT');
    return result;
  } catch (err) {
    await db.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    db.release();
  }
}
