import type { PackageView } from './director-modules-view';

export type PackageStateView = {
  /** Key of `studio.plan.panel.packages.state`; `null` when failed (the error line says it). */
  key: 'offline' | 'unavailable' | 'waiting' | 'missing' | 'downloading' | 'unpacking' | 'ready' | null;
  /** A whole sentence (body text) rather than a short mono label. */
  sentence: boolean;
};

export const packageStateView = (view: PackageView): PackageStateView => {
  switch (view.status) {
    case 'failed':
      return { key: null, sentence: false };
    case 'offline':
    case 'unavailable':
    case 'waiting':
      return { key: view.status, sentence: true };
    case 'downloading':
      // Bridge unpacks and checks the files after the last byte. For the web page engine it takes up to a minute.
      return { key: view.percent === 100 ? 'unpacking' : 'downloading', sentence: false };
    default:
      return { key: view.status, sentence: false };
  }
};
