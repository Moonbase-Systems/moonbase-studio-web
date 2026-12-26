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

const plugin = { reasons: { speaker: 'speaks' } };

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
    plugin,
  });

const scenes = (log: DirectorLog) => log.entries.map((entry) => entry.sceneId);

describe('nextDirectorLog', () => {
  it('records the first decision with the name, time and reason', () => {
    const log = feed(EMPTY_DIRECTOR_LOG, decision('s-A', '2026-12-21T12:00:01.000Z'));
    expect(log.projectId).toBe('p1');
    expect(log.entries).toEqual([
      {
        sceneId: 's-A',
        sceneName: 'A',
        at: '2026-12-21T12:00:01.000Z',
        reason: { key: 'plugin', code: 'score', text: null, person: null, camera: null },
      },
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

  it('leaves out the decision about the project before this one', () => {
    let log = feed(EMPTY_DIRECTOR_LOG, decision('s-A'));
    const old = decision('s-B', '2026-12-21T12:01:00.000Z');
    log = feed(log, old, { projectId: 'p2', ready: false });
    // Bridge says it has the new project before it clears the decision.
    log = feed(log, old, { projectId: 'p2' });
    expect(log.entries).toEqual([]);
    log = feed(feed(log, null, { projectId: 'p2' }), decision('s-C', '2026-12-21T12:02:00.000Z'), { projectId: 'p2' });
    expect(scenes(log)).toEqual(['s-C']);
  });

  it('keeps a scene the document does not have without a name', () => {
    expect(feed(EMPTY_DIRECTOR_LOG, decision('ghost')).entries[0]?.sceneName).toBeNull();
  });
});

describe('directorLogReason', () => {
  const reasonOf = (reason: DirectorDecision['reason']) =>
    directorLogReason(decision('s-A', undefined, reason), project, plugin);

  it('words the code of the plugin and names the person and the camera', () => {
    expect(reasonOf({ code: 'speaker', personId: 'anna', cameraId: 'cam-1' })).toEqual({
      key: 'plugin',
      code: 'speaker',
      text: 'speaks',
      person: 'Anna',
      camera: 'Kamera 1',
    });
  });

  it('keeps a code without a text, and a person that is gone without a name', () => {
    expect(reasonOf({ code: 'new_code', personId: 'ghost' })).toEqual({
      key: 'plugin',
      code: 'new_code',
      text: null,
      person: null,
      camera: null,
    });
  });

  it('knows the code of the operator itself', () => {
    expect(reasonOf({ code: 'operator' })).toEqual({ key: 'operator' });
  });
});
