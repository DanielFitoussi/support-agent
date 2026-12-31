import type { AddressInfo } from 'node:net';
import { createApp } from './app';
import { ConfigError, loadConfig, type Config } from './config';
import { createLogger } from './logger';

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

const config = readConfig();
const logger = createLogger(config.LOG_LEVEL);

const server = createApp({ logger }).listen(config.PORT, (error) => {
  if (error) {
    logger.fatal({ err: error }, 'server could not start');
    process.exit(1);
  }
  const { port } = server.address() as AddressInfo;
  logger.info({ port }, 'server started');
});
