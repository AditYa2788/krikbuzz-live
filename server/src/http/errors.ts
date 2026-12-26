import type { ErrorRequestHandler } from 'express';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const PG_BAD_TEXT = '22021'; // For example a NUL character, which Postgres cannot store.
const PG_MISSING_REFERENCE = '23503'; // Matches are checked first, so only the user can be missing.

// Express 5 sends errors from async handlers here, so routes need no try/catch.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.code, message: err.message });
    return;
  }
  // Express marks requests it could not read, such as broken JSON or a broken URL, with a 4xx status.
  if (err?.status >= 400 && err.status < 500) {
    const code = String(err.type).startsWith('entity.') ? 'BAD_JSON' : 'BAD_REQUEST';
    res.status(err.status).json({ error: code, message: 'The request could not be read.' });
    return;
  }
  if (err?.code === PG_BAD_TEXT) {
    res.status(400).json({ error: 'BAD_TEXT', message: 'The text contains characters that are not allowed.' });
    return;
  }
  if (err?.code === PG_MISSING_REFERENCE) {
    res.status(401).json({ error: 'BAD_TOKEN', message: 'This account no longer exists. Please sign up again.' });
    return;
  }
  // Log details for us, but never show internals to the caller.
  console.error(err);
  res.status(500).json({ error: 'INTERNAL', message: 'Something went wrong.' });
};
