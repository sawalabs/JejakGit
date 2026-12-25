import { icons } from '/icons.js';

const GRAPH_COLORS = [
  '#15a0bf',
  '#0669f7',
  '#8e00c2',
  '#c517b6',
  '#d90171',
  '#cd0101',
  '#f25d2e',
  '#2ece9d',
];

const ROW_HEIGHT = 30;
const LANE_WIDTH = 16;
const GRAPH_PAD_X = 12;
const RECENT_KEY = 'jejakgit_recent_repos';

const state = {
  repo: null,
  data: null,
  selectedMode: 'wip',
  selectedSha: null,
  selectedCommit: null,
  activeDiffFile: null,
  activeDiff: '',
  searchQuery: '',
  refFilter: '',
  commitSummary: '',
  commitDesc: '',
  amendCommit: false,
};

const $ = (id) => document.getElementById(id);

function getRecentRepos() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveRecentRepo(repoPath) {
  if (!repoPath) return;
  const list = [repoPath, ...getRecentRepos().filter((p) => p !== repoPath)].slice(0, 6);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
}

function showToast(msg, isError = false) {
  const el = document.createElement('div');
  el.className = `toast${isError ? ' error' : ''}`;
  el.textContent = msg;
  $('toast-container').appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function setStatus(msg) {
  $('status-msg').textContent = msg;
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

function getFilteredCommits() {
  if (!state.data) return [];
  const query = state.searchQuery.trim().toLowerCase();
  if (!query) return state.data.graph.commits;
  return state.data.graph.commits.filter(
    (c) =>
      c.subject.toLowerCase().includes(query) ||
      c.author.toLowerCase().includes(query) ||
      c.shortSha.toLowerCase().includes(query) ||
      c.refs.some((r) => r.toLowerCase().includes(query))
  );
}

async function refreshRepo() {
  try {
    setStatus('Loading repository...');
    const qs = state.repo ? `?repo=${encodeURIComponent(state.repo)}` : '';
    const data = await api(`/api/repo/state${qs}`);
    state.repo = data.repo;
    state.data = data;
    saveRecentRepo(data.repo);

    $('empty-state').classList.add('hidden');
    $('graph-canvas-wrap').classList.remove('hidden');
    $('repo-name').textContent = data.name;
    $('head-branch-pill').textContent = data.refs.headBranch;

    const hasWip = data.status.staged.length > 0 || data.status.unstaged.length > 0;
    if (state.selectedMode === 'wip' && !hasWip && data.graph.commits.length > 0) {
      state.selectedMode = 'commit';
      state.selectedSha = data.graph.commits[0].sha;
    } else if (state.selectedMode === 'commit') {
      const stillExists = data.graph.commits.some((c) => c.sha === state.selectedSha);
      if (!stillExists) {
        if (hasWip || data.graph.commits.length === 0) {
          state.selectedMode = 'wip';
          state.selectedSha = null;
        } else {
          state.selectedSha = data.graph.commits[0].sha;
        }
      }
    }

    renderRefs();
    renderGraph();
    await renderRightPanel();
    setStatus(`${data.repo} • ${data.graph.commits.length} commits loaded`);
  } catch (err) {
    $('empty-state').classList.remove('hidden');
    $('graph-canvas-wrap').classList.add('hidden');
    $('repo-name').textContent = 'No Repository';
    $('head-branch-pill').textContent = '';
    renderRecentReposEmpty();
    renderFolderBrowser($('empty-folder-browser'), '', (p) => {
      $('empty-repo-input').value = p;
    }, async (p) => {
      try {
        await openRepoPath(p);
      } catch (e) {
        showToast(e.message, true);
      }
    });
    setStatus(err.message);
  }
}

async function renderFolderBrowser(container, initialDir, onSelectPath, onOpenRepo) {
  if (!container) return;
  let currentDir = initialDir || '';

  async function load(dir) {
    try {
      const listing = await api(`/api/fs/list${dir ? `?dir=${encodeURIComponent(dir)}` : ''}`);
      currentDir = listing.current;
      container.innerHTML = '';

      const bar = document.createElement('div');
      bar.className = 'fb-bar';

      if (listing.drives && listing.drives.length > 0) {
        const drivesWrap = document.createElement('div');
        drivesWrap.className = 'fb-drives';
        listing.drives.forEach((drv) => {
          const db = document.createElement('button');
          db.type = 'button';
          db.className = `fb-drive-btn${currentDir.toUpperCase().startsWith(drv.toUpperCase()) ? ' active' : ''}`;
          db.textContent = drv.replace('\\', '');
          db.onclick = () => load(drv);
          drivesWrap.appendChild(db);
        });
        bar.appendChild(drivesWrap);
      }

      if (listing.parent) {
        const upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.className = 'tiny-btn';
        upBtn.title = 'Parent folder';
        upBtn.innerHTML = `${icons.levelUp(12)} Up`;
        upBtn.onclick = () => load(listing.parent);
        bar.appendChild(upBtn);
      }

      const pathLabel = document.createElement('span');
      pathLabel.className = 'fb-path';
      pathLabel.title = listing.current;
      pathLabel.textContent = listing.current;
      bar.appendChild(pathLabel);

      if (listing.currentIsRepo && onOpenRepo) {
        const openHere = document.createElement('button');
        openHere.type = 'button';
        openHere.className = 'tiny-btn';
        openHere.style.background = 'rgba(46, 206, 157, 0.22)';
        openHere.style.color = '#2ece9d';
        openHere.textContent = 'Open This Repo';
        openHere.onclick = () => onOpenRepo(listing.current);
        bar.appendChild(openHere);
      }

      container.appendChild(bar);

      const list = document.createElement('div');
      list.className = 'fb-list';

      if (listing.folders.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'fb-row';
        empty.textContent = 'No subfolders';
        list.appendChild(empty);
      } else {
        listing.folders.forEach((f) => {
          const row = document.createElement('div');
          row.className = `fb-row${f.isGitRepo ? ' is-repo' : ''}`;
          row.innerHTML = `
            <span class="fb-row-left">
              ${f.isGitRepo ? icons.folderGit(14) : icons.folder(14)}
              <span>${escapeHtml(f.name)}</span>
            </span>
            ${f.isGitRepo ? '<span class="fb-repo-badge">GIT REPO</span>' : ''}
          `;
          row.onclick = () => {
            if (onSelectPath) onSelectPath(f.path);
            if (f.isGitRepo && onOpenRepo) {
              // Single click selects; double-click opens or click Open button
              row.title = 'Double-click to open repository';
            } else {
              load(f.path);
            }
          };
          row.ondblclick = () => {
            if (f.isGitRepo && onOpenRepo) {
              onOpenRepo(f.path);
            } else {
              load(f.path);
            }
          };
          list.appendChild(row);
        });
      }
      container.appendChild(list);
    } catch (err) {
      container.innerHTML = `<div class="fb-row">${escapeHtml(err.message)}</div>`;
    }
  }

  await load(currentDir);
}

function renderRecentReposEmpty() {
  const wrap = $('recent-repos-empty');
  if (!wrap) return;
  wrap.innerHTML = '';
  const recents = getRecentRepos();
  if (recents.length === 0) return;
  const title = document.createElement('div');
  title.className = 'ref-group-title';
  title.textContent = 'Recent Repositories';
  wrap.appendChild(title);
  recents.forEach((r) => {
    const btn = document.createElement('button');
    btn.className = 'recent-repo-btn';
    btn.innerHTML = `${icons.folderGit(13)} <span>${escapeHtml(r)}</span>`;
    btn.onclick = async () => {
      try {
        await openRepoPath(r);
      } catch (err) {
        showToast(err.message, true);
      }
    };
    wrap.appendChild(btn);
  });
}

async function openRepoPath(targetPath) {
  const res = await api('/api/repo/open', {
    method: 'POST',
    body: JSON.stringify({ path: targetPath }),
  });
  state.repo = res.root;
  state.selectedMode = 'wip';
  state.selectedSha = null;
  state.activeDiffFile = null;
  state.activeDiff = '';
  await refreshRepo();
  showToast(`Opened ${res.root}`);
}

function renderRefs() {
  const container = $('refs-container');
  container.innerHTML = '';
  if (!state.data) return;

  const filter = state.refFilter.trim().toLowerCase();
  const { localBranches, remoteBranches, tags, stashes } = state.data.refs;
  const remotes = state.data.remotes || [];

  const addGroup = (title, items, renderItem, headerExtra = null) => {
    const filtered = items.filter((item) =>
      (item.name || item.ref || '').toLowerCase().includes(filter)
    );
    if (filtered.length === 0 && !headerExtra) return;
    const group = document.createElement('div');
    group.className = 'ref-group';
    const hdr = document.createElement('div');
    hdr.className = 'ref-group-header';
    const h = document.createElement('div');
    h.className = 'ref-group-title';
    h.textContent = `${title} (${filtered.length})`;
    hdr.appendChild(h);
    if (headerExtra) hdr.appendChild(headerExtra);
    group.appendChild(hdr);
    filtered.forEach((item) => group.appendChild(renderItem(item)));
    container.appendChild(group);
  };

  const addBranchBtn = document.createElement('button');
  addBranchBtn.className = 'ref-action-btn';
  addBranchBtn.innerHTML = icons.plus(12);
  addBranchBtn.title = 'New Branch';
  addBranchBtn.onclick = () => promptCreateBranch('HEAD');

  addGroup(
    'Local',
    localBranches,
    (b) => {
      const el = document.createElement('div');
      el.className = `ref-item${b.isCurrent ? ' current' : ''}`;
      el.title = 'Double-click to checkout';
      el.innerHTML = `
        <span class="ref-name">${b.isCurrent ? icons.dot(10) : icons.branch(13)}<span>${escapeHtml(b.name)}</span></span>
        <span class="ref-sha">${b.sha}</span>
        <span class="ref-item-actions"></span>
      `;
      const actions = el.querySelector('.ref-item-actions');
      if (!b.isCurrent) {
        const mergeBtn = makeRefBtn(icons.merge(12), `Merge ${b.name} into current`, async () => {
          await api('/api/merge', { method: 'POST', body: JSON.stringify({ repo: state.repo, ref: b.name }) });
          showToast(`Merged ${b.name}`);
          await refreshRepo();
        });
        const delBtn = makeRefBtn(icons.trash(12), `Delete ${b.name}`, async () => {
          try {
            await api('/api/branch/delete', { method: 'POST', body: JSON.stringify({ repo: state.repo, name: b.name }) });
          } catch {
            if (confirm(`Branch "${b.name}" is not fully merged. Force delete?`)) {
              await api('/api/branch/delete', { method: 'POST', body: JSON.stringify({ repo: state.repo, name: b.name, force: true }) });
            } else {
              return;
            }
          }
          showToast(`Deleted branch ${b.name}`);
          await refreshRepo();
        }, true);
        actions.append(mergeBtn, delBtn);
      }
      const renBtn = makeRefBtn(icons.edit(12), `Rename ${b.name}`, () => promptRenameBranch(b.name));
      actions.appendChild(renBtn);

      el.ondblclick = async () => {
        try {
          await api('/api/checkout', { method: 'POST', body: JSON.stringify({ repo: state.repo, ref: b.name }) });
          showToast(`Checked out ${b.name}`);
          await refreshRepo();
        } catch (err) {
          showToast(err.message, true);
        }
      };
      return el;
    },
    addBranchBtn
  );

  addGroup('Remote Branches', remoteBranches, (b) => {
    const el = document.createElement('div');
    el.className = 'ref-item';
    el.title = 'Double-click to checkout & track';
    el.innerHTML = `<span class="ref-name">${icons.cloud(13)}<span>${escapeHtml(b.name)}</span></span><span class="ref-sha">${b.sha}</span>`;
    el.ondblclick = async () => {
      try {
        await api('/api/checkout', { method: 'POST', body: JSON.stringify({ repo: state.repo, ref: b.name, isRemote: true }) });
        showToast(`Checked out tracking branch for ${b.name}`);
        await refreshRepo();
      } catch (err) {
        showToast(err.message, true);
      }
    };
    return el;
  });

  const addRemoteBtn = document.createElement('button');
  addRemoteBtn.className = 'ref-action-btn';
  addRemoteBtn.innerHTML = icons.plus(12);
  addRemoteBtn.title = 'Add Remote';
  addRemoteBtn.onclick = promptAddRemote;

  addGroup(
    'Remotes',
    remotes,
    (r) => {
      const el = document.createElement('div');
      el.className = 'ref-item';
      el.title = r.url;
      el.innerHTML = `
        <span class="ref-name">${icons.remote(13)}<span>${escapeHtml(r.name)}</span></span>
        <span class="ref-sha">${escapeHtml(r.url.replace(/^https?:\/\//, '').slice(0, 14))}</span>
        <span class="ref-item-actions"></span>
      `;
      el.querySelector('.ref-item-actions').appendChild(
        makeRefBtn(icons.trash(12), `Remove remote ${r.name}`, async () => {
          await api('/api/remote/remove', { method: 'POST', body: JSON.stringify({ repo: state.repo, name: r.name }) });
          showToast(`Removed remote ${r.name}`);
          await refreshRepo();
        }, true)
      );
      return el;
    },
    addRemoteBtn
  );

  const addTagBtn = document.createElement('button');
  addTagBtn.className = 'ref-action-btn';
  addTagBtn.innerHTML = icons.plus(12);
  addTagBtn.title = 'Create Tag on HEAD';
  addTagBtn.onclick = () => promptCreateTag('HEAD');

  addGroup(
    'Tags',
    tags,
    (t) => {
      const el = document.createElement('div');
      el.className = 'ref-item';
      el.title = 'Double-click to checkout tag';
      el.innerHTML = `
        <span class="ref-name">${icons.tag(13)}<span>${escapeHtml(t.name)}</span></span>
        <span class="ref-sha">${t.sha}</span>
        <span class="ref-item-actions"></span>
      `;
      el.querySelector('.ref-item-actions').appendChild(
        makeRefBtn(icons.trash(12), `Delete tag ${t.name}`, async () => {
          await api('/api/tag/delete', { method: 'POST', body: JSON.stringify({ repo: state.repo, name: t.name }) });
          showToast(`Deleted tag ${t.name}`);
          await refreshRepo();
        }, true)
      );
      el.ondblclick = async () => {
        try {
          await api('/api/checkout', { method: 'POST', body: JSON.stringify({ repo: state.repo, ref: t.name }) });
          showToast(`Checked out tag ${t.name}`);
          await refreshRepo();
        } catch (err) {
          showToast(err.message, true);
        }
      };
      return el;
    },
    addTagBtn
  );

  addGroup('Stashes', stashes, (s) => {
    const el = document.createElement('div');
    el.className = 'ref-item';
    el.innerHTML = `
      <span class="ref-name">${icons.stash(13)}<span>${escapeHtml(s.message)}</span></span>
      <span class="ref-sha">${s.ref}</span>
      <span class="ref-item-actions"></span>
    `;
    const actions = el.querySelector('.ref-item-actions');
    actions.append(
      makeRefBtn(icons.check(12), 'Apply stash', async () => {
        await api('/api/stash/apply', { method: 'POST', body: JSON.stringify({ repo: state.repo, ref: s.ref, pop: false }) });
        showToast(`Applied ${s.ref}`);
        await refreshRepo();
      }),
      makeRefBtn(icons.pop(12), 'Pop stash', async () => {
        await api('/api/stash/apply', { method: 'POST', body: JSON.stringify({ repo: state.repo, ref: s.ref, pop: true }) });
        showToast(`Popped ${s.ref}`);
        await refreshRepo();
      }),
      makeRefBtn(icons.trash(12), 'Drop stash', async () => {
        await api('/api/stash/drop', { method: 'POST', body: JSON.stringify({ repo: state.repo, ref: s.ref }) });
        showToast(`Dropped ${s.ref}`);
        await refreshRepo();
      }, true)
    );
    return el;
  });
}

function makeRefBtn(iconHtml, title, handler, isDanger = false) {
  const btn = document.createElement('button');
  btn.className = `ref-action-btn${isDanger ? ' danger' : ''}`;
  btn.innerHTML = iconHtml;
  btn.title = title;
  btn.onclick = async (e) => {
    e.stopPropagation();
    try {
      await handler();
    } catch (err) {
      showToast(err.message, true);
    }
  };
  return btn;
}

function renderGraph() {
  const rowsEl = $('graph-rows');
  const svgEl = $('graph-svg');
  rowsEl.innerHTML = '';
  svgEl.innerHTML = '';
  if (!state.data) return;

  const { status, graph } = state.data;
  const hasWip = status.staged.length > 0 || status.unstaged.length > 0;
  const query = state.searchQuery.trim().toLowerCase();
  const commits = getFilteredCommits();

  const showWipRow = hasWip || commits.length === 0;
  const rowOffset = showWipRow ? 1 : 0;
  const totalRows = commits.length + rowOffset;
  const svgWidth = Math.max(120, (graph.maxLanes + 1) * LANE_WIDTH + 20);
  svgEl.setAttribute('width', String(svgWidth));
  svgEl.setAttribute('height', String(totalRows * ROW_HEIGHT));

  if (showWipRow) {
    const wipRow = document.createElement('div');
    wipRow.className = `commit-row wip-row${state.selectedMode === 'wip' ? ' selected' : ''}`;
    const wipLabel = hasWip
      ? `// Working Directory (${status.staged.length} staged, ${status.unstaged.length} unstaged)`
      : '// Clean Working Directory (No commits yet — create a file to commit)';
    wipRow.innerHTML = `
      <div></div>
      <div class="commit-msg-cell">
        <span class="tag-pill head">WIP</span>
        <span class="commit-subject">${wipLabel}</span>
      </div>
      <div class="commit-author">You</div>
      <div class="commit-date">now</div>
      <div class="commit-sha">WIP</div>
    `;
    wipRow.onclick = () => {
      state.selectedMode = 'wip';
      state.activeDiffFile = null;
      state.activeDiff = '';
      renderGraph();
      renderRightPanel();
    };
    rowsEl.appendChild(wipRow);

    const cx = GRAPH_PAD_X;
    const cy = ROW_HEIGHT / 2;
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', cx);
    circle.setAttribute('cy', cy);
    circle.setAttribute('r', '5.5');
    circle.setAttribute('fill', '#1C1E23');
    circle.setAttribute('stroke', '#2ece9d');
    circle.setAttribute('stroke-width', '2');
    circle.setAttribute('stroke-dasharray', '2 2');
    svgEl.appendChild(circle);

    if (commits.length > 0 && !query) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', cx);
      line.setAttribute('y1', cy + 6);
      line.setAttribute('x2', GRAPH_PAD_X + commits[0].lane * LANE_WIDTH);
      line.setAttribute('y2', ROW_HEIGHT + ROW_HEIGHT / 2);
      line.setAttribute('stroke', '#2ece9d');
      line.setAttribute('stroke-width', '1.8');
      line.setAttribute('stroke-dasharray', '3 3');
      svgEl.appendChild(line);
    }
  }

  if (!query) {
    commits.forEach((c, idx) => {
      const r1 = idx + rowOffset;
      const x1 = GRAPH_PAD_X + c.lane * LANE_WIDTH;
      const y1 = r1 * ROW_HEIGHT + ROW_HEIGHT / 2;

      for (const link of c.parentLinks) {
        if (link.targetRow === null) continue;
        const r2 = link.targetRow + rowOffset;
        const x2 = GRAPH_PAD_X + link.targetLane * LANE_WIDTH;
        const y2 = r2 * ROW_HEIGHT + ROW_HEIGHT / 2;
        const color = GRAPH_COLORS[c.lane === link.targetLane ? c.colorIndex : link.targetLane % 8];

        const pathEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        if (x1 === x2) {
          pathEl.setAttribute('d', `M ${x1} ${y1} L ${x2} ${y2}`);
        } else {
          const midY = y1 + ROW_HEIGHT * 0.6;
          pathEl.setAttribute('d', `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${y1 + 4}, ${x2} ${y2}`);
        }
        pathEl.setAttribute('fill', 'none');
        pathEl.setAttribute('stroke', color);
        pathEl.setAttribute('stroke-width', '2');
        svgEl.appendChild(pathEl);
      }
    });
  }

  commits.forEach((c, idx) => {
    const r = idx + rowOffset;
    const cx = GRAPH_PAD_X + (query ? 0 : c.lane) * LANE_WIDTH;
    const cy = r * ROW_HEIGHT + ROW_HEIGHT / 2;
    const color = GRAPH_COLORS[c.colorIndex];

    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', cx);
    circle.setAttribute('cy', cy);
    circle.setAttribute('r', '4.5');
    circle.setAttribute('fill', color);
    circle.setAttribute('stroke', '#1C1E23');
    circle.setAttribute('stroke-width', '1.5');
    svgEl.appendChild(circle);

    const refBadges = c.refs
      .map((ref) => {
        if (ref.startsWith('HEAD -> ')) {
          return `<span class="tag-pill head">${icons.branch(10)} ${escapeHtml(ref.slice(8))}</span>`;
        }
        if (ref.startsWith('tag: ')) {
          return `<span class="tag-pill tag">${icons.tag(10)} ${escapeHtml(ref.slice(5))}</span>`;
        }
        if (ref.includes('/')) {
          return `<span class="tag-pill remote">${icons.cloud(10)} ${escapeHtml(ref)}</span>`;
        }
        return `<span class="tag-pill branch">${escapeHtml(ref)}</span>`;
      })
      .join('');

    const row = document.createElement('div');
    const isSelected = state.selectedMode === 'commit' && state.selectedSha === c.sha;
    row.className = `commit-row${isSelected ? ' selected' : ''}`;
    row.innerHTML = `
      <div></div>
      <div class="commit-msg-cell">${refBadges}<span class="commit-subject">${escapeHtml(c.subject)}</span></div>
      <div class="commit-author">${escapeHtml(c.author)}</div>
      <div class="commit-date">${escapeHtml(c.relativeDate)}</div>
      <div class="commit-sha">${escapeHtml(c.shortSha)}</div>
    `;
    row.onclick = async () => {
      state.selectedMode = 'commit';
      state.selectedSha = c.sha;
      state.activeDiffFile = null;
      state.activeDiff = '';
      renderGraph();
      await renderRightPanel();
    };
    rowsEl.appendChild(row);
  });
}

async function renderRightPanel() {
  const body = $('detail-body');
  body.innerHTML = '';
  if (!state.data) return;

  if (state.selectedMode === 'wip') {
    $('detail-title').textContent = 'WORKING DIRECTORY';
    const { staged, unstaged } = state.data.status;
    $('detail-badge').textContent = `${staged.length + unstaged.length} files`;

    body.appendChild(
      buildFileSection(
        `Unstaged Files (${unstaged.length})`,
        unstaged,
        false,
        async () => {
          await api('/api/stage', { method: 'POST', body: JSON.stringify({ repo: state.repo, files: [] }) });
          await refreshRepo();
        },
        'Stage All'
      )
    );

    body.appendChild(
      buildFileSection(
        `Staged Files (${staged.length})`,
        staged,
        true,
        async () => {
          await api('/api/unstage', { method: 'POST', body: JSON.stringify({ repo: state.repo, files: [] }) });
          await refreshRepo();
        },
        'Unstage All'
      )
    );

    const formBox = document.createElement('div');
    formBox.className = 'section-box commit-form';
    formBox.innerHTML = `
      <label class="amend-row">
        <input id="chk-amend" type="checkbox" ${state.amendCommit ? 'checked' : ''} />
        <span>Amend previous commit</span>
      </label>
      <input id="commit-summary" class="commit-input" type="text" placeholder="Commit summary (required)" value="${escapeHtml(state.commitSummary)}" />
      <textarea id="commit-desc" class="commit-textarea" placeholder="Description (optional)">${escapeHtml(state.commitDesc)}</textarea>
      <button id="btn-commit" class="primary-btn" ${staged.length === 0 && !state.amendCommit ? 'disabled' : ''}>
        ${state.amendCommit ? 'Amend Commit' : `Commit ${staged.length} staged file${staged.length === 1 ? '' : 's'}`}
      </button>
    `;
    body.appendChild(formBox);

    const summaryEl = $('commit-summary');
    const descEl = $('commit-desc');
    const amendEl = $('chk-amend');

    summaryEl.oninput = (e) => { state.commitSummary = e.target.value; };
    descEl.oninput = (e) => { state.commitDesc = e.target.value; };
    amendEl.onchange = (e) => {
      state.amendCommit = e.target.checked;
      if (state.amendCommit && !state.commitSummary && state.data.graph.commits.length > 0) {
        state.commitSummary = state.data.graph.commits[0].subject;
      }
      renderRightPanel();
    };

    const doCommit = async () => {
      const summary = state.commitSummary.trim();
      if (!summary) return showToast('Enter a commit summary', true);
      try {
        await api('/api/commit', {
          method: 'POST',
          body: JSON.stringify({
            repo: state.repo,
            summary,
            description: state.commitDesc,
            amend: state.amendCommit,
          }),
        });
        state.commitSummary = '';
        state.commitDesc = '';
        state.amendCommit = false;
        showToast('Commit saved');
        await refreshRepo();
      } catch (err) {
        showToast(err.message, true);
      }
    };

    $('btn-commit').onclick = doCommit;
    summaryEl.onkeydown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') doCommit();
    };
    descEl.onkeydown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') doCommit();
    };
  } else if (state.selectedSha) {
    $('detail-title').textContent = `COMMIT ${state.selectedSha.slice(0, 7)}`;
    const details = await api(
      `/api/commit?repo=${encodeURIComponent(state.repo)}&sha=${encodeURIComponent(state.selectedSha)}`
    );
    state.selectedCommit = details;
    $('detail-badge').textContent = `${details.files.length} changed`;

    const meta = document.createElement('div');
    meta.className = 'section-box commit-meta';
    meta.innerHTML = `
      <h3>${escapeHtml(details.subject)}</h3>
      <div class="commit-meta-sub">${escapeHtml(details.author)} &lt;${escapeHtml(details.email)}&gt;</div>
      <div class="commit-meta-sub">${escapeHtml(details.date)} • SHA ${escapeHtml(details.shortSha)}</div>
      ${details.body ? `<pre style="white-space:pre-wrap;color:var(--text-secondary);font-family:inherit;margin-top:4px;">${escapeHtml(details.body)}</pre>` : ''}
      <div class="commit-action-bar">
        <button class="tiny-btn" id="act-checkout-commit">Checkout</button>
        <button class="tiny-btn" id="act-branch-commit">Branch Here</button>
        <button class="tiny-btn" id="act-tag-commit">Tag Here</button>
        <button class="tiny-btn" id="act-cherry-pick">Cherry-Pick</button>
        <button class="tiny-btn" id="act-revert">Revert</button>
        <button class="tiny-btn danger" id="act-reset-soft">Reset (Soft)</button>
      </div>
    `;
    body.appendChild(meta);

    $('act-checkout-commit').onclick = async () => {
      try {
        await api('/api/checkout', { method: 'POST', body: JSON.stringify({ repo: state.repo, ref: details.sha }) });
        showToast(`Checked out ${details.shortSha}`);
        await refreshRepo();
      } catch (err) { showToast(err.message, true); }
    };
    $('act-branch-commit').onclick = () => promptCreateBranch(details.sha);
    $('act-tag-commit').onclick = () => promptCreateTag(details.sha);
    $('act-cherry-pick').onclick = async () => {
      try {
        await api('/api/cherry-pick', { method: 'POST', body: JSON.stringify({ repo: state.repo, sha: details.sha }) });
        showToast(`Cherry-picked ${details.shortSha}`);
        await refreshRepo();
      } catch (err) { showToast(err.message, true); }
    };
    $('act-revert').onclick = async () => {
      try {
        await api('/api/revert', { method: 'POST', body: JSON.stringify({ repo: state.repo, sha: details.sha }) });
        showToast(`Reverted ${details.shortSha}`);
        await refreshRepo();
      } catch (err) { showToast(err.message, true); }
    };
    $('act-reset-soft').onclick = async () => {
      if (!confirm(`Soft-reset current branch to ${details.shortSha}?`)) return;
      try {
        await api('/api/reset', { method: 'POST', body: JSON.stringify({ repo: state.repo, sha: details.sha, mode: 'soft' }) });
        showToast(`Soft reset to ${details.shortSha}`);
        await refreshRepo();
      } catch (err) { showToast(err.message, true); }
    };

    const filesBox = document.createElement('div');
    filesBox.className = 'section-box';
    filesBox.innerHTML = `<div class="section-box-header"><span>Changed Files (${details.files.length})</span></div>`;
    const list = document.createElement('div');
    list.className = 'file-list';
    details.files.forEach((f) => {
      const row = document.createElement('div');
      row.className = `file-row${state.activeDiffFile === f.path ? ' active' : ''}`;
      row.innerHTML = `
        <div class="file-left">
          <span class="file-status status-${f.status[0]}">${escapeHtml(f.status[0])}</span>
          <span class="file-path">${escapeHtml(f.path)}</span>
        </div>
      `;
      row.onclick = async () => {
        state.activeDiffFile = f.path;
        const res = await api(
          `/api/diff?repo=${encodeURIComponent(state.repo)}&sha=${encodeURIComponent(details.sha)}&file=${encodeURIComponent(f.path)}`
        );
        state.activeDiff = res.diff;
        await renderRightPanel();
      };
      list.appendChild(row);
    });
    filesBox.appendChild(list);
    body.appendChild(filesBox);
  }

  if (state.activeDiffFile) {
    const diffBox = document.createElement('div');
    diffBox.className = 'section-box';
    const hdr = document.createElement('div');
    hdr.className = 'section-box-header';
    hdr.innerHTML = `<span>Diff: ${escapeHtml(state.activeDiffFile)}</span>`;
    const closeDiffBtn = document.createElement('button');
    closeDiffBtn.className = 'tiny-btn';
    closeDiffBtn.innerHTML = `${icons.close(11)} Close`;
    closeDiffBtn.onclick = () => {
      state.activeDiffFile = null;
      state.activeDiff = '';
      renderRightPanel();
    };
    hdr.appendChild(closeDiffBtn);
    diffBox.appendChild(hdr);

    const pre = document.createElement('div');
    pre.className = 'diff-box';
    const lines = (state.activeDiff || '(no diff output)').split('\n');
    for (const line of lines) {
      const div = document.createElement('div');
      div.className = 'diff-line';
      if (line.startsWith('+') && !line.startsWith('+++')) div.classList.add('diff-add');
      else if (line.startsWith('-') && !line.startsWith('---')) div.classList.add('diff-del');
      else if (line.startsWith('@@')) div.classList.add('diff-hunk');
      div.textContent = line;
      pre.appendChild(div);
    }
    diffBox.appendChild(pre);
    body.appendChild(diffBox);
  }
}

function buildFileSection(title, files, isStaged, bulkAction, bulkLabel) {
  const box = document.createElement('div');
  box.className = 'section-box';
  const hdr = document.createElement('div');
  hdr.className = 'section-box-header';
  hdr.innerHTML = `<span>${title}</span>`;
  if (files.length > 0) {
    const btn = document.createElement('button');
    btn.className = 'tiny-btn';
    btn.textContent = bulkLabel;
    btn.onclick = async () => {
      try {
        await bulkAction();
      } catch (err) {
        showToast(err.message, true);
      }
    };
    hdr.appendChild(btn);
  }
  box.appendChild(hdr);

  const list = document.createElement('div');
  list.className = 'file-list';
  for (const f of files) {
    const row = document.createElement('div');
    row.className = `file-row${state.activeDiffFile === f.path ? ' active' : ''}`;
    row.innerHTML = `
      <div class="file-left">
        <span class="file-status status-${f.status}">${escapeHtml(f.status)}</span>
        <span class="file-path">${escapeHtml(f.path)}</span>
      </div>
      <div class="file-actions"></div>
    `;
    const actions = row.querySelector('.file-actions');

    if (f.status === 'U') {
      const oursBtn = document.createElement('button');
      oursBtn.className = 'tiny-btn';
      oursBtn.textContent = 'Ours';
      oursBtn.onclick = async (e) => {
        e.stopPropagation();
        await api('/api/conflict/resolve', { method: 'POST', body: JSON.stringify({ repo: state.repo, file: f.path, strategy: 'ours' }) });
        showToast(`Resolved ${f.path} (ours)`);
        await refreshRepo();
      };
      const theirsBtn = document.createElement('button');
      theirsBtn.className = 'tiny-btn';
      theirsBtn.textContent = 'Theirs';
      theirsBtn.onclick = async (e) => {
        e.stopPropagation();
        await api('/api/conflict/resolve', { method: 'POST', body: JSON.stringify({ repo: state.repo, file: f.path, strategy: 'theirs' }) });
        showToast(`Resolved ${f.path} (theirs)`);
        await refreshRepo();
      };
      actions.append(oursBtn, theirsBtn);
    }

    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'tiny-btn';
    toggleBtn.textContent = isStaged ? 'Unstage' : 'Stage';
    toggleBtn.onclick = async (e) => {
      e.stopPropagation();
      try {
        await api(isStaged ? '/api/unstage' : '/api/stage', {
          method: 'POST',
          body: JSON.stringify({ repo: state.repo, files: [f.path] }),
        });
        await refreshRepo();
      } catch (err) {
        showToast(err.message, true);
      }
    };
    actions.appendChild(toggleBtn);

    if (!isStaged) {
      const discardBtn = document.createElement('button');
      discardBtn.className = 'tiny-btn danger';
      discardBtn.textContent = 'Discard';
      discardBtn.onclick = async (e) => {
        e.stopPropagation();
        try {
          await api('/api/discard', {
            method: 'POST',
            body: JSON.stringify({ repo: state.repo, file: f.path }),
          });
          showToast(`Discarded ${f.path}`);
          await refreshRepo();
        } catch (err) {
          showToast(err.message, true);
        }
      };
      actions.appendChild(discardBtn);
    }

    row.onclick = async () => {
      state.activeDiffFile = f.path;
      try {
        const res = await api(
          `/api/diff?repo=${encodeURIComponent(state.repo)}&file=${encodeURIComponent(f.path)}&staged=${isStaged}`
        );
        state.activeDiff = res.diff;
        await renderRightPanel();
      } catch (err) {
        showToast(err.message, true);
      }
    };
    list.appendChild(row);
  }
  box.appendChild(list);
  return box;
}

function openModal(title, renderContent) {
  const backdrop = $('modal-backdrop');
  const box = $('modal-box');
  box.innerHTML = `<div class="modal-title">${escapeHtml(title)}</div>`;
  renderContent(box, () => backdrop.classList.add('hidden'));
  backdrop.classList.remove('hidden');
}

function promptOpenRepo() {
  openModal('Repository Manager', (box, close) => {
    let mode = 'open';
    const tabs = document.createElement('div');
    tabs.className = 'modal-tabs';
    const content = document.createElement('div');

    const renderMode = () => {
      tabs.innerHTML = '';
      ['open', 'init', 'clone'].forEach((m) => {
        const t = document.createElement('button');
        t.className = `modal-tab${mode === m ? ' active' : ''}`;
        t.textContent = m === 'open' ? 'Open Local' : m === 'init' ? 'Init New' : 'Clone URL';
        t.onclick = () => { mode = m; renderMode(); };
        tabs.appendChild(t);
      });

      content.innerHTML = '';
      const urlInput = document.createElement('input');
      urlInput.className = 'commit-input';
      urlInput.placeholder = 'https://github.com/user/repo.git';
      urlInput.style.marginBottom = '8px';

      const pathRow = document.createElement('div');
      pathRow.className = 'input-row';

      const pathInput = document.createElement('input');
      pathInput.className = 'commit-input';
      pathInput.value = mode === 'open' ? (state.repo || '') : '';
      pathInput.placeholder = 'D:\\path\\to\\repository';

      const browseBtn = document.createElement('button');
      browseBtn.type = 'button';
      browseBtn.className = 'tool-btn';
      browseBtn.innerHTML = `${icons.folder(13)} Browse...`;
      browseBtn.onclick = async () => {
        try {
          setStatus('Waiting for folder picker...');
          const res = await api('/api/fs/browse', { method: 'POST', body: '{}' });
          if (res.path) {
            pathInput.value = res.path;
            if (mode === 'open') {
              await openRepoPath(res.path);
              close();
            }
          }
        } catch (err) {
          showToast(err.message, true);
        }
      };

      pathRow.append(pathInput, browseBtn);

      const btn = document.createElement('button');
      btn.className = 'primary-btn';
      btn.style.marginTop = '10px';
      btn.textContent = mode === 'open' ? 'Open Repository' : mode === 'init' ? 'Initialize Git Repo' : 'Clone Repository';

      const submit = async () => {
        try {
          if (mode === 'open') {
            await openRepoPath(pathInput.value.trim());
          } else if (mode === 'init') {
            const res = await api('/api/repo/init', { method: 'POST', body: JSON.stringify({ path: pathInput.value.trim() }) });
            state.repo = res.root;
            showToast('Initialized repository');
            await refreshRepo();
          } else {
            setStatus('Cloning repository...');
            const res = await api('/api/repo/clone', {
              method: 'POST',
              body: JSON.stringify({ url: urlInput.value.trim(), path: pathInput.value.trim() }),
            });
            state.repo = res.root;
            showToast('Cloned repository');
            await refreshRepo();
          }
          close();
        } catch (err) {
          showToast(err.message, true);
        }
      };

      btn.onclick = submit;
      pathInput.onkeydown = (e) => {
        if (e.key === 'Enter') submit();
        if (e.key === 'Escape') close();
      };

      if (mode === 'clone') content.appendChild(urlInput);
      content.appendChild(pathRow);
      content.appendChild(btn);

      if (mode === 'open') {
        const fbWrap = document.createElement('div');
        fbWrap.className = 'folder-browser';
        content.appendChild(fbWrap);
        renderFolderBrowser(fbWrap, state.repo || '', (selected) => {
          pathInput.value = selected;
        }, async (repoDir) => {
          try {
            await openRepoPath(repoDir);
            close();
          } catch (err) {
            showToast(err.message, true);
          }
        });

        const recents = getRecentRepos();
        if (recents.length > 0) {
          const recDiv = document.createElement('div');
          recDiv.className = 'recent-repos-list';
          recDiv.innerHTML = '<div class="ref-group-title">Recent</div>';
          recents.forEach((r) => {
            const rb = document.createElement('button');
            rb.className = 'recent-repo-btn';
            rb.innerHTML = `${icons.folderGit(13)} <span>${escapeHtml(r)}</span>`;
            rb.onclick = async () => {
              try {
                await openRepoPath(r);
                close();
              } catch (err) {
                showToast(err.message, true);
              }
            };
            recDiv.appendChild(rb);
          });
          content.appendChild(recDiv);
        }
      }

      setTimeout(() => (mode === 'clone' ? urlInput : pathInput).focus(), 10);
    };

    box.appendChild(tabs);
    box.appendChild(content);
    renderMode();
  });
}

function promptCreateBranch(startPoint = 'HEAD') {
  if (!state.repo) return;
  const target = typeof startPoint === 'string' ? startPoint : 'HEAD';
  openModal(`Create Branch from ${target === 'HEAD' ? 'HEAD' : target.slice(0, 7)}`, (box, close) => {
    const input = document.createElement('input');
    input.className = 'commit-input';
    input.placeholder = 'feature/my-branch';
    const btn = document.createElement('button');
    btn.className = 'primary-btn';
    btn.style.marginTop = '10px';
    btn.textContent = 'Create & Checkout';
    const submit = async () => {
      try {
        await api('/api/branch', {
          method: 'POST',
          body: JSON.stringify({ repo: state.repo, name: input.value.trim(), startPoint: target }),
        });
        showToast(`Created branch ${input.value.trim()}`);
        close();
        await refreshRepo();
      } catch (err) {
        showToast(err.message, true);
      }
    };
    btn.onclick = submit;
    input.onkeydown = (e) => {
      if (e.key === 'Enter') submit();
      if (e.key === 'Escape') close();
    };
    box.appendChild(input);
    box.appendChild(btn);
    setTimeout(() => input.focus(), 10);
  });
}

function promptRenameBranch(oldName) {
  openModal(`Rename Branch "${oldName}"`, (box, close) => {
    const input = document.createElement('input');
    input.className = 'commit-input';
    input.value = oldName;
    const btn = document.createElement('button');
    btn.className = 'primary-btn';
    btn.style.marginTop = '10px';
    btn.textContent = 'Rename';
    const submit = async () => {
      try {
        await api('/api/branch/rename', {
          method: 'POST',
          body: JSON.stringify({ repo: state.repo, oldName, newName: input.value.trim() }),
        });
        showToast(`Renamed ${oldName} -> ${input.value.trim()}`);
        close();
        await refreshRepo();
      } catch (err) {
        showToast(err.message, true);
      }
    };
    btn.onclick = submit;
    input.onkeydown = (e) => {
      if (e.key === 'Enter') submit();
      if (e.key === 'Escape') close();
    };
    box.appendChild(input);
    box.appendChild(btn);
    setTimeout(() => input.focus(), 10);
  });
}

function promptCreateTag(target = 'HEAD') {
  if (!state.repo) return;
  openModal(`Create Tag on ${target === 'HEAD' ? 'HEAD' : target.slice(0, 7)}`, (box, close) => {
    const input = document.createElement('input');
    input.className = 'commit-input';
    input.placeholder = 'v1.0.0';
    const msgInput = document.createElement('input');
    msgInput.className = 'commit-input';
    msgInput.style.marginTop = '8px';
    msgInput.placeholder = 'Tag annotation message (optional)';
    const btn = document.createElement('button');
    btn.className = 'primary-btn';
    btn.style.marginTop = '10px';
    btn.textContent = 'Create Tag';
    const submit = async () => {
      try {
        await api('/api/tag', {
          method: 'POST',
          body: JSON.stringify({ repo: state.repo, name: input.value.trim(), target, message: msgInput.value }),
        });
        showToast(`Created tag ${input.value.trim()}`);
        close();
        await refreshRepo();
      } catch (err) {
        showToast(err.message, true);
      }
    };
    btn.onclick = submit;
    input.onkeydown = (e) => {
      if (e.key === 'Enter') submit();
      if (e.key === 'Escape') close();
    };
    box.append(input, msgInput, btn);
    setTimeout(() => input.focus(), 10);
  });
}

function promptAddRemote() {
  if (!state.repo) return;
  openModal('Add Remote', (box, close) => {
    const nameInput = document.createElement('input');
    nameInput.className = 'commit-input';
    nameInput.value = 'origin';
    nameInput.placeholder = 'Remote name (e.g. origin)';
    const urlInput = document.createElement('input');
    urlInput.className = 'commit-input';
    urlInput.style.marginTop = '8px';
    urlInput.placeholder = 'https://github.com/user/repo.git';
    const btn = document.createElement('button');
    btn.className = 'primary-btn';
    btn.style.marginTop = '10px';
    btn.textContent = 'Add Remote';
    const submit = async () => {
      try {
        await api('/api/remote/add', {
          method: 'POST',
          body: JSON.stringify({ repo: state.repo, name: nameInput.value.trim(), url: urlInput.value.trim() }),
        });
        showToast(`Added remote ${nameInput.value.trim()}`);
        close();
        await refreshRepo();
      } catch (err) {
        showToast(err.message, true);
      }
    };
    btn.onclick = submit;
    urlInput.onkeydown = (e) => {
      if (e.key === 'Enter') submit();
      if (e.key === 'Escape') close();
    };
    box.append(nameInput, urlInput, btn);
    setTimeout(() => urlInput.focus(), 10);
  });
}

function openPalette() {
  const commands = [
    { label: 'Open / Init / Clone Repository...', shortcut: 'Ctrl+O', run: promptOpenRepo },
    { label: 'Create Branch...', shortcut: 'Ctrl+B', run: () => promptCreateBranch('HEAD') },
    { label: 'Create Tag...', shortcut: '', run: () => promptCreateTag('HEAD') },
    { label: 'Add Remote...', shortcut: '', run: promptAddRemote },
    { label: 'Stage All Changes', shortcut: 'Ctrl+Shift+S', run: () => stageAll(true) },
    { label: 'Unstage All Changes', shortcut: 'Ctrl+Shift+U', run: () => stageAll(false) },
    { label: 'Refresh Repository', shortcut: 'F5', run: refreshRepo },
    { label: 'Git: Fetch All', shortcut: 'Ctrl+L', run: () => runGitAction('fetch') },
    { label: 'Git: Pull', shortcut: '', run: () => runGitAction('pull') },
    { label: 'Git: Push', shortcut: '', run: () => runGitAction('push') },
    { label: 'Git: Stash Changes', shortcut: '', run: () => runGitAction('stash') },
    { label: 'Git: Pop Stash', shortcut: '', run: () => runGitAction('pop') },
    {
      label: 'Git: Undo Last Commit (Soft Reset HEAD~1)',
      shortcut: '',
      run: async () => {
        if (!state.repo) return;
        try {
          await api('/api/reset', { method: 'POST', body: JSON.stringify({ repo: state.repo, sha: 'HEAD~1', mode: 'soft' }) });
          showToast('Undid last commit (changes kept staged)');
          await refreshRepo();
        } catch (err) {
          showToast(err.message, true);
        }
      },
    },
  ];

  openModal('Command Palette', (box, close) => {
    const input = document.createElement('input');
    input.className = 'commit-input';
    input.placeholder = 'Type a command...';
    const list = document.createElement('div');
    list.className = 'palette-list';
    let activeIdx = 0;
    let filtered = commands;

    const render = () => {
      const q = input.value.trim().toLowerCase();
      filtered = commands.filter((c) => c.label.toLowerCase().includes(q));
      if (activeIdx >= filtered.length) activeIdx = Math.max(0, filtered.length - 1);
      list.innerHTML = '';
      filtered.forEach((c, idx) => {
        const item = document.createElement('div');
        item.className = `palette-item${idx === activeIdx ? ' active' : ''}`;
        item.innerHTML = `<span>${escapeHtml(c.label)}</span><span style="color:var(--text-muted)">${c.shortcut}</span>`;
        item.onclick = () => {
          close();
          c.run();
        };
        list.appendChild(item);
      });
    };

    input.oninput = () => { activeIdx = 0; render(); };
    input.onkeydown = (e) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowDown') {
        e.preventDefault();
        activeIdx = Math.min(filtered.length - 1, activeIdx + 1);
        render();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        activeIdx = Math.max(0, activeIdx - 1);
        render();
      } else if (e.key === 'Enter' && filtered[activeIdx]) {
        e.preventDefault();
        const cmd = filtered[activeIdx];
        close();
        cmd.run();
      }
    };
    box.append(input, list);
    render();
    setTimeout(() => input.focus(), 10);
  });
}

async function stageAll(stage) {
  if (!state.repo) return;
  try {
    await api(stage ? '/api/stage' : '/api/unstage', {
      method: 'POST',
      body: JSON.stringify({ repo: state.repo, files: [] }),
    });
    showToast(stage ? 'Staged all files' : 'Unstaged all files');
    await refreshRepo();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function runGitAction(action) {
  if (!state.repo) return;
  try {
    setStatus(`Running git ${action}...`);
    await api('/api/git/action', {
      method: 'POST',
      body: JSON.stringify({ repo: state.repo, action }),
    });
    showToast(`git ${action} completed`);
    await refreshRepo();
  } catch (err) {
    showToast(err.message, true);
    setStatus(err.message);
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Event bindings
$('btn-open-repo').onclick = promptOpenRepo;
$('btn-refresh').onclick = refreshRepo;
$('btn-branch').onclick = () => promptCreateBranch('HEAD');
$('btn-palette').onclick = openPalette;
$('btn-fetch').onclick = () => runGitAction('fetch');
$('btn-pull').onclick = () => runGitAction('pull');
$('btn-push').onclick = () => runGitAction('push');
$('btn-stash').onclick = () => runGitAction('stash');
$('btn-pop').onclick = () => runGitAction('pop');

const submitEmptyOpen = async () => {
  const val = $('empty-repo-input').value.trim();
  if (!val) return showToast('Enter or select a repository path', true);
  try {
    await openRepoPath(val);
  } catch (err) {
    showToast(err.message, true);
  }
};

$('empty-repo-btn').onclick = submitEmptyOpen;
$('empty-repo-input').onkeydown = (e) => {
  if (e.key === 'Enter') submitEmptyOpen();
};

$('empty-browse-btn').onclick = async () => {
  try {
    setStatus('Waiting for folder picker...');
    const res = await api('/api/fs/browse', { method: 'POST', body: '{}' });
    if (res.path) {
      $('empty-repo-input').value = res.path;
      await openRepoPath(res.path);
    }
  } catch (err) {
    showToast(err.message, true);
  }
};

$('empty-init-btn').onclick = async () => {
  const val = $('empty-repo-input').value.trim();
  if (!val) return showToast('Enter a folder path to initialize', true);
  try {
    const res = await api('/api/repo/init', { method: 'POST', body: JSON.stringify({ path: val }) });
    state.repo = res.root;
    showToast('Initialized new Git repository');
    await refreshRepo();
  } catch (err) {
    showToast(err.message, true);
  }
};

$('commit-search').oninput = (e) => {
  state.searchQuery = e.target.value;
  renderGraph();
};
$('ref-filter').oninput = (e) => {
  state.refFilter = e.target.value;
  renderRefs();
};
$('modal-backdrop').onclick = (e) => {
  if (e.target === $('modal-backdrop')) $('modal-backdrop').classList.add('hidden');
};

document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.shiftKey && e.key.toLowerCase() === 'p') {
    e.preventDefault();
    openPalette();
  } else if (mod && e.shiftKey && e.key.toLowerCase() === 's') {
    e.preventDefault();
    stageAll(true);
  } else if (mod && e.shiftKey && e.key.toLowerCase() === 'u') {
    e.preventDefault();
    stageAll(false);
  } else if (mod && e.key.toLowerCase() === 'b') {
    e.preventDefault();
    promptCreateBranch('HEAD');
  } else if (mod && e.key.toLowerCase() === 'o') {
    e.preventDefault();
    promptOpenRepo();
  } else if (mod && e.key.toLowerCase() === 'l') {
    e.preventDefault();
    runGitAction('fetch');
  } else if (mod && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    $('commit-search').focus();
  } else if (e.key === 'F5') {
    e.preventDefault();
    refreshRepo();
  } else if (e.key === 'Escape') {
    $('modal-backdrop').classList.add('hidden');
  } else if (
    !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName) &&
    (e.key === 'j' || e.key === 'k')
  ) {
    const commits = getFilteredCommits();
    if (commits.length === 0) return;
    const idx = commits.findIndex((c) => c.sha === state.selectedSha);
    const nextIdx = e.key === 'j' ? Math.min(commits.length - 1, idx + 1) : Math.max(0, idx - 1);
    state.selectedMode = 'commit';
    state.selectedSha = commits[nextIdx].sha;
    state.activeDiffFile = null;
    state.activeDiff = '';
    renderGraph();
    renderRightPanel();
  }
});

refreshRepo();
