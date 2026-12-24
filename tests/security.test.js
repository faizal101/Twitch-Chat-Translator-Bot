import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const tempConfigDir = mkdtempSync(join(tmpdir(), 'twitch-translator-security-'));

test.after(() => {
  rmSync(tempConfigDir, { recursive: true, force: true });
});

function rawRequest(payload) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(3000, '127.0.0.1');
    let data = '';
    socket.setTimeout(3000, () => socket.destroy(new Error('request timed out')));
    socket.on('connect', () => socket.write(payload));
    socket.on('data', (chunk) => (data += chunk));
    socket.on('end', () => resolve(data));
    socket.on('close', () => resolve(data));
    socket.on('error', reject);
  });
}

async function waitForPort() {
  for (let i = 0; i < 50; i++) {
    try {
      await rawRequest('GET /health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n');
      return;
    } catch {
      await delay(100);
    }
  }
  throw new Error('OAuth callback server did not start');
}

test('OAuth callback server survives malformed Host and X-Forwarded-Host headers', { skip: process.platform === 'win32' }, async () => {
  const child = spawn(
    process.execPath,
    ['-e', "import('./dist/authFlow.js').then((m) => m.getOAuthTokenViaFlow()).catch((e) => { console.error(e); process.exit(2); })"],
    {
      env: {
        PATH: process.env.PATH,
        TWITCH_CLIENT_ID: 'test-client',
        TWITCH_CLIENT_SECRET: 'test-secret',
        IGNORE_USERS_DIR: tempConfigDir
      },
      stdio: ['ignore', 'pipe', 'pipe']
    }
  );

  let exitCode = null;
  child.on('exit', (code) => (exitCode = code));

  try {
    await waitForPort();

    await rawRequest('GET /auth/callback HTTP/1.1\r\nHost: a b\r\nConnection: close\r\n\r\n');
    await rawRequest('GET /auth/callback HTTP/1.1\r\nHost: localhost\r\nX-Forwarded-Host: [\r\nConnection: close\r\n\r\n');
    await delay(200);
    assert.equal(exitCode, null, 'process should still be running after malformed requests');

    const response = await rawRequest(
      'GET /auth/callback?code=x&state=wrong HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n'
    );
    assert.match(response, /^HTTP\/1\.1 400/);
  } finally {
    child.kill('SIGKILL');
  }
});

test('saved token and generated encryption key are only readable by the owner', { skip: process.platform === 'win32' }, async () => {
  const child = spawn(
    process.execPath,
    [
      '-e',
      "import('./dist/tokenManager.js').then((m) => m.saveToken({ accessToken: 'a', refreshToken: 'r', scope: [], expiresIn: 3600, obtainmentTimestamp: Date.now() }))"
    ],
    {
      env: { PATH: process.env.PATH, IGNORE_USERS_DIR: tempConfigDir },
      stdio: 'ignore'
    }
  );
  const code = await new Promise((resolve) => child.on('exit', resolve));
  assert.equal(code, 0);

  for (const file of ['bot_config.json', 'encryption-key.txt']) {
    const mode = statSync(join(tempConfigDir, file)).mode & 0o777;
    assert.equal(mode, 0o600, `${file} should have mode 600, got ${mode.toString(8)}`);
  }
});
