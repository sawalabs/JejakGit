import { contextBridge, ipcRenderer } from 'electron';
import type { JejakGitDesktopApi } from './types';

const api: JejakGitDesktopApi = {
  platform: process.platform,
  getState: () => ipcRenderer.invoke('jejakgit:state:get'),
  patchState: (patch) => ipcRenderer.invoke('jejakgit:state:patch', patch),
  updateRepoUiState: (repoPath, patch) =>
    ipcRenderer.invoke('jejakgit:state:updateRepoUi', repoPath, patch),
  recordRecentRepo: (entry) => ipcRenderer.invoke('jejakgit:state:recordRecent', entry),
  removeRecentRepo: (repoPath) => ipcRenderer.invoke('jejakgit:state:removeRecent', repoPath),
  openDirectoryDialog: () => ipcRenderer.invoke('jejakgit:dialog:openDirectory'),
  listDirectory: (dir) => ipcRenderer.invoke('jejakgit:fs:list', dir),
  openRepo: (repoPath) => ipcRenderer.invoke('jejakgit:git:openRepo', repoPath),
  initRepo: (repoPath, branch) => ipcRenderer.invoke('jejakgit:git:initRepo', repoPath, branch),
  cloneRepo: (url, repoPath) => ipcRenderer.invoke('jejakgit:git:cloneRepo', url, repoPath),
  scanWorkspaceRepos: (rootDir, maxDepth) =>
    ipcRenderer.invoke('jejakgit:git:scanWorkspaceRepos', rootDir, maxDepth),
  getRepoState: (repoPath, limit) => ipcRenderer.invoke('jejakgit:git:repoState', repoPath, limit),
  getRepoSummary: (repoPath) => ipcRenderer.invoke('jejakgit:git:repoSummary', repoPath),
  getStatus: (repoPath) => ipcRenderer.invoke('jejakgit:git:status', repoPath),
  getIgnoredFiles: (repoPath) => ipcRenderer.invoke('jejakgit:git:ignoredFiles', repoPath),
  watchRepo: (repoPath) => ipcRenderer.invoke('jejakgit:git:watchRepo', repoPath),
  unwatchRepo: (repoPath) => ipcRenderer.invoke('jejakgit:git:unwatchRepo', repoPath),
  onRepoChanged: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: string | { repoPath: string; reason?: string }) =>
      cb(payload);
    ipcRenderer.on('jejakgit:git:repoChanged', handler);
    return () => {
      ipcRenderer.removeListener('jejakgit:git:repoChanged', handler);
    };
  },
  onWindowFocus: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('jejakgit:window:focus', handler);
    return () => {
      ipcRenderer.removeListener('jejakgit:window:focus', handler);
    };
  },
  onOpenRepo: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, repoPath: string) => {
      if (typeof repoPath === 'string' && repoPath.trim()) {
        cb(repoPath);
      }
    };
    ipcRenderer.on('jejakgit:app:openRepo', handler);
    return () => {
      ipcRenderer.removeListener('jejakgit:app:openRepo', handler);
    };
  },
  getCommitDetails: (repoPath, sha) => ipcRenderer.invoke('jejakgit:git:commitDetails', repoPath, sha),
  getCommitPatch: (repoPath, sha) => ipcRenderer.invoke('jejakgit:git:commitPatch', repoPath, sha),
  getFileDiff: (repoPath, opts) => ipcRenderer.invoke('jejakgit:git:fileDiff', repoPath, opts),
  stageFiles: (repoPath, files) => ipcRenderer.invoke('jejakgit:git:stage', repoPath, files),
  unstageFiles: (repoPath, files) => ipcRenderer.invoke('jejakgit:git:unstage', repoPath, files),
  discardFile: (repoPath, file, isUntracked) =>
    ipcRenderer.invoke('jejakgit:git:discard', repoPath, file, isUntracked),
  discardAllUnstaged: (repoPath) => ipcRenderer.invoke('jejakgit:git:discardAllUnstaged', repoPath),
  resolveConflict: (repoPath, file, strategy) =>
    ipcRenderer.invoke('jejakgit:git:resolveConflict', repoPath, file, strategy),
  getConflictVersions: (repoPath, filePath) =>
    ipcRenderer.invoke('jejakgit:git:conflictVersions', repoPath, filePath),
  saveConflictResolution: (repoPath, filePath, opts) =>
    ipcRenderer.invoke('jejakgit:git:saveConflictResolution', repoPath, filePath, opts),
  runOperationAction: (repoPath, kind, action) =>
    ipcRenderer.invoke('jejakgit:git:operationAction', repoPath, kind, action),
  getReflog: (repoPath, limit) =>
    ipcRenderer.invoke('jejakgit:git:reflog', repoPath, limit),
  getFileHistory: (repoPath, filePath, limit) =>
    ipcRenderer.invoke('jejakgit:git:fileHistory', repoPath, filePath, limit),
  getFileAtRevision: (repoPath, rev, filePath) =>
    ipcRenderer.invoke('jejakgit:git:fileAtRevision', repoPath, rev, filePath),
  restoreFileRevision: (repoPath, rev, filePath) =>
    ipcRenderer.invoke('jejakgit:git:restoreFileRevision', repoPath, rev, filePath),
  getFileBlame: (repoPath, filePath, rev) =>
    ipcRenderer.invoke('jejakgit:git:fileBlame', repoPath, filePath, rev),
  compareRefs: (repoPath, baseRef, targetRef, mode) =>
    ipcRenderer.invoke('jejakgit:git:compareRefs', repoPath, baseRef, targetRef, mode),
  getCompareFileDiff: (repoPath, baseRef, targetRef, filePath, mode) =>
    ipcRenderer.invoke('jejakgit:git:compareFileDiff', repoPath, baseRef, targetRef, filePath, mode),
  prepareInteractiveRebase: (repoPath, baseSha) =>
    ipcRenderer.invoke('jejakgit:git:prepareInteractiveRebase', repoPath, baseSha),
  executeInteractiveRebase: (repoPath, baseSha, plan) =>
    ipcRenderer.invoke('jejakgit:git:executeInteractiveRebase', repoPath, baseSha, plan),
  getCommitRemotes: (repoPath, commitHash) =>
    ipcRenderer.invoke('jejakgit:git:getCommitRemotes', repoPath, commitHash),
  rewordCommit: (repoPath, input) =>
    ipcRenderer.invoke('jejakgit:git:rewordCommit', repoPath, input),
  restoreBackupRef: (repoPath, backupRef, deleteAfter) =>
    ipcRenderer.invoke('jejakgit:git:restoreBackupRef', repoPath, backupRef, deleteAfter),
  deleteBackupRef: (repoPath, backupRef) =>
    ipcRenderer.invoke('jejakgit:git:deleteBackupRef', repoPath, backupRef),
  createCommit: (repoPath, summary, description, amendOrOptions) =>
    ipcRenderer.invoke('jejakgit:git:commit', repoPath, summary, description, amendOrOptions),
  getCommitGenerationContext: (repoPath) =>
    ipcRenderer.invoke('jejakgit:git:commitContext', repoPath),
  discoverMcpTools: (config) => ipcRenderer.invoke('jejakgit:mcp:discoverTools', config),
  generateCommitWithMcp: (config, payload) =>
    ipcRenderer.invoke('jejakgit:mcp:generateCommit', config, payload),
  testApiModel: (config) => ipcRenderer.invoke('jejakgit:ai:testModel', config),
  generateCommitWithApiModel: (config, payload) =>
    ipcRenderer.invoke('jejakgit:ai:generateCommit', config, payload),
  createBranch: (repoPath, name, startPoint, checkout) =>
    ipcRenderer.invoke('jejakgit:git:createBranch', repoPath, name, startPoint, checkout),
  deleteBranch: (repoPath, name, force) =>
    ipcRenderer.invoke('jejakgit:git:deleteBranch', repoPath, name, force),
  renameBranch: (repoPath, oldName, newName) =>
    ipcRenderer.invoke('jejakgit:git:renameBranch', repoPath, oldName, newName),
  deleteRemoteBranch: (repoPath, ref) =>
    ipcRenderer.invoke('jejakgit:git:deleteRemoteBranch', repoPath, ref),
  checkoutRef: (repoPath, ref, isRemote) =>
    ipcRenderer.invoke('jejakgit:git:checkout', repoPath, ref, isRemote),
  createTag: (repoPath, name, target, message) =>
    ipcRenderer.invoke('jejakgit:git:createTag', repoPath, name, target, message),
  deleteTag: (repoPath, name) => ipcRenderer.invoke('jejakgit:git:deleteTag', repoPath, name),
  pushTag: (repoPath, name, remote) =>
    ipcRenderer.invoke('jejakgit:git:pushTag', repoPath, name, remote),
  applyStash: (repoPath, ref, pop) =>
    ipcRenderer.invoke('jejakgit:git:applyStash', repoPath, ref, pop),
  dropStash: (repoPath, ref) => ipcRenderer.invoke('jejakgit:git:dropStash', repoPath, ref),
  showStash: (repoPath, ref) => ipcRenderer.invoke('jejakgit:git:showStash', repoPath, ref),
  applyStashPatch: (repoPath, patch) =>
    ipcRenderer.invoke('jejakgit:git:applyStashPatch', repoPath, patch),
  mergeRef: (repoPath, ref) => ipcRenderer.invoke('jejakgit:git:merge', repoPath, ref),
  rebaseRef: (repoPath, ref) => ipcRenderer.invoke('jejakgit:git:rebase', repoPath, ref),
  cherryPick: (repoPath, sha) => ipcRenderer.invoke('jejakgit:git:cherryPick', repoPath, sha),
  revertCommit: (repoPath, sha) => ipcRenderer.invoke('jejakgit:git:revert', repoPath, sha),
  resetCommit: (repoPath, sha, mode) => ipcRenderer.invoke('jejakgit:git:reset', repoPath, sha, mode),
  checkUndoCommit: (repoPath) => ipcRenderer.invoke('jejakgit:git:checkUndoCommit', repoPath),
  applyHunk: (repoPath, patch, action) =>
    ipcRenderer.invoke('jejakgit:git:applyHunk', repoPath, patch, action),
  fetchRemote: (repoPath, remote, prune, branch) =>
    ipcRenderer.invoke('jejakgit:git:fetchRemote', repoPath, remote, prune, branch),
  pullBranch: (repoPath, remote, branch) =>
    ipcRenderer.invoke('jejakgit:git:pullBranch', repoPath, remote, branch),
  pushBranch: (repoPath, branch, setUpstream, remote) =>
    ipcRenderer.invoke('jejakgit:git:pushBranch', repoPath, branch, setUpstream, remote),
  addRemote: (repoPath, name, url) =>
    ipcRenderer.invoke('jejakgit:git:addRemote', repoPath, name, url),
  setRemoteUrl: (repoPath, name, url) =>
    ipcRenderer.invoke('jejakgit:git:setRemoteUrl', repoPath, name, url),
  removeRemote: (repoPath, name) =>
    ipcRenderer.invoke('jejakgit:git:removeRemote', repoPath, name),
  deleteRemoteTag: (repoPath, name, remote) =>
    ipcRenderer.invoke('jejakgit:git:deleteRemoteTag', repoPath, name, remote),
  stashBranch: (repoPath, name, ref) =>
    ipcRenderer.invoke('jejakgit:git:stashBranch', repoPath, name, ref),
  clearStashes: (repoPath) =>
    ipcRenderer.invoke('jejakgit:git:clearStashes', repoPath),
  updateSubmodule: (repoPath, smPath) =>
    ipcRenderer.invoke('jejakgit:git:updateSubmodule', repoPath, smPath),
  syncSubmodule: (repoPath, smPath) =>
    ipcRenderer.invoke('jejakgit:git:syncSubmodule', repoPath, smPath),
  listWorktrees: (repoPath) => ipcRenderer.invoke('jejakgit:git:listWorktrees', repoPath),
  addWorktree: (repoPath, targetPath, branch, createBranch) =>
    ipcRenderer.invoke('jejakgit:git:addWorktree', repoPath, targetPath, branch, createBranch),
  removeWorktree: (repoPath, targetPath, force) =>
    ipcRenderer.invoke('jejakgit:git:removeWorktree', repoPath, targetPath, force),
  runAction: (repoPath, action, opts) =>
    ipcRenderer.invoke('jejakgit:git:action', repoPath, action, opts),
  addGitignoreRule: (repoPath, pattern) =>
    ipcRenderer.invoke('jejakgit:git:addGitignore', repoPath, pattern),
  removeGitignoreRule: (repoPath, pattern) =>
    ipcRenderer.invoke('jejakgit:git:removeGitignore', repoPath, pattern),
  getRepoIdentity: (repoPath) =>
    ipcRenderer.invoke('jejakgit:git:getIdentity', repoPath),
  setRepoLocalIdentity: (repoPath, name, email) =>
    ipcRenderer.invoke('jejakgit:git:setLocalIdentity', repoPath, name, email),
  detectExternalTools: (customOverrides) => ipcRenderer.invoke('jejakgit:tools:detect', customOverrides),
  openExternalTool: (toolId, targetPath, customOverrides) =>
    ipcRenderer.invoke('jejakgit:tools:open', toolId, targetPath, customOverrides),
  pickWelcomeBackground: () => ipcRenderer.invoke('jejakgit:dialog:pickWelcomeBackground'),
  showNotification: (title, body, tabId) =>
    ipcRenderer.invoke('jejakgit:notify:show', title, body, tabId),
  onNotificationActivateTab: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, tabId: string) => cb(tabId);
    ipcRenderer.on('jejakgit:notification:activateTab', handler);
    return () => {
      ipcRenderer.removeListener('jejakgit:notification:activateTab', handler);
    };
  },
  saveHostAccountToken: (account, plainToken) =>
    ipcRenderer.invoke('jejakgit:host:saveToken', account, plainToken),
  testHostAccount: (account, plainToken) =>
    ipcRenderer.invoke('jejakgit:host:test', account, plainToken),
  fetchHostPullRequests: (remoteUrl, accounts) =>
    ipcRenderer.invoke('jejakgit:host:prs', remoteUrl, accounts),
  autoConnectHostAccounts: () => ipcRenderer.invoke('jejakgit:host:autoConnect'),
  listHostRepos: (accounts) => ipcRenderer.invoke('jejakgit:host:listRepos', accounts),
  createHostPullRequest: (remoteUrl, accounts, input) =>
    ipcRenderer.invoke('jejakgit:host:createPr', remoteUrl, accounts, input),
  checkForUpdates: (feedUrl) => ipcRenderer.invoke('jejakgit:updater:check', feedUrl),
  downloadAndVerifyUpdate: (downloadUrl, expectedSha256, assetName) =>
    ipcRenderer.invoke('jejakgit:updater:download', downloadUrl, expectedSha256, assetName),
  launchInstallerAndQuit: (installerPath) =>
    ipcRenderer.invoke('jejakgit:updater:install', installerPath),
  listSshKeys: () => ipcRenderer.invoke('jejakgit:ssh:listKeys'),
  pickSshKeyFile: () => ipcRenderer.invoke('jejakgit:dialog:pickSshKey'),
  listTerminalShells: () => ipcRenderer.invoke('jejakgit:terminal:shells'),
  createTerminalSession: (opts) => ipcRenderer.invoke('jejakgit:terminal:create', opts),
  executeTerminalCommand: (sessionId, command) =>
    ipcRenderer.invoke('jejakgit:terminal:execute', sessionId, command),
  writeTerminalInput: (sessionId, data) =>
    ipcRenderer.invoke('jejakgit:terminal:write', sessionId, data),
  interruptTerminalSession: (sessionId) =>
    ipcRenderer.invoke('jejakgit:terminal:interrupt', sessionId),
  closeTerminalSession: (sessionId) =>
    ipcRenderer.invoke('jejakgit:terminal:close', sessionId),
  onTerminalData: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: { sessionId: string; data: string }) =>
      cb(payload);
    ipcRenderer.on('jejakgit:terminal:data', handler);
    return () => {
      ipcRenderer.removeListener('jejakgit:terminal:data', handler);
    };
  },
  onTerminalPrompt: (cb) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      payload: { sessionId: string; exitCode: number; cwd: string }
    ) => cb(payload);
    ipcRenderer.on('jejakgit:terminal:prompt', handler);
    return () => {
      ipcRenderer.removeListener('jejakgit:terminal:prompt', handler);
    };
  },
  onTerminalExit: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: { sessionId: string; code: number }) =>
      cb(payload);
    ipcRenderer.on('jejakgit:terminal:exit', handler);
    return () => {
      ipcRenderer.removeListener('jejakgit:terminal:exit', handler);
    };
  },
  copyText: (text) => ipcRenderer.invoke('jejakgit:clipboard:writeText', text),
  openExternal: (url) => ipcRenderer.invoke('jejakgit:shell:openExternal', url),
  showItemInFolder: (targetPath) => ipcRenderer.invoke('jejakgit:shell:showItemInFolder', targetPath),
  openDataFolder: () => ipcRenderer.invoke('jejakgit:shell:openDataFolder'),
};

contextBridge.exposeInMainWorld('jejakGitApi', api);
