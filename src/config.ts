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

function seconds(defaultValue: number) {
  return z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().max(365 * 24 * 60 * 60))
    .default(defaultValue);
}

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
    ACCESS_TOKEN_TTL_SECONDS: seconds(15 * 60),
    REFRESH_TOKEN_TTL_SECONDS: seconds(7 * 24 * 60 * 60),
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
