import type { Session } from './types';

const SESSION_KEY = 'krikbuzz-session';
export const MATCH = '/matches/demo';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

export function savedSession(): Session | null {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null'); } catch { return null; }
}
export function saveSession(session: Session | null): void {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const token = savedSession()?.token;
  const isAudio = body instanceof Blob;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(body !== undefined && { 'content-type': isAudio ? body.type : 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
      body: body === undefined ? undefined : isAudio ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'OFFLINE', 'No connection. Check your network and try again.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (data.error === 'BAD_TOKEN') window.dispatchEvent(new Event('session-expired'));
    throw new ApiError(response.status, data.error ?? 'ERROR', data.message ?? 'Something went wrong. Please try again.');
  }
  return data as T;
}
export const errorText = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong.');
