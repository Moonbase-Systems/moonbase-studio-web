import { describe, expect, it } from 'vitest';

import type { DirectorModule, ModuleVersions } from '../models/bridge/contract.generated';
import { directorModulesStateVersions } from '../models/bridge/examples.generated';
import { browserPackageView, browserVersionsView, packageMegabytes } from './director-modules-view';

const entry = (patch: Partial<DirectorModule> = {}): DirectorModule => ({
  id: 'face',
  version: '1.0.0',
  state: 'missing',
  sizeBytes: 12_679_793,
  signals: [],
  ...patch,
});

describe('browserPackageView', () => {
  const engine = (patch: Partial<DirectorModule> = {}) =>
    entry({ id: 'browser', version: '158.0.7', sizeBytes: 339_832_832, ...patch });

  it('is absent where Bridge does not offer the engine', () => {
    expect(browserPackageView(false, true, [engine()])).toBeNull();
    expect(browserPackageView(true, false, [engine()])).toBeNull();
    expect(browserPackageView(true, true, null)).toBeNull();
    expect(browserPackageView(true, true, [entry()])).toBeNull();
  });

  it('reads its own entry and needs no signal to be ready', () => {
    expect(browserPackageView(true, true, [entry({ state: 'ready' }), engine()])).toEqual({
      status: 'missing',
      percent: null,
      sizeBytes: 339_832_832,
      errorKey: null,
      canInstall: true,
    });
    expect(browserPackageView(true, true, [engine({ state: 'ready' })])?.status).toBe('ready');
  });
});

describe('browserVersionsView', () => {
  const offered = [
    { version: '159.0.3', sizeBytes: 273_000_000, installed: false },
    { version: '158.0.7', sizeBytes: 339_832_832, installed: true },
  ];
  const engine = (versions: Partial<ModuleVersions> | null | undefined, patch: Partial<DirectorModule> = {}) =>
    entry({
      id: 'browser',
      version: '158.0.7',
      state: 'ready',
      sizeBytes: 339_832_832,
      versions: versions ? { chosen: null, offered, ...versions } : versions,
      ...patch,
    });
  const view = (versions: Partial<ModuleVersions>, patch: Partial<DirectorModule> = {}) =>
    browserVersionsView(true, true, [engine(versions, patch)]);

  it('is absent without a connection, the package or its versions', () => {
    expect(browserVersionsView(false, true, [engine({})])).toBeNull();
    expect(browserVersionsView(true, false, [engine({})])).toBeNull();
    expect(browserVersionsView(true, true, null)).toBeNull();
    expect(browserVersionsView(true, true, [entry()])).toBeNull();
    expect(browserVersionsView(true, true, [engine(undefined)])).toBeNull();
    expect(browserVersionsView(true, true, [engine(null)])).toBeNull();
    expect(view({ offered: [] })).toBeNull();
  });

  it('reads the example of Bridge', () => {
    const modules = structuredClone(directorModulesStateVersions.payload.modules) as unknown as DirectorModule[];
    expect(browserVersionsView(true, true, modules)).toEqual({
      version: '158.0.7',
      inUse: true,
      chosen: null,
      outdated: false,
      options: [
        { version: '159.0.3', newest: true, downloadBytes: 273_000_000 },
        { version: '158.0.7', newest: false, downloadBytes: null },
      ],
      next: { version: '159.0.3', state: 'downloading', percent: 42, errorKey: null },
      notice: { kind: 'withdrawn', version: '157.0.4' },
    });
  });

  it('tells the version in use from the one a download brings', () => {
    expect(view({}, { version: '159.0.3', state: 'missing' })?.inUse).toBe(false);
    expect(view({}, { version: '159.0.3', state: 'downloading' })?.inUse).toBe(false);
    expect(view({}, { version: '159.0.3', state: 'failed' })?.inUse).toBe(false);
    // The files are here, the engine does not start.
    expect(view({}, { state: 'failed' })?.inUse).toBe(true);
    // In use, but too old to be offered.
    expect(view({}, { version: '150.0.1' })?.inUse).toBe(true);
  });

  it('is outdated only with an older version chosen by hand', () => {
    expect(view({})).toMatchObject({ chosen: null, outdated: false });
    expect(view({ chosen: '159.0.3' })).toMatchObject({ chosen: '159.0.3', outdated: false });
    expect(view({ chosen: '158.0.7' })).toMatchObject({ chosen: '158.0.7', outdated: true });
  });

  it('says where the next version is', () => {
    const next = (patch: Partial<NonNullable<ModuleVersions['next']>>) =>
      view({ next: { version: '159.0.3', state: 'downloading', ...patch } })?.next;
    expect(view({})?.next).toBeNull();
    expect(next({})).toMatchObject({ state: 'downloading', percent: 0 });
    expect(next({ progress: 1 })).toMatchObject({ state: 'unpacking', percent: 100 });
    expect(next({ state: 'waiting' })).toEqual({
      version: '159.0.3',
      state: 'waiting',
      percent: null,
      errorKey: null,
    });
    expect(next({ state: 'failed', error: { code: 'network', message: 'x' } })?.errorKey).toBe('network');
    expect(next({ state: 'failed' })?.errorKey).toBe('unknown');
    expect(next({ state: 'paused' as 'waiting' })).toBeNull();
  });

  it('names the notices it knows', () => {
    const notice = (code: string) => view({ notice: { code, version: '157.0.4' } })?.notice;
    expect(notice('withdrawn')).toEqual({ kind: 'withdrawn', version: '157.0.4' });
    expect(notice('did_not_start')).toEqual({ kind: 'didNotStart', version: '157.0.4' });
    expect(notice('something_new')).toBeNull();
  });
});

describe('packageMegabytes', () => {
  it('writes whole megabytes', () => {
    expect(packageMegabytes(339_832_832, 'pl')).toBe('340');
    expect(packageMegabytes(1_200_000_000, 'en')).toBe('1,200');
  });
});
