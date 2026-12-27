import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { deckSceneOrder } from '../application/director-deck-view';
import { peopleInView } from '../application/studio-geometry';
import { sceneDirectorEnabled, scenePeople } from '../models/studio.domain';
import { bridgeFixtures } from './bridge-fixtures';
import { effectGoldens } from './effect-goldens';
import { parseProjectFile } from './project-file';

/** `UPDATE_BRIDGE_FIXTURES=1` (set by `pnpm bridge:fixtures`) writes into the sibling Bridge checkout. */
const outDir = fileURLToPath(
  new URL('../../../../../moonbase-bridge/crates/bridge-project/tests/fixtures/studio/', import.meta.url),
);

/** Beside `studio/`, not in it: Bridge parses every file there as a project. */
const effectGoldenFile = fileURLToPath(
  new URL('../../../../../moonbase-bridge/crates/bridge-project/tests/fixtures/effects.golden.json', import.meta.url),
);

describe('Effect golden file', () => {
  // Bridge layers are 8-bit and premultiplied: an input off the grid or a faint alpha would not survive.
  it('takes inputs on the 8-bit grid and keeps clear of faint alpha', () => {
    for (const { input, output } of effectGoldens()) {
      for (const value of input) {
        expect(value * 255).toBeCloseTo(Math.round(value * 255), 3);
      }
      for (const alpha of [input[3]!, output[3]!]) {
        expect(alpha === 0 || alpha >= 0.1).toBe(true);
      }
    }
  });

  it.runIf(process.env.UPDATE_BRIDGE_FIXTURES)('writes the golden pixels for Bridge', () => {
    mkdirSync(dirname(effectGoldenFile), { recursive: true });
    writeFileSync(effectGoldenFile, `${JSON.stringify(effectGoldens(), null, 2)}\n`);
  });
});

describe('Bridge project fixtures', () => {
  const fixtures = bridgeFixtures();

  it.each(Object.entries(fixtures))('%s opens in Studio', (_name, file) => {
    const parsed = parseProjectFile(JSON.stringify(file));
    if (!parsed.ok) {
      throw new Error(JSON.stringify(parsed.error.issues, null, 2));
    }
    expect(parsed.conflicts).toEqual([]);
  });

  // The same ids as `scene_keys_of_studio_room_match_studio` in Bridge (`bridge-director/src/stage.rs`).
  it('studio-room.json numbers the scenes for the scene keys as Bridge does', () => {
    const parsed = parseProjectFile(JSON.stringify(fixtures['studio-room.json']));
    if (!parsed.ok) {
      throw new Error('studio-room.json does not open');
    }
    const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
    expect(deckSceneOrder(parsed.project)).toEqual({ lanes: [2, 3, 4].map(id), orbit: [5, 6].map(id) });
  });

  it('studio-room.json shows the same people per scene as Bridge expects', () => {
    const parsed = parseProjectFile(JSON.stringify(fixtures['studio-room.json']));
    if (!parsed.ok) {
      throw new Error('studio-room.json does not open');
    }
    const { project } = parsed;
    const shown = Object.fromEntries(
      project.scenes.map((scene) => [scene.name, scenePeople(project, scene.id).map((person) => person.name)]),
    );
    expect(shown).toEqual({
      Wide: ['Host', 'Guest'],
      Host: ['Host'],
      Guest: ['Guest'],
      Board: [],
      'Hidden camera': [],
    });
    const enabled = Object.fromEntries(project.scenes.map((scene) => [scene.name, sceneDirectorEnabled(scene)]));
    expect(enabled).toEqual({ Wide: true, Host: true, Guest: true, Board: false, 'Hidden camera': true });
    expect(project.settings.director?.plugin).toBe('moonbase.podcast');
    expect(project.settings.director?.values['moonbase.podcast']?.minShotMs).toBe(4000);
  });

  it('studio-room.json: the automatic cameras list the people their cones see', () => {
    const parsed = parseProjectFile(JSON.stringify(fixtures['studio-room.json']));
    if (!parsed.ok) {
      throw new Error('studio-room.json does not open');
    }
    const studio = parsed.project.studio!;
    const automatic = studio.cameras.filter((camera) => camera.target.mode === 'auto');
    expect(automatic.length).toBeGreaterThan(0);
    for (const camera of automatic) {
      expect(camera.target.personIds).toEqual(peopleInView(camera, studio.people));
    }
  });

  it('is the same document on every run', () => {
    expect(JSON.stringify(bridgeFixtures())).toBe(JSON.stringify(fixtures));
  });

  it.runIf(process.env.UPDATE_BRIDGE_FIXTURES)('writes the fixtures for Bridge', () => {
    mkdirSync(outDir, { recursive: true });
    for (const name of readdirSync(outDir)) {
      if (name.endsWith('.json')) {
        rmSync(join(outDir, name));
      }
    }
    for (const [name, file] of Object.entries(fixtures)) {
      writeFileSync(join(outDir, name), `${JSON.stringify(file, null, 2)}\n`);
    }
  });
});
