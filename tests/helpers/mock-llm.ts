import type { LlmCallOptions, LlmClient, LlmRequest, LlmResult } from '../../src/llm/llm-client';

const RESULT: LlmResult = {
  text: 'mock answer',
  model: 'mock-model',
  durationMs: 1,
  usage: { inputTokens: 1, outputTokens: 1 },
  finishReason: 'stop',
};

/** Replaces the model in tests. It lives outside src, so the running server cannot use it. */
export function createMockLlm() {
  const complete = jest.fn<Promise<LlmResult>, [LlmRequest, LlmCallOptions]>(async () => RESULT);
  return { complete } satisfies LlmClient;
}
