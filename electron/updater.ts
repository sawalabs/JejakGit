import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type { UpdateCheckResult } from './types';

function parseSemver(raw: string): {
  major: number;
  minor: number;
  patch: number;
  pre: string[];
} {
  const clean = String(raw || '').trim().replace(/^v/i, '');
  const [main, prePart] = clean.split('-', 2);
  const nums = main.split('.').map((n) => Number.parseInt(n, 10) || 0);
  return {
    major: nums[0] ?? 0,
    minor: nums[1] ?? 0,
    patch: nums[2] ?? 0,
    pre: prePart ? prePart.split('.') : [],
  };
}

/**
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  if (pa.pre.length === 0 && pb.pre.length === 0) return 0;
  if (pa.pre.length === 0) return 1; // stable > prerelease
  if (pb.pre.length === 0) return -1;

  const len = Math.max(pa.pre.length, pb.pre.length);
  for (let i = 0; i < len; i++) {
    const xa = pa.pre[i];
    const xb = pb.pre[i];
    if (xa === undefined) return -1;
    if (xb === undefined) return 1;
    const na = /^\d+$/.test(xa) ? Number(xa) : null;
    const nb = /^\d+$/.test(xb) ? Number(xb) : null;
    if (na !== null && nb !== null) {
      if (na !== nb) return na > nb ? 1 : -1;
    } else if (na !== null) {
      return -1;
    } else if (nb !== null) {
      return 1;
    } else if (xa !== xb) {
      return xa > xb ? 1 : -1;
    }
  }
  return 0;
}

export async function checkForUpdates(
  currentVersion: string,
  feedUrl: string
): Promise<UpdateCheckResult> {
  const url = String(feedUrl || '').trim();
  if (!url) {
    return {
      available: false,
      currentVersion,
      latestVersion: currentVersion,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'JejakGit-Updater',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Update check failed (HTTP ${res.status})`);
    }
    const data = (await res.json()) as Record<string, unknown>;

    // Support both GitHub Releases API and custom latest.json manifest
    const latestVersion = String(
      data.tag_name ?? data.version ?? data.latestVersion ?? currentVersion
    ).replace(/^v/i, '');

    let downloadUrl = typeof data.downloadUrl === 'string' ? data.downloadUrl : undefined;
    let sha256 = typeof data.sha256 === 'string' ? data.sha256.trim().toLowerCase() : undefined;
    let assetName = typeof data.assetName === 'string' ? data.assetName : undefined;

    if (!downloadUrl && Array.isArray(data.assets)) {
      const exeAsset = (data.assets as Array<Record<string, unknown>>).find((a) =>
        String(a.name || '').toLowerCase().endsWith('.exe')
      );
      if (exeAsset) {
        downloadUrl = String(exeAsset.browser_download_url || '');
        assetName = String(exeAsset.name || '');
        if (typeof exeAsset.digest === 'string' && exeAsset.digest.startsWith('sha256:')) {
          sha256 = exeAsset.digest.slice(7).trim().toLowerCase();
        }
      }
    }

    const available = compareSemver(latestVersion, currentVersion) > 0;
    return {
      available,
      currentVersion,
      latestVersion,
      releaseNotes:
        typeof data.body === 'string'
          ? data.body
          : typeof data.releaseNotes === 'string'
          ? data.releaseNotes
          : undefined,
      downloadUrl,
      sha256,
      assetName,
      publishedAt:
        typeof data.published_at === 'string'
          ? data.published_at
          : typeof data.publishedAt === 'string'
          ? data.publishedAt
          : undefined,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function downloadAndVerifyUpdate(
  downloadUrl: string,
  expectedSha256?: string,
  assetName?: string
): Promise<{ filePath: string; sha256: string }> {
  const safeName = (assetName || 'JejakGit-Setup.exe').replace(/[^a-zA-Z0-9._-]/g, '_');
  const destPath = path.join(os.tmpdir(), safeName);

  const res = await fetch(downloadUrl, {
    headers: { 'User-Agent': 'JejakGit-Updater' },
  });
  if (!res.ok) {
    throw new Error(`Failed to download update (HTTP ${res.status})`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const actualSha = crypto.createHash('sha256').update(buf).digest('hex').toLowerCase();

  if (expectedSha256 && expectedSha256.trim()) {
    const expected = expectedSha256.trim().toLowerCase();
    if (actualSha !== expected) {
      throw new Error(
        `SHA-256 verification failed (expected ${expected.slice(0, 12)}..., got ${actualSha.slice(0, 12)}...). Launch blocked.`
      );
    }
  }

  await fs.writeFile(destPath, buf);
  return { filePath: destPath, sha256: actualSha };
}

export function launchDetachedInstaller(installerPath: string): void {
  const child = spawn(installerPath, [], {
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  child.unref();
}
