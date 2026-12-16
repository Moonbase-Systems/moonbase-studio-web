import { describe, expect, it } from 'vitest';

import { deleteScene } from '../application/commands/scene-commands';
import { openProject } from '../application/commands/session-commands';
import { createTestCommandContext } from '../application/context';
import { createAudioEffect } from '../models/audio-effect.domain';
import type { OverlayBus } from '../models/overlay-sound.domain';
import { createValidProjectFile } from '../test-utils/project-fixtures';
import { createInitializedSession } from '../test-utils/studio-session-fixtures';
import { parseProjectFile, toProjectFile } from './project-file';

/**
 * Alerts and their triggers are gone. A project saved before that still has a `triggers` list
 * in the overlay bus. It must open, and the list must not come back when the project is saved.
 */

const sound = (id: string, assetId = 'sting') => ({
  id,
  name: `Sound ${id}`,
  assetId,
  volumeDb: -3,
  muted: false,
  enabled: true,
  loop: false,
  startTimeSec: 0,
  playbackRate: 1,
  maxInstances: 4,
  cooldownMs: 0,
  restartPolicy: 'allow',
});

const effect = createAudioEffect({ id: 'overlay-effect-1', type: 'high-pass' });

const oldFile = (triggers?: unknown[]) => {
  const file = createValidProjectFile();
  file.project.assets.push({
    id: 'sting',
    name: 'Sting',
    type: 'audio',
    location: { kind: 'remoteUrl', url: 'https://example.com/sting.mp3' },
    availability: 'available',
  });
  file.project.scenes.push({ ...structuredClone(file.project.scenes[0]!), id: 'scene-x', name: 'Scene X' });
  const overlay = file.project.audioMixer.overlay as unknown as Record<string, unknown>;
  overlay.faderDb = -6;
  overlay.monitoring = 'monitor';
  overlay.sounds = [sound('one'), sound('two')];
  overlay.effects = [];
  if (triggers) {
    overlay.triggers = triggers;
  }
  return file;
};

const brokenTriggers = [
  { id: 't1', soundId: 'one', event: 'shown', enabled: true },
  { id: 't2', soundId: 'one', event: 'not-an-event', enabled: true },
  { id: 't3', soundId: 'gone', event: 'follow', enabled: true },
  { id: 't4', soundId: 'two', event: 'shown', enabled: false, sceneId: 'deleted-scene', elementId: 'nowhere' },
  { id: 't1', soundId: 'two', event: 'raid', enabled: true },
];

describe('project files that still hold overlay triggers', () => {
  it('opens a v4 file with valid and broken triggers and leaves no triggers behind', () => {
    const plain = parseProjectFile(oldFile());
    const old = parseProjectFile(oldFile(brokenTriggers));
    expect(plain.ok).toBe(true);
    expect(old.ok).toBe(true);
    if (!plain.ok || !old.ok) {
      return;
    }
    expect('triggers' in old.project.audioMixer.overlay).toBe(false);
    expect(old.project.audioMixer.overlay).toEqual(plain.project.audioMixer.overlay);
    expect(old.project.audioMixer.overlay.sounds.map((item) => item.id)).toEqual(['one', 'two']);
    expect(old.project.audioMixer.overlay.faderDb).toBe(-6);
    expect(old.project.audioMixer.overlay.monitoring).toBe('monitor');
  });

  it('keeps the sounds, effects and bus settings of the file as they were', () => {
    const file = oldFile([{ id: 't1', soundId: 'one', event: 'shown', enabled: true }]);
    (file.project.audioMixer.overlay.effects as unknown[]).push(effect);
    const parsed = parseProjectFile(file);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    const { triggers: _gone, ...expected } = file.project.audioMixer.overlay as OverlayBus & { triggers: unknown };
    // The old per-sound limits and the switch are dropped by the next step of the removal.
    const withoutOldFields = expected.sounds.map((item) => {
      const { enabled: _enabled, maxInstances: _max, cooldownMs: _cooldown, ...kept } = item as Record<string, unknown>;
      return kept;
    });
    expect(parsed.project.audioMixer.overlay.sounds).toEqual(withoutOldFields);
    expect(parsed.project.audioMixer.overlay.effects).toEqual(expected.effects);
    expect(parsed.project.audioMixer.overlay.effects).toHaveLength(1);
    expect(parsed.project.audioMixer.overlay.faderDb).toBe(expected.faderDb);
  });

  it('writes no triggers when the loaded project is saved', () => {
    const parsed = parseProjectFile(oldFile(brokenTriggers));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    const text = JSON.stringify(toProjectFile(parsed.project));
    expect(text).not.toContain('triggers');
    expect(text).not.toContain('not-an-event');
    const again = parseProjectFile(text);
    expect(again.ok).toBe(true);
    if (again.ok) {
      expect(again.project.audioMixer.overlay).toEqual(parsed.project.audioMixer.overlay);
    }
  });

  it('lets the operator delete a scene that an old trigger named', () => {
    const trigger = { id: 't1', soundId: 'one', event: 'shown', enabled: true, sceneId: 'scene-x' };
    const parsed = parseProjectFile(oldFile([trigger]));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    const ctx = createTestCommandContext();
    const opened = openProject(createInitializedSession(), parsed.project, ctx);
    expect(opened.ok).toBe(true);
    if (!opened.ok) {
      return;
    }
    const removed = deleteScene(opened.value, 'scene-x', ctx);
    expect(removed.ok).toBe(true);
    if (!removed.ok) {
      return;
    }
    expect(removed.value.project?.scenes.map((scene) => scene.id)).not.toContain('scene-x');
    expect(removed.value.project?.audioMixer.overlay.sounds).toHaveLength(2);
  });
});
