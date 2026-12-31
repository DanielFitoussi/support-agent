import jwt from 'jsonwebtoken';
import request from 'supertest';
import { OfficeModel } from '../src/models/office';
import { createOffices, createTestApp, expectError } from './helpers/auth';
import { useTestDatabase } from './helpers/database';
import { validSettings } from './helpers/settings';

useTestDatabase();
beforeEach(createOffices);

const { app, login, logout, me } = createTestApp();

describe('GET /auth/me', () => {
  it('returns the logged-in office, without its password hash', async () => {
    const { accessToken } = (await login()).body;
    const response = await me(accessToken);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ customerId: 'C-1001', name: 'Small Office', size: 'small' });
  });

  it('ignores another office in the body, the query and the headers', async () => {
    const { accessToken } = (await login()).body;
    const other = await OfficeModel.findOne({ customerId: 'C-1002' }).orFail();

    const response = await request(app)
      .get(`/auth/me?customerId=C-1002&officeId=${other.id}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('X-Customer-Id', 'C-1002')
      .set('X-Office-Id', other.id)
      .send({ customerId: 'C-1002', officeId: other.id });
    expect(response.body.customerId).toBe('C-1001');
  });

  it('returns 401 when the office no longer exists', async () => {
    const { accessToken } = (await login()).body;
    await OfficeModel.deleteOne({ customerId: 'C-1001' });
    expectError(await me(accessToken), 401, 'UNAUTHORIZED');
  });

  it('accepts an access token until it expires, also after logout', async () => {
    const { accessToken, refreshToken } = (await login()).body;
    await logout(refreshToken);
    expect((await me(accessToken)).status).toBe(200);
  });

  it.each(['', 'Bearer', 'Bearer not-a-token', 'Basic dXNlcjpwYXNz'])(
    'rejects the header "%s"',
    async (header) => {
      const response = await request(app).get('/auth/me').set('Authorization', header);
      expectError(response, 401, 'UNAUTHORIZED');
    },
  );

  it('rejects a request without the header', async () => {
    expectError(await request(app).get('/auth/me'), 401, 'UNAUTHORIZED');
  });

  it('rejects refresh, expired, forged and unsigned tokens', async () => {
    const { accessToken, refreshToken } = (await login()).body;
    const content = jwt.decode(accessToken) as { exp: number };
    const past = Math.floor(Date.now() / 1000) - 60;
    const secret = validSettings.JWT_ACCESS_SECRET;

    // The first one is valid, which proves that the others fail for the intended reason.
    expect((await me(jwt.sign(content, secret))).status).toBe(200);
    const rejected = [
      refreshToken,
      jwt.sign({ ...content, exp: past }, secret),
      jwt.sign(content, 'another-key-that-is-long-enough-012'),
      jwt.sign(content, secret, { algorithm: 'HS512' }),
      jwt.sign(content, null, { algorithm: 'none' }),
      jwt.sign({ ...content, sub: 'not-an-id' }, secret),
    ];
    for (const token of rejected) {
      expectError(await me(token), 401, 'UNAUTHORIZED');
    }
  });
});
