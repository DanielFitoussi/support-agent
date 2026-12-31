import { Router } from 'express';
import request from 'supertest';
import { createApp } from '../src/app';
import { createLogger } from '../src/logger';
import { captureLogs } from './helpers/log-capture';

function setup() {
  const logs = captureLogs();
  const routes = Router();
  routes.get('/hello', (req, res) => {
    req.log.info('inside the route');
    res.json({ id: req.id });
  });
  return { logs, app: createApp({ logger: createLogger('info', logs.destination), routes }) };
}

describe('request ID', () => {
  it('is returned in the header and available to the route', async () => {
    const { app } = setup();
    const response = await request(app).get('/hello');
    expect(response.headers['x-request-id']).toMatch(/^[\w-]{16,}$/);
    expect(response.body.id).toBe(response.headers['x-request-id']);
  });

  it('is different for every request', async () => {
    const { app } = setup();
    const first = await request(app).get('/hello');
    const second = await request(app).get('/hello');
    expect(first.headers['x-request-id']).not.toBe(second.headers['x-request-id']);
  });

  it('ignores an ID sent by the client', async () => {
    const { app, logs } = setup();
    const response = await request(app).get('/hello').set('X-Request-Id', 'client-value');
    expect(response.headers['x-request-id']).toBeDefined();
    expect(response.headers['x-request-id']).not.toBe('client-value');
    expect(logs.text()).not.toContain('client-value');
  });

  it('is on every log line of its own request', async () => {
    const { app, logs } = setup();
    const responses = await Promise.all([
      request(app).get('/hello'),
      request(app).get('/hello'),
    ]);

    expect(logs.lines()).toHaveLength(4);
    for (const response of responses) {
      const own = logs
        .lines()
        .filter((line) => line.requestId === response.headers['x-request-id']);
      expect(own.map((line) => line.msg)).toEqual(['inside the route', 'request finished']);
    }
  });

  it('logs method, path, status and duration, without query string or headers', async () => {
    const { app, logs } = setup();
    await request(app).get('/hello?token=secret-query').set('Authorization', 'secret-header');

    expect(logs.lines().at(-1)).toMatchObject({
      method: 'GET',
      path: '/hello',
      status: 200,
      durationMs: expect.any(Number),
    });
    expect(logs.text()).not.toContain('secret');
  });
});
