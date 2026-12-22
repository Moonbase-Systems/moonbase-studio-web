import { describe, expect, it } from 'vitest';

import type { DirectorDecision } from '../models/bridge/contract.generated';
import { type DirectorLog, directorLogReason, EMPTY_DIRECTOR_LOG, nextDirectorLog } from './director-log';

const project = {
  scenes: ['A', 'B', 'C', 'D'].map((name) => ({ id: `s-${name}`, name })),
  studio: {
    room: { width: 6, depth: 4 },
    cameras: [{ id: 'cam-1', name: 'Kamera 1' }],
    people: [{ id: 'anna', name: 'Anna' }],
    microphones: [],
  },
} as never;

const decision = (
  sceneId: string,
  at = '2026-12-21T12:00:00.000Z',
  reason: DirectorDecision['reason'] = { code: 'score' },
) => ({
  sceneId,
  at,
  reason,
});

const feed = (
  log: DirectorLog,
  next: DirectorDecision | null,
  overrides: { ready?: boolean; projectId?: string | null } = {},
) =>
  nextDirectorLog(log, {
    ready: overrides.ready ?? true,
    projectId: overrides.projectId === undefined ? 'p1' : overrides.projectId,
    decision: next,
    project,
  });

const scenes = (log: DirectorLog) => log.entries.map((entry) => entry.sceneId);

describe('nextDirectorLog', () => {
  it('records the first decision with the name, time and reason', () => {
    const log = feed(EMPTY_DIRECTOR_LOG, decision('s-A', '2026-12-21T12:00:01.000Z'));
    expect(log.projectId).toBe('p1');
    expect(log.entries).toEqual([
      { sceneId: 's-A', sceneName: 'A', at: '2026-12-21T12:00:01.000Z', reason: { key: 'score' } },
    ]);
  });

  it('returns the same object for a repeated decision', () => {
    const log = feed(EMPTY_DIRECTOR_LOG, decision('s-A'));
    expect(feed(log, { ...decision('s-A') })).toBe(log);
  });

  it('is not a change when the same scene gets a new time and reason', () => {
    const log = feed(EMPTY_DIRECTOR_LOG, decision('s-A'));
    expect(feed(log, decision('s-A', '2026-12-21T12:05:00.000Z', { code: 'operator' }))).toBe(log);
  });

  it('keeps the last three, newest first', () => {
    let log = EMPTY_DIRECTOR_LOG;
    for (const id of ['s-A', 's-B', 's-C', 's-D']) {
      log = feed(log, decision(id));
    }
    expect(scenes(log)).toEqual(['s-D', 's-C', 's-B']);
  });

  it('ignores a missing decision and records a return to an earlier scene', () => {
    let log = feed(EMPTY_DIRECTOR_LOG, decision('s-A'));
    log = feed(log, null);
    log = feed(log, decision('s-A'));
    expect(scenes(log)).toEqual(['s-A']);
    log = feed(feed(log, decision('s-B')), decision('s-A'));
    expect(scenes(log)).toEqual(['s-A', 's-B', 's-A']);
  });

  it('ignores a director that is not ready', () => {
    const log = feed(EMPTY_DIRECTOR_LOG, decision('s-A'));
    expect(feed(log, decision('s-B'), { ready: false })).toBe(log);
  });

  it('starts again for another project', () => {
    const log = feed(EMPTY_DIRECTOR_LOG, decision('s-A'));
    expect(scenes(feed(log, decision('s-B'), { projectId: 'p2' }))).toEqual(['s-B']);
    expect(feed(log, null, { projectId: 'p2' }).entries).toEqual([]);
  });

  it('keeps a scene the document does not have without a name', () => {
    expect(feed(EMPTY_DIRECTOR_LOG, decision('ghost')).entries[0]?.sceneName).toBeNull();
  });
});

describe('directorLogReason', () => {
  const reasonOf = (reason: DirectorDecision['reason']) =>
    directorLogReason(decision('s-A', undefined, reason), project);

  it('names the speaker and the camera', () => {
    expect(reasonOf({ code: 'speaker', personId: 'anna', cameraId: 'cam-1' })).toEqual({
      key: 'speaker',
      person: 'Anna',
      camera: 'Kamera 1',
    });
    expect(reasonOf({ code: 'speaker', personId: 'anna' })).toEqual({ key: 'speaker', person: 'Anna', camera: null });
  });

  it('says several people speak without a person', () => {
    expect(reasonOf({ code: 'speaker' })).toEqual({ key: 'speakerMany' });
  });

  it('does not know a person that is not in the document', () => {
    expect(reasonOf({ code: 'speaker', personId: 'ghost' })).toEqual({ key: 'unknown' });
  });

  it('maps the plain codes', () => {
    expect(reasonOf({ code: 'silence_wide' })).toEqual({ key: 'silenceWide' });
    expect(reasonOf({ code: 'score' })).toEqual({ key: 'score' });
    expect(reasonOf({ code: 'operator' })).toEqual({ key: 'operator' });
  });

  it('names the camera of a lens or face problem', () => {
    expect(reasonOf({ code: 'camera_occluded', cameraId: 'cam-1' })).toEqual({
      key: 'cameraOccluded',
      camera: 'Kamera 1',
    });
    expect(reasonOf({ code: 'face_missing', cameraId: 'cam-1' })).toEqual({ key: 'faceMissing', camera: 'Kamera 1' });
    expect(reasonOf({ code: 'face_missing', cameraId: 'ghost' })).toEqual({ key: 'unknown' });
  });

  it('keeps an unknown code general', () => {
    expect(reasonOf({ code: 'new_code' })).toEqual({ key: 'unknown' });
  });
});
