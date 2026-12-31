import { Router } from 'express';
import type { Config } from '../config';
import type { LlmClient } from '../llm/llm-client';
import { createOpenAiClient } from '../llm/openai-client';
import { createTokenService } from '../services/token-service';
import { createAuthRoutes } from './auth-routes';
import { createDocsRoutes } from './docs-routes';
import { createMessageRoutes } from './message-routes';

/** All routes of the server. Only tests pass a model client. */
export function createRoutes(config: Config, llm: LlmClient = createOpenAiClient(config)): Router {
  const tokens = createTokenService(config);
  const router = Router();
  router.use(createDocsRoutes());
  router.use(createAuthRoutes(tokens));
  router.use(createMessageRoutes(tokens, llm));
  return router;
}
