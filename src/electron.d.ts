import type { JejakGitDesktopApi } from '../electron/types';

declare global {
  const __APP_VERSION__: string;
  interface Window {
    jejakGitApi?: JejakGitDesktopApi;
  }
}

export {};
