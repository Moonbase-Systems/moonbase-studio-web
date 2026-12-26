import { describe, expect, it } from 'vitest';

import { sceneDirectorEnabled } from '../models/studio.domain';
import { createProjectFileWithSources, createValidProjectFile } from '../test-utils/project-fixtures';
import { migrateProjectFile, parseProjectFile } from './project-file';
import { migrateProjectFileV4ToV5 } from './project-file-migrate-v4-v5';

const asV4 = () => {
  const file = structuredClone(createValidProjectFile()) as unknown as Record<string, unknown>;
  file.formatVersion = 4;
  return file;
};

describe('migrateProjectFileV4ToV5', () => {
  it('raises a v4 file to v5 and changes nothing else', () => {
    const v4 = asV4();
    const before = structuredClone(v4);
    const migrated = migrateProjectFileV4ToV5(v4);
    expect(migrated).toEqual({ ...before, formatVersion: 5 });
    expect(v4).toEqual(before);
    expect(migrated).not.toBe(v4);
  });

  it('leaves other versions alone', () => {
    for (const value of [{ formatVersion: 3 }, { formatVersion: 5 }, { formatVersion: 99 }, null, []]) {
      expect(migrateProjectFileV4ToV5(value)).toBe(value);
    }
  });

  it('opens a v4 file without a studio and without a director', () => {
    const parsed = parseProjectFile(asV4());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    expect(parsed.file.formatVersion).toBe(6);
    expect(parsed.project.studio).toBeUndefined();
    expect(parsed.project.settings.director).toEqual({ plugin: null, values: {} });
    expect(sceneDirectorEnabled(parsed.project.scenes[0]!)).toBe(false);
  });

  it('opens a v1 file all the way to the current format', () => {
    const v1 = createProjectFileWithSources() as unknown as Record<string, unknown>;
    v1.formatVersion = 1;
    const element = (v1.project as { scenes: { elements: Record<string, unknown>[] }[] }).scenes[0]!.elements[0]!;
    element.transform = { x: 0, y: 0, width: 100, height: 100, scaleX: 1, scaleY: 1, rotation: 0 };
    delete element.crop;
    delete element.settings;
    element.effects = [];
    const parsed = parseProjectFile(v1);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.file.formatVersion).toBe(6);
    }
  });

  it('is safe to run twice', () => {
    const once = migrateProjectFile(asV4()).file;
    expect(migrateProjectFile(once).file).toEqual(once);
  });
});
