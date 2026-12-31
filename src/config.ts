import { z } from 'zod';
import { passwordSchema } from './schemas/auth';

const logLevel = z
  .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
  .default('info');
const mongodbUri = z
  .string()
  .regex(/^mongodb(\+srv)?:\/\/./, { abort: true })
  // Without a name, MongoDB would silently use a database called "test".
  .refine((uri) => /^[^:]+:\/\/[^/?]+\/[^/?]/.test(uri), {
    params: { problem: 'the database name is missing' },
  });
const jwtSecret = z.string().min(32);

const ONE_YEAR_IN_SECONDS = 365 * 24 * 60 * 60;

function positiveInteger(defaultValue: number, max: number) {
  return z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().max(max))
    .default(defaultValue);
}

/** An empty value in the .env file counts as not set. */
function optional<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (value === '' ? undefined : value), schema.optional());
}

const llmBaseUrl = z
  .url({ protocol: /^https?$/, abort: true })
  .refine((url) => new URL(url).username === '' && new URL(url).password === '', {
    abort: true,
    params: { problem: 'must not contain a user name or password' },
  })
  // The path of each request is added at the end, so nothing may follow the address.
  .refine((url) => !/[?#]/.test(url), {
    params: { problem: 'must not contain a query or a fragment' },
  });

const settingsSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']),
    // Port 0 asks the operating system for any free port.
    PORT: z
      .string()
      .regex(/^\d+$/)
      .transform(Number)
      .pipe(z.number().max(65535))
      .default(3000),
    LOG_LEVEL: logLevel,
    MONGODB_URI: mongodbUri,
    JWT_ACCESS_SECRET: jwtSecret,
    JWT_REFRESH_SECRET: jwtSecret,
    ACCESS_TOKEN_TTL_SECONDS: positiveInteger(15 * 60, ONE_YEAR_IN_SECONDS),
    REFRESH_TOKEN_TTL_SECONDS: positiveInteger(7 * 24 * 60 * 60, ONE_YEAR_IN_SECONDS),
    LLM_BASE_URL: llmBaseUrl,
    LLM_MODEL: z.string().trim().min(1),
    // Only characters that are safe in a header. Otherwise fetch fails with an error that shows the key.
    LLM_API_KEY: optional(z.string().regex(/^[\x21-\x7e]+$/)),
    // The built-in fetch gives up after 300 seconds, so our own limit must come first.
    LLM_TIMEOUT_SECONDS: positiveInteger(120, 280),
    LLM_MAX_OUTPUT_TOKENS: positiveInteger(2048, 1_000_000),
    LLM_TEMPERATURE: optional(
      z
        .string()
        .regex(/^\d+(\.\d+)?$/)
        .transform(Number)
        .pipe(z.number().max(2)),
    ),
    // The names differ between models, so only the form is checked.
    LLM_REASONING_EFFORT: optional(z.string().regex(/^[\w-]+$/)),
  })
  .refine((settings) => settings.JWT_ACCESS_SECRET !== settings.JWT_REFRESH_SECRET, {
    path: ['JWT_REFRESH_SECRET'],
    params: { problem: 'must differ from JWT_ACCESS_SECRET' },
  });

const seedSettingsSchema = z.object({
  LOG_LEVEL: logLevel,
  MONGODB_URI: mongodbUri,
  SEED_SMALL_OFFICE_PASSWORD: passwordSchema,
  SEED_LARGE_OFFICE_PASSWORD: passwordSchema,
});

export type Config = z.infer<typeof settingsSchema>;
export type SeedConfig = z.infer<typeof seedSettingsSchema>;

/** Names the bad settings. It never contains their values. */
export class ConfigError extends Error {
  override name = 'ConfigError';
}

function parseSettings<T>(schema: z.ZodType<T>, env: NodeJS.ProcessEnv): T {
  const result = schema.safeParse(env);
  if (result.success) {
    return result.data;
  }

  const problems = new Map<string, string>();
  for (const issue of result.error.issues) {
    const name = String(issue.path[0]);
    const known = issue.code === 'custom' ? issue.params?.problem : undefined;
    problems.set(name, known ?? (env[name] === undefined ? 'missing' : 'invalid'));
  }
  const list = [...problems].map(([name, problem]) => `${name} (${problem})`);
  throw new ConfigError(`Invalid settings: ${list.join(', ')}`);
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  return parseSettings(settingsSchema, env);
}

/** The seed command has its own settings, so the server never needs the sample passwords. */
export function loadSeedConfig(env: NodeJS.ProcessEnv): SeedConfig {
  return parseSettings(seedSettingsSchema, env);
}
