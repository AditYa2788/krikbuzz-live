import { Commentator } from '../ai/commentary.js';
import { summariseInnings } from '../ai/summary.js';
import { computeScoreboard } from '../matches/scoreboard.js';
import { ballsInCycle, findMatch, inTransaction, insertBall, lastSeq, startCycle } from '../matches/repository.js';
import type { Ball } from '../matches/types.js';
import { broadcastLeaderboard } from '../predictions/routes.js';
import { nextOpenOver } from '../predictions/rules.js';
import { scoreOver, type OverResult } from '../predictions/service.js';
import { notifyWicket } from '../push/service.js';
import { publishEvent } from '../realtime/events.js';
import { redis } from '../redis.js';
import type { Command } from './commands.js';
import { applyBall, battingTeam, drawBall, startMatch, type MatchState } from './engine.js';
import { fixtureFor } from './fixtures.js';

const DEFAULT_INTERVAL_MS = 2500;
/** The demo must stay live, so a forgotten pause ends by itself. */
const MAX_PAUSE_MS = 60_000;

export class Simulator {
  private state!: MatchState;
  private seq = 0;
  private balls: Ball[] = [];
  private intervalMs = DEFAULT_INTERVAL_MS;
  private pausedUntil = 0;
  private forceWicket = false;
  private commentator = new Commentator();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private matchId: string) {}

  /** Rebuilds everything from the database, so a restart continues mid-over. */
  async load(): Promise<void> {
    const match = await findMatch(this.matchId);
    if (!match) throw new Error(`match ${this.matchId} not found`);
    this.seq = await lastSeq(this.matchId);
    await this.commentator.load();
    this.balls = await ballsInCycle(this.matchId, match.cycle);
    this.state = this.balls.reduce<MatchState>(applyBall, startMatch(match.cycle));
    if (this.balls.length === 0) await this.announceCycle(match.cycle);
  }

  start(): void {
    let due = Date.now();
    const tick = async () => {
      if (Date.now() >= this.pausedUntil) await this.bowl().catch((err) => console.error('bowl failed:', err));
      // Aim at fixed times, so the time spent bowling does not add up. Never rush to catch up.
      due = Math.max(due + this.intervalMs, Date.now());
      setTimeout(tick, due - Date.now());
    };
    void tick();
  }

  /** The timer and admin commands both bowl. The queue makes sure only one ball is in progress. */
  bowl(): Promise<Ball> {
    const task = this.queue.then(() => this.bowlNow());
    this.queue = task.catch(() => {});
    return task;
  }

  private async bowlNow(): Promise<Ball> {
    if (this.state.finished) await this.nextCycle();
    const delivery = drawBall(this.state, Math.random, this.forceWicket);
    const next = applyBall(this.state, delivery);
    const inningsDone = next.innings !== this.state.innings || next.finished;
    // At an innings change `next` is already the new innings, so count from the old state.
    const after = {
      runs: this.state.runs + delivery.runsBat + delivery.extras,
      wickets: this.state.wickets + (delivery.wicket ? 1 : 0),
      legalBalls: this.state.legalBalls + (delivery.legal ? 1 : 0),
    };
    // An over is done after six legal balls, or when the innings ends in the middle of it.
    const overDone = (delivery.legal && after.legalBalls % 6 === 0) || inningsDone;
    let ball: Ball;
    let overResult: OverResult | null = null;
    try {
      ball = await inTransaction(async (db) => {
        // Waits for predictions that are being saved, and makes later ones see this ball.
        await db.query('SELECT 1 FROM matches WHERE id = $1 FOR UPDATE', [this.matchId]);
        const stored = await insertBall(db, this.matchId, this.seq + 1, delivery, after);
        if (overDone) overResult = await scoreOver(db, this.matchId, delivery.cycle, delivery);
        return stored;
      });
    } catch (err) {
      // We may not know whether the insert was saved. The database does.
      await this.load();
      throw err;
    }
    this.seq = ball.seq;
    this.state = next;
    this.balls.push(ball);
    this.forceWicket = false;

    // Stored first, published second: anyone who hears about a ball can also replay it.
    await publishEvent(this.matchId, { ...ball });
    await this.publishScore();
    if (overResult) await this.publishOverResult(overResult);

    // No await: the AI may take seconds, and the next ball must not wait for it.
    this.commentator.commentOn(ball).catch((err) => console.error('commentary:', err));
    if (ball.wicket) notifyWicket(ball, battingTeam(ball.cycle, ball.innings).name).catch((err) => console.error('push:', err));
    if (inningsDone) this.summarise(ball.innings).catch((err) => console.error('summary:', err));
    return ball;
  }

  private async summarise(innings: number): Promise<void> {
    const { cycle } = this.state;
    const board = computeScoreboard(cycle, this.balls);
    const balls = this.balls.filter((ball) => ball.innings === innings);
    await summariseInnings(this.matchId, cycle, board.inningsCards[innings - 1]!, balls, board.result);
  }

  private async publishOverResult(result: OverResult): Promise<void> {
    await publishEvent(this.matchId, { type: 'prediction_result', ...result });
    await broadcastLeaderboard(this.matchId);
  }

  private async publishScore(): Promise<void> {
    const { title } = fixtureFor(this.state.cycle);
    const event = { type: 'score', matchId: this.matchId, title, lastSeq: this.seq, ...computeScoreboard(this.state.cycle, this.balls),
      striker: this.state.striker, nonStriker: this.state.nonStriker,
      openOver: this.state.finished ? null : nextOpenOver(this.state, this.balls.at(-1)) };
    await redis.set(`score:${this.matchId}`, JSON.stringify(event));
    await publishEvent(this.matchId, event);
  }

  /** seq keeps growing across cycles. Only the cycle number and the score start again. */
  private async nextCycle(): Promise<void> {
    const cycle = this.state.cycle + 1;
    await this.announceCycle(cycle);
    this.balls = [];
    this.state = startMatch(cycle);
  }

  private async announceCycle(cycle: number): Promise<void> {
    const fixture = fixtureFor(cycle);
    await startCycle(this.matchId, cycle, fixture.title, fixture.battingFirst.name, fixture.battingSecond.name);
  }

  async run(command: Command): Promise<unknown> {
    switch (command.action) {
      case 'ball': return { ball: await this.bowl() };
      case 'wicket': this.forceWicket = true; break;
      case 'pause': this.pausedUntil = Date.now() + MAX_PAUSE_MS; return { resumesAt: new Date(this.pausedUntil).toISOString() };
      case 'resume': this.pausedUntil = 0; break;
      case 'speed': this.intervalMs = Math.min(3000, Math.max(500, command.ms)); return { ms: this.intervalMs };
      case 'reset-cycle': {
        const task = this.queue.then(() => this.nextCycle());
        this.queue = task.catch(() => {});
        await task;
        return { cycle: this.state.cycle };
      }
    }
    return {};
  }
}
