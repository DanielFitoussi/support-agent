import { Router } from 'express';
import { createMessageController } from '../controllers/message-controller';
import type { LlmClient } from '../llm/llm-client';
import { authenticate } from '../middleware/authenticate';
import { validateBody } from '../middleware/validate';
import { messageBodySchema } from '../schemas/message';
import { createMessageService } from '../services/message-service';
import type { TokenService } from '../services/token-service';

export function createMessageRoutes(tokens: TokenService, llm: LlmClient): Router {
  const controller = createMessageController(createMessageService(llm));
  const router = Router();

  router.post('/messages', authenticate(tokens), validateBody(messageBodySchema), controller.send);

  return router;
}
