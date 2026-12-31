import type { RequestHandler } from 'express';
import type { Logger } from 'pino';
import { createRequestId } from '../request-id';

declare global {
  namespace Express {
    interface Request {
      id: string;
      /** Adds the request ID to every line. Use it for all logs that belong to a request. */
      log: Logger;
    }
  }
}

export function requestContext(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const startedAt = performance.now();
    req.id = createRequestId();
    req.log = logger.child({ requestId: req.id });
    res.setHeader('X-Request-Id', req.id);

    res.on('finish', () => {
      req.log.info(
        {
          method: req.method,
          // The query string is left out because it can contain secrets.
          path: req.originalUrl.split('?')[0],
          status: res.statusCode,
          durationMs: Math.round(performance.now() - startedAt),
        },
        'request finished',
      );
    });

    next();
  };
}
