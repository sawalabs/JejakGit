import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import {
  generateCommitWithApiModel,
  maskApiKey,
  maskApiModelConfigForLog,
  redactSecretsFromText,
  testApiModelConnection,
} from '../src/apiModelClient.mjs';

const require = createRequire(import.meta.url);

function startMockAiServer(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const rawBody = Buffer.concat(chunks).toString('utf8');
      let json = null;
      try {
        json = rawBody ? JSON.parse(rawBody) : null;
      } catch {
        json = null;
      }
      await handler(req, res, json);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        url: `http://127.0.0.1:${addr.port}`,
      });
    });
  });
}

const SAMPLE_CONTEXT = {
  source: 'staged',
  branchName: 'feat/ai-models',
  recentCommits: ['feat(settings): add mcp servers'],
  files: [{ path: 'src/apiModelClient.mjs', status: 'A' }],
  diffText: '+++ b/src/apiModelClient.mjs\n+export function testApiModelConnection() {}',
};

test('OpenAI-compatible /models and /chat/completions work and strip think/fences', async (t) => {
  let seenAuth = '';
  let seenModel = '';
  const { server, url } = await startMockAiServer((req, res, body) => {
    seenAuth = req.headers.authorization || '';
    if (req.url === '/v1/models' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'gpt-4o-mini' }, { id: 'llama3.2' }] }));
      return;
    }
    if (req.url === '/v1/chat/completions' && req.method === 'POST') {
      seenModel = body?.model || '';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '<think>analyzing diff</think>\n```text\nfeat(ai): support openai-compatible model endpoints\n```',
              },
            },
          ],
        })
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });
  t.after(() => server.close());

  const cfg = {
    id: 'm1',
    name: 'Local Proxy',
    provider: 'openai-compatible',
    enabled: true,
    baseUrl: `${url}/v1`,
    apiKey: 'sk-test-secret-token-123456',
    modelId: 'gpt-4o-mini',
  };

  const testRes = await testApiModelConnection(cfg);
  assert.deepEqual(testRes.models, ['gpt-4o-mini', 'llama3.2']);
  assert.equal(seenAuth, 'Bearer sk-test-secret-token-123456');

  const genRes = await generateCommitWithApiModel(cfg, {
    context: SAMPLE_CONTEXT,
    styleMode: 'conventional',
  });
  assert.equal(seenModel, 'gpt-4o-mini');
  assert.equal(genRes.message, 'feat(ai): support openai-compatible model endpoints');
  assert.equal(genRes.provider, 'openai-compatible');
});

test('Google Gemini uses x-goog-api-key header (not URL query) and parses generateContent', async (t) => {
  let seenHeaderKey = '';
  let seenUrl = '';
  const { server, url } = await startMockAiServer((req, res) => {
    seenHeaderKey = req.headers['x-goog-api-key'] || '';
    seenUrl = req.url || '';
    if (req.url === '/v1beta/models' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-2.5-flash',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/embedding-001',
              supportedGenerationMethods: ['embedContent'],
            },
          ],
        })
      );
      return;
    }
    if (req.url === '/v1beta/models/gemini-2.5-flash:generateContent' && req.method === 'POST') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: 'feat(ai): add google gemini commit generation' }],
              },
            },
          ],
        })
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });
  t.after(() => server.close());

  const cfg = {
    id: 'gem1',
    name: 'Gemini Flash',
    provider: 'gemini',
    enabled: true,
    baseUrl: url,
    apiKey: 'AIzaSyFakeSecretKeyValue123456789',
    modelId: 'gemini-2.5-flash',
  };

  const testRes = await testApiModelConnection(cfg);
  assert.deepEqual(testRes.models, ['gemini-2.5-flash']);
  assert.equal(seenHeaderKey, 'AIzaSyFakeSecretKeyValue123456789');
  assert.ok(!seenUrl.includes('AIza'));

  const genRes = await generateCommitWithApiModel(cfg, {
    context: SAMPLE_CONTEXT,
    styleMode: 'concise',
  });
  assert.equal(genRes.message, 'feat(ai): add google gemini commit generation');
  assert.ok(!seenUrl.includes('key='));
});

test('Anthropic /v1/models 404 falls back to minimal ping and /v1/messages generates commit', async (t) => {
  let seenApiKey = '';
  let seenVersion = '';
  const { server, url } = await startMockAiServer((req, res, body) => {
    seenApiKey = req.headers['x-api-key'] || '';
    seenVersion = req.headers['anthropic-version'] || '';
    if (req.url === '/v1/models' && req.method === 'GET') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Not found' } }));
      return;
    }
    if (req.url === '/v1/messages' && req.method === 'POST') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      const isPing = body?.max_tokens === 8;
      res.end(
        JSON.stringify({
          content: [
            {
              type: 'text',
              text: isPing ? 'OK' : 'feat(ai): wire anthropic messages api',
            },
          ],
        })
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });
  t.after(() => server.close());

  const cfg = {
    id: 'ant1',
    name: 'Claude Haiku',
    provider: 'anthropic',
    enabled: true,
    baseUrl: url,
    apiKey: 'sk-ant-secret-987654321',
    modelId: 'claude-3-5-haiku-latest',
  };

  const testRes = await testApiModelConnection(cfg);
  assert.deepEqual(testRes.models, ['claude-3-5-haiku-latest']);
  assert.equal(seenApiKey, 'sk-ant-secret-987654321');
  assert.equal(seenVersion, '2023-06-01');

  const genRes = await generateCommitWithApiModel(cfg, {
    context: SAMPLE_CONTEXT,
    styleMode: 'detailed',
  });
  assert.equal(genRes.message, 'feat(ai): wire anthropic messages api');
});

test('Secret masking and error redaction never leak API keys', async (t) => {
  const secret = 'sk-super-secret-leak-check-9999';
  const { server, url } = await startMockAiServer((_req, res) => {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        error: {
          message: `Invalid API key provided: Bearer ${secret} (?key=${secret})`,
        },
      })
    );
  });
  t.after(() => server.close());

  assert.equal(maskApiKey(secret), 'sk-s...9999');
  assert.equal(maskApiKey(''), '');
  const logLine = maskApiModelConfigForLog({
    id: 'x',
    name: 'OpenAI',
    provider: 'openai-compatible',
    enabled: true,
    baseUrl: 'https://api.openai.com/v1?key=AIzaSuperSecretTokenValue123456',
    apiKey: secret,
    modelId: 'gpt-4o-mini',
    customHeaders: { 'X-Custom-Token': secret },
  });
  assert.ok(!logLine.includes(secret));
  assert.ok(!logLine.includes('AIzaSuperSecret'));
  assert.ok(redactSecretsFromText(`token=${secret}`, [secret]).includes('[REDACTED]'));

  await assert.rejects(
    () =>
      testApiModelConnection({
        id: 'x',
        name: 'FailTest',
        provider: 'openai-compatible',
        enabled: true,
        baseUrl: `${url}/v1`,
        apiKey: secret,
        modelId: 'gpt-4o-mini',
      }),
    (err) => {
      assert.ok(!err.message.includes(secret));
      assert.ok(err.message.includes('[REDACTED]'));
      return true;
    }
  );
});

test('DiskStateStore persists apiModels, activeApiModelId, and preferredEngine safely', async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-ai-store-'));
  const bundlePath = path.join(tmpDir, 'store.cjs');
  const stateFile = path.join(tmpDir, 'state.json');
  t.after(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  await build({
    entryPoints: [path.resolve('electron/store.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: bundlePath,
  });

  const { DiskStateStore } = require(bundlePath);
  const store1 = new DiskStateStore(stateFile);
  store1.patchState({
    commitAi: {
      preferredEngine: 'api-model',
      activeApiModelId: 'model-1',
      apiModels: [
        {
          id: 'model-1',
          name: 'OpenAI Mini',
          provider: 'openai-compatible',
          enabled: true,
          baseUrl: 'https://api.openai.com/v1',
          apiKey: 'sk-test-persist-123456',
          modelId: 'gpt-4o-mini',
          temperature: 0.2,
          maxTokens: 512,
        },
      ],
      activeMcpServerId: null,
      mcpServers: [],
      defaultCommitStyle: 'conventional',
      extraSkillRules: '',
      fallbackToLocalSkill: true,
      defaultSignoff: false,
      defaultGpgSign: false,
    },
  });
  await store1.flush();

  const store2 = new DiskStateStore(stateFile);
  const loaded = store2.getState();
  assert.equal(loaded.schemaVersion, 10);
  assert.equal(loaded.commitAi.preferredEngine, 'api-model');
  assert.equal(loaded.commitAi.activeApiModelId, 'model-1');
  assert.equal(loaded.commitAi.apiModels.length, 1);
  assert.equal(loaded.commitAi.apiModels[0].modelId, 'gpt-4o-mini');
  assert.equal(loaded.commitAi.apiModels[0].apiKey, 'sk-test-persist-123456');
});
