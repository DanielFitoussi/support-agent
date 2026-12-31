/** The smallest valid environment. The secrets are for tests only. */
export const validSettings = {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/support_agent_test',
  JWT_ACCESS_SECRET: 'access-key-for-tests-only-0123456789',
  JWT_REFRESH_SECRET: 'refresh-key-for-tests-only-0123456789',
  // Nothing listens here, so a test can never reach a real model by accident.
  LLM_BASE_URL: 'http://127.0.0.1:9/v1',
  LLM_MODEL: 'test-model',
};
