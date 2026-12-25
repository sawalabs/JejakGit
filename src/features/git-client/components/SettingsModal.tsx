import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Eye,
  EyeOff,
  FolderOpen,
  GitBranch,
  Globe,
  Keyboard,
  Loader2,
  Palette,
  Pencil,
  Plug,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Terminal,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  ApiModelConfig,
  ApiModelProvider,
  CommitAiEngine,
  CommitAiSettings,
  CommitPrefixRule,
  ExternalToolId,
  ExternalToolInfo,
  GitHostAccount,
  GitHostProvider,
  GitIdentityProfile,
  McpServerConfig,
  PersistedAppState,
  TabGroupColorKey,
  UpdateCheckResult,
} from '../../../services/platformAdapter';
import { TAB_GROUP_COLORS, TAB_GROUP_COLOR_KEYS } from '../utils/tabGroupHelpers';
import { platformAdapter } from '../../../services/platformAdapter';
import { JejakGitMark, JejakGitWordmark } from '../../../components/BrandMark';
import { Button, Badge } from '../../../components/ui';
import { COMMIT_SKILL, type CommitStyleMode } from '../../../skills/commitSkill';
import {
  autoConnectHostAccountsClient,
  detectExternalToolsClient,
  discoverMcpToolsClient,
  listSshKeysClient,
  pickSshKeyFileClient,
  saveHostAccountTokenClient,
  testApiModelClient,
  testHostAccountClient,
} from '../api/gitApi';

interface ApiModelPreset {
  key: string;
  label: string;
  name: string;
  provider: ApiModelProvider;
  baseUrl: string;
  modelId: string;
}

const API_MODEL_PRESETS: ApiModelPreset[] = [
  {
    key: 'openai',
    label: 'OpenAI',
    name: 'OpenAI',
    provider: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    modelId: 'gpt-4o-mini',
  },
  {
    key: 'gemini',
    label: 'Gemini',
    name: 'Google Gemini',
    provider: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    modelId: 'gemini-2.5-flash',
  },
  {
    key: 'anthropic',
    label: 'Claude',
    name: 'Anthropic Claude',
    provider: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    modelId: 'claude-3-5-haiku-latest',
  },
  {
    key: 'ollama',
    label: 'Ollama (Local)',
    name: 'Ollama Local',
    provider: 'openai-compatible',
    baseUrl: 'http://localhost:11434/v1',
    modelId: 'llama3.2',
  },
  {
    key: 'openrouter',
    label: 'OpenRouter',
    name: 'OpenRouter',
    provider: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    modelId: 'openai/gpt-4o-mini',
  },
  {
    key: 'custom',
    label: 'Custom',
    name: 'Custom API Model',
    provider: 'openai-compatible',
    baseUrl: 'http://localhost:1234/v1',
    modelId: '',
  },
];

function maskKeyPreview(key?: string): string {
  const raw = String(key || '').trim();
  if (!raw) return 'No API key';
  if (raw.length <= 8) return '•'.repeat(raw.length);
  return `${raw.slice(0, 4)}...${raw.slice(-4)}`;
}

export type SettingsTab = 'ai' | 'profiles' | 'tools' | 'integrations' | 'git' | 'appearance' | 'shortcuts';

interface SettingsModalProps {
  isOpen: boolean;
  isMac: boolean;
  isDesktop: boolean;
  initialTab?: SettingsTab;
  commitAi: CommitAiSettings;
  preferences: PersistedAppState['preferences'];
  identityProfiles: GitIdentityProfile[];
  externalToolsOverrides: Partial<Record<ExternalToolId, string>>;
  hostAccounts: GitHostAccount[];
  repoPath?: string;
  commitPrefixRule?: CommitPrefixRule | null;
  onUpdateCommitPrefixRule?: (rule: CommitPrefixRule) => void;
  onUpdateCommitAi: (next: CommitAiSettings) => void;
  onUpdatePreferences: (next: PersistedAppState['preferences']) => void;
  onUpdateIdentityProfiles: (next: GitIdentityProfile[]) => void;
  onUpdateExternalTools: (next: Partial<Record<ExternalToolId, string>>) => void;
  onUpdateHostAccounts: (next: GitHostAccount[]) => void;
  onCheckForUpdates?: (feedUrl: string) => Promise<void>;
  updateChecking?: boolean;
  updateStatus?: UpdateCheckResult | null;
  onNotify: (msg: string, isError?: boolean) => void;
  onClose: () => void;
}
type AiSubTab = 'models' | 'mcp' | 'rules';

interface KvPair {
  id: string;
  key: string;
  value: string;
}

function recordToPairs(rec?: Record<string, string>): KvPair[] {
  if (!rec) return [];
  return Object.entries(rec).map(([key, value], idx) => ({
    id: `kv-${idx}-${key}`,
    key,
    value,
  }));
}

function pairsToRecord(pairs: KvPair[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of pairs) {
    const k = p.key.trim();
    if (k) out[k] = p.value;
  }
  return out;
}

function parseArgsInput(raw: string): string[] {
  const s = raw.trim();
  if (!s) return [];
  if (s.startsWith('[')) {
    try {
      const arr = JSON.parse(s);
      if (Array.isArray(arr)) return arr.map((x) => String(x));
    } catch {
      // fall through to shell-like split
    }
  }
  const tokens: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    tokens.push(m[1] ?? m[2] ?? m[3]);
  }
  return tokens;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  isMac,
  isDesktop,
  initialTab,
  commitAi,
  preferences,
  identityProfiles,
  externalToolsOverrides,
  hostAccounts,
  repoPath,
  commitPrefixRule,
  onUpdateCommitPrefixRule,
  onUpdateCommitAi,
  onUpdatePreferences,
  onUpdateIdentityProfiles,
  onUpdateExternalTools,
  onUpdateHostAccounts,
  onCheckForUpdates,
  updateChecking = false,
  updateStatus = null,
  onNotify,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('ai');
  const [aiSubTab, setAiSubTab] = useState<AiSubTab>('models');
  const [skillExpanded, setSkillExpanded] = useState(false);
  const [shortcutFilter, setShortcutFilter] = useState('');

  // Add / Edit MCP server form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [srvName, setSrvName] = useState('');
  const [srvTransport, setSrvTransport] = useState<'stdio' | 'http'>('stdio');
  const [srvCommand, setSrvCommand] = useState('npx');
  const [srvArgs, setSrvArgs] = useState('');
  const [srvCwd, setSrvCwd] = useState('');
  const [srvUrl, setSrvUrl] = useState('http://localhost:3333/mcp');
  const [srvEnvPairs, setSrvEnvPairs] = useState<KvPair[]>([]);
  const [srvHeaderPairs, setSrvHeaderPairs] = useState<KvPair[]>([]);
  const [showSecrets, setShowSecrets] = useState(false);
  const [srvSelectedTool, setSrvSelectedTool] = useState('');
  const [discoveredTools, setDiscoveredTools] = useState<
    Array<{ name: string; description?: string }>
  >([]);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [formTestStatus, setFormTestStatus] = useState<{
    ok: boolean;
    msg: string;
  } | null>(null);

  // Add / Edit API Model form state
  const [editingModelId, setEditingModelId] = useState<string | null>(null);
  const [modelFormOpen, setModelFormOpen] = useState(false);
  const [mdlName, setMdlName] = useState('');
  const [mdlProvider, setMdlProvider] = useState<ApiModelProvider>('openai-compatible');
  const [mdlBaseUrl, setMdlBaseUrl] = useState('https://api.openai.com/v1');
  const [mdlApiKey, setMdlApiKey] = useState('');
  const [mdlModelId, setMdlModelId] = useState('gpt-4o-mini');
  const [mdlTemp, setMdlTemp] = useState('0.2');
  const [mdlMaxTokens, setMdlMaxTokens] = useState('512');
  const [showModelKey, setShowModelKey] = useState(false);
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);
  const [testingModelId, setTestingModelId] = useState<string | null>(null);
  const [modelFormTestStatus, setModelFormTestStatus] = useState<{
    ok: boolean;
    msg: string;
  } | null>(null);

  // Profiles & Identity state
  const [profileFormOpen, setProfileFormOpen] = useState(false);
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [profName, setProfName] = useState('');
  const [profGitName, setProfGitName] = useState('');
  const [profGitEmail, setProfGitEmail] = useState('');
  const [profSshKey, setProfSshKey] = useState('');
  const [sshKeys, setSshKeys] = useState<Array<{ name: string; path: string }>>([]);
  const [sshDropdownOpen, setSshDropdownOpen] = useState(false);
  const [profSignCommits, setProfSignCommits] = useState(false);
  const [profColor, setProfColor] = useState<TabGroupColorKey>('emerald');

  useEffect(() => {
    if (!isOpen || !profileFormOpen) return;
    listSshKeysClient()
      .then((keys) => setSshKeys(keys))
      .catch(() => setSshKeys([]));
  }, [isOpen, profileFormOpen]);

  // External Tools state
  const [detectedTools, setDetectedTools] = useState<ExternalToolInfo[]>([]);
  const [toolsLoading, setToolsLoading] = useState(false);
  const [toolOverridesDraft, setToolOverridesDraft] = useState<Partial<Record<ExternalToolId, string>>>({});

  // Host Integrations state
  const [hostFormOpen, setHostFormOpen] = useState(false);
  const [editingHostId, setEditingHostId] = useState<string | null>(null);
  const [hostProvider, setHostProvider] = useState<GitHostProvider>('github');
  const [autoConnectBusy, setAutoConnectBusy] = useState(false);
  const [hostName, setHostName] = useState('GitHub');
  const [hostBaseUrl, setHostBaseUrl] = useState('https://api.github.com');
  const [hostToken, setHostToken] = useState('');
  const [testingHostId, setTestingHostId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    setToolOverridesDraft(externalToolsOverrides || {});
    if (activeTab === 'tools') {
      setToolsLoading(true);
      detectExternalToolsClient(externalToolsOverrides)
        .then((list) => setDetectedTools(list))
        .catch(() => {})
        .finally(() => setToolsLoading(false));
    }
  }, [isOpen, activeTab, externalToolsOverrides]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const mod = isMac ? '⌘' : 'Ctrl';
  const shortcuts = useMemo(
    () => [
      [`${mod}+Enter`, 'Commit Staged Changes'],
      [`${mod}+G / Alt+G`, 'AI Auto-Generate Commit Message'],
      [`${mod}+,`, 'Open Settings'],
      [`${mod}+K / ${mod}+Shift+P`, 'Open Command Palette'],
      [`${mod}+P`, 'Quick Open (Tab, Repo, Branch)'],
      [`${mod}+F`, 'Focus Commit History Filter'],
      [`${mod}+B`, 'Open Branch Switcher'],
      [`${mod}+Shift+S`, 'Stage All Working Directory Files'],
      [`${mod}+T`, 'New Tab'],
      [`${mod}+W`, 'Close Active Tab'],
      [`${mod}+Shift+T`, 'Reopen Closed Tab (Restores Group)'],
      ['Ctrl+Tab / Ctrl+Shift+Tab', 'Next / Previous Tab'],
      [`${mod}+1..9`, 'Jump to Tab 1–8 / Last Tab'],
      ['Alt + Click Group Chip', 'Focus Mode (Expand Only That Group)'],
      [`${mod}+O`, 'Open / Init / Clone Repository'],
      ['F5', 'Refresh Repository'],
      ['j / k or ↑ / ↓', 'Navigate Commits'],
      ['Esc', 'Close Active Modal / Popover'],
    ],
    [mod]
  );

  const filteredShortcuts = useMemo(() => {
    const q = shortcutFilter.trim().toLowerCase();
    if (!q) return shortcuts;
    return shortcuts.filter(
      ([k, d]) => k.toLowerCase().includes(q) || d.toLowerCase().includes(q)
    );
  }, [shortcuts, shortcutFilter]);

  if (!isOpen) return null;

  const openAddForm = () => {
    setEditingId(null);
    setSrvName('');
    setSrvTransport('stdio');
    setSrvCommand('npx');
    setSrvArgs('');
    setSrvCwd('');
    setSrvUrl('http://localhost:3333/mcp');
    setSrvEnvPairs([]);
    setSrvHeaderPairs([]);
    setShowSecrets(false);
    setSrvSelectedTool('');
    setDiscoveredTools([]);
    setFormTestStatus(null);
    setFormOpen(true);
  };

  const openEditForm = (srv: McpServerConfig) => {
    setEditingId(srv.id);
    setSrvName(srv.name);
    setSrvTransport(srv.transport);
    setSrvCommand(srv.command || '');
    setSrvArgs((srv.args || []).join(' '));
    setSrvCwd(srv.cwd || '');
    setSrvUrl(srv.url || 'http://localhost:3333/mcp');
    setSrvEnvPairs(recordToPairs(srv.env));
    setSrvHeaderPairs(recordToPairs(srv.headers));
    setShowSecrets(false);
    setSrvSelectedTool(srv.selectedToolName || '');
    setDiscoveredTools(
      srv.selectedToolName ? [{ name: srv.selectedToolName }] : []
    );
    setFormTestStatus(null);
    setFormOpen(true);
  };

  const buildDraftConfig = (idOverride?: string): McpServerConfig => ({
    id:
      idOverride ||
      editingId ||
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `mcp-${Date.now()}`),
    name: srvName.trim() || 'Commit AI MCP',
    enabled: true,
    transport: srvTransport,
    command: srvTransport === 'stdio' ? srvCommand.trim() : undefined,
    args: srvTransport === 'stdio' ? parseArgsInput(srvArgs) : undefined,
    env: srvTransport === 'stdio' ? pairsToRecord(srvEnvPairs) : undefined,
    cwd: srvTransport === 'stdio' && srvCwd.trim() ? srvCwd.trim() : undefined,
    url: srvTransport === 'http' ? srvUrl.trim() : undefined,
    headers: srvTransport === 'http' ? pairsToRecord(srvHeaderPairs) : undefined,
    selectedToolName: srvSelectedTool.trim() || undefined,
    lastStatus: formTestStatus?.ok
      ? 'ok'
      : formTestStatus && !formTestStatus.ok
      ? 'error'
      : 'untested',
    lastError: formTestStatus && !formTestStatus.ok ? formTestStatus.msg : null,
    lastTestedAt: formTestStatus ? new Date().toISOString() : undefined,
  });

  const handleTestFormConnection = async () => {
    const draft = buildDraftConfig('draft-test');
    setTestingId('draft-test');
    setFormTestStatus(null);
    try {
      const tools = await discoverMcpToolsClient(draft);
      setDiscoveredTools(tools);
      if (!srvSelectedTool && tools.length > 0) {
        const commitTool =
          tools.find((t) => t.name.toLowerCase().includes('commit')) ?? tools[0];
        setSrvSelectedTool(commitTool.name);
      }
      setFormTestStatus({
        ok: true,
        msg: `Connected! Found ${tools.length} tool${tools.length === 1 ? '' : 's'}.`,
      });
    } catch (err) {
      setFormTestStatus({
        ok: false,
        msg: err instanceof Error ? err.message : 'Connection failed',
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleSaveServer = () => {
    const existing = editingId
      ? commitAi.mcpServers.find((s) => s.id === editingId)
      : null;
    const saved = buildDraftConfig(editingId || undefined);
    if (existing) {
      saved.enabled = existing.enabled;
    }
    const nextServers = editingId
      ? commitAi.mcpServers.map((s) => (s.id === editingId ? saved : s))
      : [...commitAi.mcpServers, saved];
    const nextActive =
      commitAi.activeMcpServerId && nextServers.some((s) => s.id === commitAi.activeMcpServerId)
        ? commitAi.activeMcpServerId
        : saved.id;
    onUpdateCommitAi({
      ...commitAi,
      mcpServers: nextServers,
      activeMcpServerId: nextActive,
    });
    setFormOpen(false);
    onNotify(`Saved MCP server "${saved.name}"`);
  };

  const handleTestSavedServer = async (srv: McpServerConfig) => {
    setTestingId(srv.id);
    try {
      const tools = await discoverMcpToolsClient(srv);
      const preferredTool =
        srv.selectedToolName ||
        tools.find((t) => t.name.toLowerCase().includes('commit'))?.name ||
        tools[0]?.name;
      const updated: McpServerConfig = {
        ...srv,
        selectedToolName: preferredTool,
        lastStatus: 'ok',
        lastError: null,
        lastTestedAt: new Date().toISOString(),
      };
      onUpdateCommitAi({
        ...commitAi,
        mcpServers: commitAi.mcpServers.map((s) => (s.id === srv.id ? updated : s)),
      });
      onNotify(`MCP "${srv.name}" ready (${tools.length} tool${tools.length === 1 ? '' : 's'})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection failed';
      const updated: McpServerConfig = {
        ...srv,
        lastStatus: 'error',
        lastError: msg,
        lastTestedAt: new Date().toISOString(),
      };
      onUpdateCommitAi({
        ...commitAi,
        mcpServers: commitAi.mcpServers.map((s) => (s.id === srv.id ? updated : s)),
      });
      onNotify(`MCP "${srv.name}" failed: ${msg}`, true);
    } finally {
      setTestingId(null);
    }
  };

  const apiModels = commitAi.apiModels || [];

  const applyModelPreset = (preset: ApiModelPreset) => {
    setMdlName((prev) => (editingModelId && prev.trim() ? prev : preset.name));
    setMdlProvider(preset.provider);
    setMdlBaseUrl(preset.baseUrl);
    if (preset.modelId) setMdlModelId(preset.modelId);
    setDiscoveredModels([]);
    setModelFormTestStatus(null);
  };

  const openAddModelForm = () => {
    setEditingModelId(null);
    setMdlName('OpenAI');
    setMdlProvider('openai-compatible');
    setMdlBaseUrl('https://api.openai.com/v1');
    setMdlApiKey('');
    setMdlModelId('gpt-4o-mini');
    setMdlTemp('0.2');
    setMdlMaxTokens('512');
    setShowModelKey(false);
    setDiscoveredModels([]);
    setModelFormTestStatus(null);
    setModelFormOpen(true);
  };

  const openEditModelForm = (mdl: ApiModelConfig) => {
    setEditingModelId(mdl.id);
    setMdlName(mdl.name);
    setMdlProvider(mdl.provider);
    setMdlBaseUrl(mdl.baseUrl);
    setMdlApiKey(mdl.apiKey || '');
    setMdlModelId(mdl.modelId);
    setMdlTemp(mdl.temperature !== undefined ? String(mdl.temperature) : '0.2');
    setMdlMaxTokens(mdl.maxTokens !== undefined ? String(mdl.maxTokens) : '512');
    setShowModelKey(false);
    setDiscoveredModels(mdl.modelId ? [mdl.modelId] : []);
    setModelFormTestStatus(null);
    setModelFormOpen(true);
  };

  const buildDraftModelConfig = (idOverride?: string): ApiModelConfig => {
    const tempNum = Number(mdlTemp);
    const maxTokNum = Number(mdlMaxTokens);
    return {
      id:
        idOverride ||
        editingModelId ||
        (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `api-model-${Date.now()}`),
      name: mdlName.trim() || 'API Model',
      provider: mdlProvider,
      enabled: true,
      baseUrl: mdlBaseUrl.trim(),
      apiKey: mdlApiKey.trim() || undefined,
      modelId: mdlModelId.trim(),
      temperature: Number.isFinite(tempNum) ? Math.max(0, Math.min(2, tempNum)) : 0.2,
      maxTokens: Number.isFinite(maxTokNum)
        ? Math.max(64, Math.min(16384, Math.round(maxTokNum)))
        : 512,
      lastStatus: modelFormTestStatus?.ok
        ? 'ok'
        : modelFormTestStatus && !modelFormTestStatus.ok
        ? 'error'
        : 'untested',
      lastError: modelFormTestStatus && !modelFormTestStatus.ok ? modelFormTestStatus.msg : null,
      lastTestedAt: modelFormTestStatus ? new Date().toISOString() : undefined,
    };
  };

  const handleTestFormModel = async () => {
    const draft = buildDraftModelConfig('draft-model-test');
    setTestingModelId('draft-model-test');
    setModelFormTestStatus(null);
    try {
      const res = await testApiModelClient(draft);
      setDiscoveredModels(res.models);
      if (!mdlModelId.trim() && res.models.length > 0) {
        setMdlModelId(res.models[0]);
      }
      setModelFormTestStatus({
        ok: true,
        msg: `Connected in ${res.latencyMs}ms! Found ${res.models.length} model${
          res.models.length === 1 ? '' : 's'
        }.`,
      });
    } catch (err) {
      setModelFormTestStatus({
        ok: false,
        msg: err instanceof Error ? err.message : 'Model connection failed',
      });
    } finally {
      setTestingModelId(null);
    }
  };

  const handleSaveModel = () => {
    const existing = editingModelId ? apiModels.find((m) => m.id === editingModelId) : null;
    const saved = buildDraftModelConfig(editingModelId || undefined);
    if (!saved.modelId) {
      setModelFormTestStatus({
        ok: false,
        msg: 'Please enter a Model ID (or test connection to pick one).',
      });
      return;
    }
    if (existing) {
      saved.enabled = existing.enabled;
    }
    const nextModels = editingModelId
      ? apiModels.map((m) => (m.id === editingModelId ? saved : m))
      : [...apiModels, saved];
    const nextActive =
      commitAi.activeApiModelId && nextModels.some((m) => m.id === commitAi.activeApiModelId)
        ? commitAi.activeApiModelId
        : saved.id;
    onUpdateCommitAi({
      ...commitAi,
      apiModels: nextModels,
      activeApiModelId: nextActive,
    });
    setModelFormOpen(false);
    onNotify(`Saved API model "${saved.name}"`);
  };

  const handleTestSavedModel = async (mdl: ApiModelConfig) => {
    setTestingModelId(mdl.id);
    try {
      const res = await testApiModelClient(mdl);
      const updated: ApiModelConfig = {
        ...mdl,
        modelId: mdl.modelId || res.models[0] || '',
        lastStatus: 'ok',
        lastError: null,
        lastTestedAt: new Date().toISOString(),
      };
      onUpdateCommitAi({
        ...commitAi,
        apiModels: apiModels.map((m) => (m.id === mdl.id ? updated : m)),
      });
      onNotify(
        `Model "${mdl.name}" ready (${res.latencyMs}ms, ${res.models.length} model${
          res.models.length === 1 ? '' : 's'
        })`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Model connection failed';
      const updated: ApiModelConfig = {
        ...mdl,
        lastStatus: 'error',
        lastError: msg,
        lastTestedAt: new Date().toISOString(),
      };
      onUpdateCommitAi({
        ...commitAi,
        apiModels: apiModels.map((m) => (m.id === mdl.id ? updated : m)),
      });
      onNotify(`Model "${mdl.name}" failed: ${msg}`, true);
    } finally {
      setTestingModelId(null);
    }
  };

  return (
    <div className="kl-modal-backdrop" onClick={onClose}>
      <div
        className="kl-modal kl-settings-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
      >
        <div className="kl-modal-hdr">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Settings size={16} color="var(--accent-text)" />
            <span>JejakGit Settings</span>
          </div>
          <button type="button" className="kl-icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="kl-settings-shell">
          {/* Left Settings Nav */}
          <nav className="kl-settings-nav" aria-label="Settings categories">
            <button
              type="button"
              className={`kl-settings-nav-item${activeTab === 'ai' ? ' active' : ''}`}
              onClick={() => setActiveTab('ai')}
            >
              <Sparkles size={14} />
              <span>AI &amp; MCP Commit</span>
            </button>
            <button
              type="button"
              className={`kl-settings-nav-item${activeTab === 'profiles' ? ' active' : ''}`}
              onClick={() => setActiveTab('profiles')}
            >
              <UserCheck size={14} />
              <span>Profiles &amp; Identity</span>
            </button>
            <button
              type="button"
              className={`kl-settings-nav-item${activeTab === 'tools' ? ' active' : ''}`}
              onClick={() => setActiveTab('tools')}
            >
              <Terminal size={14} />
              <span>External Tools</span>
            </button>
            <button
              type="button"
              className={`kl-settings-nav-item${activeTab === 'integrations' ? ' active' : ''}`}
              onClick={() => setActiveTab('integrations')}
            >
              <Globe size={14} />
              <span>Integrations</span>
            </button>
            <button
              type="button"
              className={`kl-settings-nav-item${activeTab === 'git' ? ' active' : ''}`}
              onClick={() => setActiveTab('git')}
            >
              <GitBranch size={14} />
              <span>Git &amp; Workspace</span>
            </button>
            <button
              type="button"
              className={`kl-settings-nav-item${activeTab === 'appearance' ? ' active' : ''}`}
              onClick={() => setActiveTab('appearance')}
            >
              <Palette size={14} />
              <span>Appearance</span>
            </button>
            <button
              type="button"
              className={`kl-settings-nav-item${activeTab === 'shortcuts' ? ' active' : ''}`}
              onClick={() => setActiveTab('shortcuts')}
            >
              <Keyboard size={14} />
              <span>Shortcuts</span>
            </button>

            <div className="kl-settings-nav-footer">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <JejakGitMark variant="app" size={24} />
                <div style={{ minWidth: 0 }}>
                  <JejakGitWordmark fontSize={12} />
                  <div style={{ fontSize: 10, color: 'var(--text-muted, #5D7069)', marginTop: 1 }}>
                    v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.1.0-alpha.1'}
                  </div>
                </div>
              </div>
              {isDesktop && (
                <button
                  type="button"
                  className="kl-wip-hdr-btn"
                  style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}
                  onClick={async () => {
                    try {
                      const dir = await platformAdapter.openDataFolder();
                      if (dir) onNotify(`Opened data folder: ${dir}`);
                    } catch (err) {
                      onNotify(
                        err instanceof Error ? err.message : 'Failed to open data folder',
                        true
                      );
                    }
                  }}
                >
                  <FolderOpen size={11} />
                  <span>Data Folder</span>
                </button>
              )}
            </div>
          </nav>

          {/* Right Settings Content */}
          <div className="kl-settings-content">
            {activeTab === 'ai' && (
              <div className="kl-settings-pane">
                {/* Compact Engine & Style Bar */}
                <div className="kl-ai-top-grid">
                  <label className="kl-mcp-field">
                    <span>AI Engine</span>
                    <select
                      aria-label="AI Generation Engine"
                      className="kl-chip-select"
                      style={{ height: 30 }}
                      value={commitAi.preferredEngine ?? 'auto'}
                      onChange={(e) =>
                        onUpdateCommitAi({
                          ...commitAi,
                          preferredEngine: e.target.value as CommitAiEngine,
                        })
                      }
                    >
                      <option value="auto">Auto (Model → MCP → Built-in)</option>
                      <option value="api-model">API Model First</option>
                      <option value="mcp">MCP Server First</option>
                      <option value="local">Built-in Skill Only</option>
                    </select>
                  </label>

                  <label className="kl-mcp-field">
                    <span>Commit Style</span>
                    <select
                      aria-label="Default Commit Style"
                      className="kl-chip-select"
                      style={{ height: 30 }}
                      value={commitAi.defaultCommitStyle}
                      onChange={(e) =>
                        onUpdateCommitAi({
                          ...commitAi,
                          defaultCommitStyle: e.target.value as CommitStyleMode,
                        })
                      }
                    >
                      <option value="conventional">Conventional</option>
                      <option value="concise">Concise (1-line)</option>
                      <option value="detailed">Detailed (bullets)</option>
                    </select>
                  </label>
                </div>

                {/* Quiet Sub-Tabs */}
                <div className="kl-seg-tabs" role="tablist" aria-label="AI Commit sections">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={aiSubTab === 'models'}
                    className={`kl-seg-tab${aiSubTab === 'models' ? ' active' : ''}`}
                    onClick={() => setAiSubTab('models')}
                  >
                    <Sparkles size={12} />
                    <span>API Models ({apiModels.length})</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={aiSubTab === 'mcp'}
                    className={`kl-seg-tab${aiSubTab === 'mcp' ? ' active' : ''}`}
                    onClick={() => setAiSubTab('mcp')}
                  >
                    <Plug size={12} />
                    <span>MCP ({commitAi.mcpServers.length})</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={aiSubTab === 'rules'}
                    className={`kl-seg-tab${aiSubTab === 'rules' ? ' active' : ''}`}
                    onClick={() => setAiSubTab('rules')}
                  >
                    <Cpu size={12} />
                    <span>Rules &amp; Fallback</span>
                  </button>
                </div>

                {aiSubTab === 'models' && (
                  <>
                <div className="kl-settings-sec-hdr" style={{ alignItems: 'center' }}>
                  <h3 className="kl-settings-h3">API Model Connections</h3>
                  <button
                    type="button"
                    className="kl-btn-primary"
                    style={{ padding: '5px 10px', fontSize: 11.5, flexShrink: 0 }}
                    onClick={openAddModelForm}
                  >
                    <Plus size={13} />
                    <span>Add Model API</span>
                  </button>
                </div>

                {apiModels.length === 0 && !modelFormOpen ? (
                  <div className="kl-settings-empty-compact">
                    <Sparkles size={14} color="var(--text-muted)" />
                    <span>No API models configured.</span>
                  </div>
                ) : (
                  <div className="kl-mcp-list">
                    {apiModels.map((mdl) => {
                      const isActive = commitAi.activeApiModelId === mdl.id;
                      const isTesting = testingModelId === mdl.id;
                      return (
                        <div
                          key={mdl.id}
                          className={`kl-mcp-card${isActive && mdl.enabled ? ' active' : ''}`}
                        >
                          <div className="kl-mcp-card-top">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                              <span
                                className={`kl-mcp-status-dot ${mdl.lastStatus || 'untested'}`}
                                title={
                                  mdl.lastStatus === 'ok'
                                    ? 'Connected'
                                    : mdl.lastStatus === 'error'
                                    ? mdl.lastError || 'Connection error'
                                    : 'Untested'
                                }
                              />
                              <span className="kl-mcp-name" title={`${mdl.name} (${mdl.provider})`}>
                                {mdl.name}
                              </span>
                              {(mdl.modelId || mdl.provider) && (
                                <Badge variant="incoming" title={mdl.provider}>
                                  {mdl.modelId || mdl.provider}
                                </Badge>
                              )}
                              {isActive && mdl.enabled && <Badge variant="emerald">Active</Badge>}
                              {!mdl.enabled && <Badge variant="neutral">Disabled</Badge>}
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                              <button
                                type="button"
                                className="kl-wip-hdr-btn"
                                disabled={isTesting}
                                onClick={() => void handleTestSavedModel(mdl)}
                                title="Test endpoint & list available models"
                              >
                                {isTesting ? (
                                  <Loader2 size={11} className="kl-spin" />
                                ) : (
                                  'Test'
                                )}
                              </button>
                              {(!isActive || !mdl.enabled) && (
                                <button
                                  type="button"
                                  className="kl-wip-hdr-btn"
                                  onClick={() =>
                                    onUpdateCommitAi({
                                      ...commitAi,
                                      activeApiModelId: mdl.id,
                                      apiModels: apiModels.map((m) =>
                                        m.id === mdl.id ? { ...m, enabled: true } : m
                                      ),
                                    })
                                  }
                                >
                                  Use
                                </button>
                              )}
                              <button
                                type="button"
                                className="kl-wip-hdr-btn"
                                onClick={() =>
                                  onUpdateCommitAi({
                                    ...commitAi,
                                    apiModels: apiModels.map((m) =>
                                      m.id === mdl.id ? { ...m, enabled: !m.enabled } : m
                                    ),
                                  })
                                }
                                title={mdl.enabled ? 'Disable model' : 'Enable model'}
                              >
                                {mdl.enabled ? 'Disable' : 'Enable'}
                              </button>
                              <button
                                type="button"
                                className="kl-icon-btn"
                                style={{ width: 22, height: 22 }}
                                title="Edit model connection"
                                onClick={() => openEditModelForm(mdl)}
                              >
                                <Pencil size={12} />
                              </button>
                              <button
                                type="button"
                                className="kl-icon-btn"
                                style={{ width: 22, height: 22, color: '#F87171' }}
                                title="Delete model connection"
                                onClick={() => {
                                  const next = apiModels.filter((m) => m.id !== mdl.id);
                                  onUpdateCommitAi({
                                    ...commitAi,
                                    apiModels: next,
                                    activeApiModelId:
                                      commitAi.activeApiModelId === mdl.id
                                        ? next[0]?.id ?? null
                                        : commitAi.activeApiModelId,
                                  });
                                }}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>

                          <div className="kl-mcp-preview">
                            {mdl.baseUrl || '(default endpoint)'} · {maskKeyPreview(mdl.apiKey)}
                          </div>
                          {mdl.lastError && <div className="kl-mcp-err">{mdl.lastError}</div>}
                        </div>
                      );
                    })}
                  </div>
                )}

                {modelFormOpen && (
                  <div className="kl-mcp-form">
                    <div className="kl-mcp-form-hdr">
                      <span>{editingModelId ? 'Edit API Model' : 'Add API Model'}</span>
                      <button
                        type="button"
                        className="kl-icon-btn"
                        style={{ width: 20, height: 20 }}
                        onClick={() => setModelFormOpen(false)}
                      >
                        <X size={12} />
                      </button>
                    </div>

                    <div className="kl-ai-preset-row">
                      <span style={{ fontSize: 11, color: '#64748B', marginRight: 2 }}>
                        Preset:
                      </span>
                      {API_MODEL_PRESETS.map((preset) => (
                        <button
                          key={preset.key}
                          type="button"
                          className="kl-ai-preset-btn"
                          onClick={() => applyModelPreset(preset)}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    <div className="kl-mcp-form-grid">
                      <label className="kl-mcp-field">
                        <span>Connection Name</span>
                        <input
                          type="text"
                          className="kl-input"
                          style={{ height: 30, fontSize: 12 }}
                          placeholder="e.g. OpenAI Mini / Local Ollama"
                          value={mdlName}
                          onChange={(e) => setMdlName(e.target.value)}
                        />
                      </label>

                      <label className="kl-mcp-field">
                        <span>Provider Type</span>
                        <select
                          className="kl-chip-select"
                          style={{ height: 30 }}
                          value={mdlProvider}
                          onChange={(e) => {
                            const next = e.target.value as ApiModelProvider;
                            setMdlProvider(next);
                            if (next === 'gemini' && (!mdlBaseUrl || mdlBaseUrl.includes('openai') || mdlBaseUrl.includes('anthropic'))) {
                              setMdlBaseUrl('https://generativelanguage.googleapis.com');
                              if (!mdlModelId || mdlModelId.startsWith('gpt-') || mdlModelId.startsWith('claude-')) {
                                setMdlModelId('gemini-2.5-flash');
                              }
                            } else if (next === 'anthropic' && (!mdlBaseUrl || mdlBaseUrl.includes('openai') || mdlBaseUrl.includes('googleapis'))) {
                              setMdlBaseUrl('https://api.anthropic.com');
                              if (!mdlModelId || mdlModelId.startsWith('gpt-') || mdlModelId.startsWith('gemini-')) {
                                setMdlModelId('claude-3-5-haiku-latest');
                              }
                            } else if (next === 'openai-compatible' && (!mdlBaseUrl || mdlBaseUrl.includes('googleapis') || mdlBaseUrl.includes('anthropic'))) {
                              setMdlBaseUrl('https://api.openai.com/v1');
                            }
                          }}
                        >
                          <option value="openai-compatible">OpenAI / Compatible (Ollama, OpenRouter)</option>
                          <option value="gemini">Google Gemini</option>
                          <option value="anthropic">Anthropic Claude</option>
                        </select>
                      </label>
                    </div>

                    <div className="kl-mcp-form-grid">
                      <label className="kl-mcp-field">
                        <span>Base URL</span>
                        <input
                          type="url"
                          className="kl-input"
                          style={{ height: 30, fontSize: 12 }}
                          placeholder="https://api.openai.com/v1"
                          value={mdlBaseUrl}
                          onChange={(e) => setMdlBaseUrl(e.target.value)}
                        />
                      </label>

                      <label className="kl-mcp-field">
                        <span>
                          API Key{' '}
                          {mdlProvider === 'openai-compatible'
                            ? '(optional for local Ollama)'
                            : '(required)'}
                        </span>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <input
                            type={showModelKey ? 'text' : 'password'}
                            className="kl-input"
                            style={{ height: 30, fontSize: 12, flex: 1 }}
                            placeholder="sk-... / AIza... / sk-ant-..."
                            value={mdlApiKey}
                            onChange={(e) => setMdlApiKey(e.target.value)}
                          />
                          <button
                            type="button"
                            className="kl-wip-hdr-btn"
                            style={{ height: 30, padding: '0 8px' }}
                            onClick={() => setShowModelKey((v) => !v)}
                            title={showModelKey ? 'Hide API key' : 'Show API key'}
                          >
                            {showModelKey ? <EyeOff size={12} /> : <Eye size={12} />}
                          </button>
                        </div>
                      </label>
                    </div>

                    <div className="kl-mcp-form-grid">
                      <label className="kl-mcp-field">
                        <span>Model ID</span>
                        <input
                          type="text"
                          className="kl-input"
                          style={{ height: 30, fontSize: 12 }}
                          placeholder="gpt-4o-mini / gemini-2.5-flash / llama3.2"
                          value={mdlModelId}
                          onChange={(e) => setMdlModelId(e.target.value)}
                        />
                      </label>

                      <div className="kl-mcp-form-grid" style={{ gap: 8 }}>
                        <label className="kl-mcp-field">
                          <span>Temperature</span>
                          <input
                            type="number"
                            min={0}
                            max={2}
                            step={0.1}
                            className="kl-input"
                            style={{ height: 30, fontSize: 12 }}
                            value={mdlTemp}
                            onChange={(e) => setMdlTemp(e.target.value)}
                          />
                        </label>
                        <label className="kl-mcp-field">
                          <span>Max Tokens</span>
                          <input
                            type="number"
                            min={64}
                            max={16384}
                            step={64}
                            className="kl-input"
                            style={{ height: 30, fontSize: 12 }}
                            value={mdlMaxTokens}
                            onChange={(e) => setMdlMaxTokens(e.target.value)}
                          />
                        </label>
                      </div>
                    </div>

                    <div className="kl-mcp-discover-row">
                      <button
                        type="button"
                        className="kl-btn-secondary"
                        style={{ padding: '5px 10px', fontSize: 11.5 }}
                        disabled={testingModelId === 'draft-model-test'}
                        onClick={() => void handleTestFormModel()}
                      >
                        {testingModelId === 'draft-model-test' ? (
                          <Loader2 size={12} className="kl-spin" />
                        ) : (
                          <Plug size={12} />
                        )}
                        <span>Test &amp; Fetch Models</span>
                      </button>

                      {discoveredModels.length > 0 && (
                        <select
                          aria-label="Pick discovered model"
                          className="kl-chip-select"
                          style={{ flex: 1, height: 28 }}
                          value={discoveredModels.includes(mdlModelId) ? mdlModelId : ''}
                          onChange={(e) => {
                            if (e.target.value) setMdlModelId(e.target.value);
                          }}
                        >
                          <option value="">Select fetched model ({discoveredModels.length})...</option>
                          {discoveredModels.map((id) => (
                            <option key={id} value={id}>
                              {id}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {modelFormTestStatus && (
                      <div
                        className={modelFormTestStatus.ok ? 'kl-mcp-ok-banner' : 'kl-error-banner'}
                        style={{ fontSize: 11.5 }}
                      >
                        {modelFormTestStatus.ok ? (
                          <CheckCircle2 size={13} color="#4ADE80" />
                        ) : (
                          <ShieldAlert size={13} color="#F87171" />
                        )}
                        <span>{modelFormTestStatus.msg}</span>
                      </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                      <button
                        type="button"
                        className="kl-btn-secondary"
                        onClick={() => setModelFormOpen(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="kl-btn-primary"
                        onClick={handleSaveModel}
                      >
                        Save Model
                      </button>
                    </div>
                  </div>
                )}
                  </>
                )}

                {aiSubTab === 'mcp' && (
                  <>
                <div className="kl-settings-sec-hdr" style={{ alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <h3 className="kl-settings-h3">MCP Servers</h3>
                    {!isDesktop && <span className="kl-mcp-pill">Desktop mode only</span>}
                  </div>
                  <button
                    type="button"
                    className="kl-btn-primary"
                    style={{ padding: '5px 10px', fontSize: 11.5, flexShrink: 0 }}
                    onClick={openAddForm}
                  >
                    <Plus size={13} />
                    <span>Add MCP Server</span>
                  </button>
                </div>

                {/* MCP Server List */}
                {commitAi.mcpServers.length === 0 && !formOpen ? (
                  <div className="kl-settings-empty-compact">
                    <Plug size={14} color="var(--text-muted)" />
                    <span>No MCP servers configured.</span>
                  </div>
                ) : (
                  <div className="kl-mcp-list">
                    {commitAi.mcpServers.map((srv) => {
                      const isActive = commitAi.activeMcpServerId === srv.id;
                      const isTesting = testingId === srv.id;
                      const preview =
                        srv.transport === 'http'
                          ? srv.url || ''
                          : `${srv.command || ''} ${(srv.args || []).join(' ')}`.trim();
                      return (
                        <div
                          key={srv.id}
                          className={`kl-mcp-card${isActive ? ' active' : ''}`}
                        >
                          <div className="kl-mcp-card-top">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                              <span
                                className={`kl-mcp-status-dot ${srv.lastStatus || 'untested'}`}
                                title={
                                  srv.lastStatus === 'ok'
                                    ? 'Connected'
                                    : srv.lastStatus === 'error'
                                    ? srv.lastError || 'Connection error'
                                    : 'Untested'
                                }
                              />
                              <span className="kl-mcp-name">{srv.name}</span>
                              <span className="kl-mcp-pill">{srv.transport}</span>
                              {srv.selectedToolName && (
                                <span className="kl-mcp-tool-pill">{srv.selectedToolName}</span>
                              )}
                              {isActive && srv.enabled && (
                                <span className="kl-mcp-active-pill">Active</span>
                              )}
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <button
                                type="button"
                                className="kl-wip-hdr-btn"
                                disabled={isTesting}
                                onClick={() => void handleTestSavedServer(srv)}
                                title="Test connection & discover tools"
                              >
                                {isTesting ? (
                                  <Loader2 size={11} className="kl-spin" />
                                ) : (
                                  'Test'
                                )}
                              </button>
                              {!isActive && (
                                <button
                                  type="button"
                                  className="kl-wip-hdr-btn"
                                  onClick={() =>
                                    onUpdateCommitAi({
                                      ...commitAi,
                                      activeMcpServerId: srv.id,
                                    })
                                  }
                                >
                                  Use
                                </button>
                              )}
                              <button
                                type="button"
                                className="kl-icon-btn"
                                style={{ width: 24, height: 24 }}
                                title="Edit server"
                                onClick={() => openEditForm(srv)}
                              >
                                <Pencil size={12} />
                              </button>
                              <button
                                type="button"
                                className="kl-icon-btn"
                                style={{ width: 24, height: 24 }}
                                title="Delete server"
                                onClick={() => {
                                  const next = commitAi.mcpServers.filter((x) => x.id !== srv.id);
                                  onUpdateCommitAi({
                                    ...commitAi,
                                    mcpServers: next,
                                    activeMcpServerId:
                                      commitAi.activeMcpServerId === srv.id
                                        ? next[0]?.id ?? null
                                        : commitAi.activeMcpServerId,
                                  });
                                }}
                              >
                                <Trash2 size={12} color="#F87171" />
                              </button>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={srv.enabled}
                                className={`kl-switch${srv.enabled ? ' on' : ''}`}
                                onClick={() =>
                                  onUpdateCommitAi({
                                    ...commitAi,
                                    mcpServers: commitAi.mcpServers.map((x) =>
                                      x.id === srv.id ? { ...x, enabled: !x.enabled } : x
                                    ),
                                  })
                                }
                                title={srv.enabled ? 'Disable server' : 'Enable server'}
                              >
                                <span className="kl-switch-thumb" />
                              </button>
                            </div>
                          </div>

                          <div className="kl-mcp-preview" title={preview}>
                            {preview || 'Not configured'}
                          </div>
                          {srv.lastStatus === 'error' && srv.lastError && (
                            <div className="kl-mcp-err">{srv.lastError}</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Add / Edit MCP Server Form */}
                {formOpen && (
                  <div className="kl-mcp-form">
                    <div className="kl-mcp-form-hdr">
                      <span>{editingId ? 'Edit MCP Server' : 'Add MCP Server'}</span>
                      <button
                        type="button"
                        className="kl-icon-btn"
                        style={{ width: 20, height: 20 }}
                        onClick={() => setFormOpen(false)}
                      >
                        <X size={12} />
                      </button>
                    </div>

                    <div className="kl-mcp-form-grid">
                      <label className="kl-mcp-field">
                        <span>Server Name</span>
                        <input
                          type="text"
                          className="kl-input"
                          style={{ height: 30, fontSize: 12 }}
                          placeholder="e.g. Commit AI MCP"
                          value={srvName}
                          onChange={(e) => setSrvName(e.target.value)}
                        />
                      </label>

                      <label className="kl-mcp-field">
                        <span>Transport</span>
                        <select
                          className="kl-chip-select"
                          style={{ height: 30 }}
                          value={srvTransport}
                          onChange={(e) =>
                            setSrvTransport(e.target.value === 'http' ? 'http' : 'stdio')
                          }
                        >
                          <option value="stdio">Local Command (stdio)</option>
                          <option value="http">HTTP Endpoint (http)</option>
                        </select>
                      </label>
                    </div>

                    {srvTransport === 'stdio' ? (
                      <>
                        <div className="kl-mcp-form-grid">
                          <label className="kl-mcp-field">
                            <span>Command</span>
                            <input
                              type="text"
                              className="kl-input"
                              style={{ height: 30, fontSize: 12 }}
                              placeholder="npx / node / uvx / python"
                              value={srvCommand}
                              onChange={(e) => setSrvCommand(e.target.value)}
                            />
                          </label>
                          <label className="kl-mcp-field">
                            <span>Arguments (space or JSON array)</span>
                            <input
                              type="text"
                              className="kl-input"
                              style={{ height: 30, fontSize: 12 }}
                              placeholder='-y @example/git-commit-mcp'
                              value={srvArgs}
                              onChange={(e) => setSrvArgs(e.target.value)}
                            />
                          </label>
                        </div>

                        <label className="kl-mcp-field">
                          <span>Working Directory (optional)</span>
                          <input
                            type="text"
                            className="kl-input"
                            style={{ height: 30, fontSize: 12 }}
                            placeholder="Leave blank for default"
                            value={srvCwd}
                            onChange={(e) => setSrvCwd(e.target.value)}
                          />
                        </label>

                        {/* Env Key/Value Editor */}
                        <div className="kl-mcp-kv-box">
                          <div className="kl-mcp-kv-hdr">
                            <span>Environment Variables</span>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                className="kl-wip-hdr-btn"
                                onClick={() => setShowSecrets((v) => !v)}
                              >
                                {showSecrets ? <EyeOff size={11} /> : <Eye size={11} />}
                                <span style={{ marginLeft: 4 }}>
                                  {showSecrets ? 'Hide' : 'Show'}
                                </span>
                              </button>
                              <button
                                type="button"
                                className="kl-wip-hdr-btn"
                                onClick={() =>
                                  setSrvEnvPairs((prev) => [
                                    ...prev,
                                    { id: `env-${Date.now()}`, key: '', value: '' },
                                  ])
                                }
                              >
                                + Env
                              </button>
                            </div>
                          </div>
                          {srvEnvPairs.map((pair) => (
                            <div key={pair.id} className="kl-mcp-kv-row">
                              <input
                                type="text"
                                className="kl-input"
                                style={{ height: 26, fontSize: 11.5 }}
                                placeholder="OPENAI_API_KEY"
                                value={pair.key}
                                onChange={(e) =>
                                  setSrvEnvPairs((prev) =>
                                    prev.map((x) =>
                                      x.id === pair.id ? { ...x, key: e.target.value } : x
                                    )
                                  )
                                }
                              />
                              <input
                                type={showSecrets ? 'text' : 'password'}
                                className="kl-input"
                                style={{ height: 26, fontSize: 11.5 }}
                                placeholder="secret value"
                                value={pair.value}
                                onChange={(e) =>
                                  setSrvEnvPairs((prev) =>
                                    prev.map((x) =>
                                      x.id === pair.id ? { ...x, value: e.target.value } : x
                                    )
                                  )
                                }
                              />
                              <button
                                type="button"
                                className="kl-icon-btn"
                                onClick={() =>
                                  setSrvEnvPairs((prev) => prev.filter((x) => x.id !== pair.id))
                                }
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <>
                        <label className="kl-mcp-field">
                          <span>HTTP Endpoint URL</span>
                          <input
                            type="url"
                            className="kl-input"
                            style={{ height: 30, fontSize: 12 }}
                            placeholder="http://localhost:3333/mcp"
                            value={srvUrl}
                            onChange={(e) => setSrvUrl(e.target.value)}
                          />
                        </label>

                        {/* HTTP Headers Key/Value Editor */}
                        <div className="kl-mcp-kv-box">
                          <div className="kl-mcp-kv-hdr">
                            <span>HTTP Headers</span>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                className="kl-wip-hdr-btn"
                                onClick={() => setShowSecrets((v) => !v)}
                              >
                                {showSecrets ? <EyeOff size={11} /> : <Eye size={11} />}
                                <span style={{ marginLeft: 4 }}>
                                  {showSecrets ? 'Hide' : 'Show'}
                                </span>
                              </button>
                              <button
                                type="button"
                                className="kl-wip-hdr-btn"
                                onClick={() =>
                                  setSrvHeaderPairs((prev) => [
                                    ...prev,
                                    { id: `hdr-${Date.now()}`, key: '', value: '' },
                                  ])
                                }
                              >
                                + Header
                              </button>
                            </div>
                          </div>
                          {srvHeaderPairs.map((pair) => (
                            <div key={pair.id} className="kl-mcp-kv-row">
                              <input
                                type="text"
                                className="kl-input"
                                style={{ height: 26, fontSize: 11.5 }}
                                placeholder="Authorization"
                                value={pair.key}
                                onChange={(e) =>
                                  setSrvHeaderPairs((prev) =>
                                    prev.map((x) =>
                                      x.id === pair.id ? { ...x, key: e.target.value } : x
                                    )
                                  )
                                }
                              />
                              <input
                                type={showSecrets ? 'text' : 'password'}
                                className="kl-input"
                                style={{ height: 26, fontSize: 11.5 }}
                                placeholder="Bearer ..."
                                value={pair.value}
                                onChange={(e) =>
                                  setSrvHeaderPairs((prev) =>
                                    prev.map((x) =>
                                      x.id === pair.id ? { ...x, value: e.target.value } : x
                                    )
                                  )
                                }
                              />
                              <button
                                type="button"
                                className="kl-icon-btn"
                                onClick={() =>
                                  setSrvHeaderPairs((prev) => prev.filter((x) => x.id !== pair.id))
                                }
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ))}
                        </div>
                      </>
                    )}

                    {/* Test & Discover Tools */}
                    <div className="kl-mcp-discover-row">
                      <button
                        type="button"
                        className="kl-btn-secondary"
                        style={{ padding: '5px 10px', fontSize: 11.5 }}
                        disabled={testingId === 'draft-test'}
                        onClick={() => void handleTestFormConnection()}
                      >
                        {testingId === 'draft-test' ? (
                          <Loader2 size={12} className="kl-spin" />
                        ) : (
                          <Plug size={12} />
                        )}
                        <span>Test Connection &amp; Load Tools</span>
                      </button>

                      <select
                        className="kl-chip-select"
                        style={{ flex: 1, height: 28 }}
                        value={srvSelectedTool}
                        onChange={(e) => setSrvSelectedTool(e.target.value)}
                      >
                        <option value="">
                          {discoveredTools.length > 0
                            ? 'Auto-pick commit tool'
                            : 'Tool: auto-detect (or test first)'}
                        </option>
                        {discoveredTools.map((t) => (
                          <option key={t.name} value={t.name}>
                            {t.name}
                            {t.description ? ` — ${t.description.slice(0, 48)}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    {formTestStatus && (
                      <div
                        className={formTestStatus.ok ? 'kl-mcp-ok-banner' : 'kl-error-banner'}
                        style={{ fontSize: 11.5 }}
                      >
                        {formTestStatus.ok ? (
                          <CheckCircle2 size={13} color="#4ADE80" />
                        ) : (
                          <ShieldAlert size={13} color="#F87171" />
                        )}
                        <span>{formTestStatus.msg}</span>
                      </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                      <button
                        type="button"
                        className="kl-btn-secondary"
                        onClick={() => setFormOpen(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="kl-btn-primary"
                        onClick={handleSaveServer}
                      >
                        Save Server
                      </button>
                    </div>
                  </div>
                )}
                  </>
                )}

                {/* Commit Skill & Rules */}
                {aiSubTab === 'rules' && (
                <div className="kl-skill-card">
                  <button
                    type="button"
                    className="kl-skill-hdr"
                    onClick={() => setSkillExpanded((v) => !v)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {skillExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                      <Cpu size={14} color="var(--accent-text)" />
                      <span style={{ fontWeight: 600, color: '#F1F5F9', fontSize: 12.5 }}>
                        {COMMIT_SKILL.name}
                      </span>
                      <span className="kl-mcp-active-pill">{COMMIT_SKILL.badge}</span>
                    </div>
                    <span style={{ fontSize: 11, color: '#64748B' }}>v{COMMIT_SKILL.version}</span>
                  </button>

                  {skillExpanded && (
                    <div className="kl-skill-rules">
                      <ul>
                        {COMMIT_SKILL.rules.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="kl-skill-controls">
                    <label className="kl-mcp-field">
                      <span>Custom Rules (Optional)</span>
                      <textarea
                        rows={3}
                        className="kl-input"
                        style={{ padding: 8, height: 'auto', minHeight: 68, fontSize: 12 }}
                        placeholder="e.g. Always prefix Jira key if branch starts with PROJ-..."
                        value={commitAi.extraSkillRules}
                        onChange={(e) =>
                          onUpdateCommitAi({ ...commitAi, extraSkillRules: e.target.value })
                        }
                      />
                    </label>

                    <div className="kl-adv-opt-row" style={{ border: 'none', padding: '4px 0 0' }}>
                      <div className="kl-adv-opt-info">
                        <div className="kl-adv-opt-title">
                          <span>Fallback to Built-in Skill on error</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={commitAi.fallbackToLocalSkill}
                        className={`kl-switch${commitAi.fallbackToLocalSkill ? ' on' : ''}`}
                        onClick={() =>
                          onUpdateCommitAi({
                            ...commitAi,
                            fallbackToLocalSkill: !commitAi.fallbackToLocalSkill,
                          })
                        }
                      >
                        <span className="kl-switch-thumb" />
                      </button>
                    </div>
                  </div>
                </div>
                )}
              </div>
            )}

            {activeTab === 'git' && (
              <div className="kl-settings-pane">
                <h3 className="kl-settings-h3">Git &amp; Workspace Preferences</h3>
                <div className="kl-adv-options-grid">
                  <div className="kl-adv-opt-row">
                    <div className="kl-adv-opt-info">
                      <div className="kl-adv-opt-title">
                        <span>Default Signed-off-by trailer</span>
                        <code>-s</code>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={commitAi.defaultSignoff}
                      className={`kl-switch${commitAi.defaultSignoff ? ' on' : ''}`}
                      onClick={() =>
                        onUpdateCommitAi({
                          ...commitAi,
                          defaultSignoff: !commitAi.defaultSignoff,
                        })
                      }
                    >
                      <span className="kl-switch-thumb" />
                    </button>
                  </div>

                  <div className="kl-adv-opt-row">
                    <div className="kl-adv-opt-info">
                      <div className="kl-adv-opt-title">
                        <span>Default GPG / SSH Sign commit</span>
                        <code>-S</code>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={commitAi.defaultGpgSign}
                      className={`kl-switch${commitAi.defaultGpgSign ? ' on' : ''}`}
                      onClick={() =>
                        onUpdateCommitAi({
                          ...commitAi,
                          defaultGpgSign: !commitAi.defaultGpgSign,
                        })
                      }
                    >
                      <span className="kl-switch-thumb" />
                    </button>
                  </div>

                  <div className="kl-adv-opt-row">
                    <div className="kl-adv-opt-info">
                      <div className="kl-adv-opt-title">
                        <span>Confirm destructive Git actions</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={preferences.confirmDestructiveActions}
                      className={`kl-switch${preferences.confirmDestructiveActions ? ' on' : ''}`}
                      onClick={() =>
                        onUpdatePreferences({
                          ...preferences,
                          confirmDestructiveActions: !preferences.confirmDestructiveActions,
                        })
                      }
                    >
                      <span className="kl-switch-thumb" />
                    </button>
                  </div>

                  <div className="kl-adv-opt-row">
                    <div className="kl-adv-opt-info">
                      <div className="kl-adv-opt-title">
                        <span>Auto-fetch remotes when opening repository</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={preferences.fetchOnRepoOpen}
                      className={`kl-switch${preferences.fetchOnRepoOpen ? ' on' : ''}`}
                      onClick={() =>
                        onUpdatePreferences({
                          ...preferences,
                          fetchOnRepoOpen: !preferences.fetchOnRepoOpen,
                        })
                      }
                    >
                      <span className="kl-switch-thumb" />
                    </button>
                  </div>

                  <label className="kl-mcp-field" style={{ paddingTop: 6 }}>
                    <span>Default Initial Branch Name</span>
                    <input
                      type="text"
                      className="kl-input"
                      style={{ maxWidth: 220 }}
                      value={preferences.defaultBranchName}
                      onChange={(e) =>
                        onUpdatePreferences({
                          ...preferences,
                          defaultBranchName: e.target.value,
                        })
                      }
                    />
                  </label>
                </div>

                <h3 className="kl-settings-h3" style={{ marginTop: 18 }}>
                  Background Auto-Fetch &amp; Notifications
                </h3>
                <div className="kl-adv-options-grid">
                  <label className="kl-mcp-field" style={{ paddingTop: 6 }}>
                    <span>Background auto-fetch interval</span>
                    <select
                      className="kl-input"
                      style={{ maxWidth: 220 }}
                      value={preferences.autoFetchInterval ?? 'off'}
                      onChange={(e) =>
                        onUpdatePreferences({
                          ...preferences,
                          autoFetchInterval: e.target.value as 'off' | '5m' | '10m' | '30m',
                        })
                      }
                    >
                      <option value="off">Off (Manual fetch only)</option>
                      <option value="5m">Every 5 minutes</option>
                      <option value="10m">Every 10 minutes</option>
                      <option value="30m">Every 30 minutes</option>
                    </select>
                  </label>

                  <label className="kl-mcp-field" style={{ paddingTop: 6 }}>
                    <span>Auto-fetch tab scope</span>
                    <select
                      className="kl-input"
                      style={{ maxWidth: 220 }}
                      value={preferences.autoFetchScope ?? 'pinned-active'}
                      onChange={(e) =>
                        onUpdatePreferences({
                          ...preferences,
                          autoFetchScope: e.target.value as 'pinned-active' | 'all',
                        })
                      }
                    >
                      <option value="pinned-active">Pinned &amp; active tabs only</option>
                      <option value="all">All open repository tabs</option>
                    </select>
                  </label>

                  <div className="kl-adv-opt-row">
                    <div className="kl-adv-opt-info">
                      <div className="kl-adv-opt-title">
                        <span>Desktop notification when remote is ahead</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={preferences.notifyOnRemoteAhead !== false}
                      className={`kl-switch${preferences.notifyOnRemoteAhead !== false ? ' on' : ''}`}
                      onClick={() =>
                        onUpdatePreferences({
                          ...preferences,
                          notifyOnRemoteAhead: preferences.notifyOnRemoteAhead === false,
                        })
                      }
                    >
                      <span className="kl-switch-thumb" />
                    </button>
                  </div>
                </div>

                {repoPath && onUpdateCommitPrefixRule && (
                  <>
                    <h3 className="kl-settings-h3" style={{ marginTop: 18 }}>
                      Commit Prefix Guard (Current Repo)
                    </h3>
                    <div className="kl-adv-options-grid">
                      <div className="kl-adv-opt-row">
                        <div className="kl-adv-opt-info">
                          <div className="kl-adv-opt-title">
                            <span>Enable commit prefix validation</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(commitPrefixRule?.enabled)}
                          className={`kl-switch${commitPrefixRule?.enabled ? ' on' : ''}`}
                          onClick={() =>
                            onUpdateCommitPrefixRule({
                              enabled: !commitPrefixRule?.enabled,
                              pattern:
                                commitPrefixRule?.pattern ||
                                '^(feat|fix|chore|docs|refactor|test)(\\(.+\\))?:',
                              defaultPrefix: commitPrefixRule?.defaultPrefix || 'feat: ',
                              blockOnMismatch: Boolean(commitPrefixRule?.blockOnMismatch),
                            })
                          }
                        >
                          <span className="kl-switch-thumb" />
                        </button>
                      </div>

                      <label className="kl-mcp-field" style={{ paddingTop: 6 }}>
                        <span>Regex Pattern</span>
                        <input
                          type="text"
                          className="kl-input"
                          style={{ fontFamily: 'var(--font-mono)' }}
                          placeholder="^(feat|fix|chore):"
                          value={
                            commitPrefixRule?.pattern ??
                            '^(feat|fix|chore|docs|refactor|test)(\\(.+\\))?:'
                          }
                          onChange={(e) =>
                            onUpdateCommitPrefixRule({
                              enabled: Boolean(commitPrefixRule?.enabled),
                              pattern: e.target.value,
                              defaultPrefix: commitPrefixRule?.defaultPrefix ?? 'feat: ',
                              blockOnMismatch: Boolean(commitPrefixRule?.blockOnMismatch),
                            })
                          }
                        />
                      </label>

                      <label className="kl-mcp-field" style={{ paddingTop: 6 }}>
                        <span>Quick-Prepend Default Prefix</span>
                        <input
                          type="text"
                          className="kl-input"
                          style={{ maxWidth: 220, fontFamily: 'var(--font-mono)' }}
                          placeholder="feat: "
                          value={commitPrefixRule?.defaultPrefix ?? 'feat: '}
                          onChange={(e) =>
                            onUpdateCommitPrefixRule({
                              enabled: Boolean(commitPrefixRule?.enabled),
                              pattern:
                                commitPrefixRule?.pattern ??
                                '^(feat|fix|chore|docs|refactor|test)(\\(.+\\))?:',
                              defaultPrefix: e.target.value,
                              blockOnMismatch: Boolean(commitPrefixRule?.blockOnMismatch),
                            })
                          }
                        />
                      </label>

                      <div className="kl-adv-opt-row">
                        <div className="kl-adv-opt-info">
                          <div className="kl-adv-opt-title">
                            <span>Block commit when prefix does not match</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(commitPrefixRule?.blockOnMismatch)}
                          className={`kl-switch${commitPrefixRule?.blockOnMismatch ? ' on' : ''}`}
                          onClick={() =>
                            onUpdateCommitPrefixRule({
                              enabled: Boolean(commitPrefixRule?.enabled),
                              pattern:
                                commitPrefixRule?.pattern ??
                                '^(feat|fix|chore|docs|refactor|test)(\\(.+\\))?:',
                              defaultPrefix: commitPrefixRule?.defaultPrefix ?? 'feat: ',
                              blockOnMismatch: !commitPrefixRule?.blockOnMismatch,
                            })
                          }
                        >
                          <span className="kl-switch-thumb" />
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {activeTab === 'appearance' && (
              <div className="kl-settings-pane">
                <div className="kl-settings-sec-hdr">
                  <div>
                    <h3 className="kl-settings-h3">Appearance &amp; Workspace Layout</h3>
                    <p className="kl-settings-sub">
                      Changes apply immediately across the workspace without reloading.
                    </p>
                  </div>
                </div>

                <div className="kl-appearance-section">
                  <div className="kl-appearance-label">Theme Accent Preset</div>
                  <div className="kl-appearance-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                    <button
                      type="button"
                      className={`kl-appearance-card${
                        (preferences.themePreset ?? 'slate-indigo') === 'slate-indigo'
                          ? ' active'
                          : ''
                      }`}
                      onClick={() =>
                        onUpdatePreferences({ ...preferences, themePreset: 'slate-indigo' })
                      }
                    >
                      <div className="kl-swatch-row">
                        <span style={{ background: '#14161A' }} />
                        <span style={{ background: '#20242C' }} />
                        <span style={{ background: '#5B8DEF' }} />
                        <span style={{ background: '#4BA89C' }} />
                      </div>
                      <div className="kl-appearance-card-title">Slate Indigo</div>
                      <div className="kl-appearance-card-sub">Low eye-strain cool charcoal</div>
                    </button>

                    <button
                      type="button"
                      className={`kl-appearance-card${
                        preferences.themePreset === 'obsidian-emerald' ? ' active' : ''
                      }`}
                      onClick={() =>
                        onUpdatePreferences({ ...preferences, themePreset: 'obsidian-emerald' })
                      }
                    >
                      <div className="kl-swatch-row">
                        <span style={{ background: '#090C0C' }} />
                        <span style={{ background: '#131817' }} />
                        <span style={{ background: '#10B981' }} />
                        <span style={{ background: '#38BDF8' }} />
                      </div>
                      <div className="kl-appearance-card-title">Obsidian Emerald</div>
                      <div className="kl-appearance-card-sub">Crisp matte slate &amp; emerald</div>
                    </button>

                    <button
                      type="button"
                      className={`kl-appearance-card${
                        preferences.themePreset === 'warm-graphite-amber' ? ' active' : ''
                      }`}
                      onClick={() =>
                        onUpdatePreferences({
                          ...preferences,
                          themePreset: 'warm-graphite-amber',
                        })
                      }
                    >
                      <div className="kl-swatch-row">
                        <span style={{ background: '#0F0E0D' }} />
                        <span style={{ background: '#1B1A17' }} />
                        <span style={{ background: '#F59E0B' }} />
                        <span style={{ background: '#34D399' }} />
                      </div>
                      <div className="kl-appearance-card-title">Warm Graphite Amber</div>
                      <div className="kl-appearance-card-sub">Editorial warm graphite &amp; amber</div>
                    </button>
                  </div>
                </div>

                <div className="kl-appearance-section">
                  <div className="kl-appearance-label">Layout Mode</div>
                  <div className="kl-appearance-grid">
                    <button
                      type="button"
                      className={`kl-appearance-card${
                        (preferences.layoutMode ?? 'focused-bottom-split') ===
                        'focused-bottom-split'
                          ? ' active'
                          : ''
                      }`}
                      onClick={() =>
                        onUpdatePreferences({
                          ...preferences,
                          layoutMode: 'focused-bottom-split',
                        })
                      }
                    >
                      <div className="kl-appearance-card-title">Focused Split</div>
                      <div className="kl-appearance-card-sub">Edge-to-edge hairlines &amp; minimal chrome</div>
                    </button>

                    <button
                      type="button"
                      className={`kl-appearance-card${
                        preferences.layoutMode === 'floating-bento' ? ' active' : ''
                      }`}
                      onClick={() =>
                        onUpdatePreferences({ ...preferences, layoutMode: 'floating-bento' })
                      }
                    >
                      <div className="kl-appearance-card-title">Floating Bento</div>
                      <div className="kl-appearance-card-sub">Rounded floating cards over dark canvas</div>
                    </button>
                  </div>
                </div>

                <div className="kl-appearance-section">
                  <div className="kl-appearance-label">History Inspector Position</div>
                  <div className="kl-appearance-grid">
                    <button
                      type="button"
                      className={`kl-appearance-card${
                        (preferences.inspectorPosition ?? 'bottom') === 'bottom' ? ' active' : ''
                      }`}
                      onClick={() =>
                        onUpdatePreferences({ ...preferences, inspectorPosition: 'bottom' })
                      }
                    >
                      <div className="kl-appearance-card-title">Bottom Split (Recommended)</div>
                      <div className="kl-appearance-card-sub">Wide metadata + live Diff side-by-side</div>
                    </button>

                    <button
                      type="button"
                      className={`kl-appearance-card${
                        preferences.inspectorPosition === 'right' ? ' active' : ''
                      }`}
                      onClick={() =>
                        onUpdatePreferences({ ...preferences, inspectorPosition: 'right' })
                      }
                    >
                      <div className="kl-appearance-card-title">Right Side</div>
                      <div className="kl-appearance-card-sub">Classic vertical side inspector pane</div>
                    </button>
                  </div>
                </div>

                <div className="kl-appearance-section">
                  <div className="kl-appearance-label">Commit Graph Row Density</div>
                  <div className="kl-appearance-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                    {(
                      [
                        { id: 'compact', title: 'Compact (28px)', sub: 'Dense history list' },
                        { id: 'comfortable', title: 'Comfortable (32px)', sub: 'Balanced default' },
                        { id: 'spacious', title: 'Spacious (36px)', sub: 'Extra breathing room' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`kl-appearance-card${
                          (preferences.rowDensity ?? 'comfortable') === opt.id ? ' active' : ''
                        }`}
                        onClick={() =>
                          onUpdatePreferences({ ...preferences, rowDensity: opt.id })
                        }
                      >
                        <div className="kl-appearance-card-title">{opt.title}</div>
                        <div className="kl-appearance-card-sub">{opt.sub}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="kl-appearance-section">
                  <div className="kl-appearance-label">
                    Diff &amp; Code Font Size ({preferences.diffFontSize ?? 12}px)
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <input
                      type="range"
                      min={11}
                      max={15}
                      step={1}
                      value={preferences.diffFontSize ?? 12}
                      onChange={(e) =>
                        onUpdatePreferences({
                          ...preferences,
                          diffFontSize: Number(e.target.value),
                        })
                      }
                    />
                    <span style={{ fontSize: 12, fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
                      {preferences.diffFontSize ?? 12}px
                    </span>
                  </div>
                </div>

                <div className="kl-appearance-section">
                  <div className="kl-appearance-label">Custom Welcome Background</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    {isDesktop && window.jejakGitApi?.pickWelcomeBackground && (
                      <button
                        type="button"
                        className="kl-btn-secondary"
                        style={{ padding: '5px 10px', fontSize: 12 }}
                        onClick={async () => {
                          const res = await window.jejakGitApi!.pickWelcomeBackground();
                          if (res.ok && res.data) {
                            onUpdatePreferences({ ...preferences, welcomeBackgroundPath: res.data });
                            onNotify('Updated Welcome background image');
                          }
                        }}
                      >
                        Choose Image...
                      </button>
                    )}
                    {preferences.welcomeBackgroundPath && (
                      <button
                        type="button"
                        className="kl-btn-secondary"
                        style={{ padding: '5px 10px', fontSize: 12 }}
                        onClick={() =>
                          onUpdatePreferences({ ...preferences, welcomeBackgroundPath: null })
                        }
                      >
                        Clear Image
                      </button>
                    )}
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                      {preferences.welcomeBackgroundPath ? 'Custom image active' : 'Default radial backdrop'}
                    </span>
                  </div>
                  {preferences.welcomeBackgroundPath && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 8 }}>
                      <label style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        Dim Overlay ({preferences.welcomeBackgroundDim ?? 65}%)
                        <input
                          type="range"
                          min={0}
                          max={95}
                          value={preferences.welcomeBackgroundDim ?? 65}
                          onChange={(e) =>
                            onUpdatePreferences({
                              ...preferences,
                              welcomeBackgroundDim: Number(e.target.value),
                            })
                          }
                          style={{ width: '100%' }}
                        />
                      </label>
                      <label style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        Blur ({preferences.welcomeBackgroundBlur ?? 4}px)
                        <input
                          type="range"
                          min={0}
                          max={20}
                          value={preferences.welcomeBackgroundBlur ?? 4}
                          onChange={(e) =>
                            onUpdatePreferences({
                              ...preferences,
                              welcomeBackgroundBlur: Number(e.target.value),
                            })
                          }
                          style={{ width: '100%' }}
                        />
                      </label>
                    </div>
                  )}
                </div>

                <div className="kl-appearance-section">
                  <div className="kl-appearance-label">About &amp; In-App Updates</div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="url"
                      className="kl-input"
                      style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, height: 30, flex: 1 }}
                      placeholder="Update feed URL (GitHub Releases API or latest.json)"
                      value={preferences.updateFeedUrl ?? ''}
                      onChange={(e) =>
                        onUpdatePreferences({ ...preferences, updateFeedUrl: e.target.value })
                      }
                    />
                    {onCheckForUpdates && (
                      <button
                        type="button"
                        className="kl-btn-secondary"
                        style={{ height: 30, padding: '0 12px', fontSize: 12 }}
                        disabled={updateChecking || !(preferences.updateFeedUrl || '').trim()}
                        onClick={() => void onCheckForUpdates(preferences.updateFeedUrl || '')}
                      >
                        {updateChecking ? 'Checking...' : 'Check for Updates'}
                      </button>
                    )}
                  </div>
                  {updateStatus && (
                    <div style={{ fontSize: 11.5, color: updateStatus.available ? 'var(--accent-current)' : 'var(--text-muted)', marginTop: 6 }}>
                      {updateStatus.available
                        ? `Update available: v${updateStatus.latestVersion} (current v${updateStatus.currentVersion})`
                        : `You are up to date (v${updateStatus.currentVersion})`}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'profiles' && (
              <div className="kl-settings-pane">
                <div className="kl-settings-sec-hdr" style={{ alignItems: 'center' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <h3 className="kl-settings-h3">Git Identity Profiles</h3>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      Bind profiles to Tab Groups to prevent committing with the wrong email.
                    </div>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={<Plus size={13} />}
                    onClick={() => {
                      setEditingProfileId(null);
                      setProfName('');
                      setProfGitName('');
                      setProfGitEmail('');
                      setProfSshKey('');
                      setProfSignCommits(false);
                      setProfColor('emerald');
                      setProfileFormOpen(true);
                    }}
                  >
                    New Profile
                  </Button>
                </div>

                {profileFormOpen && (
                  <div className="kl-settings-card" style={{ marginBottom: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 10 }}>
                      <div>
                        <label className="kl-settings-label">Profile Label</label>
                        <input
                          type="text"
                          className="kl-input"
                          placeholder="e.g. Work, Personal, Open Source"
                          value={profName}
                          onChange={(e) => setProfName(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="kl-settings-label">Badge Color</label>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', height: 32 }}>
                          {TAB_GROUP_COLOR_KEYS.slice(0, 6).map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setProfColor(c)}
                              style={{
                                width: 18,
                                height: 18,
                                borderRadius: '50%',
                                background: TAB_GROUP_COLORS[c].accent,
                                border: profColor === c ? '2px solid #F1F5F9' : '1px solid transparent',
                                cursor: 'pointer',
                              }}
                              title={TAB_GROUP_COLORS[c].label}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div>
                        <label className="kl-settings-label">Git User Name</label>
                        <input
                          type="text"
                          className="kl-input"
                          placeholder="Jane Doe"
                          value={profGitName}
                          onChange={(e) => setProfGitName(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="kl-settings-label">Git User Email</label>
                        <input
                          type="email"
                          className="kl-input"
                          placeholder="jane@company.com"
                          value={profGitEmail}
                          onChange={(e) => setProfGitEmail(e.target.value)}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="kl-settings-label">SSH Private Key Path (optional)</label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                            <input
                              type="text"
                              className="kl-input"
                              style={{ fontFamily: 'var(--font-mono)', fontSize: 12, paddingRight: 28, width: '100%' }}
                              placeholder="Select from ~/.ssh, paste path, or browse..."
                              value={profSshKey}
                              onFocus={() => setSshDropdownOpen(true)}
                              onClick={() => setSshDropdownOpen(true)}
                              onBlur={() => setTimeout(() => setSshDropdownOpen(false), 120)}
                              onChange={(e) => setProfSshKey(e.target.value)}
                            />
                            <button
                              type="button"
                              className="kl-icon-btn"
                              style={{
                                position: 'absolute',
                                right: 4,
                                width: 22,
                                height: 22,
                              }}
                              title="Show detected SSH keys (~/.ssh)"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => setSshDropdownOpen((v) => !v)}
                            >
                              <ChevronDown size={13} />
                            </button>
                          </div>

                          {sshDropdownOpen && (
                            <div
                              style={{
                                position: 'absolute',
                                top: 'calc(100% + 4px)',
                                left: 0,
                                right: 0,
                                zIndex: 40,
                                maxHeight: 170,
                                overflowY: 'auto',
                                background: 'var(--bg-elevated)',
                                border: '1px solid var(--border-default)',
                                borderRadius: 6,
                                padding: 4,
                              }}
                            >
                              {sshKeys.length === 0 ? (
                                <div style={{ padding: '6px 8px', fontSize: 11.5, color: 'var(--text-muted)' }}>
                                  No private keys detected in ~/.ssh — paste path or use Browse
                                </div>
                              ) : (
                                sshKeys.map((k) => (
                                  <button
                                    key={k.path}
                                    type="button"
                                    className="kl-ctx-item"
                                    style={{ width: '100%', justifyContent: 'space-between', padding: '5px 8px' }}
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => {
                                      setProfSshKey(k.path);
                                      setSshDropdownOpen(false);
                                    }}
                                  >
                                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--text-primary)' }}>
                                      {k.name}
                                    </span>
                                    <span
                                      style={{
                                        fontFamily: 'var(--font-mono)',
                                        fontSize: 10.5,
                                        color: 'var(--text-muted)',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                        maxWidth: 210,
                                      }}
                                    >
                                      {k.path}
                                    </span>
                                  </button>
                                ))
                              )}
                            </div>
                          )}
                        </div>

                        <Button
                          variant="secondary"
                          size="sm"
                          leftIcon={<FolderOpen size={12} />}
                          onClick={async () => {
                            try {
                              const picked = await pickSshKeyFileClient();
                              if (picked) {
                                setProfSshKey(picked);
                                setSshDropdownOpen(false);
                              }
                            } catch (err) {
                              onNotify(
                                err instanceof Error ? err.message : 'Unable to browse SSH key',
                                true
                              );
                            }
                          }}
                        >
                          Browse...
                        </Button>
                      </div>
                    </div>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={profSignCommits}
                        onChange={(e) => setProfSignCommits(e.target.checked)}
                      />
                      <span>Sign commits by default (-S)</span>
                    </label>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                      <button
                        type="button"
                        className="kl-btn-secondary"
                        onClick={() => setProfileFormOpen(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="kl-btn-primary"
                        disabled={!profName.trim() || !profGitName.trim() || !profGitEmail.trim()}
                        onClick={() => {
                          const nextItem: GitIdentityProfile = {
                            id: editingProfileId || `prof-${Date.now()}`,
                            name: profName.trim(),
                            gitUserName: profGitName.trim(),
                            gitUserEmail: profGitEmail.trim(),
                            sshKeyPath: profSshKey.trim() || undefined,
                            defaultSignCommits: profSignCommits,
                            color: profColor,
                          };
                          const updated = editingProfileId
                            ? identityProfiles.map((p) => (p.id === editingProfileId ? nextItem : p))
                            : [...identityProfiles, nextItem];
                          onUpdateIdentityProfiles(updated);
                          setProfileFormOpen(false);
                          onNotify(`Saved identity profile "${nextItem.name}"`);
                        }}
                      >
                        {editingProfileId ? 'Save Changes' : 'Create Profile'}
                      </button>
                    </div>
                  </div>
                )}

                {identityProfiles.length === 0 ? (
                  <div className="kl-settings-card" style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12.5 }}>
                    No Git identity profiles yet. Create a Work or Personal profile to assign to Tab Groups.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {identityProfiles.map((p) => (
                      <div
                        key={p.id}
                        className="kl-settings-card"
                        style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                          <span
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: '50%',
                              background: (TAB_GROUP_COLORS[p.color] ?? TAB_GROUP_COLORS.emerald).accent,
                              flexShrink: 0,
                            }}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                              {p.name}
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                              {p.gitUserName} &lt;{p.gitUserEmail}&gt;
                            </div>
                            {p.sshKeyPath && (
                              <div style={{ fontSize: 10.5, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: 2 }}>
                                SSH: {p.sshKeyPath}
                              </div>
                            )}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="kl-icon-btn"
                            title="Edit profile"
                            onClick={() => {
                              setEditingProfileId(p.id);
                              setProfName(p.name);
                              setProfGitName(p.gitUserName);
                              setProfGitEmail(p.gitUserEmail);
                              setProfSshKey(p.sshKeyPath || '');
                              setProfSignCommits(Boolean(p.defaultSignCommits));
                              setProfColor(p.color || 'emerald');
                              setProfileFormOpen(true);
                            }}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            className="kl-icon-btn"
                            title="Delete profile"
                            onClick={() => {
                              onUpdateIdentityProfiles(identityProfiles.filter((x) => x.id !== p.id));
                              onNotify(`Deleted profile "${p.name}"`);
                            }}
                          >
                            <Trash2 size={13} color="#F87171" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'tools' && (
              <div className="kl-settings-pane">
                <div className="kl-settings-sec-hdr" style={{ alignItems: 'center' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <h3 className="kl-settings-h3">External Tools &amp; Editors</h3>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      Auto-detected editors and terminals. Override executable paths if needed.
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={toolsLoading}
                    leftIcon={<Search size={12} />}
                    onClick={() => {
                      setToolsLoading(true);
                      detectExternalToolsClient(toolOverridesDraft)
                        .then((list) => {
                          setDetectedTools(list);
                          onNotify('Re-scanned external tools');
                        })
                        .catch(() => {})
                        .finally(() => setToolsLoading(false));
                    }}
                  >
                    Re-scan
                  </Button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {detectedTools.map((tool) => {
                    const overrideVal = toolOverridesDraft[tool.id] ?? '';
                    return (
                      <div
                        key={tool.id}
                        className="kl-settings-card"
                        style={{ padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                              {tool.name}
                            </span>
                            <span
                              style={{
                                fontSize: 10.5,
                                padding: '1px 7px',
                                borderRadius: 4,
                                background: tool.available ? 'rgba(16, 185, 129, 0.14)' : 'rgba(148, 163, 184, 0.12)',
                                color: tool.available ? 'var(--accent-current)' : 'var(--text-muted)',
                                border: tool.available ? '1px solid rgba(16, 185, 129, 0.25)' : '1px solid rgba(148, 163, 184, 0.2)',
                              }}
                            >
                              {tool.available ? 'Detected' : 'Not found'}
                            </span>
                          </div>
                          {tool.detectedPath && (
                            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                              {tool.detectedPath}
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <input
                            type="text"
                            className="kl-input"
                            style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, height: 28, flex: 1 }}
                            placeholder="Custom executable path override (optional)"
                            value={overrideVal}
                            onChange={(e) =>
                              setToolOverridesDraft((prev) => ({ ...prev, [tool.id]: e.target.value }))
                            }
                          />
                          <button
                            type="button"
                            className="kl-btn-secondary"
                            style={{ padding: '4px 10px', fontSize: 11.5, height: 28 }}
                            onClick={() => {
                              const cleaned: Partial<Record<ExternalToolId, string>> = {};
                              for (const [k, v] of Object.entries(toolOverridesDraft)) {
                                if (v && v.trim()) cleaned[k as ExternalToolId] = v.trim();
                              }
                              onUpdateExternalTools(cleaned);
                              onNotify(`Saved path override for ${tool.name}`);
                            }}
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'integrations' && (
              <div className="kl-settings-pane">
                <div className="kl-settings-sec-hdr" style={{ alignItems: 'center', gap: 10 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <h3 className="kl-settings-h3">Git Host Integrations (PRs &amp; CI)</h3>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      Connect GitHub, GitLab, Gitea, or Bitbucket for PRs, CI status, and 1-click Clone.
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={autoConnectBusy}
                      leftIcon={<Sparkles size={13} />}
                      onClick={async () => {
                        setAutoConnectBusy(true);
                        try {
                          const detected = await autoConnectHostAccountsClient();
                          if (detected.length === 0) {
                            onNotify(
                              'No saved Git CLI / Credential Manager accounts found. Use Add Account to paste a token.',
                              true
                            );
                            return;
                          }
                          const next = [...hostAccounts];
                          let addedCount = 0;
                          for (const acc of detected) {
                            const exists = next.some(
                              (e) =>
                                e.provider === acc.provider &&
                                (e.username || '').toLowerCase() === (acc.username || '').toLowerCase()
                            );
                            if (!exists) {
                              next.push(acc);
                              addedCount++;
                            }
                          }
                          onUpdateHostAccounts(next);
                          onNotify(
                            addedCount > 0
                              ? `Connected ${addedCount} host account${addedCount === 1 ? '' : 's'} automatically`
                              : 'All detected accounts are already connected'
                          );
                        } catch (err) {
                          onNotify(
                            err instanceof Error ? err.message : 'Auto-connect failed',
                            true
                          );
                        } finally {
                          setAutoConnectBusy(false);
                        }
                      }}
                    >
                      1-Click Auto-Connect
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<Plus size={13} />}
                      onClick={() => {
                        setEditingHostId(null);
                        setHostProvider('github');
                        setHostName('GitHub');
                        setHostBaseUrl('https://api.github.com');
                        setHostToken('');
                        setHostFormOpen(true);
                      }}
                    >
                      Add Account
                    </Button>
                  </div>
                </div>

                {hostFormOpen && (
                  <div className="kl-settings-card" style={{ marginBottom: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 10 }}>
                      <div>
                        <label className="kl-settings-label">Provider</label>
                        <select
                          className="kl-input"
                          value={hostProvider}
                          onChange={(e) => {
                            const prov = e.target.value as GitHostProvider;
                            setHostProvider(prov);
                            if (prov === 'github') {
                              setHostName('GitHub');
                              setHostBaseUrl('https://api.github.com');
                            } else if (prov === 'gitlab') {
                              setHostName('GitLab');
                              setHostBaseUrl('https://gitlab.com');
                            } else if (prov === 'bitbucket') {
                              setHostName('Bitbucket');
                              setHostBaseUrl('https://api.bitbucket.org/2.0');
                            } else {
                              setHostName('Gitea');
                              setHostBaseUrl('https://gitea.com');
                            }
                          }}
                        >
                          <option value="github">GitHub</option>
                          <option value="gitlab">GitLab</option>
                          <option value="gitea">Gitea</option>
                          <option value="bitbucket">Bitbucket</option>
                        </select>
                      </div>
                      <div>
                        <label className="kl-settings-label">Account Label</label>
                        <input
                          type="text"
                          className="kl-input"
                          value={hostName}
                          onChange={(e) => setHostName(e.target.value)}
                          placeholder="e.g. GitHub Work"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="kl-settings-label">API / Host Base URL</label>
                      <input
                        type="url"
                        className="kl-input"
                        style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}
                        value={hostBaseUrl}
                        onChange={(e) => setHostBaseUrl(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="kl-settings-label">Personal Access Token</label>
                      <input
                        type="password"
                        className="kl-input"
                        style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}
                        value={hostToken}
                        onChange={(e) => setHostToken(e.target.value)}
                        placeholder={editingHostId ? '(leave blank to keep existing token)' : 'ghp_... / glpat-... / ATBB... or user:app_password'}
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                      <button
                        type="button"
                        className="kl-btn-secondary"
                        onClick={() => setHostFormOpen(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="kl-btn-primary"
                        disabled={!hostName.trim() || !hostBaseUrl.trim() || (!editingHostId && !hostToken.trim())}
                        onClick={async () => {
                          const existing = editingHostId
                            ? hostAccounts.find((a) => a.id === editingHostId)
                            : undefined;
                          const draft: GitHostAccount = {
                            id: editingHostId || `host-${Date.now()}`,
                            provider: hostProvider,
                            name: hostName.trim(),
                            baseUrl: hostBaseUrl.trim(),
                            encryptedToken: existing?.encryptedToken,
                            tokenPreview: existing?.tokenPreview,
                            username: existing?.username,
                            lastStatus: existing?.lastStatus ?? 'untested',
                            lastError: existing?.lastError ?? null,
                          };
                          const saved = await saveHostAccountTokenClient(draft, hostToken.trim() || undefined);
                          const updated = editingHostId
                            ? hostAccounts.map((a) => (a.id === editingHostId ? saved : a))
                            : [...hostAccounts, saved];
                          onUpdateHostAccounts(updated);
                          setHostFormOpen(false);
                          onNotify(`Saved ${saved.name} integration`);
                        }}
                      >
                        {editingHostId ? 'Save Changes' : 'Add Account'}
                      </button>
                    </div>
                  </div>
                )}

                {hostAccounts.length === 0 ? (
                  <div className="kl-settings-card" style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12.5 }}>
                    No Git host accounts configured yet. Add GitHub, GitLab, or Gitea to load open Pull Requests and CI checks.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {hostAccounts.map((acc) => (
                      <div
                        key={acc.id}
                        className="kl-settings-card"
                        style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                              {acc.name}
                            </span>
                            <span className="kl-counter-pill">{acc.provider}</span>
                            {acc.username && (
                              <span style={{ fontSize: 11.5, color: 'var(--accent-current)' }}>@{acc.username}</span>
                            )}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: 2 }}>
                            {acc.baseUrl} · {acc.tokenPreview || 'No token'}
                          </div>
                          {acc.lastStatus === 'error' && acc.lastError && (
                            <div style={{ fontSize: 11, color: 'var(--error-text)', marginTop: 2 }}>{acc.lastError}</div>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="kl-btn-secondary"
                            style={{ padding: '3px 9px', fontSize: 11.5 }}
                            disabled={testingHostId === acc.id}
                            onClick={async () => {
                              setTestingHostId(acc.id);
                              try {
                                const res = await testHostAccountClient(acc);
                                onUpdateHostAccounts(
                                  hostAccounts.map((x) =>
                                    x.id === acc.id
                                      ? { ...x, username: res.username, lastStatus: 'ok', lastError: null }
                                      : x
                                  )
                                );
                                onNotify(`Connected to ${acc.name} as @${res.username}`);
                              } catch (err) {
                                const msg = err instanceof Error ? err.message : 'Connection failed';
                                onUpdateHostAccounts(
                                  hostAccounts.map((x) =>
                                    x.id === acc.id ? { ...x, lastStatus: 'error', lastError: msg } : x
                                  )
                                );
                                onNotify(msg, true);
                              } finally {
                                setTestingHostId(null);
                              }
                            }}
                          >
                            {testingHostId === acc.id ? 'Testing...' : 'Test Connection'}
                          </button>
                          <button
                            type="button"
                            className="kl-icon-btn"
                            title="Delete account"
                            onClick={() => {
                              onUpdateHostAccounts(hostAccounts.filter((x) => x.id !== acc.id));
                              onNotify(`Removed ${acc.name}`);
                            }}
                          >
                            <Trash2 size={13} color="#F87171" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'shortcuts' && (
              <div className="kl-settings-pane">
                <div className="kl-settings-sec-hdr">
                  <h3 className="kl-settings-h3">Keyboard Shortcuts</h3>
                  <div className="kl-filter-box" style={{ width: 220 }}>
                    <Search size={12} className="kl-filter-icon" />
                    <input
                      type="text"
                      className="kl-filter-input"
                      style={{ height: 26, fontSize: 11.5 }}
                      placeholder="Filter shortcuts..."
                      value={shortcutFilter}
                      onChange={(e) => setShortcutFilter(e.target.value)}
                    />
                  </div>
                </div>
                <div className="kl-shortcuts-table">
                  {filteredShortcuts.map(([key, desc]) => (
                    <div key={key} className="kl-shortcut-row">
                      <span style={{ color: '#CBD5E1', fontSize: 12 }}>{desc}</span>
                      <kbd className="kl-kbd">{key}</kbd>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
