import type { ChangedFile } from '../types';

export interface FileTreeNode<T extends { path: string } = ChangedFile> {
  id: string;
  name: string;
  path: string;
  type: 'folder' | 'file';
  file?: T;
  children: FileTreeNode<T>[];
}

function compactTreeNodes<T extends { path: string }>(
  nodes: FileTreeNode<T>[]
): FileTreeNode<T>[] {
  return nodes.map((node) => {
    if (node.type !== 'folder') return node;
    let current: FileTreeNode<T> = {
      ...node,
      children: compactTreeNodes(node.children),
    };
    while (
      current.children.length === 1 &&
      current.children[0].type === 'folder'
    ) {
      const onlyChild = current.children[0];
      current = {
        ...onlyChild,
        name: `${current.name}/${onlyChild.name}`,
      };
    }
    return current;
  });
}

export function buildFileTree<T extends { path: string } = ChangedFile>(
  files: T[],
  sortOrder: 'asc' | 'desc' = 'asc',
  compactFolders = true
): FileTreeNode<T>[] {
  const root: FileTreeNode<T>[] = [];
  const folderMap = new Map<string, FileTreeNode<T>>();

  for (const file of files) {
    const parts = file.path.split('/').filter(Boolean);
    let currentChildren = root;
    let accumPath = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      accumPath = accumPath ? `${accumPath}/${part}` : part;
      const isLeaf = i === parts.length - 1;

      if (isLeaf) {
        currentChildren.push({
          id: `file:${file.path}`,
          name: part,
          path: file.path,
          type: 'file',
          file,
          children: [],
        });
      } else {
        let folder = folderMap.get(accumPath);
        if (!folder) {
          folder = {
            id: `folder:${accumPath}`,
            name: part,
            path: accumPath,
            type: 'folder',
            children: [],
          };
          folderMap.set(accumPath, folder);
          currentChildren.push(folder);
        }
        currentChildren = folder.children;
      }
    }
  }

  const sortNodes = (nodes: FileTreeNode<T>[]) => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      const cmp = a.name.localeCompare(b.name);
      return sortOrder === 'asc' ? cmp : -cmp;
    });
    for (const n of nodes) {
      if (n.children.length > 0) sortNodes(n.children);
    }
  };

  sortNodes(root);
  return compactFolders ? compactTreeNodes(root) : root;
}

const SOFT_AVATAR_GRADIENTS = [
  'linear-gradient(135deg, rgba(16, 185, 129, 0.36), rgba(45, 212, 191, 0.30))',
  'linear-gradient(135deg, rgba(56, 189, 248, 0.34), rgba(14, 165, 233, 0.30))',
  'linear-gradient(135deg, rgba(20, 184, 166, 0.34), rgba(56, 189, 248, 0.30))',
  'linear-gradient(135deg, rgba(245, 158, 11, 0.34), rgba(251, 146, 60, 0.28))',
  'linear-gradient(135deg, rgba(59, 130, 246, 0.35), rgba(45, 212, 191, 0.28))',
];

export function softAvatarGradient(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return SOFT_AVATAR_GRADIENTS[h % SOFT_AVATAR_GRADIENTS.length];
}

const AVATAR_COLORS = [
  '#10B981',
  '#0EA5E9',
  '#14B8A6',
  '#F59E0B',
  '#EC4899',
  '#EF4444',
  '#38BDF8',
  '#6366F1',
];

export function hashColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export function getInitials(name: string): string {
  const parts = String(name || '?')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
