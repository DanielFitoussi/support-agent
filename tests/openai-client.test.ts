import type { ServerResponse } from 'node:http';
import { loadConfig } from '../src/config';
import { LlmError } from '../src/llm/llm-client';
import { createOpenAiClient } from '../src/llm/openai-client';
import { createLogger } from '../src/logger';
import { completion, sendJson, startFakeProvider } from './helpers/fake-provider';
import { listen, waitFor } from './helpers/http';
import { captureLogs } from './helpers/log-capture';
import { validSettings } from './helpers/settings';

const API_KEY = 'secret-api-key';
const request = { system: 'secret-system-prompt', message: 'secret-message' };

let provider: Awaited<ReturnType<typeof startFakeProvider>>;
beforeAll(async () => {
  provider = await startFakeProvider();
});
beforeEach(() => provider.reset());
afterAll(() => provider.close());

function setup(settings: Record<string, string> = {}, timeoutSeconds?: number) {
  const config = loadConfig({
    ...validSettings,
    LLM_BASE_URL: provider.baseUrl,
    LLM_API_KEY: API_KEY,
    ...settings,
  });
  if (timeoutSeconds) config.LLM_TIMEOUT_SECONDS = timeoutSeconds;

  const logs = captureLogs();
  const log = createLogger('trace', logs.destination).child({ requestId: 'request-1' });
  const client = createOpenAiClient(config);
  return {
    logs,
    complete: (signal = new AbortController().signal) => client.complete(request, { signal, log }),
  };
}

async function failure(call: Promise<unknown>): Promise<LlmError> {
  const error = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(LlmError);
  return error as LlmError;
}

describe('a successful call', () => {
  it('returns the answer with its model, duration, tokens and finish reason', async () => {
    expect(await setup().complete()).toEqual({
      text: 'provider-answer',
      model: 'reported-model',
      durationMs: expect.any(Number),
      usage: { inputTokens: 12, outputTokens: 34 },
      finishReason: 'stop',
    });
  });

  it('sends the documented request, without the optional settings', async () => {
    await setup().complete();
    expect(provider.requests).toHaveLength(1);
    const [sent] = provider.requests;
    expect(sent).toMatchObject({ method: 'POST', url: '/v1/chat/completions' });
    expect(sent?.headers.authorization).toBe(`Bearer ${API_KEY}`);
    expect(sent?.headers['content-type']).toBe('application/json');
    expect(sent?.body).toEqual({
      model: 'test-model',
      messages: [
        { role: 'system', content: request.system },
        { role: 'user', content: request.message },
      ],
      max_tokens: 2048,
      stream: false,
    });
  });

  it('sends the optional settings when they are set', async () => {
    await setup({
      LLM_TEMPERATURE: '0',
      LLM_REASONING_EFFORT: 'low',
      LLM_MAX_OUTPUT_TOKENS: '99',
    }).complete();
    expect(provider.requests[0]?.body).toMatchObject({
      temperature: 0,
      reasoning_effort: 'low',
      max_tokens: 99,
    });
  });

  it('sends no authorization header without an API key', async () => {
    await setup({ LLM_API_KEY: '' }).complete();
    expect(provider.requests[0]?.headers).not.toHaveProperty('authorization');
  });

  it('uses another model and address when only the settings change', async () => {
    const other = await startFakeProvider();
    try {
      // A slash at the end of the address makes no difference.
      await setup({ LLM_BASE_URL: `${other.baseUrl}/`, LLM_MODEL: 'other-model' }).complete();
      expect(provider.requests).toHaveLength(0);
      expect(other.requests).toHaveLength(1);
      expect(other.requests[0]).toMatchObject({
        url: '/v1/chat/completions',
        body: { model: 'other-model' },
      });
    } finally {
      await other.close();
    }
  });

  it.each([undefined, null])('reports missing usage as null: %s', async (usage) => {
    provider.respondWith((res) => sendJson(res, completion({ usage })));
    const { complete, logs } = setup();
    expect((await complete()).usage).toBeNull();
    expect(logs.lines()[0]).toMatchObject({ inputTokens: null, outputTokens: null });
  });

  it('uses the configured model name when the provider reports none', async () => {
    provider.respondWith((res) => sendJson(res, completion({ model: undefined })));
    expect((await setup().complete()).model).toBe('test-model');
  });

  it('writes one log line, without the content or the key', async () => {
    const { complete, logs } = setup();
    await complete();
    expect(logs.lines()).toEqual([
      expect.objectContaining({
        msg: 'model call finished',
        requestId: 'request-1',
        model: 'reported-model',
        durationMs: expect.any(Number),
        inputTokens: 12,
        outputTokens: 34,
      }),
    ]);
    expect(logs.text()).not.toMatch(/secret|provider-/);
  });
});

const choice = (content: unknown, finish_reason: unknown) =>
  completion({ choices: [{ message: { role: 'assistant', content }, finish_reason }] });

type Failure = [name: string, respond: (res: ServerResponse) => void, kind: string, details: object];

const failures: Failure[] = [
  ['error status', (res) => sendJson(res, { error: 'provider-text' }, 500), 'bad_response', { reason: 'http_status', httpStatus: 500 }],
  ['rejected key', (res) => sendJson(res, { error: `provider-text ${API_KEY}` }, 401), 'bad_response', { reason: 'http_status', httpStatus: 401 }],
  ['invalid JSON', (res) => sendJson(res, 'provider-text {'), 'bad_response', { reason: 'invalid_json' }],
  ['wrong shape', (res) => sendJson(res, { text: 'provider-text' }), 'bad_response', { reason: 'invalid_shape' }],
  ['no choices', (res) => sendJson(res, completion({ choices: [] })), 'bad_response', { reason: 'invalid_shape' }],
  ['malformed usage', (res) => sendJson(res, completion({ usage: { prompt_tokens: 'provider-text' } })), 'bad_response', { reason: 'invalid_shape' }],
  ['empty answer', (res) => sendJson(res, choice(' \n', 'stop')), 'bad_response', { reason: 'empty_answer' }],
  ['no answer', (res) => sendJson(res, choice(null, 'stop')), 'bad_response', { reason: 'empty_answer' }],
  ['cut answer', (res) => sendJson(res, choice('provider-text', 'length')), 'bad_response', { reason: 'token_limit', inputTokens: 12, outputTokens: 34 }],
  ['another finish reason', (res) => sendJson(res, choice('provider-text', 'content_filter')), 'bad_response', { reason: 'unexpected_finish_reason' }],
  ['missing finish reason', (res) => sendJson(res, choice('provider-text', undefined)), 'bad_response', { reason: 'unexpected_finish_reason' }],
  ['connection cut before the headers', (res) => res.destroy(), 'unreachable', { reason: 'network_error' }],
  [
    'connection cut inside the body',
    (res) => {
      res.writeHead(200, { 'Content-Length': 1000 });
      res.write('{"provider-text');
      setTimeout(() => res.destroy(), 20);
    },
    'unreachable',
    { reason: 'network_error' },
  ],
  ['slow headers', () => {}, 'timeout', { reason: 'timeout' }],
  [
    'slow body',
    (res) => {
      res.writeHead(200);
      res.write('{"provider-text');
    },
    'timeout',
    { reason: 'timeout' },
  ],
];

describe('a failed call', () => {
  it.each(failures)('is reported and logged once, and the next call works: %s', async (_name, respond, kind, details) => {
    provider.respondWith(respond);
    const { complete, logs } = setup({}, 0.3);

    const error = await failure(complete());
    expect(error.kind).toBe(kind);
    expect(logs.lines()).toEqual([
      expect.objectContaining({
        msg: 'model call failed',
        requestId: 'request-1',
        model: 'test-model',
        durationMs: expect.any(Number),
        kind,
        ...details,
      }),
    ]);
    // Neither the log nor the error may show what was sent or received.
    expect(logs.text() + error.stack + JSON.stringify(error)).not.toMatch(/secret|provider-/);
    expect(error.cause).toBeUndefined();
    expect(provider.requests).toHaveLength(1);

    provider.respondWith((res) => sendJson(res, completion()));
    expect((await complete()).text).toBe('provider-answer');
  });

  it('does not follow a redirect, so the key and the message stay at the configured address', async () => {
    const other = await startFakeProvider();
    try {
      provider.respondWith((res) => {
        res.writeHead(307, { Location: `${other.baseUrl}/chat/completions` });
        res.end();
      });
      const { complete, logs } = setup();
      expect((await failure(complete())).kind).toBe('bad_response');
      expect(logs.lines()[0]).toMatchObject({ reason: 'http_status', httpStatus: 307 });
      expect(other.requests).toHaveLength(0);
    } finally {
      await other.close();
    }
  });

  it('is unreachable when nothing listens at the address', async () => {
    const closed = await listen(() => {});
    await closed.close();
    const { complete, logs } = setup({ LLM_BASE_URL: closed.url });
    expect((await failure(complete())).kind).toBe('unreachable');
    expect(logs.lines()[0]).toMatchObject({ reason: 'network_error', networkCode: 'ECONNREFUSED' });
  });

  it('cuts the connection when the time is over', async () => {
    provider.respondWith(() => {});
    await failure(setup({}, 0.1).complete());
    await waitFor(() => provider.cancelled() === 1);
  });
});

describe('a cancelled call', () => {
  it('stops waiting and cuts the connection', async () => {
    provider.respondWith(() => {});
    const { complete, logs } = setup();
    const controller = new AbortController();
    const call = failure(complete(controller.signal));
    await waitFor(() => provider.requests.length === 1);

    controller.abort();
    expect((await call).kind).toBe('cancelled');
    await waitFor(() => provider.cancelled() === 1);
    expect(logs.lines()).toEqual([expect.objectContaining({ kind: 'cancelled' })]);
  });

  it('is never sent when it was cancelled before', async () => {
    expect((await failure(setup().complete(AbortSignal.abort()))).kind).toBe('cancelled');
    expect(provider.requests).toHaveLength(0);
  });
});
