import { createHash, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import type { Config } from '../config';

const ALGORITHM = 'HS256';
const claimsSchema = z.object({ sub: z.string().regex(/^[0-9a-f]{24}$/), exp: z.number() });

/** Signs and checks one type of token. The subject is an office ID or a session ID. */
function createSigner(secret: string, lifetimeSeconds: number) {
  return {
    sign: (subject: string) =>
      // The random ID keeps two tokens of the same second different.
      jwt.sign({}, secret, {
        algorithm: ALGORITHM,
        expiresIn: lifetimeSeconds,
        subject,
        jwtid: randomUUID(),
      }),

    /** Returns nothing when the token is forged, expired or of another type. */
    verify(token: string): { subject: string; expiresAt: Date } | undefined {
      try {
        const claims = claimsSchema.parse(jwt.verify(token, secret, { algorithms: [ALGORITHM] }));
        return { subject: claims.sub, expiresAt: new Date(claims.exp * 1000) };
      } catch {
        return undefined;
      }
    },
  };
}

export function createTokenService(config: Config) {
  return {
    /** The subject is the office ID. */
    access: createSigner(config.JWT_ACCESS_SECRET, config.ACCESS_TOKEN_TTL_SECONDS),
    /** The subject is the session ID. */
    refresh: createSigner(config.JWT_REFRESH_SECRET, config.REFRESH_TOKEN_TTL_SECONDS),
  };
}

export type TokenService = ReturnType<typeof createTokenService>;

/** A fast hash is enough here: unlike a password, a token is long and random. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
