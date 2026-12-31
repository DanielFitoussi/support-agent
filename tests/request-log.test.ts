import { once } from 'node:events';
import { connect } from 'node:net';
import { Router } from 'express';
import { createApp } from '../src/app';
import { createLogger } from '../src/logger';
import { listen, settle, waitFor } from './helpers/http';
import { captureLogs } from './helpers/log-capture';

const logs = captureLogs();
let started = 0;
let server: Awaited<ReturnType<typeof listen>>;

beforeAll(async () => {
  const routes = Router();
  routes.get('/ok', (_req, res) => {
    res.json({});
  });
  routes.get('/broken', () => {
    throw new Error('broken');
  });
  routes.get('/slow', () => {
    started += 1;
  });
  routes.get('/partial', (_req, res) => {
    started += 1;
    res.write('partial');
  });
  server = await listen(createApp({ logger: createLogger('info', logs.destination), routes }));
});
afterAll(() => server.close());
beforeEach(() => {
  started = 0;
});

const linesOf = (path: string) => logs.lines().filter((line) => line.path === path);

/** Sends raw text, so that the connection can be cut at any moment. */
async function send(text: string) {
  const socket = connect(server.port, '127.0.0.1');
  await once(socket, 'connect');
  socket.write(text);
  return socket;
}

describe('the final log line of a request', () => {
  it.each([
    ['/ok', 200],
    ['/broken', 500],
    ['/missing', 404],
  ])('is written once for %s', async (path, status) => {
    await (await fetch(server.url + path)).text();
    await settle();
    expect(linesOf(path)).toEqual([expect.objectContaining({ msg: 'request finished', status })]);
  });

  it.each(['/slow', '/partial'])('is written once when the client leaves: %s', async (path) => {
    const socket = await send(`GET ${path}?token=secret-query HTTP/1.1\r\nHost: test\r\n\r\n`);
    await waitFor(() => started === 1);
    expect(linesOf(path)).toEqual([]);

    socket.destroy();
    await waitFor(() => linesOf(path).length > 0);
    await settle();
    expect(linesOf(path)).toEqual([
      expect.objectContaining({
        msg: 'request aborted',
        method: 'GET',
        requestId: expect.any(String),
        durationMs: expect.any(Number),
      }),
    ]);
    // No answer was delivered, so a status would be wrong.
    expect(linesOf(path)[0]).not.toHaveProperty('status');
    expect(logs.text()).not.toContain('secret-query');
  });

  it('is the only line when the client leaves while it still sends the body', async () => {
    const before = logs.lines().length;
    const socket = await send(
      'POST /upload HTTP/1.1\r\nHost: test\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{"a":',
    );
    await settle();
    socket.destroy();
    await waitFor(() => linesOf('/upload').length > 0);
    await settle();
    expect(logs.lines().slice(before).map((line) => line.msg)).toEqual(['request aborted']);
  });
});
