import { ConfigError, loadConfig, loadSeedConfig } from '../src/config';
import { validSettings } from './helpers/settings';

function errorMessage(env: NodeJS.ProcessEnv, load: (env: NodeJS.ProcessEnv) => unknown = loadConfig): string {
  try {
    load(env);
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError);
    return (error as Error).message;
  }
  throw new Error('Invalid settings were accepted');
}

describe('loadConfig', () => {
  it('reads valid settings', () => {
    expect(
      loadConfig({
        ...validSettings,
        NODE_ENV: 'production',
        PORT: '8080',
        LOG_LEVEL: 'debug',
        ACCESS_TOKEN_TTL_SECONDS: '60',
        REFRESH_TOKEN_TTL_SECONDS: '120',
        LLM_API_KEY: 'model-key',
        LLM_TIMEOUT_SECONDS: '30',
        LLM_MAX_OUTPUT_TOKENS: '500',
        LLM_TEMPERATURE: '0.3',
        LLM_REASONING_EFFORT: 'low',
      }),
    ).toEqual({
      ...validSettings,
      NODE_ENV: 'production',
      PORT: 8080,
      LOG_LEVEL: 'debug',
      ACCESS_TOKEN_TTL_SECONDS: 60,
      REFRESH_TOKEN_TTL_SECONDS: 120,
      LLM_API_KEY: 'model-key',
      LLM_TIMEOUT_SECONDS: 30,
      LLM_MAX_OUTPUT_TOKENS: 500,
      LLM_TEMPERATURE: 0.3,
      LLM_REASONING_EFFORT: 'low',
    });
  });

  it('uses defaults for the optional settings', () => {
    expect(loadConfig(validSettings)).toEqual({
      ...validSettings,
      PORT: 3000,
      LOG_LEVEL: 'info',
      ACCESS_TOKEN_TTL_SECONDS: 15 * 60,
      REFRESH_TOKEN_TTL_SECONDS: 7 * 24 * 60 * 60,
      LLM_TIMEOUT_SECONDS: 120,
      LLM_MAX_OUTPUT_TOKENS: 2048,
    });
  });

  it('names NODE_ENV when it is missing', () => {
    const message = errorMessage({});
    expect(message).toContain('NODE_ENV');
    expect(message).not.toContain('PORT');
  });

  it('names every invalid setting without showing its value', () => {
    const message = errorMessage({
      ...validSettings,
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
    expect(errorMessage({ ...validSettings, PORT: port })).toContain('PORT');
  });

  it.each(['MONGODB_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'LLM_BASE_URL', 'LLM_MODEL'])('names %s when it is missing', (name) => {
    expect(errorMessage({ ...validSettings, [name]: undefined })).toBe(`Invalid settings: ${name} (missing)`);
  });

  it.each([
    ['MONGODB_URI', 'http://hidden-value'],
    ['JWT_ACCESS_SECRET', 'hidden-value-that-is-31-chars-x'],
    ['JWT_REFRESH_SECRET', 'hidden-value-that-is-31-chars-x'],
    ['ACCESS_TOKEN_TTL_SECONDS', '0'],
    ['REFRESH_TOKEN_TTL_SECONDS', '7d'],
    ['LLM_BASE_URL', ''],
    ['LLM_BASE_URL', 'hidden-value'],
    ['LLM_BASE_URL', 'ftp://hidden-value/v1'],
    ['LLM_MODEL', ''],
    ['LLM_MODEL', '   '],
    ['LLM_API_KEY', 'hidden value'],
    ['LLM_API_KEY', 'hidden\nvalue'],
    ['LLM_API_KEY', 'hidden-\u05d0'],
    ['LLM_TIMEOUT_SECONDS', '0'],
    ['LLM_TIMEOUT_SECONDS', '281'],
    ['LLM_MAX_OUTPUT_TOKENS', '0'],
    ['LLM_MAX_OUTPUT_TOKENS', '1.5'],
    ['LLM_TEMPERATURE', '-1'],
    ['LLM_TEMPERATURE', '2.1'],
    ['LLM_TEMPERATURE', 'warm'],
    ['LLM_REASONING_EFFORT', 'very hidden'],
  ])('rejects an invalid %s without showing its value', (name, value) => {
    expect(errorMessage({ ...validSettings, [name]: value })).toBe(`Invalid settings: ${name} (invalid)`);
  });

  it('rejects two equal secrets without showing them', () => {
    const message = errorMessage({
      ...validSettings,
      JWT_REFRESH_SECRET: validSettings.JWT_ACCESS_SECRET,
    });
    expect(message).toContain('JWT_REFRESH_SECRET (must differ from JWT_ACCESS_SECRET)');
    expect(message).not.toContain(validSettings.JWT_ACCESS_SECRET);
  });
});

describe('model settings', () => {
  it.each([
    ['http://hidden-user:hidden-pass@host/v1', 'must not contain a user name or password'],
    ['http://hidden-user@host/v1', 'must not contain a user name or password'],
    ['http://:hidden-pass@host/v1', 'must not contain a user name or password'],
    ['http://host/v1?key=hidden', 'must not contain a query or a fragment'],
    ['http://host/v1#hidden', 'must not contain a query or a fragment'],
  ])('rejects the address %s without showing it', (url, problem) => {
    expect(errorMessage({ ...validSettings, LLM_BASE_URL: url })).toBe(
      `Invalid settings: LLM_BASE_URL (${problem})`,
    );
  });

  it('treats an empty optional value as not set', () => {
    const empty = { LLM_API_KEY: '', LLM_TEMPERATURE: '', LLM_REASONING_EFFORT: '' };
    const config = loadConfig({ ...validSettings, ...empty });
    expect(config.LLM_API_KEY).toBeUndefined();
    expect(config.LLM_TEMPERATURE).toBeUndefined();
    expect(config.LLM_REASONING_EFFORT).toBeUndefined();
  });

  it('accepts a temperature of zero', () => {
    expect(loadConfig({ ...validSettings, LLM_TEMPERATURE: '0' }).LLM_TEMPERATURE).toBe(0);
  });
});

describe('MONGODB_URI without a database name', () => {
  const seedPasswords = { SEED_SMALL_OFFICE_PASSWORD: 'small', SEED_LARGE_OFFICE_PASSWORD: 'large' };

  it.each([
    'mongodb://hidden-host:27017',
    'mongodb://hidden-host:27017/',
    'mongodb://hidden-host:27017/?retryWrites=true',
    'mongodb://hidden-host?authSource=hidden/name',
    'mongodb://hidden-user:hidden-pass@hidden-a:27017,hidden-b:27017/',
    'mongodb+srv://hidden-user:hidden-pass@hidden-host',
  ])('is rejected by the server and the seed: %s', (uri) => {
    const expected = 'Invalid settings: MONGODB_URI (the database name is missing)';
    expect(errorMessage({ ...validSettings, MONGODB_URI: uri })).toBe(expected);
    expect(errorMessage({ ...seedPasswords, MONGODB_URI: uri }, loadSeedConfig)).toBe(expected);
  });

  it.each([
    'mongodb://user:pass@a:27017,b:27017/support_agent?replicaSet=rs0',
    'mongodb+srv://host/support_agent',
  ])('does not affect a connection string that has one: %s', (uri) => {
    expect(loadConfig({ ...validSettings, MONGODB_URI: uri }).MONGODB_URI).toBe(uri);
    expect(loadSeedConfig({ ...seedPasswords, MONGODB_URI: uri }).MONGODB_URI).toBe(uri);
  });
});

describe('loadSeedConfig', () => {
  const seedSettings = {
    MONGODB_URI: validSettings.MONGODB_URI,
    SEED_SMALL_OFFICE_PASSWORD: 'small-password',
    SEED_LARGE_OFFICE_PASSWORD: 'large-password',
  };

  it('does not need the settings of the server', () => {
    expect(loadSeedConfig(seedSettings)).toEqual({ ...seedSettings, LOG_LEVEL: 'info' });
  });

  it.each(['SEED_SMALL_OFFICE_PASSWORD', 'SEED_LARGE_OFFICE_PASSWORD'])('rejects a missing, empty or too long %s', (name) => {
    for (const value of [undefined, '', '\u05d0'.repeat(37)]) {
      const message = errorMessage({ ...seedSettings, [name]: value }, loadSeedConfig);
      expect(message).toContain(name);
      expect(message).not.toContain('\u05d0');
    }
  });
});
