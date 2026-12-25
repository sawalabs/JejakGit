import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { createCommit, getCommitGenerationContext } from '../src/gitService.mjs';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);

async function runGit(cwd, args) {
  return execFileAsync('git', args, { cwd, windowsHide: true });
}

test('COMMIT_SKILL and local generator format Conventional Commits cleanly', async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-skill-'));
  const bundlePath = path.join(tmpDir, 'commitSkill.cjs');
  t.after(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  await build({
    entryPoints: [path.resolve('src/skills/commitSkill.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: bundlePath,
  });

  const {
    COMMIT_SKILL,
    combineCommitMessageText,
    parseCommitMessageText,
    cleanGeneratedCommitOutput,
    generateCommitFromSkillLocal,
  } = require(bundlePath);

  assert.equal(COMMIT_SKILL.id, 'jejakgit-commit-skill-v1');
  assert.ok(COMMIT_SKILL.rules.length >= 5);

  const combined = combineCommitMessageText('feat(ui): add commit textbox', '- unify summary and body');
  assert.equal(combined, 'feat(ui): add commit textbox\n\n- unify summary and body');
  assert.deepEqual(parseCommitMessageText(combined), {
    summary: 'feat(ui): add commit textbox',
    description: '- unify summary and body',
  });

  const cleaned = cleanGeneratedCommitOutput('```text\nHere is your commit message:\nfix(nfc): reset reader state\n```');
  assert.equal(cleaned, 'fix(nfc): reset reader state');

  const kotlinCtx = {
    source: 'staged',
    branchName: 'penyaluran-v3-natura',
    recentCommits: ['fix(nfc): reset reader mode on scan'],
    files: [
      { path: 'app/src/main/PenyerahanContainer.kt', status: 'M', additions: 14, deletions: 4 },
    ],
    diffText: 'diff --git a/app/src/main/PenyerahanContainer.kt b/app/src/main/PenyerahanContainer.kt\n+  resetScanner()\n',
  };

  const convMsg = generateCommitFromSkillLocal(kotlinCtx, 'conventional');
  const firstLine = convMsg.split('\n')[0];
  assert.ok(firstLine.length <= 72, `Expected <= 72 chars, got ${firstLine.length}: ${firstLine}`);
  assert.match(firstLine, /^(fix|feat|refactor|chore)\(penyerahan\): /);
  assert.ok(convMsg.includes('\n\n- '), 'Conventional mode should include bullet body');

  const conciseMsg = generateCommitFromSkillLocal(kotlinCtx, 'concise');
  assert.equal(conciseMsg.includes('\n'), false, 'Concise mode should be 1 line only');

  const detailedMsg = generateCommitFromSkillLocal(kotlinCtx, 'detailed', 'Mention Jira ticket NAT-42');
  assert.ok(detailedMsg.includes('- Update PenyerahanContainer.kt (+14/-4)'));
  assert.ok(detailedMsg.includes('- Apply workspace commit rules (staged changes)'));
});

test('gitService createCommit advanced flags and getCommitGenerationContext work end-to-end', async (t) => {
  const repoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-commit-opts-'));
  t.after(async () => {
    await fs.rm(repoDir, { recursive: true, force: true });
  });

  await runGit(repoDir, ['init', '-b', 'main']);
  await runGit(repoDir, ['config', 'user.name', 'Test Engineer']);
  await runGit(repoDir, ['config', 'user.email', 'test@jejakgit.local']);

  const fileA = path.join(repoDir, 'app', 'src', 'PenyerahanContainer.kt');
  await fs.mkdir(path.dirname(fileA), { recursive: true });
  await fs.writeFile(fileA, 'class PenyerahanContainer {\n  fun init() = Unit\n}\n', 'utf8');
  await runGit(repoDir, ['add', '.']);
  await runGit(repoDir, ['commit', '-m', 'chore: initial baseline']);

  // Modify unstaged first -> context should fall back to unstaged
  await fs.writeFile(fileA, 'class PenyerahanContainer {\n  fun init() = true\n}\n', 'utf8');
  const unstagedCtx = await getCommitGenerationContext(repoDir);
  assert.equal(unstagedCtx.source, 'unstaged');
  assert.equal(unstagedCtx.branchName, 'main');
  assert.equal(unstagedCtx.files.length, 1);
  assert.equal(unstagedCtx.files[0].path, 'app/src/PenyerahanContainer.kt');
  assert.ok(unstagedCtx.diffText.includes('+  fun init() = true'));

  // Stage file -> context should switch to staged
  await runGit(repoDir, ['add', 'app/src/PenyerahanContainer.kt']);
  const stagedCtx = await getCommitGenerationContext(repoDir);
  assert.equal(stagedCtx.source, 'staged');
  assert.equal(stagedCtx.files.length, 1);

  // Commit with signoff, noVerify, custom author override, and Co-authored-by trailer
  const commitRes = await createCommit(
    repoDir,
    'fix(penyerahan): initialize container cleanly',
    'Co-authored-by: Pair Dev <pair@jejakgit.local>',
    {
      signoff: true,
      noVerify: true,
      authorOverride: 'Override Author <override@jejakgit.local>',
    }
  );
  assert.equal(typeof commitRes, 'string');
  assert.ok(commitRes.includes('fix(penyerahan): initialize container cleanly'));

  const showRes = await runGit(repoDir, ['show', '--no-patch', '--format=%an<%ae>%n%B', 'HEAD']);
  assert.ok(showRes.stdout.includes('Override Author<override@jejakgit.local>'));
  assert.ok(showRes.stdout.includes('Signed-off-by: Test Engineer <test@jejakgit.local>'));
  assert.ok(showRes.stdout.includes('Co-authored-by: Pair Dev <pair@jejakgit.local>'));

  // Allow empty commit
  const emptyRes = await createCommit(repoDir, 'chore: trigger ci', '', { allowEmpty: true });
  assert.equal(typeof emptyRes, 'string');
  assert.ok(emptyRes.includes('chore: trigger ci'));
});

test('DiskStateStore migrates v3 -> v4 preserving tabGroups and hydrating commitAi', async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-store-v4-'));
  const bundlePath = path.join(tmpDir, 'store.cjs');
  const v3Path = path.join(tmpDir, 'v3-state.json');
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

  await fs.writeFile(
    v3Path,
    JSON.stringify({
      schemaVersion: 3,
      tabGroups: [
        { id: 'grp-1', name: 'Backend', color: 'cyan', collapsed: false, createdAt: '2026-01-01T00:00:00.000Z' },
      ],
      openTabs: [
        { id: 'tab-1', type: 'repo', repoPath: path.join(tmpDir, 'repo-1'), pinned: false, groupId: 'grp-1' },
      ],
      activeTabId: 'tab-1',
    }),
    'utf8'
  );

  const s1 = new DiskStateStore(v3Path);
  const state = s1.getState();
  assert.equal(state.schemaVersion, 10);
  assert.equal(state.tabGroups.length, 1);
  assert.equal(state.tabGroups[0].name, 'Backend');
  assert.equal(state.openTabs[0].groupId, 'grp-1');
  assert.equal(state.commitAi.activeMcpServerId, null);
  assert.deepEqual(state.commitAi.mcpServers, []);
  assert.equal(state.commitAi.defaultCommitStyle, 'conventional');
  assert.equal(state.commitAi.fallbackToLocalSkill, true);

  s1.patchState({
    commitAi: {
      ...state.commitAi,
      activeMcpServerId: 'mcp-test',
      defaultSignoff: true,
      mcpServers: [
        {
          id: 'mcp-test',
          name: 'Local Test MCP',
          enabled: true,
          transport: 'stdio',
          command: 'node',
          args: ['server.js'],
          selectedToolName: 'generate_commit',
        },
      ],
    },
  });
  await s1.flush();

  const s2 = new DiskStateStore(v3Path);
  assert.equal(s2.getState().commitAi.activeMcpServerId, 'mcp-test');
  assert.equal(s2.getState().commitAi.defaultSignoff, true);
  assert.equal(s2.getState().commitAi.mcpServers[0].selectedToolName, 'generate_commit');
});

test('mcpCommitClient masks secrets and runs stdio JSON-RPC discover + generate cleanly', async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-mcp-'));
  const bundlePath = path.join(tmpDir, 'mcpClient.cjs');
  const mockServerPath = path.join(tmpDir, 'mock-mcp-server.mjs');
  t.after(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  await build({
    entryPoints: [path.resolve('electron/mcpCommitClient.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: bundlePath,
  });

  const {
    maskMcpConfigForLog,
    discoverMcpTools,
    generateCommitWithMcp,
  } = require(bundlePath);

  // Secret masking check
  const maskedStdio = maskMcpConfigForLog({
    id: 's1',
    name: 'Test Stdio',
    transport: 'stdio',
    command: 'node',
    args: ['mock.mjs'],
    env: { OPENAI_API_KEY: 'super-secret-value-12345' },
  });
  assert.equal(maskedStdio.includes('super-secret-value-12345'), false);
  assert.ok(maskedStdio.includes('OPENAI_API_KEY'));

  const maskedHttp = maskMcpConfigForLog({
    id: 's2',
    name: 'Test HTTP',
    transport: 'http',
    url: 'http://127.0.0.1:9999/mcp',
    headers: { Authorization: 'Bearer secret-token-xyz' },
  });
  assert.equal(maskedHttp.includes('secret-token-xyz'), false);
  assert.ok(maskedHttp.includes('Authorization'));

  // Mock stdio JSON-RPC MCP server
  await fs.writeFile(
    mockServerPath,
    `import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2024-11-05', serverInfo: { name: 'mock-mcp', version: '1.0.0' }, capabilities: { tools: {} } } }) + '\\n');
  } else if (msg.method === 'tools/list') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { tools: [{ name: 'generate_git_commit', description: 'Generate commit message' }] } }) + '\\n');
  } else if (msg.method === 'tools/call') {
    const branch = msg.params?.arguments?.branchName || 'main';
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0',
      id: msg.id,
      result: { content: [{ type: 'text', text: '\`\`\`\\nfeat(mcp): generate commit on ' + branch + '\\n\\n- invoked ' + msg.params?.name + '\\n\`\`\`' }] }
    }) + '\\n');
  }
});
`,
    'utf8'
  );

  const serverConfig = {
    id: 'mock-1',
    name: 'Mock MCP',
    transport: 'stdio',
    command: process.execPath,
    args: [mockServerPath],
    selectedToolName: 'generate_git_commit',
  };

  const tools = await discoverMcpTools(serverConfig);
  assert.deepEqual(tools, [
    { name: 'generate_git_commit', description: 'Generate commit message' },
  ]);

  const gen = await generateCommitWithMcp(serverConfig, {
    context: {
      source: 'staged',
      branchName: 'feat/mcp-ui',
      recentCommits: [],
      files: [{ path: 'src/App.tsx', status: 'M', additions: 5, deletions: 1 }],
      diffText: '+ const a = 1;',
    },
    styleMode: 'conventional',
    extraSkillRules: 'Always mention UI scope',
  });

  assert.equal(gen.toolName, 'generate_git_commit');
  assert.equal(gen.message, 'feat(mcp): generate commit on feat/mcp-ui\n\n- invoked generate_git_commit');
});
