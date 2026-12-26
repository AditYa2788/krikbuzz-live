import { useEffect, useReducer } from 'react';
import { api, MATCH } from './api';
import type { Ball, ChatMessage, LeaderboardRow, OverResult, Score, Summary } from './types';

export type Connection = 'connecting' | 'live' | 'reconnecting' | 'offline';
export interface MatchData {
  connection: Connection; instance: string | null; score: Score | null; balls: Ball[]; chat: ChatMessage[] | null;
  leaderboard: LeaderboardRow[] | null; lastResult: OverResult | null; summaries: Summary[];
}

const SNAPSHOT_KEY = 'krikbuzz-score';
const FEED_LENGTH = 60;
/** A ball comes every 2.5 s, so this much silence means that the connection is dead. */
const SILENCE_MS = 12_000;

function savedScore(): Score | null {
  try { return JSON.parse(localStorage.getItem(SNAPSHOT_KEY) ?? 'null'); } catch { return null; }
}

type Action = { type: 'connection'; connection: Connection } | { type: 'message'; message: any } | { type: 'loaded'; data: Partial<MatchData> };

function reduce(state: MatchData, action: Action): MatchData {
  if (action.type === 'connection') return { ...state, connection: action.connection };
  if (action.type === 'loaded') return { ...state, ...action.data };
  const { message } = action;
  switch (message.type) {
    case 'hello': return { ...state, instance: message.instance };
    case 'score': return { ...state, score: message };
    case 'ball':
      // The server sends each ball once per connection. This also covers an overlap between two connections.
      if (state.balls.some((ball) => ball.seq === message.seq)) return state;
      return { ...state, balls: [message, ...state.balls].sort((a, b) => b.seq - a.seq).slice(0, FEED_LENGTH) };
    case 'commentary':
      return { ...state, balls: state.balls.map((ball) => (ball.seq === message.ballSeq ? { ...ball, commentary: message.text } : ball)) };
    case 'chat': {
      const chat = state.chat ?? [];
      return chat.some((item) => item.id === message.message.id) ? state : { ...state, chat: [...chat, message.message].slice(-100) };
    }
    case 'leaderboard': return { ...state, leaderboard: message.leaderboard };
    case 'prediction_result': return { ...state, lastResult: message };
    case 'innings_summary': return { ...state, summaries: [message, ...state.summaries].slice(0, 2) };
    default: return state;
  }
}

export function useMatch(): MatchData {
  const [data, dispatch] = useReducer(reduce, undefined, () => ({
    connection: 'connecting' as Connection, instance: null, score: savedScore(), balls: [], chat: null,
    leaderboard: null, lastResult: null, summaries: [],
  }));

  useEffect(() => {
    let socket: WebSocket | null = null;
    let lastSeq: number | null = null;
    let attempts = 0;
    let stopped = false;
    let retry = 0;
    let silence = 0;

    const loadPanels = () => {
      const load = <T,>(path: string, pick: (result: T) => Partial<MatchData>) =>
        api<T>(`${MATCH}${path}`).then((result) => dispatch({ type: 'loaded', data: pick(result) })).catch(() => {});
      void load<{ messages: ChatMessage[] }>('/chat', (r) => ({ chat: r.messages }));
      void load<{ leaderboard: LeaderboardRow[] }>('/leaderboard', (r) => ({ leaderboard: r.leaderboard }));
      void load<{ summaries: Summary[] }>('/summaries', (r) => ({ summaries: r.summaries }));
    };

    const connect = async () => {
      if (stopped) return;
      try {
        // First visit: start 30 balls back, so the feed is not empty.
        lastSeq ??= Math.max(0, (await api<{ match: { lastSeq: number } }>(MATCH)).match.lastSeq - 30);
      } catch {
        return reconnect();
      }
      if (stopped) return;
      const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
      const current = new WebSocket(`${scheme}://${location.host}/ws?matchId=demo&since=${lastSeq}`);
      socket = current;
      const listen = () => { clearTimeout(silence); silence = window.setTimeout(() => current.close(), SILENCE_MS); };
      listen();
      current.onopen = () => { attempts = 0; dispatch({ type: 'connection', connection: 'live' }); loadPanels(); };
      current.onmessage = (event) => {
        listen();
        const message = JSON.parse(event.data);
        if (message.type === 'ball') lastSeq = Math.max(lastSeq ?? 0, message.seq);
        if (message.type === 'score') localStorage.setItem(SNAPSHOT_KEY, event.data); // for the offline scorecard
        dispatch({ type: 'message', message });
      };
      current.onclose = () => { if (socket === current) { clearTimeout(silence); reconnect(); } };
    };

    const reconnect = () => {
      if (stopped) return;
      dispatch({ type: 'connection', connection: navigator.onLine ? 'reconnecting' : 'offline' });
      // Wait longer each time, plus a random part, so fans do not all come back in the same instant.
      const wait = Math.min(15_000, 500 * 2 ** attempts) * (0.5 + Math.random() / 2);
      attempts += 1;
      clearTimeout(retry);
      retry = window.setTimeout(connect, wait);
    };

    const online = () => { attempts = 0; clearTimeout(retry); if (!socket || socket.readyState > WebSocket.OPEN) void connect(); };
    const offline = () => socket?.close();
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    void connect();
    return () => {
      stopped = true;
      clearTimeout(retry); clearTimeout(silence);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      socket?.close();
    };
  }, []);

  return data;
}
