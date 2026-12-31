import { AppError } from '../errors';
import { LlmError, type LlmCallOptions, type LlmClient } from '../llm/llm-client';
import { SUPPORT_PROMPT } from '../prompts/support-prompt';

/** The client gets a fixed text. The reason is only in the log line of the model call. */
function toAppError(error: unknown): unknown {
  if (!(error instanceof LlmError)) return error;
  switch (error.kind) {
    case 'timeout':
      return new AppError(504, 'MODEL_TIMEOUT', 'The model did not answer in time. Try again.');
    case 'unreachable':
      return new AppError(503, 'MODEL_UNREACHABLE', 'The model is not available now. Try again later.');
    case 'bad_response':
      return new AppError(502, 'MODEL_BAD_RESPONSE', 'The model did not return a usable answer.');
    case 'cancelled':
      return error;
  }
}

/** Temporary: one call without history. The agent replaces this logic in stage 5. */
export function createMessageService(llm: LlmClient) {
  return {
    async answer(message: string, options: LlmCallOptions): Promise<string> {
      try {
        const { text } = await llm.complete({ system: SUPPORT_PROMPT, message }, options);
        return text;
      } catch (error) {
        throw toAppError(error);
      }
    },
  };
}

export type MessageService = ReturnType<typeof createMessageService>;
