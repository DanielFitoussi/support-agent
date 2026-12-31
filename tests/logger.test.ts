import { createLogger } from '../src/logger';
import { captureLogs } from './helpers/log-capture';

describe('createLogger', () => {
  it('writes one JSON object per line', () => {
    const logs = captureLogs();
    const logger = createLogger('info', logs.destination);

    logger.info('first\nmessage');
    logger.info({ count: 2 }, 'second');

    expect(logs.text().trimEnd().split('\n')).toHaveLength(2);
    expect(logs.lines()[0]).toMatchObject({ msg: 'first\nmessage' });
    expect(logs.lines()[1]).toMatchObject({ msg: 'second', count: 2 });
  });

  it('respects the level', () => {
    const logs = captureLogs();
    createLogger('warn', logs.destination).info('hidden');
    expect(logs.text()).toBe('');
  });

  it.each([
    'authorization',
    'Authorization',
    'cookie',
    'Cookie',
    'set-cookie',
    'password',
    'token',
    'accessToken',
    'refreshToken',
    'passwordHash',
    'tokenHash',
    'MONGODB_URI',
    'JWT_ACCESS_SECRET',
    'JWT_REFRESH_SECRET',
    'SEED_SMALL_OFFICE_PASSWORD',
    'SEED_LARGE_OFFICE_PASSWORD',
    'LLM_API_KEY',
    'apiKey',
  ])('redacts %s at every supported depth', (key) => {
    const logs = captureLogs();
    const logger = createLogger('info', logs.destination);

    logger.info({ [key]: 'secret-0' });
    logger.info({ body: { [key]: 'secret-1', customerId: 'visible' } });
    logger.info({ req: { headers: { [key]: 'secret-2' } } });

    expect(logs.lines()).toHaveLength(3);
    expect(logs.text()).not.toContain('secret');
    expect(logs.text()).toContain('visible');
  });
});
