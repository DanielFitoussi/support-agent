import { z } from 'zod';
import type { Config } from '../config';
import { LlmError, type LlmClient, type LlmRequest, type LlmUsage } from './llm-client';

type LlmSettings = Pick<
  Config,
  | 'LLM_BASE_URL'
  | 'LLM_MODEL'
  | 'LLM_API_KEY'
  | 'LLM_TIMEOUT_SECONDS'
  | 'LLM_MAX_OUTPUT_TOKENS'
  | 'LLM_TEMPERATURE'
  | 'LLM_REASONING_EFFORT'
>;

const tokenCount = z.number().int().nonnegative();
const completionSchema = z.object({
  model: z.string().max(200).nullish(),
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullish() }),
        finish_reason: z.string().nullish(),
      }),
    )
    .min(1),
  usage: z.object({ prompt_tokens: tokenCount, completion_tokens: tokenCount }).nullish(),
});

function badResponse(reason: string, details: Record<string, string | number | null> = {}): LlmError {
  return new LlmError('bad_response', { reason, ...details });
}

const usageForLog = (usage: LlmUsage | null) => ({
  inputTokens: usage?.inputTokens ?? null,
  outputTokens: usage?.outputTokens ?? null,
});

function parseCompletion(body: string) {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    throw badResponse('invalid_json');
  }
  const parsed = completionSchema.safeParse(json);
  if (!parsed.success) throw badResponse('invalid_shape');

  const { model, choices, usage: reported } = parsed.data;
  const { message, finish_reason: finishReason } = choices[0]!;
  const usage = reported
    ? { inputTokens: reported.prompt_tokens, outputTokens: reported.completion_tokens }
    : null;

  // The tokens were used even when the answer is not, so they are logged as well.
  if (finishReason === 'length') throw badResponse('token_limit', usageForLog(usage));
  if (finishReason !== 'stop') throw badResponse('unexpected_finish_reason', usageForLog(usage));
  if (!message.content?.trim()) throw badResponse('empty_answer', usageForLog(usage));

  return { text: message.content, model, usage, finishReason } as const;
}

/** Keeps only the code. The message of a network error can contain the address or a header. */
function networkError(error: unknown): LlmError {
  const code = (error as { cause?: { code?: unknown } } | undefined)?.cause?.code;
  return new LlmError('unreachable', {
    reason: 'network_error',
    ...(typeof code === 'string' && { networkCode: code }),
  });
}

/** Works with every provider that has an OpenAI-compatible API. Only this file knows that format. */
export function createOpenAiClient(settings: LlmSettings): LlmClient {
  const url = `${settings.LLM_BASE_URL.replace(/\/+$/, '')}/chat/completions`;

  async function send({ system, message }: LlmRequest, signal: AbortSignal) {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(settings.LLM_API_KEY && { Authorization: `Bearer ${settings.LLM_API_KEY}` }),
      },
      // Fields that are undefined are not sent.
      body: JSON.stringify({
        model: settings.LLM_MODEL,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: message },
        ],
        max_tokens: settings.LLM_MAX_OUTPUT_TOKENS,
        temperature: settings.LLM_TEMPERATURE,
        reasoning_effort: settings.LLM_REASONING_EFFORT,
        stream: false,
      }),
      // Following a redirect could send the message to another address.
      redirect: 'manual',
      signal,
    });
    if (!response.ok) throw badResponse('http_status', { httpStatus: response.status });
    return parseCompletion(await response.text());
  }

  return {
    async complete(request, { signal, log }) {
      const startedAt = performance.now();
      const elapsed = () => Math.round(performance.now() - startedAt);

      // One controller for both causes. The first one to happen is kept as the reason.
      const call = new AbortController();
      const cancel = () => call.abort('cancelled');
      const timer = setTimeout(() => call.abort('timeout'), settings.LLM_TIMEOUT_SECONDS * 1000);
      signal.addEventListener('abort', cancel, { once: true });
      if (signal.aborted) cancel();

      try {
        const { model, ...answer } = await send(request, call.signal);
        const result = { ...answer, model: model || settings.LLM_MODEL, durationMs: elapsed() };
        log.info(
          { model: result.model, durationMs: result.durationMs, ...usageForLog(result.usage) },
          'model call finished',
        );
        return result;
      } catch (error) {
        let failure: LlmError;
        if (error instanceof LlmError) {
          failure = error;
        } else if (call.signal.aborted) {
          const kind = call.signal.reason as 'cancelled' | 'timeout';
          failure = new LlmError(kind, { reason: kind });
        } else {
          failure = networkError(error);
        }
        log.warn(
          {
            model: settings.LLM_MODEL,
            durationMs: elapsed(),
            kind: failure.kind,
            ...failure.details,
          },
          'model call failed',
        );
        throw failure;
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        // Closes the connection of a response whose body was not read.
        call.abort();
      }
    },
  };
}
