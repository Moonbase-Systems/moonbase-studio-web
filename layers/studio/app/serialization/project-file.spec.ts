import { describe, expect, it } from 'vitest';

import { captureHistorySnapshot } from '../application/history-snapshot';
import type { StudioSession } from '../application/session';
import { createEmptyEditorState } from '../models/editor.domain';
import { createEmptyProject } from '../models/project.domain';
import { createValidProject, createValidProjectFile } from '../test-utils/project-fixtures';
import {
  CURRENT_PROJECT_FILE_FORMAT_VERSION,
  parseProjectFile,
  serializeProjectFile,
  toProjectFile,
} from './project-file';

describe('project file serialization', () => {
  it('creates a valid project via factory that round-trips through serialize/parse', () => {
    const project = createValidProject();
    const json = serializeProjectFile(project);
    const result = parseProjectFile(json);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.file.formatVersion).toBe(CURRENT_PROJECT_FILE_FORMAT_VERSION);
    expect(result.project.id).toBe(project.id);
    expect(result.project.name).toBe(project.name);
    expect(result.project.scenes).toHaveLength(1);
    expect(result.project.history.past).toEqual([]);
    expect(result.project.history.future).toEqual([]);
  });

  it('strips history when building ProjectFile', () => {
    const project = createEmptyProject({
      id: 'p1',
      name: 'With History',
      type: 'podcast',
      sceneId: 's1',
    });
    const session: StudioSession = {
      project,
      editor: { ...createEmptyEditorState(), activeSceneId: 's1' },
      isDirty: false,
      isInitialized: true,
    };
    const snapshot = captureHistorySnapshot(session);
    if (!snapshot) {
      throw new Error('Expected history snapshot fixture');
    }
    project.history.past.push({
      id: 'h1',
      label: 'move',
      timestamp: new Date().toISOString(),
      patch: { forward: snapshot, inverse: snapshot },
    });

    const file = toProjectFile(project);
    expect('history' in file.project).toBe(false);

    const parsed = parseProjectFile(file);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.project.history.past).toEqual([]);
    }
  });

  it('fills format and playback defaults for an older animation source', () => {
    const file = structuredClone(createValidProjectFile());
    file.project.sources = [
      {
        id: 'anim-1',
        name: 'Clip',
        type: 'animation',
        mediaKind: 'video',
        startFrame: 0,
        startOffsetMs: 0,
        durationMs: null,
        trigger: 'manual',
        intervalMs: null,
      } as (typeof file.project.sources)[number],
    ];

    const parsed = parseProjectFile(file);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    const source = parsed.project.sources[0];
    expect(source?.type === 'animation' && source.format).toBe('mp4');
    expect(source?.type === 'animation' && source.playbackMode).toBe('once');
    expect(source?.type === 'animation' && source.volume).toBe(1);
  });

  it('defaults a missing capture rate to 30 and rejects anything else', () => {
    const file = structuredClone(createValidProjectFile());
    delete (file.project.settings as { capture?: unknown }).capture;
    const missing = parseProjectFile(file);
    expect(missing.ok).toBe(true);
    if (missing.ok) {
      expect(missing.project.settings.capture.frameRate).toBe(30);
    }

    file.project.settings.capture = { frameRate: 15 };
    const slow = parseProjectFile(file);
    expect(slow.ok && slow.project.settings.capture.frameRate).toBe(15);

    file.project.settings.capture = { frameRate: 60 };
    const fast = parseProjectFile(file);
    expect(fast.ok && fast.project.settings.capture.frameRate).toBe(60);

    file.project.settings.capture = { frameRate: 24 as 15 };
    const rejected = parseProjectFile(file);
    expect(rejected.ok).toBe(false);
  });

  it('returns validation errors for invalid JSON payload', () => {
    const result = parseProjectFile({ formatVersion: 99, project: null });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('validation');
      expect(result.error.issues.length).toBeGreaterThan(0);
    }
  });
});
