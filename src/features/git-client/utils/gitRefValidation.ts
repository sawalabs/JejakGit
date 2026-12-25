/**
 * Validate a Git branch or tag ref name according to git-check-ref-format rules.
 * Returns null if valid, or a concise human-readable error message.
 */
export function validateGitRefName(raw: string): string | null {
  const name = raw.trim();
  if (!name) return 'Name cannot be empty.';
  if (/\s/.test(name)) return 'Name cannot contain whitespace.';
  if (name.startsWith('-') || name.startsWith('/')) {
    return 'Name cannot start with "-" or "/".';
  }
  if (name.endsWith('/') || name.endsWith('.') || name.endsWith('.lock')) {
    return 'Name cannot end with "/", ".", or ".lock".';
  }
  if (name.includes('..') || name.includes('//') || name.includes('@{')) {
    return 'Name cannot contain "..", "//", or "@{".';
  }
  if (/[~^:?*[\\]/.test(name)) {
    return 'Name cannot contain ~, ^, :, ?, *, [, or \\.';
  }
  if (name === '@') return 'Name cannot be "@".';
  return null;
}

export function validateRemoteNameClient(raw: string): string | null {
  const name = raw.trim();
  if (!name) return 'Remote name is required.';
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name.includes('..')) {
    return 'Use letters, numbers, ".", "_", or "-" without spaces.';
  }
  return null;
}

export function validateRemoteUrlClient(raw: string): string | null {
  const url = raw.trim();
  if (!url) return 'Remote URL is required.';
  if (/[\r\n\0]/.test(url) || url.startsWith('-')) {
    return 'Invalid remote URL.';
  }
  const ok =
    /^https?:\/\/\S+$/i.test(url) ||
    /^ssh:\/\/\S+$/i.test(url) ||
    /^file:\/\/\S+$/i.test(url) ||
    /^[A-Za-z0-9._-]+@[A-Za-z0-9._-]+:.+$/.test(url) ||
    /^[A-Za-z]:[\\/]/.test(url) ||
    url.startsWith('/') ||
    url.startsWith('./') ||
    url.startsWith('../');
  if (!ok) {
    return 'Enter https://, ssh://, git@host:org/repo.git, or a valid local path.';
  }
  return null;
}
