import express, { type Express, type Router } from 'express';
import type { Logger } from 'pino';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { requestContext } from './middleware/request-context';

interface AppOptions {
  logger: Logger;
  routes?: Router;
}

/** Builds the app without listening, so tests can use it directly. */
export function createApp({ logger, routes }: AppOptions): Express {
  const app = express();
  app.disable('x-powered-by');

  app.use(requestContext(logger));
  app.use(express.json());
  if (routes) {
    app.use(routes);
  }
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
