import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { OfficeModel } from '../src/models/office';
import { createOffices, createTestApp, expectError, PASSWORD } from './helpers/auth';
import { useTestDatabase } from './helpers/database';

useTestDatabase();
beforeEach(createOffices);
afterEach(() => jest.restoreAllMocks());

const api = createTestApp();

describe('POST /auth/login', () => {
  it('returns two tokens with the configured lifetimes', async () => {
    const response = await api.login();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
    });
    const lifetime = (token: string) => {
      const { iat, exp } = jwt.decode(token) as { iat: number; exp: number };
      return exp - iat;
    };
    expect(lifetime(response.body.accessToken)).toBe(15 * 60);
    expect(lifetime(response.body.refreshToken)).toBe(7 * 24 * 60 * 60);
  });

  it('gives the same answer for a wrong password and an unknown customer ID', async () => {
    const wrong = await api.login('C-1001', 'wrong-password');
    const unknown = await api.login('C-9999', 'wrong-password');

    expectError(wrong, 401, 'INVALID_CREDENTIALS');
    expectError(unknown, 401, 'INVALID_CREDENTIALS');
    expect(unknown.body.error.message).toBe(wrong.body.error.message);
  });

  it('does the same bcrypt work for a wrong password and an unknown customer ID', async () => {
    const compare = jest.spyOn(bcrypt, 'compare');
    await api.login('C-1001', 'wrong-password');
    await api.login('C-9999', 'wrong-password');

    expect(compare).toHaveBeenCalledTimes(2);
    const costs = compare.mock.calls.map(([, hash]) => bcrypt.getRounds(hash));
    expect(costs[1]).toBe(costs[0]);
  });

  it.each([
    ['no body', undefined],
    ['a missing password', { customerId: 'C-1001' }],
    ['an empty password', { customerId: 'C-1001', password: '' }],
    ['a password over 72 bytes', { customerId: 'C-1001', password: 'x'.repeat(73) }],
    ['a query object as customer ID', { customerId: { $ne: null }, password: PASSWORD }],
    ['a query object as password', { customerId: 'C-1001', password: { $ne: null } }],
  ])('rejects %s', async (_case, body) => {
    expectError(await api.post('/auth/login', body), 400, 'INVALID_REQUEST');
  });

  it('names the wrong fields without repeating their values', async () => {
    const response = await api.post('/auth/login', { customerId: 'C-1001', password: 'hidden'.repeat(20) });
    expect(response.body.error.message).toContain('password');
    expect(response.text).not.toContain('hidden');
  });

  it('keeps every secret out of the logs', async () => {
    const { login, refresh, logout, me, logs } = createTestApp();
    await login('C-1001', 'wrong-password');
    await login('C-1001', 'too-long'.repeat(20));
    const first = (await login()).body;
    await me(first.accessToken);
    const second = (await refresh(first.refreshToken)).body;
    await refresh(first.refreshToken);
    await logout(second.refreshToken);

    const { passwordHash } = await OfficeModel.findOne().orFail();
    const secrets = [PASSWORD, 'wrong-password', 'too-long', passwordHash];
    secrets.push(...Object.values<string>(first), ...Object.values<string>(second));
    expect(logs.lines().length).toBeGreaterThanOrEqual(7);
    for (const secret of secrets) {
      expect(logs.text()).not.toContain(secret);
    }
  });
});
