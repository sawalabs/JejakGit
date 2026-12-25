import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createAppServer } from '../src/server.mjs';

const execFileAsync = promisify(execFile);

test('SSE /api/events streams ready, ignores noisy dirs, and pushes repoChanged on worktree change', async (t) => {
  const repoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-sse-'));
  await execFileAsync('git', ['init', '-b', 'main'], { cwd: repoDir, windowsHide: true });
  await execFileAsync('git', ['config', 'user.name', 'SSE Tester'], { cwd: repoDir, windowsHide: true });
  await execFileAsync('git', ['config', 'user.email', 'sse@jejakgit.dev'], { cwd: repoDir, windowsHide: true });
  await fs.writeFile(path.join(repoDir, 'README.md'), 'hello\n', 'utf8');
  await execFileAsync('git', ['add', '.'], { cwd: repoDir, windowsHide: true });
  await execFileAsync('git', ['commit', '-m', 'chore: init'], { cwd: repoDir, windowsHide: true });

  const server = createAppServer(repoDir);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  let sseReq;
  t.after(async () => {
    try {
      sseReq?.destroy();
    } catch {
      // ignore
    }
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(repoDir, { recursive: true, force: true });
  });

  const events = [];
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for SSE ready')), 5000);
    sseReq = http.get(
      `http://127.0.0.1:${port}/api/events?repo=${encodeURIComponent(repoDir)}`,
      (res) => {
        assert.equal(res.statusCode, 200);
        assert.match(String(res.headers['content-type']), /text\/event-stream/);
        let buf = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          buf += chunk;
          const blocks = buf.split('\n\n');
          buf = blocks.pop() ?? '';
          for (const block of blocks) {
            if (!block.trim() || block.startsWith(':')) continue;
            const eventLine = block.split('\n').find((l) => l.startsWith('event:'));
            const dataLine = block.split('\n').find((l) => l.startsWith('data:'));
            if (eventLine && dataLine) {
              events.push({
                event: eventLine.slice(6).trim(),
                data: JSON.parse(dataLine.slice(5).trim()),
              });
              if (eventLine.includes('ready')) {
                clearTimeout(timer);
                resolve();
              }
            }
          }
        });
        res.on('error', reject);
      }
    );
    sseReq.on('error', reject);
  });

  assert.equal(events[0].event, 'ready');
  assert.equal(events[0].data.watching, true);
  assert.equal(events[0].data.fallbackPolling, false);

  // Write inside ignored node_modules directory -> should NOT emit repoChanged
  const ignoredDir = path.join(repoDir, 'node_modules', 'pkg');
  await fs.mkdir(ignoredDir, { recursive: true });
  await fs.writeFile(path.join(ignoredDir, 'noise.js'), 'module.exports = 1;\n', 'utf8');
  await new Promise((r) => setTimeout(r, 650));
  assert.equal(
    events.some((e) => e.event === 'repoChanged'),
    false,
    'Ignored directory write should not trigger repoChanged'
  );

  // Write real tracked file -> should emit repoChanged
  await fs.writeFile(path.join(repoDir, 'README.md'), 'hello updated\n', 'utf8');
  await new Promise((resolve, reject) => {
    const deadline = Date.now() + 5000;
    const check = () => {
      const hit = events.find((e) => e.event === 'repoChanged');
      if (hit) return resolve(hit);
      if (Date.now() > deadline) return reject(new Error('Timed out waiting for repoChanged'));
      setTimeout(check, 50);
    };
    check();
  });

  const changedEvt = events.find((e) => e.event === 'repoChanged');
  assert.equal(changedEvt.data.reason, 'worktree');
});
