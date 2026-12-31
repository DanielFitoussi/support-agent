import mongoose from 'mongoose';
import { OfficeModel } from '../src/models/office';
import { SessionModel } from '../src/models/session';
import { assertTestDatabaseName, testDatabaseUri, useTestDatabase } from './helpers/database';

describe('test database guard', () => {
  it.each(['support_agent', 'support_agent_test_old', 'test', ''])('refuses the name "%s"', (name) => {
    expect(() => assertTestDatabaseName(name)).toThrow('_test');
    expect(() => testDatabaseUri(`mongodb://127.0.0.1:27017/${name}`)).toThrow('_test');
  });

  it('keeps the ending when it adds the worker number', () => {
    expect(testDatabaseUri('mongodb://127.0.0.1:27017/other_test')).toMatch(/\/other_\d+_test$/);
  });
});

describe('models', () => {
  useTestDatabase();
  const office = { customerId: 'C-1001', name: 'Sample', size: 'small', passwordHash: 'hash' };
  // Takes any object, so that a test can pass values the types would reject.
  const save = (values: object) => new OfficeModel(values).save();

  it('are used on a test database', () => {
    expect(mongoose.connection.name).toMatch(/_test$/);
  });

  it('reject a second office with the same customer ID', async () => {
    await save(office);
    await expect(save(office)).rejects.toMatchObject({ code: 11000 });
  });

  it.each([{ size: 'medium' }, { customerId: '1001' }, { name: undefined }, { passwordHash: undefined }])(
    'reject an office with %j',
    async (change) => {
      await expect(save({ ...office, ...change })).rejects.toThrow('validation failed');
    },
  );

  it('let MongoDB delete expired sessions', async () => {
    const indexes = await SessionModel.collection.indexes();
    expect(indexes).toContainEqual(
      expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
    );
  });
});
