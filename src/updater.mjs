function parseSemver(raw) {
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

export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  if (pa.pre.length === 0 && pb.pre.length === 0) return 0;
  if (pa.pre.length === 0) return 1;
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

export async function checkForUpdates(currentVersion, feedUrl) {
  const url = String(feedUrl || '').trim();
  if (!url) {
    return { available: false, currentVersion, latestVersion: currentVersion };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'JejakGit-Updater' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Update check failed (HTTP ${res.status})`);
    const data = await res.json();
    const latestVersion = String(
      data.tag_name ?? data.version ?? data.latestVersion ?? currentVersion
    ).replace(/^v/i, '');

    let downloadUrl = typeof data.downloadUrl === 'string' ? data.downloadUrl : undefined;
    let sha256 = typeof data.sha256 === 'string' ? data.sha256.trim().toLowerCase() : undefined;
    let assetName = typeof data.assetName === 'string' ? data.assetName : undefined;

    if (!downloadUrl && Array.isArray(data.assets)) {
      const exeAsset = data.assets.find((a) => String(a.name || '').toLowerCase().endsWith('.exe'));
      if (exeAsset) {
        downloadUrl = String(exeAsset.browser_download_url || '');
        assetName = String(exeAsset.name || '');
        if (typeof exeAsset.digest === 'string' && exeAsset.digest.startsWith('sha256:')) {
          sha256 = exeAsset.digest.slice(7).trim().toLowerCase();
        }
      }
    }

    return {
      available: compareSemver(latestVersion, currentVersion) > 0,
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
