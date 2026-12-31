import { Router } from 'express';
import request from 'supertest';
import { createApp } from '../src/app';
import { AppError } from '../src/errors';
import { createLogger } from '../src/logger';
import { captureLogs } from './helpers/log-capture';

function setup() {
  const logs = captureLogs();
  const routes = Router();
  routes.get('/known', () => {
    throw new AppError(409, 'ALREADY_EXISTS', 'This item already exists.');
  });
  routes.get('/unknown', async () => {
    throw new Error('internal-detail');
  });
  routes.get('/upstream', () => {
    // Client libraries often put the upstream status on their errors.
    throw Object.assign(new Error('internal-detail'), { status: 401 });
  });
  routes.get('/partial', (_req, res) => {
    res.write('partial');
    throw new Error('internal-detail');
  });
  routes.get('/items/:id', (_req, res) => {
    res.end();
  });
  routes.post('/echo', (req, res) => {
    res.json(req.body);
  });
  return { logs, app: createApp({ logger: createLogger('info', logs.destination), routes }) };
}

function expectError(response: request.Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.body).toEqual({
    error: {
      code,
      message: expect.any(String),
      requestId: response.headers['x-request-id'],
    },
  });
  expect(response.body.error.requestId).toBeTruthy();
}

describe('error handling', () => {
  it('returns the message of a known error', async () => {
    const response = await request(setup().app).get('/known');
    expectError(response, 409, 'ALREADY_EXISTS');
    expect(response.body.error.message).toBe('This item already exists.');
  });

  it.each(['/unknown', '/upstream'])('hides the details of an unknown error: %s', async (path) => {
    const { app, logs } = setup();
    const response = await request(app).get(path);

    expectError(response, 500, 'INTERNAL_ERROR');
    expect(response.text).not.toContain('internal-detail');

    const line = logs.lines().find((entry) => entry.level === 50);
    expect(line?.err.stack).toContain('internal-detail');
    expect(line?.requestId).toBe(response.headers['x-request-id']);
  });

  it('returns 404 for an unknown route in the same format', async () => {
    expectError(await request(setup().app).get('/missing'), 404, 'NOT_FOUND');
  });

  it('returns 400 for malformed JSON and keeps the body out of logs and response', async () => {
    const { app, logs } = setup();
    const response = await request(app)
      .post('/echo')
      .type('json')
      .send('{"password": "hunter2" oops');

    expectError(response, 400, 'INVALID_JSON');
    expect(response.text).not.toContain('hunter2');
    expect(logs.text()).not.toContain('hunter2');
  });

  it('returns 413 for a body that is too large', async () => {
    const response = await request(setup().app)
      .post('/echo')
      .send({ text: 'x'.repeat(200_000) });
    expectError(response, 413, 'PAYLOAD_TOO_LARGE');
  });

  it('returns 400 for a path that cannot be decoded', async () => {
    expectError(await request(setup().app).get('/items/%zz'), 400, 'BAD_REQUEST');
  });

  it('closes the connection when an error happens after the response started', async () => {
    const { app, logs } = setup();
    await expect(request(app).get('/partial')).rejects.toThrow();
    expect(logs.lines().some((line) => line.level === 50)).toBe(true);
  });
});
