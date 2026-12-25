import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  FolderGit2,
  FolderSearch,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { Button, Input, Modal } from '../../../components/ui';
import type {
  GitIdentityProfile,
  ProjectWorkspace,
  TabGroupColorKey,
} from '../types';
import {
  normalizeRepoPathKey,
  openRealRepo,
  pickNativeFolder,
  scanWorkspaceReposClient,
  type ScannedWorkspaceRepo,
} from '../api/gitApi';
import { TAB_GROUP_COLORS } from '../utils/tabGroupHelpers';

export interface WorkspaceDraftRepo {
  id: string;
  path: string;
  label: string;
  color?: TabGroupColorKey;
}

interface WorkspaceManagerModalProps {
  isOpen: boolean;
  editingWorkspace: ProjectWorkspace | null;
  initialRepos?: WorkspaceDraftRepo[];
  initialName?: string;
  openRepoPaths: string[];
  recentRepos: string[];
  identityProfiles: GitIdentityProfile[];
  onClose: () => void;
  onSave: (data: {
    id?: string;
    name: string;
    color: TabGroupColorKey;
    rootPath?: string | null;
    identityProfileId?: string | null;
    repos: WorkspaceDraftRepo[];
  }) => void;
  onDelete?: (workspaceId: string) => void;
}

const COLOR_KEYS = Object.keys(TAB_GROUP_COLORS) as TabGroupColorKey[];

function makeDraftId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `wsr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function defaultLabelFromPath(repoPath: string): string {
  return repoPath.split(/[\\/]/).filter(Boolean).pop() || repoPath;
}

export const WorkspaceManagerModal: React.FC<WorkspaceManagerModalProps> = ({
  isOpen,
  editingWorkspace,
  initialRepos,
  initialName,
  openRepoPaths,
  recentRepos,
  identityProfiles,
  onClose,
  onSave,
  onDelete,
}) => {
  const [name, setName] = useState('');
  const [color, setColor] = useState<TabGroupColorKey>('indigo');
  const [rootPath, setRootPath] = useState<string | null>(null);
  const [identityProfileId, setIdentityProfileId] = useState<string>('');
  const [repos, setRepos] = useState<WorkspaceDraftRepo[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scannedCandidates, setScannedCandidates] = useState<ScannedWorkspaceRepo[] | null>(null);
  const [selectedScanKeys, setSelectedScanKeys] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setScannedCandidates(null);
    setSelectedScanKeys({});
    if (editingWorkspace) {
      setName(editingWorkspace.name);
      setColor(editingWorkspace.color);
      setRootPath(editingWorkspace.rootPath ?? null);
      setIdentityProfileId(editingWorkspace.identityProfileId ?? '');
      setRepos(editingWorkspace.repos.map((r) => ({ ...r })));
    } else {
      setName(initialName || '');
      setColor('indigo');
      setRootPath(null);
      setIdentityProfileId('');
      setRepos(initialRepos ? initialRepos.map((r) => ({ ...r })) : []);
    }
  }, [editingWorkspace, initialName, initialRepos, isOpen]);

  const existingKeys = useMemo(
    () => new Set(repos.map((r) => normalizeRepoPathKey(r.path))),
    [repos]
  );

  const quickSuggestions = useMemo(() => {
    const merged: string[] = [];
    const seen = new Set<string>(existingKeys);
    for (const p of [...openRepoPaths, ...recentRepos]) {
      const k = normalizeRepoPathKey(p);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      merged.push(p);
      if (merged.length >= 8) break;
    }
    return merged;
  }, [existingKeys, openRepoPaths, recentRepos]);

  const addReposUnique = (entries: Array<{ path: string; label?: string }>) => {
    setRepos((prev) => {
      const seen = new Set(prev.map((r) => normalizeRepoPathKey(r.path)));
      const next = [...prev];
      for (const e of entries) {
        const key = normalizeRepoPathKey(e.path);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        next.push({
          id: makeDraftId(),
          path: e.path,
          label: e.label?.trim() || defaultLabelFromPath(e.path),
        });
      }
      return next;
    });
  };

  const handleScanParentFolder = async () => {
    setErrorMsg(null);
    setScanning(true);
    try {
      const selected = await pickNativeFolder();
      if (!selected) {
        setScanning(false);
        return;
      }
      setRootPath(selected);
      if (!name.trim()) {
        setName(defaultLabelFromPath(selected));
      }
      const found = await scanWorkspaceReposClient(selected, 2);
      if (found.length === 0) {
        setErrorMsg(`No Git repositories found inside "${selected}".`);
        setScannedCandidates(null);
      } else {
        setScannedCandidates(found);
        const sel: Record<string, boolean> = {};
        for (const item of found) {
          sel[normalizeRepoPathKey(item.path)] = true;
        }
        setSelectedScanKeys(sel);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to scan folder');
    } finally {
      setScanning(false);
    }
  };

  const handleApplyScanned = () => {
    if (!scannedCandidates) return;
    const toAdd = scannedCandidates
      .filter((c) => selectedScanKeys[normalizeRepoPathKey(c.path)])
      .map((c) => ({ path: c.path, label: c.name }));
    addReposUnique(toAdd);
    setScannedCandidates(null);
  };

  const handlePickSingleRepo = async () => {
    setErrorMsg(null);
    try {
      const selected = await pickNativeFolder();
      if (!selected) return;
      const res = await openRealRepo(selected);
      addReposUnique([{ path: res.root }]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Selected folder is not a Git repository');
    }
  };

  const moveRepo = (index: number, delta: -1 | 1) => {
    setRepos((prev) => {
      const nextIdx = index + delta;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Please enter a workspace name.');
      return;
    }
    if (repos.length === 0) {
      setErrorMsg('Add at least one repository to the workspace.');
      return;
    }
    onSave({
      id: editingWorkspace?.id,
      name: name.trim(),
      color,
      rootPath,
      identityProfileId: identityProfileId || null,
      repos,
    });
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingWorkspace ? `Edit Workspace — ${editingWorkspace.name}` : 'Create Multi-Stack Workspace'}
      maxWidth={620}
    >
      <form onSubmit={handleSubmit} className="kl-ws-modal-form">
        <div className="kl-ws-modal-row">
          <div style={{ flex: 1 }}>
            <label className="kl-field-label">Workspace Name</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. MyApp Fullstack"
              autoFocus
            />
          </div>

          <div>
            <label className="kl-field-label">Color</label>
            <div className="kl-ws-color-row">
              {COLOR_KEYS.map((ck) => {
                const token = TAB_GROUP_COLORS[ck];
                const active = ck === color;
                return (
                  <button
                    key={ck}
                    type="button"
                    className={`kl-ws-color-swatch${active ? ' active' : ''}`}
                    style={{ background: token.accent }}
                    title={ck}
                    onClick={() => setColor(ck)}
                  >
                    {active && <Check size={11} color="#0F172A" strokeWidth={3} />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {identityProfiles.length > 0 && (
          <div>
            <label className="kl-field-label">Default Git Identity Profile (Optional)</label>
            <select
              className="kl-select"
              value={identityProfileId}
              onChange={(e) => setIdentityProfileId(e.target.value)}
            >
              <option value="">None (use repository local/global git config)</option>
              {identityProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.gitUserName} &lt;{p.gitUserEmail}&gt;)
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="kl-ws-discover-bar">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void handleScanParentFolder()}
            disabled={scanning}
          >
            {scanning ? <Loader2 size={13} className="kl-spin" /> : <FolderSearch size={13} />}
            <span>Scan Parent Folder</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void handlePickSingleRepo()}
          >
            <Plus size={13} />
            <span>Add Repository</span>
          </Button>
          {rootPath && (
            <span className="kl-ws-root-hint" title={rootPath}>
              Root: {rootPath}
            </span>
          )}
        </div>

        {scannedCandidates && (
          <div className="kl-ws-scan-box">
            <div className="kl-ws-scan-hdr">
              <span>Discovered {scannedCandidates.length} Git repositories</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <Button type="button" size="sm" variant="primary" onClick={handleApplyScanned}>
                  Add Selected
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setScannedCandidates(null)}
                >
                  Dismiss
                </Button>
              </div>
            </div>
            <div className="kl-ws-scan-list">
              {scannedCandidates.map((c) => {
                const key = normalizeRepoPathKey(c.path);
                const checked = Boolean(selectedScanKeys[key]);
                return (
                  <label key={c.path} className="kl-ws-scan-item">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setSelectedScanKeys((prev) => ({
                          ...prev,
                          [key]: e.target.checked,
                        }))
                      }
                    />
                    <FolderGit2 size={13} color="var(--accent-text)" />
                    <span className="kl-ws-scan-name">{c.name}</span>
                    {c.branch && <span className="kl-ws-scan-branch">{c.branch}</span>}
                    <span className="kl-ws-scan-path">{c.path}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {quickSuggestions.length > 0 && (
          <div>
            <div className="kl-field-label" style={{ marginBottom: 6 }}>
              Quick Add from Open / Recent Repositories
            </div>
            <div className="kl-ws-quick-chips">
              {quickSuggestions.map((p) => (
                <button
                  key={p}
                  type="button"
                  className="kl-ws-quick-chip"
                  title={p}
                  onClick={() => addReposUnique([{ path: p }])}
                >
                  <Plus size={11} />
                  <span>{defaultLabelFromPath(p)}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="kl-field-label" style={{ marginBottom: 6 }}>
            Spaces in Workspace ({repos.length})
          </div>
          {repos.length === 0 ? (
            <div className="kl-ws-repos-empty">
              No repositories added yet. Use "Scan Parent Folder" or "Add Repository" above.
            </div>
          ) : (
            <div className="kl-ws-repos-list">
              {repos.map((repo, idx) => (
                <div key={repo.id} className="kl-ws-repo-row">
                  <input
                    type="text"
                    className="kl-ws-repo-label-input"
                    value={repo.label}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRepos((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, label: val } : r))
                      );
                    }}
                    placeholder="Stack label"
                    title="Stack display label (e.g. Backend, Frontend)"
                  />
                  <span className="kl-ws-repo-path" title={repo.path}>
                    {repo.path}
                  </span>
                  <div className="kl-ws-repo-btns">
                    <button
                      type="button"
                      className="kl-icon-btn"
                      disabled={idx === 0}
                      title="Move up"
                      onClick={() => moveRepo(idx, -1)}
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      className="kl-icon-btn"
                      disabled={idx === repos.length - 1}
                      title="Move down"
                      onClick={() => moveRepo(idx, 1)}
                    >
                      <ArrowDown size={12} />
                    </button>
                    <button
                      type="button"
                      className="kl-icon-btn"
                      title="Remove from workspace"
                      onClick={() =>
                        setRepos((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {errorMsg && <div className="kl-ws-error">{errorMsg}</div>}

        <div className="kl-ws-modal-footer">
          <div>
            {editingWorkspace && onDelete && (
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => {
                  onDelete(editingWorkspace.id);
                  onClose();
                }}
              >
                Delete Workspace
              </Button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              {editingWorkspace ? 'Save Workspace' : 'Create Workspace'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
};
