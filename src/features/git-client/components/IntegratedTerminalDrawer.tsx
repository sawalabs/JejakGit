import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Terminal as XTerm, type ITheme } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { Plus, Square, SquareTerminal, Trash2, X } from 'lucide-react';
import {
  isDesktop,
  platformAdapter,
  type TerminalShellOption,
} from '../../../services/platformAdapter';

interface IntegratedTerminalDrawerProps {
  isOpen: boolean;
  height: number;
  onHeightChange: (nextHeight: number) => void;
  repoPath?: string | null;
  themePreset?: string;
  onClose: () => void;
}

interface TerminalTabState {
  sessionId: string;
  shellId: string;
  shellName: string;
  cwd: string;
  busy: boolean;
  lastExitCode: number;
}

interface LineEditorState {
  line: string;
  cursor: number;
  history: string[];
  historyIndex: number;
  draftBeforeHistory: string;
}

interface TerminalRuntime {
  term: XTerm;
  fitAddon: FitAddon;
  containerEl: HTMLDivElement | null;
  editor: LineEditorState;
  busy: boolean;
  cwd: string;
  lastExitCode: number;
}

function getCssVar(style: CSSStyleDeclaration, name: string, fallback: string): string {
  const val = style.getPropertyValue(name).trim();
  return val || fallback;
}

function buildXtermTheme(): ITheme {
  if (typeof window === 'undefined') {
    return { background: '#090C0C', foreground: '#ECF3F0' };
  }
  const style = getComputedStyle(document.documentElement);
  const bg = getCssVar(style, '--bg-base', '#090C0C');
  const fg = getCssVar(style, '--text-primary', '#ECF3F0');
  const accent = getCssVar(style, '--accent-primary', '#10B981');
  const danger = getCssVar(style, '--accent-danger', '#EF4444');
  const warning = getCssVar(style, '--accent-warning', '#F59E0B');
  const cyan = getCssVar(style, '--accent-cyan', '#38BDF8');
  const muted = getCssVar(style, '--text-muted', '#5D7069');
  const selection = getCssVar(style, '--bg-selected-row', 'rgba(16, 185, 129, 0.22)');

  return {
    background: bg,
    foreground: fg,
    cursor: accent,
    cursorAccent: bg,
    selectionBackground: selection,
    black: '#1F2428',
    red: danger,
    green: accent,
    yellow: warning,
    blue: '#5B8DEF',
    magenta: '#A78BFA',
    cyan,
    white: fg,
    brightBlack: muted,
    brightRed: '#FCA5A5',
    brightGreen: '#6EE7B7',
    brightYellow: '#FCD34D',
    brightBlue: '#93C5FD',
    brightMagenta: '#C4B5FD',
    brightCyan: '#7DD3FC',
    brightWhite: '#FFFFFF',
  };
}

function basenameOfPath(p: string): string {
  const clean = p.replace(/[\\/]+$/, '');
  const parts = clean.split(/[\\/]/);
  return parts[parts.length - 1] || p;
}

function formatPrompt(cwd: string, exitCode: number): string {
  const arrowColor = exitCode === 0 ? '\x1b[32m' : '\x1b[31m';
  return `\x1b[36m${cwd}\x1b[0m\r\n${arrowColor}❯\x1b[0m `;
}

export const IntegratedTerminalDrawer: React.FC<IntegratedTerminalDrawerProps> = ({
  isOpen,
  height,
  onHeightChange,
  repoPath,
  themePreset,
  onClose,
}) => {
  const [shells, setShells] = useState<TerminalShellOption[]>([]);
  const [selectedShellId, setSelectedShellId] = useState<string>('');
  const [tabs, setTabs] = useState<TerminalTabState[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [resizing, setResizing] = useState(false);

  const runtimesRef = useRef<Map<string, TerminalRuntime>>(new Map());
  const tabsRef = useRef<TerminalTabState[]>([]);
  tabsRef.current = tabs;

  const activeSessionIdRef = useRef<string | null>(null);
  activeSessionIdRef.current = activeSessionId;

  const renderEditedLine = useCallback((rt: TerminalRuntime, prevCursor: number) => {
    const { term, editor } = rt;
    let seq = '';
    if (prevCursor > 0) {
      seq += `\x1b[${prevCursor}D`;
    }
    seq += `\x1b[K${editor.line}`;
    const tail = editor.line.length - editor.cursor;
    if (tail > 0) {
      seq += `\x1b[${tail}D`;
    }
    term.write(seq);
  }, []);

  const writePrompt = useCallback((rt: TerminalRuntime) => {
    rt.term.write(formatPrompt(rt.cwd, rt.lastExitCode));
  }, []);

  const handleTerminalInput = useCallback(
    (sessionId: string, data: string) => {
      const rt = runtimesRef.current.get(sessionId);
      if (!rt) return;

      // Ctrl+C
      if (data === '\x03') {
        if (rt.busy) {
          void platformAdapter.interruptTerminalSession(sessionId);
        } else {
          rt.editor.line = '';
          rt.editor.cursor = 0;
          rt.term.write('^C\r\n');
          writePrompt(rt);
        }
        return;
      }

      if (rt.busy) {
        void platformAdapter.writeTerminalInput(sessionId, data);
        return;
      }

      const ed = rt.editor;

      // Ctrl+L: Clear screen
      if (data === '\x0c') {
        rt.term.clear();
        writePrompt(rt);
        if (ed.line) {
          rt.term.write(ed.line);
          const tail = ed.line.length - ed.cursor;
          if (tail > 0) rt.term.write(`\x1b[${tail}D`);
        }
        return;
      }

      // Ctrl+U: Clear line
      if (data === '\x15') {
        const prev = ed.cursor;
        ed.line = '';
        ed.cursor = 0;
        renderEditedLine(rt, prev);
        return;
      }

      // Enter
      if (data === '\r' || data === '\n') {
        const command = ed.line;
        ed.line = '';
        ed.cursor = 0;
        ed.historyIndex = -1;
        ed.draftBeforeHistory = '';
        rt.term.write('\r\n');

        const trimmed = command.trim();
        if (trimmed) {
          if (ed.history[ed.history.length - 1] !== trimmed) {
            ed.history.push(trimmed);
            if (ed.history.length > 200) ed.history.shift();
          }
        }

        if (trimmed === 'clear' || trimmed === 'cls') {
          rt.term.clear();
          rt.lastExitCode = 0;
          writePrompt(rt);
          return;
        }

        if (!trimmed) {
          rt.lastExitCode = 0;
          writePrompt(rt);
          return;
        }

        rt.busy = true;
        setTabs((prev) =>
          prev.map((t) => (t.sessionId === sessionId ? { ...t, busy: true } : t))
        );
        void platformAdapter.executeTerminalCommand(sessionId, command);
        return;
      }

      // Backspace
      if (data === '\x7f' || data === '\b') {
        if (ed.cursor > 0) {
          const prev = ed.cursor;
          ed.line = ed.line.slice(0, ed.cursor - 1) + ed.line.slice(ed.cursor);
          ed.cursor -= 1;
          renderEditedLine(rt, prev);
        }
        return;
      }

      // Escape sequences
      if (data === '\x1b[D') {
        // Left
        if (ed.cursor > 0) {
          ed.cursor -= 1;
          rt.term.write('\x1b[D');
        }
        return;
      }
      if (data === '\x1b[C') {
        // Right
        if (ed.cursor < ed.line.length) {
          ed.cursor += 1;
          rt.term.write('\x1b[C');
        }
        return;
      }
      if (data === '\x1b[H' || data === '\x01') {
        // Home / Ctrl+A
        if (ed.cursor > 0) {
          rt.term.write(`\x1b[${ed.cursor}D`);
          ed.cursor = 0;
        }
        return;
      }
      if (data === '\x1b[F' || data === '\x05') {
        // End / Ctrl+E
        const diff = ed.line.length - ed.cursor;
        if (diff > 0) {
          rt.term.write(`\x1b[${diff}C`);
          ed.cursor = ed.line.length;
        }
        return;
      }
      if (data === '\x1b[3~') {
        // Delete
        if (ed.cursor < ed.line.length) {
          const prev = ed.cursor;
          ed.line = ed.line.slice(0, ed.cursor) + ed.line.slice(ed.cursor + 1);
          renderEditedLine(rt, prev);
        }
        return;
      }
      if (data === '\x1b[A') {
        // Up history
        if (ed.history.length === 0) return;
        const prev = ed.cursor;
        if (ed.historyIndex === -1) {
          ed.draftBeforeHistory = ed.line;
          ed.historyIndex = ed.history.length - 1;
        } else if (ed.historyIndex > 0) {
          ed.historyIndex -= 1;
        }
        ed.line = ed.history[ed.historyIndex] ?? '';
        ed.cursor = ed.line.length;
        renderEditedLine(rt, prev);
        return;
      }
      if (data === '\x1b[B') {
        // Down history
        if (ed.historyIndex === -1) return;
        const prev = ed.cursor;
        if (ed.historyIndex < ed.history.length - 1) {
          ed.historyIndex += 1;
          ed.line = ed.history[ed.historyIndex] ?? '';
        } else {
          ed.historyIndex = -1;
          ed.line = ed.draftBeforeHistory;
        }
        ed.cursor = ed.line.length;
        renderEditedLine(rt, prev);
        return;
      }

      // Ignore unhandled control/escape sequences
      if (data.startsWith('\x1b')) return;

      // Printable text or pasted multi-char text (strip newlines)
      const sanitized = data.replace(/[\r\n]+/g, ' ');
      if (!sanitized) return;
      const prev = ed.cursor;
      ed.line = ed.line.slice(0, ed.cursor) + sanitized + ed.line.slice(ed.cursor);
      ed.cursor += sanitized.length;
      renderEditedLine(rt, prev);
    },
    [renderEditedLine, writePrompt]
  );

  const createNewSession = useCallback(
    async (shellIdOverride?: string) => {
      if (!isDesktop) return;
      const info = await platformAdapter.createTerminalSession({
        cwd: repoPath || undefined,
        shellId: shellIdOverride || selectedShellId || undefined,
      });

      const term = new XTerm({
        cursorBlink: true,
        fontFamily: "var(--font-mono), 'JetBrains Mono', Consolas, monospace",
        fontSize: 12.5,
        lineHeight: 1.35,
        scrollback: 3000,
        convertEol: true,
        theme: buildXtermTheme(),
      });
      const fitAddon = new FitAddon();
      term.loadAddon(fitAddon);

      term.attachCustomKeyEventHandler((ev) => {
        // Allow Ctrl+` / Cmd+` to toggle the terminal drawer globally
        if ((ev.ctrlKey || ev.metaKey) && ev.key === '`') {
          return false;
        }
        // Ctrl+Shift+C to copy selection
        if (ev.type === 'keydown' && (ev.ctrlKey || ev.metaKey) && ev.shiftKey && ev.key.toLowerCase() === 'c') {
          const sel = term.getSelection();
          if (sel) void platformAdapter.copyText(sel);
          return false;
        }
        // Ctrl+Shift+V to paste
        if (ev.type === 'keydown' && (ev.ctrlKey || ev.metaKey) && ev.shiftKey && ev.key.toLowerCase() === 'v') {
          void navigator.clipboard.readText().then((txt) => {
            if (txt) handleTerminalInput(info.sessionId, txt);
          });
          return false;
        }
        return true;
      });

      term.onData((data) => {
        handleTerminalInput(info.sessionId, data);
      });

      const runtime: TerminalRuntime = {
        term,
        fitAddon,
        containerEl: null,
        editor: {
          line: '',
          cursor: 0,
          history: [],
          historyIndex: -1,
          draftBeforeHistory: '',
        },
        busy: false,
        cwd: info.cwd,
        lastExitCode: 0,
      };
      runtimesRef.current.set(info.sessionId, runtime);

      setTabs((prev) => [
        ...prev,
        {
          sessionId: info.sessionId,
          shellId: info.shellId,
          shellName: info.shellName,
          cwd: info.cwd,
          busy: false,
          lastExitCode: 0,
        },
      ]);
      setActiveSessionId(info.sessionId);
    },
    [handleTerminalInput, repoPath, selectedShellId]
  );

  const closeTab = useCallback((sessionId: string) => {
    void platformAdapter.closeTerminalSession(sessionId);
    const rt = runtimesRef.current.get(sessionId);
    if (rt) {
      try {
        rt.term.dispose();
      } catch {
        // ignore
      }
      runtimesRef.current.delete(sessionId);
    }
    setTabs((prev) => {
      const next = prev.filter((t) => t.sessionId !== sessionId);
      if (activeSessionIdRef.current === sessionId) {
        setActiveSessionId(next[next.length - 1]?.sessionId ?? null);
      }
      return next;
    });
  }, []);

  // Load available shells once on mount
  useEffect(() => {
    if (!isDesktop) return;
    let cancelled = false;
    void platformAdapter.listTerminalShells().then((list) => {
      if (cancelled || !list.length) return;
      setShells(list);
      setSelectedShellId((cur) => cur || list[0].id);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-create first terminal session when opened
  useEffect(() => {
    if (!isOpen || !isDesktop) return;
    if (tabsRef.current.length === 0) {
      void createNewSession();
    } else if (activeSessionIdRef.current) {
      const rt = runtimesRef.current.get(activeSessionIdRef.current);
      if (rt) {
        requestAnimationFrame(() => {
          try {
            rt.fitAddon.fit();
            rt.term.focus();
          } catch {
            // ignore
          }
        });
      }
    }
  }, [isOpen, createNewSession]);

  // Subscribe to backend terminal IPC events
  useEffect(() => {
    if (!isDesktop) return;
    const unsubData = platformAdapter.onTerminalData(({ sessionId, data }) => {
      const rt = runtimesRef.current.get(sessionId);
      if (!rt) return;
      rt.term.write(data);
    });
    const unsubPrompt = platformAdapter.onTerminalPrompt(({ sessionId, exitCode, cwd }) => {
      const rt = runtimesRef.current.get(sessionId);
      if (!rt) return;
      rt.busy = false;
      rt.cwd = cwd;
      rt.lastExitCode = exitCode;
      setTabs((prev) =>
        prev.map((t) =>
          t.sessionId === sessionId ? { ...t, busy: false, cwd, lastExitCode: exitCode } : t
        )
      );
      writePrompt(rt);
    });
    const unsubExit = platformAdapter.onTerminalExit(({ sessionId, code }) => {
      const rt = runtimesRef.current.get(sessionId);
      if (!rt) return;
      rt.busy = false;
      rt.term.write(`\r\n\x1b[90m[Process exited with code ${code}]\x1b[0m\r\n`);
      setTabs((prev) =>
        prev.map((t) => (t.sessionId === sessionId ? { ...t, busy: false } : t))
      );
    });
    return () => {
      unsubData();
      unsubPrompt();
      unsubExit();
    };
  }, [writePrompt]);

  // Update xterm theme when themePreset changes
  useEffect(() => {
    const theme = buildXtermTheme();
    for (const rt of runtimesRef.current.values()) {
      rt.term.options.theme = theme;
    }
  }, [themePreset]);

  // Dispose all sessions on unmount
  useEffect(() => {
    return () => {
      for (const [id, rt] of runtimesRef.current.entries()) {
        void platformAdapter.closeTerminalSession(id);
        try {
          rt.term.dispose();
        } catch {
          // ignore
        }
      }
      runtimesRef.current.clear();
    };
  }, []);

  // Drag resize handler
  useEffect(() => {
    if (!resizing) return;
    const onMove = (e: MouseEvent) => {
      const next = Math.min(520, Math.max(140, window.innerHeight - 24 - e.clientY));
      onHeightChange(next);
    };
    const onUp = () => setResizing(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizing, onHeightChange]);

  // Refit active terminal when height, isOpen, or activeSessionId changes
  useEffect(() => {
    if (!isOpen || !activeSessionId) return;
    const rt = runtimesRef.current.get(activeSessionId);
    if (!rt) return;
    const id = requestAnimationFrame(() => {
      try {
        rt.fitAddon.fit();
        rt.term.focus();
      } catch {
        // ignore
      }
    });
    return () => cancelAnimationFrame(id);
  }, [isOpen, height, activeSessionId]);

  const attachTerminalContainer = useCallback(
    (sessionId: string) => (el: HTMLDivElement | null) => {
      const rt = runtimesRef.current.get(sessionId);
      if (!rt || !el) return;
      if (rt.containerEl === el) return;
      rt.containerEl = el;
      rt.term.open(el);
      rt.term.writeln(`\x1b[90mJejakGit Integrated Terminal (${rt.cwd})\x1b[0m`);
      writePrompt(rt);
      requestAnimationFrame(() => {
        try {
          rt.fitAddon.fit();
          rt.term.focus();
        } catch {
          // ignore
        }
      });
    },
    [writePrompt]
  );

  if (!isOpen) return null;

  const activeTab = tabs.find((t) => t.sessionId === activeSessionId) ?? null;

  return (
    <section
      className="kl-terminal-drawer"
      style={{ height }}
      aria-label="Integrated Terminal"
    >
      <div
        className={`kl-terminal-resizer${resizing ? ' active' : ''}`}
        onMouseDown={(e) => {
          e.preventDefault();
          setResizing(true);
        }}
        title="Drag to resize terminal"
      />

      <div className="kl-terminal-hdr">
        <div className="kl-terminal-hdr-left">
          <span className="kl-terminal-title">
            <SquareTerminal size={13} color="var(--accent-text)" />
            <span>Terminal</span>
          </span>

          {isDesktop && (
            <div className="kl-terminal-tabs" role="tablist">
              {tabs.map((tab) => {
                const isActive = tab.sessionId === activeSessionId;
                return (
                  <div
                    key={tab.sessionId}
                    role="tab"
                    aria-selected={isActive}
                    className={`kl-terminal-tab${isActive ? ' active' : ''}`}
                    onClick={() => setActiveSessionId(tab.sessionId)}
                    title={`${tab.shellName} — ${tab.cwd}`}
                  >
                    {tab.busy && <span className="kl-terminal-busy-dot" />}
                    <span className="kl-terminal-tab-label">
                      {tab.shellName}: {basenameOfPath(tab.cwd)}
                    </span>
                    <button
                      type="button"
                      className="kl-terminal-tab-close"
                      onClick={(e) => {
                        e.stopPropagation();
                        closeTab(tab.sessionId);
                      }}
                      title="Close terminal tab"
                      aria-label="Close terminal tab"
                    >
                      <X size={11} />
                    </button>
                  </div>
                );
              })}

              {shells.length > 1 && (
                <select
                  className="kl-terminal-shell-select"
                  value={selectedShellId}
                  onChange={(e) => setSelectedShellId(e.target.value)}
                  title="Select shell for new terminal"
                  aria-label="Select shell"
                >
                  {shells.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                className="kl-icon-btn"
                onClick={() => void createNewSession()}
                title="New terminal tab"
                aria-label="New terminal tab"
              >
                <Plus size={13} />
              </button>
            </div>
          )}
        </div>

        <div className="kl-terminal-hdr-actions">
          {activeTab?.busy && (
            <button
              type="button"
              className="kl-btn-secondary kl-terminal-mini-btn"
              onClick={() => void platformAdapter.interruptTerminalSession(activeTab.sessionId)}
              title="Interrupt running command (Ctrl+C)"
            >
              <Square size={10} /> Stop
            </button>
          )}
          {activeTab && (
            <button
              type="button"
              className="kl-btn-secondary kl-terminal-mini-btn"
              onClick={() => {
                const rt = runtimesRef.current.get(activeTab.sessionId);
                if (!rt) return;
                rt.term.clear();
                if (!rt.busy) writePrompt(rt);
                rt.term.focus();
              }}
              title="Clear terminal (Ctrl+L)"
            >
              <Trash2 size={11} /> Clear
            </button>
          )}
          <button
            type="button"
            className="kl-icon-btn"
            onClick={onClose}
            title="Close terminal (Ctrl+`)"
            aria-label="Close terminal"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="kl-terminal-body">
        {!isDesktop ? (
          <div className="kl-terminal-empty">
            Integrated Terminal is available in the JejakGit desktop app.
          </div>
        ) : (
          tabs.map((tab) => (
            <div
              key={tab.sessionId}
              ref={attachTerminalContainer(tab.sessionId)}
              className="kl-terminal-viewport"
              style={{ display: tab.sessionId === activeSessionId ? 'block' : 'none' }}
            />
          ))
        )}
      </div>
    </section>
  );
};
