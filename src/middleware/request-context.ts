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

    // Unlike "finish", "close" also happens when the connection is cut before the answer was sent.
    res.once('close', () => {
      const details = {
        method: req.method,
        // The query string is left out because it can contain secrets.
        path: req.originalUrl.split('?')[0],
        durationMs: Math.round(performance.now() - startedAt),
      };
      if (res.writableFinished) {
        req.log.info({ ...details, status: res.statusCode }, 'request finished');
      } else {
        req.log.warn(details, 'request aborted');
      }
    });

    next();
  };
}
