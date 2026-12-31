import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError } from '../errors';

export const notFoundHandler: RequestHandler = () => {
  throw new AppError(404, 'NOT_FOUND', 'This address does not exist.');
};

/**
 * Turns request errors raised by Express itself into known errors.
 * A status alone is not enough: errors from other libraries can carry one too.
 */
function toKnownError(error: unknown): AppError | undefined {
  if (error instanceof AppError) return error;
  if (!(error instanceof Error)) return undefined;

  const { status, type } = error as Error & { status?: unknown; type?: unknown };
  if (typeof status !== 'number' || status < 400 || status > 499) return undefined;

  if (type === 'entity.parse.failed') {
    return new AppError(400, 'INVALID_JSON', 'The request body is not valid JSON.');
  }
  if (type === 'entity.too.large') {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'The request body is too large.');
  }
  // Other body errors (such as an unsupported encoding), and paths that cannot be decoded.
  const isBodyError = typeof type === 'string' && 'expose' in error;
  if (isBodyError || error instanceof URIError) {
    return new AppError(status, 'BAD_REQUEST', 'The request could not be read.');
  }
  return undefined;
}

// Express recognises an error handler by its four parameters.
export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  // The client left while it was sending the body. The request log writes the only line about it.
  if (error?.type === 'request.aborted') return;

  const known = toKnownError(error);

  if (known) {
    // The original error is not logged: a JSON error can contain the body, and so a password.
    req.log.warn({ status: known.status, code: known.code }, 'request rejected');
  } else {
    req.log.error({ err: error }, 'unexpected error');
  }

  if (res.headersSent) {
    // It is too late to send an error, so the client sees a broken response.
    res.destroy();
    return;
  }

  const { status, code, message } =
    known ?? new AppError(500, 'INTERNAL_ERROR', 'Something went wrong on our side.');
  res.status(status).json({ error: { code, message, requestId: req.id } });
};
