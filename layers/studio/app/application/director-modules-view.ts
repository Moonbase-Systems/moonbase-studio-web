import type { DirectorModule, ModuleError, ModuleNextVersion, ModuleNotice } from '../models/bridge/contract.generated';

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

const errorKeyOf = (error: ModuleError | null | undefined): PackageErrorKey =>
  ERROR_KEYS[error?.code ?? ''] ?? 'unknown';

/** 0..100 from the 0..1 of Bridge. */
const percentOf = (progress: number | null | undefined): number =>
  Math.min(100, Math.max(0, Math.round((progress ?? 0) * 100)));

/** Whole megabytes as the panel and the inspector write them. */
export const packageMegabytes = (bytes: number, locale: string): string =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(bytes / 1_000_000);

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
    case 'downloading':
      return { ...none('downloading', sizeBytes), percent: percentOf(found.progress) };
    case 'ready':
      return none('ready', sizeBytes);
    case 'failed':
      return {
        ...none('failed', sizeBytes),
        errorKey: errorKeyOf(found.error),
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

export type PackageVersionOption = {
  version: string;
  /** The newest one Bridge offers. */
  newest: boolean;
  /** What a change to it downloads; `null` when it is on the computer. */
  downloadBytes: number | null;
};

export type PackageNextVersion = {
  version: string;
  /** `unpacking`: every byte is here, Bridge still checks and unpacks. */
  state: 'downloading' | 'unpacking' | 'waiting' | 'failed';
  /** 0..100, only while downloading and unpacking. */
  percent: number | null;
  errorKey: PackageErrorKey | null;
};

export type PackageVersionNotice = { kind: 'withdrawn' | 'didNotStart'; version: string };

export type PackageVersionsView = {
  version: string;
  /** `version` is the one in use. Otherwise it is the one a download brings. */
  inUse: boolean;
  /** The version chosen by hand, `null` with automatic updates. */
  chosen: string | null;
  /** The chosen version is older than the newest one: it gets no security fixes. */
  outdated: boolean;
  options: PackageVersionOption[];
  next: PackageNextVersion | null;
  notice: PackageVersionNotice | null;
};

const nextVersionOf = (next: ModuleNextVersion | null | undefined): PackageNextVersion | null => {
  switch (next?.state) {
    case 'downloading': {
      const percent = percentOf(next.progress);
      const state = percent === 100 ? 'unpacking' : 'downloading';
      return { version: next.version, state, percent, errorKey: null };
    }
    case 'waiting':
      return { version: next.version, state: 'waiting', percent: null, errorKey: null };
    case 'failed':
      return { version: next.version, state: 'failed', percent: null, errorKey: errorKeyOf(next.error) };
    default:
      return null;
  }
};

const versionNoticeOf = (notice: ModuleNotice | null | undefined): PackageVersionNotice | null => {
  switch (notice?.code) {
    case 'withdrawn':
      return { kind: 'withdrawn', version: notice.version };
    case 'did_not_start':
      return { kind: 'didNotStart', version: notice.version };
    default:
      return null;
  }
};

/**
 * The versions of the web page engine and the choice between them (contract 1.24). `null` when Bridge
 * names none: an older Bridge does not know `director.modules.choose` either.
 */
export const browserVersionsView = (
  connected: boolean,
  hasFeature: boolean,
  modules: DirectorModule[] | null,
): PackageVersionsView | null => {
  const found = connected && hasFeature ? packageOf(modules, BROWSER_PACKAGE_ID) : null;
  const newest = found?.versions?.offered[0]?.version;
  if (!found?.versions || newest === undefined) {
    return null;
  }
  const { offered, next, notice } = found.versions;
  const chosen = found.versions.chosen ?? null;
  return {
    version: found.version,
    // A broken engine stays the one in use: its files are here.
    inUse: found.state === 'ready' || offered.some((entry) => entry.version === found.version && entry.installed),
    chosen,
    outdated: chosen !== null && chosen !== newest,
    options: offered.map((entry) => ({
      version: entry.version,
      newest: entry.version === newest,
      downloadBytes: entry.installed ? null : entry.sizeBytes,
    })),
    next: nextVersionOf(next),
    notice: versionNoticeOf(notice),
  };
};

/** The face analysis runs in Bridge: the package is ready and sends `face_visible`. */
export const faceAnalysisReady = (modules: DirectorModule[] | null): boolean => {
  const face = packageOf(modules, FACE_PACKAGE_ID);
  return face !== null && face.state === 'ready' && face.signals.includes(FACE_SIGNAL);
};
