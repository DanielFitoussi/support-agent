import { ConfigError, loadConfig } from '../src/config';

function errorMessage(env: NodeJS.ProcessEnv): string {
  try {
    loadConfig(env);
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError);
    return (error as Error).message;
  }
  throw new Error('loadConfig accepted invalid settings');
}

describe('loadConfig', () => {
  it('reads valid settings', () => {
    expect(loadConfig({ NODE_ENV: 'production', PORT: '8080', LOG_LEVEL: 'debug' })).toEqual({
      NODE_ENV: 'production',
      PORT: 8080,
      LOG_LEVEL: 'debug',
    });
  });

  it('uses defaults for PORT and LOG_LEVEL', () => {
    expect(loadConfig({ NODE_ENV: 'test' })).toEqual({
      NODE_ENV: 'test',
      PORT: 3000,
      LOG_LEVEL: 'info',
    });
  });

  it('names NODE_ENV when it is missing', () => {
    const message = errorMessage({});
    expect(message).toContain('NODE_ENV');
    expect(message).not.toContain('PORT');
  });

  it('names every invalid setting without showing its value', () => {
    const message = errorMessage({
      NODE_ENV: 'secret-env',
      PORT: 'secret-port',
      LOG_LEVEL: 'secret-level',
    });
    expect(message).toContain('NODE_ENV');
    expect(message).toContain('PORT');
    expect(message).toContain('LOG_LEVEL');
    expect(message).not.toContain('secret');
  });

  it.each(['', '-1', '3.5', '65536', '0x10', '1e3'])('rejects PORT "%s"', (port) => {
    expect(errorMessage({ NODE_ENV: 'test', PORT: port })).toContain('PORT');
  });
});
