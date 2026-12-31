import pino, { type DestinationStream, type Logger } from 'pino';
import type { Config } from './config';

const SECRET_KEYS = [
  'authorization',
  'Authorization',
  'cookie',
  'Cookie',
  'set-cookie',
  'password',
  'token',
  'accessToken',
  'refreshToken',
  'passwordHash',
  'tokenHash',
  'MONGODB_URI',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'SEED_SMALL_OFFICE_PASSWORD',
  'SEED_LARGE_OFFICE_PASSWORD',
  'LLM_API_KEY',
  'apiKey',
];

// Pino matches exact paths, so each key is listed at the top level and up to two levels down.
const REDACTED_PATHS = SECRET_KEYS.flatMap((key) => [
  `["${key}"]`,
  `*["${key}"]`,
  `*.*["${key}"]`,
]);

/** Writes one JSON object per line, to standard output unless a destination is given. */
export function createLogger(level: Config['LOG_LEVEL'], destination?: DestinationStream): Logger {
  const options = { level, redact: REDACTED_PATHS };
  return destination ? pino(options, destination) : pino(options);
}
