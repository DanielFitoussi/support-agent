import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import path from 'node:path';
import { testDatabaseUri, useTestDatabase } from './helpers/database';
import { validSettings } from './helpers/settings';

const root = path.resolve(__dirname, '..');
const settings = { ...validSettings, MONGODB_URI: testDatabaseUri(), PORT: '0' };
let child: ChildProcess | undefined;

useTestDatabase();

/** Runs the real entry file, with only the given settings. Never loads .env. */
function startServer(settings: Record<string, string>) {
  const env: NodeJS.ProcessEnv = { ...process.env, ...settings };
  for (const name of Object.keys(env)) {
    const isSetting = name in validSettings || name === 'PORT' || name === 'LOG_LEVEL' || name.startsWith('LLM_');
    if (isSetting && !(name in settings)) delete env[name];
  }
  const server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], { cwd: root, env });
  child = server;

  let output = '';
  server.stdout.on('data', (chunk) => (output += chunk));
  server.stderr.on('data', (chunk) => (output += chunk));
  return { server, output: () => output };
}

afterEach(async () => {
  if (child && child.exitCode === null && child.signalCode === null) {
    const closed = once(child, 'close');
    child.kill();
    await closed;
  }
  child = undefined;
});

describe('server process', () => {
  it('exits with code 1 and names the bad settings without their values', async () => {
    const { server, output } = startServer({ PORT: 'secret-port' });
    const [code] = await once(server, 'close');

    expect(code).toBe(1);
    expect(output()).toContain('NODE_ENV');
    expect(output()).toContain('PORT');
    expect(output()).not.toContain('secret-port');
  }, 20_000);

  // Nothing listens at the model address of these settings.
  it('starts while the model is down, and answers requests', async () => {
    const { server, output } = startServer(settings);
    while (!output().includes('server started')) {
      await Promise.race([once(server.stdout, 'data'), once(server, 'close')]);
      if (server.exitCode !== null) throw new Error(`Server stopped: ${output()}`);
    }

    const { port } = JSON.parse(output().split('\n').find((line) => line.includes('server started'))!);
    const response = await fetch(`http://127.0.0.1:${port}/missing`);
    expect(response.status).toBe(404);
    expect(response.headers.get('x-request-id')).toBeTruthy();
  }, 20_000);

  it('exits with code 1 when the port is already in use', async () => {
    const blocker = createServer().listen(0);
    await once(blocker, 'listening');
    try {
      const { port } = blocker.address() as AddressInfo;
      const { server, output } = startServer({ ...settings, PORT: String(port) });
      const [code] = await once(server, 'close');
      expect(code).toBe(1);
      expect(output()).toContain('EADDRINUSE');
    } finally {
      blocker.close();
    }
  }, 20_000);

  it('exits without listening when the database is down, and hides the connection string', async () => {
    const { server, output } = startServer({
      ...settings,
      MONGODB_URI: 'mongodb://hidden-user:hidden-pass@127.0.0.1:1/hidden_test',
    });
    const [code] = await once(server, 'close');

    expect(code).toBe(1);
    expect(output()).toContain('database connection failed');
    expect(output()).toContain('MongoDB did not answer');
    expect(output()).not.toContain('hidden');
    expect(output()).not.toContain('server started');
  }, 20_000);
});
