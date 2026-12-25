import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import type { CiCheckStatus, GitHostAccount, GitHostProvider, HostPullRequest } from './types';

const execFileAsync = promisify(execFile);

export interface ParsedRemoteRepo {
  host: string;
  owner: string;
  repo: string;
  webUrl: string;
}

export function parseRemoteHostRepo(remoteUrl: string): ParsedRemoteRepo | null {
  const raw = String(remoteUrl || '').trim();
  if (!raw) return null;

  // SSH SCP-style: git@github.com:owner/repo.git
  const scpMatch = raw.match(/^(?:[^@]+@)?([^:]+):(.+?)(?:\.git)?$/);
  if (scpMatch && !raw.includes('://')) {
    const host = scpMatch[1].toLowerCase();
    const parts = scpMatch[2].replace(/^\/+/, '').split('/').filter(Boolean);
    if (parts.length >= 2) {
      const repo = parts[parts.length - 1];
      const owner = parts.slice(0, -1).join('/');
      return {
        host,
        owner,
        repo,
        webUrl: `https://${host}/${owner}/${repo}`,
      };
    }
  }

  try {
    const normalized = raw.startsWith('ssh://') ? raw.replace(/^ssh:\/\//, 'https://') : raw;
    const u = new URL(normalized);
    const host = u.hostname.toLowerCase();
    const cleanPath = u.pathname.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '');
    const parts = cleanPath.split('/').filter(Boolean);
    if (parts.length >= 2) {
      const repo = parts[parts.length - 1];
      const owner = parts.slice(0, -1).join('/');
      const proto = u.protocol === 'http:' ? 'http:' : 'https:';
      return {
        host,
        owner,
        repo,
        webUrl: `${proto}//${u.host}/${owner}/${repo}`,
      };
    }
  } catch {
    return null;
  }
  return null;
}

function defaultBaseUrl(provider: GitHostAccount['provider']): string {
  if (provider === 'gitlab') return 'https://gitlab.com';
  if (provider === 'gitea') return 'https://gitea.com';
  if (provider === 'bitbucket') return 'https://api.bitbucket.org/2.0';
  return 'https://api.github.com';
}

function normalizeApiBase(account: GitHostAccount): string {
  const raw = (account.baseUrl || defaultBaseUrl(account.provider)).trim().replace(/\/+$/, '');
  if (account.provider === 'github' && (raw === 'https://github.com' || raw === 'http://github.com')) {
    return 'https://api.github.com';
  }
  if (account.provider === 'bitbucket') {
    if (
      raw === 'https://bitbucket.org' ||
      raw === 'http://bitbucket.org' ||
      raw === 'https://api.bitbucket.org' ||
      raw === 'http://api.bitbucket.org'
    ) {
      return 'https://api.bitbucket.org/2.0';
    }
  }
  return raw;
}

function bitbucketAuthHeader(token: string): string {
  if (token.includes(':')) {
    return `Basic ${Buffer.from(token, 'utf8').toString('base64')}`;
  }
  return `Bearer ${token}`;
}

async function resolveRealHost(parsedHost: string): Promise<string> {
  if (
    parsedHost === 'github.com' ||
    parsedHost === 'gitlab.com' ||
    parsedHost === 'bitbucket.org' ||
    parsedHost === 'gitea.com'
  ) {
    return parsedHost;
  }
  try {
    const { stdout } = await execFileAsync('ssh', ['-G', parsedHost], {
      windowsHide: true,
      timeout: 1500,
    });
    for (const ln of stdout.split(/\r?\n/)) {
      if (ln.toLowerCase().startsWith('hostname ')) {
        const real = ln.slice(9).trim().toLowerCase();
        if (real) return real;
      }
    }
  } catch {
    // ssh not available or alias not in ~/.ssh/config
  }
  return parsedHost;
}

function hostMatchesAccount(parsedHost: string, account: GitHostAccount): boolean {
  const base = (account.baseUrl || defaultBaseUrl(account.provider)).trim();
  try {
    const h = new URL(base.includes('://') ? base : `https://${base}`).hostname.toLowerCase();
    if (h === 'api.github.com' && (parsedHost === 'github.com' || parsedHost.includes('github'))) return true;
    if (h === 'api.bitbucket.org' && (parsedHost === 'bitbucket.org' || parsedHost.includes('bitbucket'))) return true;
    if (h === 'gitlab.com' && parsedHost.includes('gitlab')) return true;
    if (h === 'gitea.com' && parsedHost.includes('gitea')) return true;
    return h === parsedHost;
  } catch {
    return false;
  }
}

async function requestJsonWithTimeout(
  url: string,
  headers: Record<string, string>,
  method: 'GET' | 'POST' = 'GET',
  body?: unknown
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json', ...headers } : headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${text.slice(0, 180) || res.statusText}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonWithTimeout(url: string, headers: Record<string, string>): Promise<unknown> {
  return requestJsonWithTimeout(url, headers, 'GET');
}

export async function testHostConnection(
  account: GitHostAccount,
  plainToken: string
): Promise<{ username: string }> {
  const token = String(plainToken || '').trim();
  if (!token) throw new Error('Personal Access Token is required');
  const apiBase = normalizeApiBase(account);

  if (account.provider === 'github') {
    const ghApi = apiBase.includes('api.github.com') ? apiBase : `${apiBase}/api/v3`;
    const data = (await fetchJsonWithTimeout(`${ghApi}/user`, {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'JejakGit',
    })) as { login?: string };
    return { username: data.login || 'github-user' };
  }

  if (account.provider === 'gitlab') {
    const data = (await fetchJsonWithTimeout(`${apiBase}/api/v4/user`, {
      'PRIVATE-TOKEN': token,
      'User-Agent': 'JejakGit',
    })) as { username?: string };
    return { username: data.username || 'gitlab-user' };
  }

  if (account.provider === 'bitbucket') {
    const data = (await fetchJsonWithTimeout(`${apiBase}/user`, {
      Authorization: bitbucketAuthHeader(token),
      Accept: 'application/json',
      'User-Agent': 'JejakGit',
    })) as { username?: string; nickname?: string; display_name?: string };
    return {
      username: data.username || data.nickname || data.display_name || 'bitbucket-user',
    };
  }

  const data = (await fetchJsonWithTimeout(`${apiBase}/api/v1/user`, {
    Authorization: `token ${token}`,
    'User-Agent': 'JejakGit',
  })) as { login?: string; username?: string };
  return { username: data.login || data.username || 'gitea-user' };
}

export async function fetchPullRequestsAndChecks(
  remoteUrl: string,
  accounts: GitHostAccount[],
  decryptToken: (encrypted?: string) => string
): Promise<{
  matchedAccountId: string | null;
  hostWebUrl: string | null;
  pullRequests: HostPullRequest[];
  commitChecksBySha: Record<string, CiCheckStatus>;
}> {
  const parsed = parseRemoteHostRepo(remoteUrl);
  if (!parsed) {
    return { matchedAccountId: null, hostWebUrl: null, pullRequests: [], commitChecksBySha: {} };
  }

  const realHost = await resolveRealHost(parsed.host);
  const effectiveWebUrl =
    realHost !== parsed.host
      ? `https://${realHost}/${parsed.owner}/${parsed.repo}`
      : parsed.webUrl;

  const account =
    accounts.find((a) => hostMatchesAccount(realHost, a)) ||
    accounts.find((a) => hostMatchesAccount(parsed.host, a));
  if (!account) {
    return {
      matchedAccountId: null,
      hostWebUrl: effectiveWebUrl,
      pullRequests: [],
      commitChecksBySha: {},
    };
  }

  const token = decryptToken(account.encryptedToken);
  if (!token) {
    return {
      matchedAccountId: account.id,
      hostWebUrl: effectiveWebUrl,
      pullRequests: [],
      commitChecksBySha: {},
    };
  }

  const apiBase = normalizeApiBase(account);
  const pullRequests: HostPullRequest[] = [];
  const commitChecksBySha: Record<string, CiCheckStatus> = {};

  if (account.provider === 'github') {
    const ghApi = apiBase.includes('api.github.com') ? apiBase : `${apiBase}/api/v3`;
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'JejakGit',
    };
    const prsRaw = (await fetchJsonWithTimeout(
      `${ghApi}/repos/${parsed.owner}/${parsed.repo}/pulls?state=open&per_page=25`,
      headers
    )) as Array<{
      id: number;
      number: number;
      title: string;
      draft?: boolean;
      html_url: string;
      user?: { login?: string };
      head?: { ref?: string; sha?: string };
      base?: { ref?: string };
    }>;

    for (const pr of prsRaw.slice(0, 20)) {
      let ciStatus: CiCheckStatus = 'unknown';
      const sha = pr.head?.sha;
      if (sha) {
        try {
          const statusRes = (await fetchJsonWithTimeout(
            `${ghApi}/repos/${parsed.owner}/${parsed.repo}/commits/${sha}/status`,
            headers
          )) as { state?: string };
          if (statusRes.state === 'success') ciStatus = 'success';
          else if (statusRes.state === 'failure' || statusRes.state === 'error') ciStatus = 'failure';
          else if (statusRes.state === 'pending') ciStatus = 'pending';
          if (ciStatus !== 'unknown') commitChecksBySha[sha] = ciStatus;
        } catch {
          // ignore individual status lookup failures
        }
      }
      pullRequests.push({
        id: `gh-${pr.number}`,
        number: pr.number,
        title: pr.title,
        author: pr.user?.login || 'unknown',
        sourceBranch: pr.head?.ref || '',
        targetBranch: pr.base?.ref || '',
        status: pr.draft ? 'draft' : 'open',
        ciStatus,
        url: pr.html_url,
        headSha: sha,
      });
    }
  } else if (account.provider === 'gitlab') {
    const projectPath = encodeURIComponent(`${parsed.owner}/${parsed.repo}`);
    const mrsRaw = (await fetchJsonWithTimeout(
      `${apiBase}/api/v4/projects/${projectPath}/merge_requests?state=opened&per_page=25`,
      {
        'PRIVATE-TOKEN': token,
        'User-Agent': 'JejakGit',
      }
    )) as Array<{
      id: number;
      iid: number;
      title: string;
      draft?: boolean;
      work_in_progress?: boolean;
      web_url: string;
      sha?: string;
      author?: { username?: string };
      source_branch?: string;
      target_branch?: string;
    }>;
    for (const mr of mrsRaw) {
      pullRequests.push({
        id: `gl-${mr.iid}`,
        number: mr.iid,
        title: mr.title,
        author: mr.author?.username || 'unknown',
        sourceBranch: mr.source_branch || '',
        targetBranch: mr.target_branch || '',
        status: mr.draft || mr.work_in_progress ? 'draft' : 'open',
        ciStatus: 'unknown',
        url: mr.web_url,
        headSha: mr.sha,
      });
    }
  } else if (account.provider === 'bitbucket') {
    const res = (await fetchJsonWithTimeout(
      `${apiBase}/repositories/${parsed.owner}/${parsed.repo}/pullrequests?state=OPEN&pagelen=25`,
      {
        Authorization: bitbucketAuthHeader(token),
        Accept: 'application/json',
        'User-Agent': 'JejakGit',
      }
    )) as {
      values?: Array<{
        id: number;
        title: string;
        author?: { display_name?: string; nickname?: string };
        source?: { branch?: { name?: string }; commit?: { hash?: string } };
        destination?: { branch?: { name?: string } };
        links?: { html?: { href?: string } };
      }>;
    };
    for (const pr of res.values || []) {
      pullRequests.push({
        id: `bb-${pr.id}`,
        number: pr.id,
        title: pr.title,
        author: pr.author?.nickname || pr.author?.display_name || 'unknown',
        sourceBranch: pr.source?.branch?.name || '',
        targetBranch: pr.destination?.branch?.name || '',
        status: 'open',
        ciStatus: 'unknown',
        url: pr.links?.html?.href || `${parsed.webUrl}/pull-requests/${pr.id}`,
        headSha: pr.source?.commit?.hash,
      });
    }
  } else {
    const prsRaw = (await fetchJsonWithTimeout(
      `${apiBase}/api/v1/repos/${parsed.owner}/${parsed.repo}/pulls?state=open&limit=25`,
      {
        Authorization: `token ${token}`,
        'User-Agent': 'JejakGit',
      }
    )) as Array<{
      id: number;
      number: number;
      title: string;
      html_url: string;
      user?: { login?: string; username?: string };
      head?: { ref?: string; sha?: string };
      base?: { ref?: string };
    }>;
    for (const pr of prsRaw) {
      pullRequests.push({
        id: `gt-${pr.number}`,
        number: pr.number,
        title: pr.title,
        author: pr.user?.login || pr.user?.username || 'unknown',
        sourceBranch: pr.head?.ref || '',
        targetBranch: pr.base?.ref || '',
        status: 'open',
        ciStatus: 'unknown',
        url: pr.html_url,
        headSha: pr.head?.sha,
      });
    }
  }

  return {
    matchedAccountId: account.id,
    hostWebUrl: effectiveWebUrl,
    pullRequests,
    commitChecksBySha,
  };
}

export interface HostRepoItem {
  id: string;
  name: string;
  fullName: string;
  cloneUrl: string;
  isPrivate: boolean;
  defaultBranch: string;
  provider: GitHostProvider;
  accountName: string;
}

export interface DetectedHostCredential {
  provider: GitHostProvider;
  name: string;
  baseUrl: string;
  token: string;
  username: string;
  source: 'gh-cli' | 'git-credential';
}

async function readGitCredential(host: string): Promise<{ username: string; password: string } | null> {
  return new Promise((resolve) => {
    const child = spawn('git', ['credential', 'fill'], {
      windowsHide: true,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
    });
    let stdout = '';
    const timer = setTimeout(() => {
      child.kill();
      resolve(null);
    }, 3500);
    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve(null);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return resolve(null);
      let username = '';
      let password = '';
      for (const ln of stdout.split(/\r?\n/)) {
        if (ln.startsWith('username=')) username = ln.slice(9).trim();
        else if (ln.startsWith('password=')) password = ln.slice(9).trim();
      }
      if (!password) return resolve(null);
      resolve({ username, password });
    });
    child.stdin.write(`protocol=https\nhost=${host}\n\n`);
    child.stdin.end();
  });
}

export async function detectHostCredentials(): Promise<DetectedHostCredential[]> {
  const candidates: Array<{
    provider: GitHostProvider;
    name: string;
    baseUrl: string;
    token: string;
    source: 'gh-cli' | 'git-credential';
  }> = [];

  // 1. Try GitHub CLI (gh auth token)
  try {
    const { stdout } = await execFileAsync('gh', ['auth', 'token'], {
      windowsHide: true,
      timeout: 3500,
    });
    const tok = stdout.trim();
    if (tok) {
      candidates.push({
        provider: 'github',
        name: 'GitHub',
        baseUrl: 'https://api.github.com',
        token: tok,
        source: 'gh-cli',
      });
    }
  } catch {
    // gh not installed or not logged in
  }

  // 2. Try Git Credential Manager / git credential fill for major hosts
  const hosts: Array<{
    host: string;
    provider: GitHostProvider;
    name: string;
    baseUrl: string;
  }> = [
    { host: 'github.com', provider: 'github', name: 'GitHub', baseUrl: 'https://api.github.com' },
    { host: 'gitlab.com', provider: 'gitlab', name: 'GitLab', baseUrl: 'https://gitlab.com' },
    {
      host: 'bitbucket.org',
      provider: 'bitbucket',
      name: 'Bitbucket',
      baseUrl: 'https://api.bitbucket.org/2.0',
    },
    { host: 'gitea.com', provider: 'gitea', name: 'Gitea', baseUrl: 'https://gitea.com' },
  ];

  const credResults = await Promise.all(
    hosts.map(async (h) => {
      const cred = await readGitCredential(h.host);
      if (!cred) return null;
      const token =
        h.provider === 'bitbucket' && cred.username && !cred.password.includes(':')
          ? `${cred.username}:${cred.password}`
          : cred.password;
      return {
        provider: h.provider,
        name: h.name,
        baseUrl: h.baseUrl,
        token,
        source: 'git-credential' as const,
      };
    })
  );
  for (const r of credResults) {
    if (r) candidates.push(r);
  }

  // Verify each unique candidate against host API
  const verified: DetectedHostCredential[] = [];
  const seenKey = new Set<string>();
  for (const c of candidates) {
    const tempAccount: GitHostAccount = {
      id: 'detect',
      provider: c.provider,
      name: c.name,
      baseUrl: c.baseUrl,
    };
    try {
      const res = await testHostConnection(tempAccount, c.token);
      const dedupeKey = `${c.provider}:${res.username.toLowerCase()}`;
      if (seenKey.has(dedupeKey)) continue;
      seenKey.add(dedupeKey);
      verified.push({
        provider: c.provider,
        name: `${c.name} (${res.username})`,
        baseUrl: c.baseUrl,
        token: c.token,
        username: res.username,
        source: c.source,
      });
    } catch {
      // ignore invalid/expired credentials
    }
  }
  return verified;
}

export async function listHostRepos(
  accounts: GitHostAccount[],
  decryptToken: (encrypted?: string) => string
): Promise<HostRepoItem[]> {
  const results = await Promise.allSettled(
    (accounts || []).map(async (account): Promise<HostRepoItem[]> => {
      const token = decryptToken(account.encryptedToken);
      if (!token) return [];
      const apiBase = normalizeApiBase(account);

      if (account.provider === 'github') {
        const ghApi = apiBase.includes('api.github.com') ? apiBase : `${apiBase}/api/v3`;
        const data = (await fetchJsonWithTimeout(
          `${ghApi}/user/repos?sort=updated&per_page=100`,
          {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'JejakGit',
          }
        )) as Array<{
          id: number;
          name: string;
          full_name: string;
          clone_url: string;
          private?: boolean;
          default_branch?: string;
        }>;
        return data.map((r) => ({
          id: `gh-${r.id}`,
          name: r.name,
          fullName: r.full_name,
          cloneUrl: r.clone_url,
          isPrivate: Boolean(r.private),
          defaultBranch: r.default_branch || 'main',
          provider: 'github',
          accountName: account.name,
        }));
      }

      if (account.provider === 'gitlab') {
        const data = (await fetchJsonWithTimeout(
          `${apiBase}/api/v4/projects?membership=true&order_by=last_activity_at&per_page=100`,
          {
            'PRIVATE-TOKEN': token,
            'User-Agent': 'JejakGit',
          }
        )) as Array<{
          id: number;
          name: string;
          path_with_namespace: string;
          http_url_to_repo: string;
          visibility?: string;
          default_branch?: string;
        }>;
        return data.map((r) => ({
          id: `gl-${r.id}`,
          name: r.name,
          fullName: r.path_with_namespace,
          cloneUrl: r.http_url_to_repo,
          isPrivate: r.visibility !== 'public',
          defaultBranch: r.default_branch || 'main',
          provider: 'gitlab',
          accountName: account.name,
        }));
      }

      if (account.provider === 'bitbucket') {
        const data = (await fetchJsonWithTimeout(
          `${apiBase}/repositories?role=member&pagelen=100`,
          {
            Authorization: bitbucketAuthHeader(token),
            Accept: 'application/json',
            'User-Agent': 'JejakGit',
          }
        )) as {
          values?: Array<{
            uuid?: string;
            name: string;
            full_name: string;
            is_private?: boolean;
            mainbranch?: { name?: string };
            links?: { clone?: Array<{ name: string; href: string }> };
          }>;
        };
        return (data.values || [])
          .map((r) => {
            const httpsClone =
              r.links?.clone?.find((c) => c.name === 'https')?.href ||
              `https://bitbucket.org/${r.full_name}.git`;
            return {
              id: `bb-${r.uuid || r.full_name}`,
              name: r.name,
              fullName: r.full_name,
              cloneUrl: httpsClone,
              isPrivate: Boolean(r.is_private),
              defaultBranch: r.mainbranch?.name || 'main',
              provider: 'bitbucket' as const,
              accountName: account.name,
            };
          });
      }

      const data = (await fetchJsonWithTimeout(`${apiBase}/api/v1/user/repos?limit=50`, {
        Authorization: `token ${token}`,
        'User-Agent': 'JejakGit',
      })) as Array<{
        id: number;
        name: string;
        full_name: string;
        clone_url: string;
        private?: boolean;
        default_branch?: string;
      }>;
      return data.map((r) => ({
        id: `gt-${r.id}`,
        name: r.name,
        fullName: r.full_name,
        cloneUrl: r.clone_url,
        isPrivate: Boolean(r.private),
        defaultBranch: r.default_branch || 'main',
        provider: 'gitea',
        accountName: account.name,
      }));
    })
  );

  const combined: HostRepoItem[] = [];
  for (const r of results) {
    if (r.status === 'fulfilled') combined.push(...r.value);
  }
  return combined;
}

export interface CreatePullRequestInput {
  title: string;
  body?: string;
  sourceBranch: string;
  targetBranch: string;
  draft?: boolean;
}

export async function createHostPullRequest(
  remoteUrl: string,
  accounts: GitHostAccount[],
  decryptToken: (encrypted?: string) => string,
  input: CreatePullRequestInput
): Promise<HostPullRequest> {
  const parsed = parseRemoteHostRepo(remoteUrl);
  if (!parsed) {
    throw new Error('Could not determine host repository from remote URL.');
  }
  const realHost = await resolveRealHost(parsed.host);
  const account =
    accounts.find((a) => hostMatchesAccount(realHost, a)) ||
    accounts.find((a) => hostMatchesAccount(parsed.host, a));
  if (!account) {
    throw new Error('No connected host account matches this repository. Connect in Settings → Integrations.');
  }
  const token = decryptToken(account.encryptedToken);
  if (!token) {
    throw new Error(`Account "${account.name}" has no saved access token.`);
  }

  const title = (input.title || '').trim();
  const sourceBranch = (input.sourceBranch || '').trim();
  const targetBranch = (input.targetBranch || '').trim();
  if (!title || !sourceBranch || !targetBranch) {
    throw new Error('Title, source branch, and target branch are required.');
  }

  const apiBase = normalizeApiBase(account);

  if (account.provider === 'github') {
    const ghApi = apiBase.includes('api.github.com') ? apiBase : `${apiBase}/api/v3`;
    const pr = (await requestJsonWithTimeout(
      `${ghApi}/repos/${parsed.owner}/${parsed.repo}/pulls`,
      {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'JejakGit',
      },
      'POST',
      {
        title,
        body: input.body || '',
        head: sourceBranch,
        base: targetBranch,
        draft: Boolean(input.draft),
      }
    )) as {
      number: number;
      title: string;
      draft?: boolean;
      html_url: string;
      user?: { login?: string };
      head?: { ref?: string; sha?: string };
      base?: { ref?: string };
    };
    return {
      id: `gh-${pr.number}`,
      number: pr.number,
      title: pr.title,
      author: pr.user?.login || account.username || 'me',
      sourceBranch: pr.head?.ref || sourceBranch,
      targetBranch: pr.base?.ref || targetBranch,
      status: pr.draft ? 'draft' : 'open',
      ciStatus: 'unknown',
      url: pr.html_url,
      headSha: pr.head?.sha,
    };
  }

  if (account.provider === 'gitlab') {
    const projectPath = encodeURIComponent(`${parsed.owner}/${parsed.repo}`);
    const mr = (await requestJsonWithTimeout(
      `${apiBase}/api/v4/projects/${projectPath}/merge_requests`,
      {
        'PRIVATE-TOKEN': token,
        'User-Agent': 'JejakGit',
      },
      'POST',
      {
        title: input.draft && !title.startsWith('Draft:') ? `Draft: ${title}` : title,
        description: input.body || '',
        source_branch: sourceBranch,
        target_branch: targetBranch,
      }
    )) as {
      iid: number;
      title: string;
      draft?: boolean;
      web_url: string;
      sha?: string;
      author?: { username?: string };
      source_branch?: string;
      target_branch?: string;
    };
    return {
      id: `gl-${mr.iid}`,
      number: mr.iid,
      title: mr.title,
      author: mr.author?.username || account.username || 'me',
      sourceBranch: mr.source_branch || sourceBranch,
      targetBranch: mr.target_branch || targetBranch,
      status: mr.draft || input.draft ? 'draft' : 'open',
      ciStatus: 'unknown',
      url: mr.web_url,
      headSha: mr.sha,
    };
  }

  if (account.provider === 'bitbucket') {
    const pr = (await requestJsonWithTimeout(
      `${apiBase}/repositories/${parsed.owner}/${parsed.repo}/pullrequests`,
      {
        Authorization: bitbucketAuthHeader(token),
        Accept: 'application/json',
        'User-Agent': 'JejakGit',
      },
      'POST',
      {
        title,
        description: input.body || '',
        source: { branch: { name: sourceBranch } },
        destination: { branch: { name: targetBranch } },
      }
    )) as {
      id: number;
      title: string;
      author?: { display_name?: string; nickname?: string };
      source?: { branch?: { name?: string }; commit?: { hash?: string } };
      destination?: { branch?: { name?: string } };
      links?: { html?: { href?: string } };
    };
    return {
      id: `bb-${pr.id}`,
      number: pr.id,
      title: pr.title,
      author: pr.author?.nickname || pr.author?.display_name || account.username || 'me',
      sourceBranch: pr.source?.branch?.name || sourceBranch,
      targetBranch: pr.destination?.branch?.name || targetBranch,
      status: 'open',
      ciStatus: 'unknown',
      url: pr.links?.html?.href || `https://bitbucket.org/${parsed.owner}/${parsed.repo}/pull-requests/${pr.id}`,
      headSha: pr.source?.commit?.hash,
    };
  }

  const pr = (await requestJsonWithTimeout(
    `${apiBase}/api/v1/repos/${parsed.owner}/${parsed.repo}/pulls`,
    {
      Authorization: `token ${token}`,
      'User-Agent': 'JejakGit',
    },
    'POST',
    {
      title,
      body: input.body || '',
      head: sourceBranch,
      base: targetBranch,
    }
  )) as {
    number: number;
    title: string;
    html_url: string;
    user?: { login?: string; username?: string };
    head?: { ref?: string; sha?: string };
    base?: { ref?: string };
  };
  return {
    id: `gt-${pr.number}`,
    number: pr.number,
    title: pr.title,
    author: pr.user?.login || pr.user?.username || account.username || 'me',
    sourceBranch: pr.head?.ref || sourceBranch,
    targetBranch: pr.base?.ref || targetBranch,
    status: 'open',
    ciStatus: 'unknown',
    url: pr.html_url,
    headSha: pr.head?.sha,
  };
}
