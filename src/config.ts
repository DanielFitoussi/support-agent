import { z } from 'zod';

const settingsSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  // Port 0 asks the operating system for any free port.
  PORT: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().max(65535))
    .default(3000),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
});

export type Config = z.infer<typeof settingsSchema>;

/** Names the bad settings. It never contains their values. */
export class ConfigError extends Error {
  override name = 'ConfigError';
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = settingsSchema.safeParse(env);
  if (result.success) {
    return result.data;
  }

  const names = new Set(result.error.issues.map((issue) => String(issue.path[0])));
  const problems = [...names].map(
    (name) => `${name} (${env[name] === undefined ? 'missing' : 'invalid'})`,
  );
  throw new ConfigError(`Invalid settings: ${problems.join(', ')}`);
}
