import { Router } from 'express';
import { createAuthController } from '../controllers/auth-controller';
import { authenticate } from '../middleware/authenticate';
import { validateBody } from '../middleware/validate';
import { loginBodySchema, refreshTokenBodySchema } from '../schemas/auth';
import { createAuthService } from '../services/auth-service';
import type { TokenService } from '../services/token-service';

export function createAuthRoutes(tokens: TokenService): Router {
  const controller = createAuthController(createAuthService(tokens));
  const router = Router();

  router.post('/auth/login', validateBody(loginBodySchema), controller.login);
  router.post('/auth/refresh', validateBody(refreshTokenBodySchema), controller.refresh);
  router.post('/auth/logout', validateBody(refreshTokenBodySchema), controller.logout);
  router.get('/auth/me', authenticate(tokens), controller.me);

  return router;
}
