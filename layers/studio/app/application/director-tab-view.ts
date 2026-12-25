import type { DirectorRuleId, DirectorStatus } from './director-bar-view';
import type { PackageView } from './director-modules-view';

/** Rows of the Director tab, in the order Bridge lists the rules. */
export const DIRECTOR_TAB_ROWS: readonly { id: DirectorRuleId; kind: 'builtin' | 'rule' | 'package' }[] = [
  { id: 'speaker', kind: 'builtin' },
  { id: 'shot', kind: 'rule' },
  { id: 'occlusion', kind: 'builtin' },
  { id: 'face', kind: 'package' },
  { id: 'priority', kind: 'rule' },
];

export type DirectorNoticeKey =
  | 'offline'
  | 'incompatible'
  | 'noDirector'
  | 'notLoaded'
  | 'otherProject'
  | 'noScenes'
  | 'failed';

const NOTICE_KEYS: Record<Exclude<DirectorStatus, 'auto' | 'manual'>, DirectorNoticeKey> = {
  offline: 'offline',
  incompatible: 'incompatible',
  'no-director': 'noDirector',
  'not-loaded': 'notLoaded',
  'other-project': 'otherProject',
  'no-scenes': 'noScenes',
  failed: 'failed',
};

/**
 * Why the director does not run, as a key of `studio.director.status`. `null` in `auto` and `manual`:
 * the tab has nothing to say then, the desk shows the mode.
 */
export const directorNoticeKey = (status: DirectorStatus): DirectorNoticeKey | null =>
  status === 'auto' || status === 'manual' ? null : NOTICE_KEYS[status];

export type FaceRowView =
  /** The analysis runs: weight and switch like any rule. */
  | { kind: 'weights' }
  | {
      kind: 'locked';
      note: 'needsPackage' | 'downloading' | 'packageLater';
      /** Only with `downloading`. */
      percent: number | null;
      /** Both open the Packages tab; "download" when the package can be fetched now. */
      action: 'download' | 'openPackages';
    };

/** The face row of the Director tab. `analysisReady` is `faceAnalysisReady(...)` or the demo page. */
export const faceRowView = (face: PackageView, analysisReady: boolean): FaceRowView => {
  if (analysisReady) {
    return { kind: 'weights' };
  }
  if (face.status === 'ready' || face.status === 'ready-no-analysis') {
    return { kind: 'locked', note: 'packageLater', percent: null, action: 'openPackages' };
  }
  if (face.status === 'downloading') {
    return { kind: 'locked', note: 'downloading', percent: face.percent, action: 'openPackages' };
  }
  return {
    kind: 'locked',
    note: 'needsPackage',
    percent: null,
    action: face.canInstall ? 'download' : 'openPackages',
  };
};

export type PackageStateView = {
  /** Key of `studio.plan.panel.packages.state`; `null` when failed (the error line says it). */
  key:
    | 'offline'
    | 'unavailable'
    | 'waiting'
    | 'missing'
    | 'downloading'
    | 'unpacking'
    | 'ready'
    | 'readyNoAnalysis'
    | null;
  /** A whole sentence (body text) rather than a short mono label. */
  sentence: boolean;
};

export const packageStateView = (view: PackageView): PackageStateView => {
  switch (view.status) {
    case 'failed':
      return { key: null, sentence: false };
    case 'ready-no-analysis':
      return { key: 'readyNoAnalysis', sentence: true };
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
