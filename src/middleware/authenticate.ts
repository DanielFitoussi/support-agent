import type { Request, RequestHandler } from 'express';
import { unauthorized } from '../errors';
import type { TokenService } from '../services/token-service';

declare global {
  namespace Express {
    interface Request {
      /** Set only by the authentication middleware. Read it with getOfficeId. */
      officeId?: string;
    }
  }
}

/** Protects a route. The office comes only from the access token. */
export function authenticate(tokens: TokenService): RequestHandler {
  return (req, _res, next) => {
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    const officeId = token && tokens.access.verify(token)?.subject;
    if (!officeId) throw unauthorized();

    req.officeId = officeId;
    next();
  };
}

/** Fails closed: a route that forgot the middleware answers 401. */
export function getOfficeId(req: Pick<Request, 'officeId'>): string {
  if (!req.officeId) throw unauthorized();
  return req.officeId;
}
