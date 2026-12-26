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

// Express 5 sends errors from async handlers here, so routes need no try/catch.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.code, message: err.message });
    return;
  }
  if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
    res.status(err.status).json({ error: 'BAD_JSON', message: 'The request body is not valid JSON or is too large.' });
    return;
  }
  // Log details for us, but never show internals to the caller.
  console.error(err);
  res.status(500).json({ error: 'INTERNAL', message: 'Something went wrong.' });
};
