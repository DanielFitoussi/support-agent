import type { Logger } from 'pino';

export interface LlmRequest {
  system: string;
  message: string;
}

export interface LlmCallOptions {
  /** Cancels the call. */
  signal: AbortSignal;
  /** The logger of the request, so that the log line of the call has the request ID. */
  log: Logger;
}

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface LlmResult {
  /** Written by a model, so it is untrusted data. */
  text: string;
  model: string;
  durationMs: number;
  /** Null when the provider did not report it. */
  usage: LlmUsage | null;
  /** Any other reason is an error today. Tools will add one. */
  finishReason: 'stop';
}

/** Every model call goes through this interface. It throws only LlmError. */
export interface LlmClient {
  complete(request: LlmRequest, options: LlmCallOptions): Promise<LlmResult>;
}

export type LlmErrorKind = 'timeout' | 'unreachable' | 'bad_response' | 'cancelled';

/** Safe to log: it never contains text from the provider, the message or the API key. */
export class LlmError extends Error {
  override name = 'LlmError';

  constructor(
    readonly kind: LlmErrorKind,
    readonly details: { reason: string } & Record<string, string | number | null>,
  ) {
    super(`The model call failed: ${details.reason}`);
  }
}
