import * as webpush from 'web-push';
import { config } from '../config.js';
import { pool } from '../db/pool.js';
import type { Ball } from '../matches/types.js';

export const pushEnabled = Boolean(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY);
if (pushEnabled) webpush.setVapidDetails(config.PUBLIC_URL, config.VAPID_PUBLIC_KEY, config.VAPID_PRIVATE_KEY);

// We send requests to whatever address a browser registers. Accepting only the real push
// services stops anyone from using our server to call some other address.
const PUSH_HOSTS = ['fcm.googleapis.com', 'push.services.mozilla.com', 'notify.windows.com', 'push.apple.com'];

export function isPushEndpoint(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, hostname } = new URL(endpoint);
  return protocol === 'https:' && PUSH_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));
}

export async function subscribe(endpoint: string, keys: { p256dh: string; auth: string }): Promise<void> {
  await pool.query(
    'INSERT INTO push_subscriptions (endpoint, keys) VALUES ($1, $2) ON CONFLICT (endpoint) DO UPDATE SET keys = $2',
    [endpoint, JSON.stringify(keys)],
  );
}

export async function unsubscribe(endpoint: string): Promise<void> {
  await pool.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [endpoint]);
}

export async function notifyWicket(ball: Ball, battingTeam: string): Promise<void> {
  if (!pushEnabled) return;
  const { rows } = await pool.query<{ endpoint: string; keys: { p256dh: string; auth: string } }>(
    'SELECT endpoint, keys FROM push_subscriptions',
  );
  const { runs, wickets, overs } = ball.scoreAfter;
  const payload = JSON.stringify({
    title: `WICKET! ${ball.dismissed}`,
    body: `Out ${ball.wicketKind}. Bowler: ${ball.bowler}. ${battingTeam} ${runs}/${wickets} (${overs} ov)`,
  });
  await Promise.all(rows.map(async (subscription) => {
    try {
      // Old wickets are not news, so the push service may drop this after a minute.
      await webpush.sendNotification(subscription, payload, { TTL: 60, timeout: 10_000 });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      // The browser has unsubscribed, so stop sending.
      if (status === 404 || status === 410) await unsubscribe(subscription.endpoint);
      else console.warn('push failed:', status ?? (err as Error).message);
    }
  }));
}
