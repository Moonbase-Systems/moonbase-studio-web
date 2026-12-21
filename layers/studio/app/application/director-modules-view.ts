import type { DirectorModule } from '../models/bridge/contract.generated';

/** The package of the face analysis. */
export const FACE_PACKAGE_ID = 'face';
/** The `Signal.kind` the face package sends once it runs. */
const FACE_SIGNAL = 'face_visible';

export type FacePackageStatus =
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

export type FacePackageErrorKey =
  | 'network'
  | 'checksumMismatch'
  | 'disk'
  | 'archive'
  | 'loadFailed'
  | 'modelFailed'
  | 'unknown';

export type FacePackageView = {
  status: FacePackageStatus;
  /** 0..100, only while downloading. */
  percent: number | null;
  sizeBytes: number | null;
  errorKey: FacePackageErrorKey | null;
  /** The "Download" button works: the package is missing or failed. */
  canInstall: boolean;
};

const ERROR_KEYS: Record<string, FacePackageErrorKey> = {
  network: 'network',
  checksum_mismatch: 'checksumMismatch',
  disk: 'disk',
  archive: 'archive',
  load_failed: 'loadFailed',
  model_failed: 'modelFailed',
};

const faceOf = (modules: DirectorModule[] | null): DirectorModule | null =>
  modules?.find((module) => module.id === FACE_PACKAGE_ID) ?? null;

const none = (status: FacePackageStatus, sizeBytes: number | null = null): FacePackageView => ({
  status,
  percent: null,
  sizeBytes,
  errorKey: null,
  canInstall: false,
});

/** What the Packages row of the options shows for the face package. */
export const facePackageView = (
  connected: boolean,
  hasFeature: boolean,
  modules: DirectorModule[] | null,
): FacePackageView => {
  if (!connected) {
    return none('offline');
  }
  if (!hasFeature) {
    return none('unavailable');
  }
  const face = faceOf(modules);
  if (!face) {
    return none('waiting');
  }
  const sizeBytes = Number.isFinite(face.sizeBytes) ? face.sizeBytes : null;
  switch (face.state) {
    case 'missing':
      return { ...none('missing', sizeBytes), canInstall: true };
    case 'downloading': {
      const percent = Math.round((face.progress ?? 0) * 100);
      return { ...none('downloading', sizeBytes), percent: Math.min(100, Math.max(0, percent)) };
    }
    case 'ready':
      return none(face.signals.includes(FACE_SIGNAL) ? 'ready' : 'ready-no-analysis', sizeBytes);
    case 'failed':
      return {
        ...none('failed', sizeBytes),
        errorKey: ERROR_KEYS[face.error?.code ?? ''] ?? 'unknown',
        canInstall: true,
      };
    default:
      return none('waiting', sizeBytes);
  }
};

/** The face analysis runs in Bridge: the package is ready and sends `face_visible`. */
export const faceAnalysisReady = (modules: DirectorModule[] | null): boolean => {
  const face = faceOf(modules);
  return face !== null && face.state === 'ready' && face.signals.includes(FACE_SIGNAL);
};
