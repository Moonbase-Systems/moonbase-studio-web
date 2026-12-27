import { describe, expect, it } from 'vitest';

import { createValidProjectFile } from '../test-utils/project-fixtures';
import { parseProjectFile, serializeProjectFile } from './project-file';
import { migrateProjectFileV5ToV6 } from './project-file-migrate-v5-v6';

const studio = { room: { width: 6, depth: 4 }, cameras: [], people: [], microphones: [] };

const asV5 = (patch: { studio?: unknown; director?: unknown } = {}) => {
  const file = structuredClone(createValidProjectFile()) as unknown as {
    formatVersion: number;
    project: { studio?: unknown; settings: Record<string, unknown> };
  };
  file.formatVersion = 5;
  if (patch.studio !== undefined) {
    file.project.studio = patch.studio;
  }
  if (patch.director !== undefined) {
    file.project.settings.director = patch.director;
  }
  return file;
};

const directorOf = (raw: unknown) =>
  (migrateProjectFileV5ToV6(raw) as { project: { settings: { director: unknown } } }).project.settings.director;

describe('migrateProjectFileV5ToV6', () => {
  it('gives a project without a studio no director', () => {
    expect(directorOf(asV5())).toEqual({ plugin: null, values: {} });
  });

  it('gives a project with a studio the podcast director with its defaults', () => {
    expect(directorOf(asV5({ studio }))).toEqual({ plugin: 'moonbase.podcast', values: {} });
  });

  it('maps every old value onto the field of the podcast director', () => {
    const director = {
      minShotMs: 4000,
      switchMargin: 0.3,
      speakerHoldMs: 1500,
      speechThresholdDb: -35,
      analyses: {
        speaker: { enabled: true, weight: 4 },
        shot: { enabled: false, weight: 2 },
        priority: { enabled: true, weight: 1 },
        occlusion: { enabled: false, weight: 5 },
        face: { enabled: true, weight: 0 },
        unknown: { enabled: true, weight: 1 },
      },
    };
    expect(directorOf(asV5({ studio, director }))).toEqual({
      plugin: 'moonbase.podcast',
      values: {
        'moonbase.podcast': {
          minShotMs: 4000,
          switchMargin: 0.3,
          'speaker.holdMs': 1500,
          'speaker.thresholdDb': -35,
          'speaker.enabled': true,
          'speaker.weight': 4,
          'shot.enabled': false,
          'shot.weight': 2,
          'priority.enabled': true,
          'priority.weight': 1,
          'occlusion.enabled': false,
          'occlusion.weight': 5,
          'face.enabled': true,
          'face.weight': 0,
        },
      },
    });
  });

  it('leaves other versions and the input alone', () => {
    for (const value of [{ formatVersion: 4 }, { formatVersion: 6 }, null, []]) {
      expect(migrateProjectFileV5ToV6(value)).toBe(value);
    }
    const file = asV5({ studio });
    const before = structuredClone(file);
    migrateProjectFileV5ToV6(file);
    expect(file).toEqual(before);
  });

  it('keeps the values of every plugin through a save and a load', () => {
    const director = { plugin: 'b.director', values: { 'a.director': { x: 1, 'face.enabled': false, style: 'calm' } } };
    const file = asV5() as { formatVersion: number; project: { settings: Record<string, unknown> } };
    file.formatVersion = 6;
    file.project.settings.director = director;
    const parsed = parseProjectFile(file);
    if (!parsed.ok) {
      throw new Error(JSON.stringify(parsed.error.issues));
    }
    expect(parsed.project.settings.director).toEqual(director);
    const again = parseProjectFile(serializeProjectFile(parsed.project));
    expect(again.ok && again.project.settings.director).toEqual(director);
  });
});
