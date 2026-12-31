import { ConfigError, loadSeedConfig } from './config';
import { connectDatabase, DatabaseError, disconnectDatabase } from './database';
import { createLogger } from './logger';
import { seedOffices } from './services/seed-service';

async function main(): Promise<void> {
  const config = loadSeedConfig(process.env);
  const logger = createLogger(config.LOG_LEVEL);

  await connectDatabase(config.MONGODB_URI);
  try {
    const customerIds = await seedOffices({
      small: config.SEED_SMALL_OFFICE_PASSWORD,
      large: config.SEED_LARGE_OFFICE_PASSWORD,
    });
    logger.info({ customerIds }, 'sample offices are ready');
  } finally {
    await disconnectDatabase();
  }
}

main().catch((error: unknown) => {
  const logger = createLogger('info');
  if (error instanceof ConfigError || error instanceof DatabaseError) {
    logger.fatal(error.message);
  } else {
    logger.fatal({ err: error }, 'seed failed');
  }
  process.exitCode = 1;
});
