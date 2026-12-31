import jwt from 'jsonwebtoken';
import { SessionModel } from '../src/models/session';
import { createOffices, createTestApp, expectError } from './helpers/auth';
import { useTestDatabase } from './helpers/database';
import { validSettings } from './helpers/settings';

useTestDatabase();
beforeEach(createOffices);

const api = createTestApp();

async function login(customerId?: string): Promise<{ accessToken: string; refreshToken: string }> {
  const response = await api.login(customerId);
  expect(response.status).toBe(200);
  return response.body;
}

/** Signs the same content again with one change. */
function resign(token: string, change: object, secret = validSettings.JWT_REFRESH_SECRET): string {
  return jwt.sign({ ...(jwt.decode(token) as object), ...change }, secret);
}

const past = Math.floor(Date.now() / 1000) - 60;

describe('stored sessions', () => {
  it('hold only a hash of the refresh token', async () => {
    const { refreshToken, accessToken } = await login();
    const [session] = await SessionModel.find().lean();

    expect(session?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(session)).not.toContain(refreshToken);
    expect(JSON.stringify(session)).not.toContain(accessToken);
  });

  it('expire together with their refresh token', async () => {
    const { refreshToken } = await login();
    const session = await SessionModel.findOne().orFail();
    const { exp } = jwt.decode(refreshToken) as { exp: number };
    expect(session.expiresAt.getTime()).toBe(exp * 1000);
  });
});

describe('POST /auth/refresh', () => {
  it('replaces both tokens, again and again, in one session', async () => {
    const first = await login();
    const second = await api.refresh(first.refreshToken);
    const third = await api.refresh(second.body.refreshToken);

    expect([second.status, third.status]).toEqual([200, 200]);
    const all = [first, second.body, third.body];
    expect(new Set(all.flatMap((pair) => [pair.accessToken, pair.refreshToken])).size).toBe(6);
    expect((await api.me(third.body.accessToken)).body.customerId).toBe('C-1001');
    expect(await SessionModel.countDocuments()).toBe(1);
  });

  it('cancels all sessions of the office when a used token is sent again', async () => {
    const first = await login();
    const otherDevice = await login();
    const otherOffice = await login('C-1002');
    const second = (await api.refresh(first.refreshToken)).body;

    expectError(await api.refresh(first.refreshToken), 401, 'INVALID_REFRESH_TOKEN');

    expectError(await api.refresh(second.refreshToken), 401, 'INVALID_REFRESH_TOKEN');
    expectError(await api.refresh(otherDevice.refreshToken), 401, 'INVALID_REFRESH_TOKEN');
    expect((await api.refresh(otherOffice.refreshToken)).status).toBe(200);
  });

  it('does not touch a new login when a token of a cancelled session is sent', async () => {
    const old = await login();
    await api.refresh(old.refreshToken);
    await api.refresh(old.refreshToken);
    const fresh = await login();

    expectError(await api.refresh(old.refreshToken), 401, 'INVALID_REFRESH_TOKEN');
    expect((await api.refresh(fresh.refreshToken)).status).toBe(200);
  });

  it('lets only one of several simultaneous requests succeed, and then cancels the sessions', async () => {
    const { refreshToken } = await login();
    const responses = await Promise.all(Array.from({ length: 5 }, () => api.refresh(refreshToken)));

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 401, 401, 401, 401]);
    expect(await SessionModel.countDocuments()).toBe(0);
  });

  it('rejects forged, expired and access tokens, and keeps the session', async () => {
    const { refreshToken, accessToken } = await login();
    const rejected = [
      'not-a-token',
      accessToken,
      resign(refreshToken, {}, 'another-key-that-is-long-enough-012'),
      resign(refreshToken, { exp: past }),
    ];
    for (const token of rejected) {
      expectError(await api.refresh(token), 401, 'INVALID_REFRESH_TOKEN');
    }
    expect((await api.refresh(refreshToken)).status).toBe(200);
  });

  it.each([undefined, {}, { refreshToken: { $ne: null } }])('rejects the body %j', async (body) => {
    expectError(await api.post('/auth/refresh', body), 400, 'INVALID_REQUEST');
  });
});

describe('POST /auth/logout', () => {
  it('ends one session and keeps the others', async () => {
    const first = await login();
    const second = await login();

    const response = await api.logout(first.refreshToken);
    expect(response.status).toBe(204);
    expect(response.text).toBe('');

    expectError(await api.refresh(first.refreshToken), 401, 'INVALID_REFRESH_TOKEN');
    expect((await api.refresh(second.refreshToken)).status).toBe(200);
  });

  it('answers the same when the session has already ended', async () => {
    const { refreshToken } = await login();
    await api.logout(refreshToken);
    expect((await api.logout(refreshToken)).status).toBe(204);
  });

  it('cancels all sessions of the office when a used token is sent', async () => {
    const first = await login();
    await login();
    await api.refresh(first.refreshToken);

    expect((await api.logout(first.refreshToken)).status).toBe(204);
    expect(await SessionModel.countDocuments()).toBe(0);
  });

  it('rejects a forged token and an invalid body', async () => {
    expectError(await api.logout('not-a-token'), 401, 'INVALID_REFRESH_TOKEN');
    expectError(await api.post('/auth/logout', {}), 400, 'INVALID_REQUEST');
  });
});
