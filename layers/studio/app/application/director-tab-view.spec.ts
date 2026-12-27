import { describe, expect, it } from 'vitest';

import type { DirectorModule } from '../models/bridge/contract.generated';
import { DIRECTOR_RULES, type DirectorStatus } from './director-bar-view';
import { facePackageView } from './director-modules-view';
import { DIRECTOR_TAB_ROWS, directorNoticeKey, faceRowView, packageStateView } from './director-tab-view';

const face = (patch: Partial<DirectorModule> = {}): DirectorModule => ({
  id: 'face',
  version: '1.0.0',
  state: 'missing',
  sizeBytes: 12_679_793,
  signals: [],
  ...patch,
});

/** One package view per status, built by the real function. */
const views = {
  offline: facePackageView(false, true, null),
  unavailable: facePackageView(true, false, null),
  waiting: facePackageView(true, true, null),
  missing: facePackageView(true, true, [face()]),
  downloading: facePackageView(true, true, [face({ state: 'downloading', progress: 0.42 })]),
  ready: facePackageView(true, true, [face({ state: 'ready', signals: ['face_visible'] })]),
  'ready-no-analysis': facePackageView(true, true, [face({ state: 'ready' })]),
  failed: facePackageView(true, true, [face({ state: 'failed', error: { code: 'network', message: 'x' } })]),
} as const;

describe('DIRECTOR_TAB_ROWS', () => {
  it('lists the same rules as the director, in the same order', () => {
    expect(DIRECTOR_TAB_ROWS.map((row) => row.id)).toEqual([...DIRECTOR_RULES]);
  });
});

describe('directorNoticeKey', () => {
  it('says nothing in auto and manual', () => {
    expect(directorNoticeKey('auto')).toBeNull();
    expect(directorNoticeKey('manual')).toBeNull();
  });

  it('maps every other status to its text key', () => {
    const expected: Record<Exclude<DirectorStatus, 'auto' | 'manual'>, string> = {
      offline: 'offline',
      incompatible: 'incompatible',
      'no-director': 'noDirector',
      'not-loaded': 'notLoaded',
      'other-project': 'otherProject',
      'no-scenes': 'noScenes',
      failed: 'failed',
    };
    for (const [status, key] of Object.entries(expected)) {
      expect(directorNoticeKey(status as DirectorStatus)).toBe(key);
    }
  });
});

describe('faceRowView', () => {
  it('shows weights whenever the analysis runs, whatever the package says', () => {
    for (const view of Object.values(views)) {
      expect(faceRowView(view, true)).toEqual({ kind: 'weights' });
    }
  });

  it('asks for the package and offers the download when it can be fetched', () => {
    const locked = { kind: 'locked', note: 'needsPackage', percent: null };
    expect(faceRowView(views.missing, false)).toEqual({ ...locked, action: 'download' });
    expect(faceRowView(views.failed, false)).toEqual({ ...locked, action: 'download' });
  });

  it('only points to the Packages tab when nothing can be downloaded yet', () => {
    for (const status of ['offline', 'unavailable', 'waiting'] as const) {
      expect(faceRowView(views[status], false)).toEqual({
        kind: 'locked',
        note: 'needsPackage',
        percent: null,
        action: 'openPackages',
      });
    }
  });

  it('shows the percent while downloading', () => {
    expect(faceRowView(views.downloading, false)).toEqual({
      kind: 'locked',
      note: 'downloading',
      percent: 42,
      action: 'openPackages',
    });
  });

  it('says the analysis is not running yet once the package is there', () => {
    for (const status of ['ready', 'ready-no-analysis'] as const) {
      expect(faceRowView(views[status], false)).toEqual({
        kind: 'locked',
        note: 'packageLater',
        percent: null,
        action: 'openPackages',
      });
    }
  });
});

describe('packageStateView', () => {
  it('has no state text when failed: the error line says it', () => {
    expect(packageStateView(views.failed)).toEqual({ key: null, sentence: false });
  });

  it('uses a sentence where there is no short label', () => {
    expect(packageStateView(views.offline)).toEqual({ key: 'offline', sentence: true });
    expect(packageStateView(views.unavailable)).toEqual({ key: 'unavailable', sentence: true });
    expect(packageStateView(views.waiting)).toEqual({ key: 'waiting', sentence: true });
    expect(packageStateView(views['ready-no-analysis'])).toEqual({ key: 'readyNoAnalysis', sentence: true });
  });

  it('uses a short label for missing, downloading and ready', () => {
    expect(packageStateView(views.missing)).toEqual({ key: 'missing', sentence: false });
    expect(packageStateView(views.downloading)).toEqual({ key: 'downloading', sentence: false });
    expect(packageStateView(views.ready)).toEqual({ key: 'ready', sentence: false });
  });

  it('says that the files are unpacked after the last byte', () => {
    const whole = facePackageView(true, true, [face({ state: 'downloading', progress: 1 })]);
    expect(packageStateView(whole)).toEqual({ key: 'unpacking', sentence: false });
  });
});
