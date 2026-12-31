import { connect } from 'node:net';
import { once } from 'node:events';
import request from 'supertest';
import { LlmError, type LlmErrorKind } from '../src/llm/llm-client';
import { OfficeModel } from '../src/models/office';
import { createOffices, createTestApp, expectError } from './helpers/auth';
import { useTestDatabase } from './helpers/database';
import { sendJson, startFakeProvider } from './helpers/fake-provider';
import { listen, settle, waitFor } from './helpers/http';
import { createMockLlm } from './helpers/mock-llm';

useTestDatabase();
beforeEach(createOffices);

describe('POST /messages', () => {
  const llm = createMockLlm();
  const { app, login, sendMessage } = createTestApp({ llm });
  beforeEach(() => llm.complete.mockClear());

  const accessToken = async () => (await login()).body.accessToken as string;

  it('returns the answer of the model with the request ID', async () => {
    const response = await sendMessage(await accessToken(), { message: '  The printer is jammed. ' });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      answer: 'mock answer',
      requestId: response.headers['x-request-id'],
    });
    expect(llm.complete).toHaveBeenCalledTimes(1);
    expect(llm.complete.mock.calls[0]?.[0]).toEqual({
      system: expect.stringMatching(/printer/),
      message: 'The printer is jammed.',
    });
  });

  it('rejects a message without a valid login and does not call the model', async () => {
    const { refreshToken } = (await login()).body;
    expectError(await request(app).post('/messages').send({ message: 'Hello' }), 401, 'UNAUTHORIZED');
    expectError(await sendMessage('not-a-token', { message: 'Hello' }), 401, 'UNAUTHORIZED');
    expectError(await sendMessage(refreshToken, { message: 'Hello' }), 401, 'UNAUTHORIZED');
    expect(llm.complete).not.toHaveBeenCalled();
  });

  it('ignores another office in the body', async () => {
    const other = await OfficeModel.findOne({ customerId: 'C-1002' }).orFail();
    const response = await sendMessage(await accessToken(), {
      message: 'Hello',
      customerId: 'C-1002',
      officeId: other.id,
    });
    expect(response.status).toBe(200);
    const sent = JSON.stringify(llm.complete.mock.calls[0]?.[0]);
    expect(sent).not.toContain('C-1002');
    expect(sent).not.toContain(other.id);
  });

  it.each([
    ['no message', {}],
    ['an empty message', { message: '' }],
    ['only spaces', { message: ' \n ' }],
    ['another type', { message: ['Hello'] }],
    ['4001 characters', { message: 'x'.repeat(4001) }],
  ])('rejects %s', async (_name, body) => {
    expectError(await sendMessage(await accessToken(), body), 400, 'INVALID_REQUEST');
    expect(llm.complete).not.toHaveBeenCalled();
  });

  it('accepts 4000 characters', async () => {
    const response = await sendMessage(await accessToken(), { message: 'x'.repeat(4000) });
    expect(response.status).toBe(200);
  });

  it.each<[LlmErrorKind, number, string]>([
    ['timeout', 504, 'MODEL_TIMEOUT'],
    ['unreachable', 503, 'MODEL_UNREACHABLE'],
    ['bad_response', 502, 'MODEL_BAD_RESPONSE'],
  ])('answers a model error of the kind %s with %i, and keeps working', async (kind, status, code) => {
    const token = await accessToken();
    llm.complete.mockRejectedValueOnce(new LlmError(kind, { reason: 'internal-detail' }));

    const response = await sendMessage(token, { message: 'Hello' });
    expectError(response, status, code);
    expect(response.text).not.toContain('internal-detail');
    expect((await sendMessage(token, { message: 'Hello' })).status).toBe(200);
  });
});

describe('POST /messages with a provider', () => {
  let provider: Awaited<ReturnType<typeof startFakeProvider>>;
  beforeAll(async () => {
    provider = await startFakeProvider();
  });
  beforeEach(() => provider.reset());
  afterAll(() => provider.close());

  const setup = () =>
    createTestApp({ settings: { LLM_BASE_URL: provider.baseUrl, LLM_API_KEY: 'secret-api-key' } });

  it('logs the call and the request with the same ID, without content or key', async () => {
    const { login, sendMessage, logs } = setup();
    const { accessToken } = (await login()).body;
    const response = await sendMessage(accessToken, { message: 'secret-message' });
    expect(response.body.answer).toBe('provider-answer');

    const own = logs.lines().filter((line) => line.requestId === response.body.requestId);
    expect(own.map((line) => line.msg)).toEqual(['model call finished', 'request finished']);
    expect(logs.text()).not.toMatch(/secret-|provider-/);
    expect(logs.text()).not.toContain(accessToken);
  });

  it('shows no provider text to the client and in the log', async () => {
    provider.respondWith((res) => sendJson(res, { error: 'provider-text' }, 500));
    const { login, sendMessage, logs } = setup();
    const response = await sendMessage((await login()).body.accessToken, { message: 'secret-message' });
    expectError(response, 502, 'MODEL_BAD_RESPONSE');
    expect(response.text + logs.text()).not.toMatch(/secret-|provider-/);
  });

  it('cancels the call when the client leaves, with one call line and one final line', async () => {
    provider.respondWith(() => {});
    const { app, login, sendMessage, logs } = setup();
    const { accessToken } = (await login()).body;
    const server = await listen(app);
    try {
      const before = logs.lines().length;
      const body = JSON.stringify({ message: 'secret-message' });
      const socket = connect(server.port, '127.0.0.1');
      await once(socket, 'connect');
      socket.write(
        `POST /messages HTTP/1.1\r\nHost: test\r\nAuthorization: Bearer ${accessToken}\r\n` +
          `Content-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n${body}`,
      );
      await waitFor(() => provider.requests.length === 1);
      socket.destroy();

      await waitFor(() => provider.cancelled() === 1);
      await settle();
      const lines = logs.lines().slice(before);
      expect(lines.map((line) => line.msg).sort()).toEqual(['model call failed', 'request aborted']);
      expect(lines.find((line) => line.msg === 'model call failed')?.kind).toBe('cancelled');
      expect(new Set(lines.map((line) => line.requestId)).size).toBe(1);
      expect(logs.text()).not.toContain('secret-');
    } finally {
      await server.close();
    }

    provider.reset();
    expect((await sendMessage(accessToken, { message: 'Hello' })).status).toBe(200);
  });
});
