import mongoose from 'mongoose';
import { connectDatabase } from '../../src/database';

const DEFAULT_URI = 'mongodb://127.0.0.1:27017/support_agent_test';

/** Everything that deletes data goes through this check first. */
export function assertTestDatabaseName(name: string): void {
  if (!name.endsWith('_test')) {
    throw new Error('Refusing to use a database whose name does not end with _test.');
  }
}

/** Jest runs test files in parallel, so every worker gets a database of its own. */
export function testDatabaseUri(base = process.env.TEST_MONGODB_URI ?? DEFAULT_URI): string {
  const uri = new URL(base);
  const name = uri.pathname.slice(1);
  assertTestDatabaseName(name);
  uri.pathname = name.replace(/_test$/, `_${process.env.JEST_WORKER_ID ?? '0'}_test`);
  return uri.toString();
}

async function dropTestDatabase(): Promise<void> {
  assertTestDatabaseName(mongoose.connection.name);
  await mongoose.connection.dropDatabase();
}

/** Connects before the tests of a file, empties the collections between them, and cleans up. */
export function useTestDatabase(): void {
  beforeAll(async () => {
    await connectDatabase(testDatabaseUri());
  });

  beforeEach(async () => {
    assertTestDatabaseName(mongoose.connection.name);
    await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})));
  });

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) {
        await dropTestDatabase();
      }
    } finally {
      await mongoose.disconnect();
    }
  });
}
