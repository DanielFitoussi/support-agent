/** The smallest valid environment. The secrets are for tests only. */
export const validSettings = {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/support_agent_test',
  JWT_ACCESS_SECRET: 'access-key-for-tests-only-0123456789',
  JWT_REFRESH_SECRET: 'refresh-key-for-tests-only-0123456789',
};
