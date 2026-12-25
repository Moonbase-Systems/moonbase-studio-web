import type { DirectorModule } from '../models/bridge/contract.generated';

/** The package of the face analysis. */
export const FACE_PACKAGE_ID = 'face';
/** The package of the engine that draws web pages. Bridge offers it on Linux (contract 1.23). */
export const BROWSER_PACKAGE_ID = 'browser';
/** The `Signal.kind` the face package sends once it runs. */
const FACE_SIGNAL = 'face_visible';

export type PackageStatus =
  /** No connection to Bridge. */
  | 'offline'
  /** Connected, but without `director_modules`: an older Bridge, or a platform without a package. */
  | 'unavailable'
  /** The feature is there, `director.modules.state` has not come yet. */
  | 'waiting'
  | 'missing'
  | 'downloading'
  | 'ready'
  /** Downloaded and checked, but the analysis is loading, or this Bridge does not run it. */
  | 'ready-no-analysis'
  | 'failed';

export type PackageErrorKey =
  | 'network'
  | 'checksumMismatch'
  | 'disk'
  | 'archive'
  | 'loadFailed'
  | 'modelFailed'
  | 'unknown';

export type PackageView = {
  status: PackageStatus;
  /** 0..100, only while downloading. */
  percent: number | null;
  sizeBytes: number | null;
  errorKey: PackageErrorKey | null;
  /** The "Download" button works: the package is missing or failed. */
  canInstall: boolean;
};

const ERROR_KEYS: Record<string, PackageErrorKey> = {
  network: 'network',
  checksum_mismatch: 'checksumMismatch',
  disk: 'disk',
  archive: 'archive',
  load_failed: 'loadFailed',
  model_failed: 'modelFailed',
};

const packageOf = (modules: DirectorModule[] | null, id: string): DirectorModule | null =>
  modules?.find((module) => module.id === id) ?? null;

const none = (status: PackageStatus, sizeBytes: number | null = null): PackageView => ({
  status,
  percent: null,
  sizeBytes,
  errorKey: null,
  canInstall: false,
});

/** What the Packages tab shows for one package. */
const packageView = (
  id: string,
  connected: boolean,
  hasFeature: boolean,
  modules: DirectorModule[] | null,
): PackageView => {
  if (!connected) {
    return none('offline');
  }
  if (!hasFeature) {
    return none('unavailable');
  }
  const found = packageOf(modules, id);
  if (!found) {
    return none('waiting');
  }
  const sizeBytes = Number.isFinite(found.sizeBytes) ? found.sizeBytes : null;
  switch (found.state) {
    case 'missing':
      return { ...none('missing', sizeBytes), canInstall: true };
    case 'downloading': {
      const percent = Math.round((found.progress ?? 0) * 100);
      return { ...none('downloading', sizeBytes), percent: Math.min(100, Math.max(0, percent)) };
    }
    case 'ready':
      return none('ready', sizeBytes);
    case 'failed':
      return {
        ...none('failed', sizeBytes),
        errorKey: ERROR_KEYS[found.error?.code ?? ''] ?? 'unknown',
        canInstall: true,
      };
    default:
      return none('waiting', sizeBytes);
  }
};

/** The face package. Downloaded is not enough: the analysis runs when Bridge lists its signal. */
export const facePackageView = (
  connected: boolean,
  hasFeature: boolean,
  modules: DirectorModule[] | null,
): PackageView => {
  const view = packageView(FACE_PACKAGE_ID, connected, hasFeature, modules);
  return view.status === 'ready' && !faceAnalysisReady(modules) ? { ...view, status: 'ready-no-analysis' } : view;
};

/** The web page engine, `null` when this Bridge does not offer it: on Windows the system has one. */
export const browserPackageView = (
  connected: boolean,
  hasFeature: boolean,
  modules: DirectorModule[] | null,
): PackageView | null =>
  connected && hasFeature && packageOf(modules, BROWSER_PACKAGE_ID)
    ? packageView(BROWSER_PACKAGE_ID, connected, hasFeature, modules)
    : null;

/** The face analysis runs in Bridge: the package is ready and sends `face_visible`. */
export const faceAnalysisReady = (modules: DirectorModule[] | null): boolean => {
  const face = packageOf(modules, FACE_PACKAGE_ID);
  return face !== null && face.state === 'ready' && face.signals.includes(FACE_SIGNAL);
};
