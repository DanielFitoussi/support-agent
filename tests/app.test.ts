import request from 'supertest';
import { createApp } from '../src/app';
import { createLogger } from '../src/logger';

describe('createApp', () => {
  it('does not reveal the framework in the response headers', async () => {
    const response = await request(createApp({ logger: createLogger('silent') })).get('/');
    expect(response.headers).not.toHaveProperty('x-powered-by');
  });
});
