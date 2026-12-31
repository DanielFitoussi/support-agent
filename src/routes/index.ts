import { Router } from 'express';
import type { Config } from '../config';
import { createTokenService } from '../services/token-service';
import { createAuthRoutes } from './auth-routes';
import { createDocsRoutes } from './docs-routes';

/** All routes of the server. */
export function createRoutes(config: Config): Router {
  const router = Router();
  router.use(createDocsRoutes());
  router.use(createAuthRoutes(createTokenService(config)));
  return router;
}
