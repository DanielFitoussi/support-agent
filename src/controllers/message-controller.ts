import type { RequestHandler } from 'express';
import { LlmError } from '../llm/llm-client';
import { getOfficeId } from '../middleware/authenticate';
import type { MessageAnswer, MessageBody } from '../schemas/message';
import type { MessageService } from '../services/message-service';

export function createMessageController(messageService: MessageService) {
  const send: RequestHandler<Record<string, string>, MessageAnswer, MessageBody> = async (req, res) => {
    // Nothing uses the office yet, but without one the model must not be called.
    getOfficeId(req);

    const connection = new AbortController();
    res.once('close', () => connection.abort());

    try {
      const answer = await messageService.answer(req.body.message, {
        signal: connection.signal,
        log: req.log,
      });
      res.json({ answer, requestId: req.id });
    } catch (error) {
      // The client left, so there is nobody to answer. The request log already has its final line.
      if (error instanceof LlmError && error.kind === 'cancelled') return;
      throw error;
    }
  };

  return { send };
}
