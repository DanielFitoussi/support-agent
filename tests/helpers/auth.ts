import request from 'supertest';
import { createApp } from '../../src/app';
import { loadConfig } from '../../src/config';
import type { LlmClient } from '../../src/llm/llm-client';
import { createLogger } from '../../src/logger';
import { OfficeModel } from '../../src/models/office';
import { createRoutes } from '../../src/routes';
import { hashPassword } from '../../src/services/password-service';
import { captureLogs } from './log-capture';
import { createMockLlm } from './mock-llm';
import { validSettings } from './settings';

export const PASSWORD = 'correct-password';

/** The real app with the real routes. Logs everything, so tests can search the logs for secrets. */
export function createTestApp(options: { llm?: LlmClient; settings?: Record<string, string> } = {}) {
  const logs = captureLogs();
  const logger = createLogger('trace', logs.destination);
  const config = loadConfig({ ...validSettings, ...options.settings });
  // With settings of its own, a test checks the real client. All others get the mock.
  const llm = options.llm ?? (options.settings ? undefined : createMockLlm());
  const app = createApp({ logger, routes: createRoutes(config, llm) });

  const post = (path: string, body?: object) => request(app).post(path).send(body);
  return {
    app,
    logs,
    login: (customerId = 'C-1001', password = PASSWORD) =>
      post('/auth/login', { customerId, password }),
    refresh: (refreshToken: string) => post('/auth/refresh', { refreshToken }),
    logout: (refreshToken: string) => post('/auth/logout', { refreshToken }),
    me: (accessToken: string) =>
      request(app).get('/auth/me').set('Authorization', `Bearer ${accessToken}`),
    sendMessage: (accessToken: string, body: object) =>
      post('/messages', body).set('Authorization', `Bearer ${accessToken}`),
    post,
  };
}

let passwordHash: Promise<string> | undefined;

/** Hashing is slow on purpose, so the hash is made once for each test file. */
export async function createOffices(): Promise<void> {
  passwordHash ??= hashPassword(PASSWORD);
  await OfficeModel.create([
    { customerId: 'C-1001', name: 'Small Office', size: 'small', passwordHash: await passwordHash },
    { customerId: 'C-1002', name: 'Large Office', size: 'large', passwordHash: await passwordHash },
  ]);
}

export function expectError(response: request.Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.body).toEqual({
    error: { code, message: expect.any(String), requestId: response.headers['x-request-id'] },
  });
}
