import type { AddressInfo } from 'node:net';
import { createApp } from './app';
import { ConfigError, loadConfig, type Config } from './config';
import { connectDatabase, DatabaseError } from './database';
import { createLogger } from './logger';
import { createRoutes } from './routes';

function readConfig(): Config {
  try {
    return loadConfig(process.env);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    // The configured level is not known yet, so this logger uses a fixed one.
    createLogger('info').fatal(error.message);
    process.exit(1);
  }
}

async function main(): Promise<void> {
  const config = readConfig();
  const logger = createLogger(config.LOG_LEVEL);

  try {
    await connectDatabase(config.MONGODB_URI);
  } catch (error) {
    if (!(error instanceof DatabaseError)) throw error;
    logger.fatal({ reason: error.message }, 'database connection failed');
    process.exit(1);
  }

  const server = createApp({ logger, routes: createRoutes(config) }).listen(config.PORT, (error) => {
    if (error) {
      logger.fatal({ err: error }, 'server could not start');
      process.exit(1);
    }
    const { port } = server.address() as AddressInfo;
    logger.info({ port }, 'server started');
  });
}

void main();
