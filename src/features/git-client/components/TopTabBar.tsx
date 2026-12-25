import React from 'react';
import { FolderGit2, KanbanSquare, GanttChart, Plus, X } from 'lucide-react';
import type { RepoTab } from '../types';
import { JejakGitMark, JejakGitWordmark } from '../../../components/BrandMark';

interface TopTabBarProps {
  tabs: RepoTab[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewTab: () => void;
}

export const TopTabBar: React.FC<TopTabBarProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onNewTab,
}) => {
  return (
    <header className="kl-tabstrip">
      <div className="kl-window-dots" aria-hidden="true">
        <span className="kl-dot" style={{ background: '#EF4444' }} />
        <span className="kl-dot" style={{ background: '#F59E0B' }} />
        <span className="kl-dot" style={{ background: '#22C55E' }} />
      </div>

      <div className="kl-brand">
        <JejakGitMark variant="glyph" size={16} />
        <JejakGitWordmark fontSize={12} />
      </div>

      <nav className="kl-tabs" aria-label="Workspace Tabs">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          const Icon =
            tab.kind === 'boards'
              ? KanbanSquare
              : tab.kind === 'timelines'
              ? GanttChart
              : FolderGit2;

          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              tabIndex={0}
              className={`kl-tab${isActive ? ' active' : ''}`}
              onClick={() => onSelectTab(tab.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onSelectTab(tab.id);
              }}
            >
              <Icon size={13} color={isActive ? '#38BDF8' : '#9AA4B2'} />
              <span>{tab.label}</span>
              {tab.kind === 'repo' && tabs.filter((t) => t.kind === 'repo').length > 1 && (
                <span
                  className="kl-tab-close"
                  title="Close tab"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                >
                  <X size={11} />
                </span>
              )}
            </div>
          );
        })}

        <button
          type="button"
          className="kl-tab-add"
          title="Open / Add Repository Tab (Ctrl+O)"
          onClick={onNewTab}
        >
          <Plus size={14} />
        </button>
      </nav>
    </header>
  );
};
