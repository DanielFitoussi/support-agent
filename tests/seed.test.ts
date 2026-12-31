import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { OfficeModel } from '../src/models/office';
import { SessionModel } from '../src/models/session';
import { verifyPassword } from '../src/services/password-service';
import { seedOffices } from '../src/services/seed-service';
import { testDatabaseUri, useTestDatabase } from './helpers/database';

useTestDatabase();

const passwords = { small: 'small-password', large: 'large-password' };

async function addSession(customerId: string) {
  const office = await OfficeModel.findOne({ customerId }).orFail();
  await SessionModel.create({
    officeId: office._id,
    tokenHash: 'hash',
    expiresAt: new Date(Date.now() + 60_000),
  });
  return office._id;
}

describe('seedOffices', () => {
  it('creates one small and one large office, and stores only bcrypt hashes', async () => {
    await seedOffices(passwords);

    const offices = await OfficeModel.find().sort('customerId').lean();
    expect(offices.map(({ customerId, size }) => [customerId, size])).toEqual([
      ['C-1001', 'small'],
      ['C-1002', 'large'],
    ]);
    for (const office of offices) {
      expect(office.passwordHash).toMatch(/^\$2b\$12\$/);
      expect(await verifyPassword(passwords[office.size], office.passwordHash)).toBe(true);
    }
    expect(JSON.stringify(offices)).not.toContain('-password');
  });

  it('does not create duplicates, and resets the name, size and password', async () => {
    await seedOffices(passwords);
    const before = await OfficeModel.findOne({ customerId: 'C-1001' }).lean().orFail();
    await OfficeModel.updateOne({ customerId: 'C-1001' }, { name: 'Changed', size: 'large' });

    await seedOffices({ ...passwords, small: 'new-password' });

    expect(await OfficeModel.countDocuments()).toBe(2);
    const after = await OfficeModel.findOne({ customerId: 'C-1001' }).lean().orFail();
    expect(after).toMatchObject({ _id: before._id, name: before.name, size: 'small' });
    expect(await verifyPassword('new-password', after.passwordHash)).toBe(true);
    expect(await verifyPassword('small-password', after.passwordHash)).toBe(false);
  });

  it('deletes the sessions of an office only when its password changes', async () => {
    await seedOffices(passwords);
    const small = await addSession('C-1001');
    await addSession('C-1001');
    const large = await addSession('C-1002');

    await seedOffices(passwords);
    expect(await SessionModel.countDocuments()).toBe(3);

    await seedOffices({ ...passwords, small: 'new-password' });
    expect(await SessionModel.countDocuments({ officeId: small })).toBe(0);
    expect(await SessionModel.countDocuments({ officeId: large })).toBe(1);
  });
});

describe('seed command', () => {
  /** Runs the real entry file, with only the given settings. Never loads .env. */
  function runSeed(settings: Record<string, string>) {
    const env: NodeJS.ProcessEnv = { ...process.env, MONGODB_URI: testDatabaseUri(), ...settings };
    for (const name of ['LOG_LEVEL', 'SEED_SMALL_OFFICE_PASSWORD', 'SEED_LARGE_OFFICE_PASSWORD']) {
      if (!(name in settings)) delete env[name];
    }
    return promisify(execFile)(process.execPath, ['--import', 'tsx', 'src/seed.ts'], {
      cwd: path.resolve(__dirname, '..'),
      env,
    });
  }

  it('refuses to run when a password is missing, and writes nothing', async () => {
    await expect(runSeed({ SEED_SMALL_OFFICE_PASSWORD: 'hidden-value' })).rejects.toMatchObject({
      code: 1,
      stdout: expect.stringMatching(/^(?!.*hidden-value).*SEED_LARGE_OFFICE_PASSWORD \(missing\)/),
    });
    expect(await OfficeModel.countDocuments()).toBe(0);
  }, 20_000);

  it('seeds the database and does not print the passwords', async () => {
    const { stdout, stderr } = await runSeed({
      SEED_SMALL_OFFICE_PASSWORD: 'hidden-small',
      SEED_LARGE_OFFICE_PASSWORD: 'hidden-large',
    });
    expect(await OfficeModel.countDocuments()).toBe(2);
    expect(stdout).toContain('C-1001');
    expect(stdout + stderr).not.toContain('hidden');
  }, 20_000);
});
