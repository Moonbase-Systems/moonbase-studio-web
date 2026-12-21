import { describe, expect, it } from 'vitest';

import { decideOverlayPlay, emptyOverlayPlaybackBook } from '../application/overlay-playback';
import { createValidProjectFile } from '../test-utils/project-fixtures';
import { parseProjectFile, toProjectFile } from './project-file';

/**
 * Alert-only settings of overlay sounds are gone: limits, cooldown, the "enabled" switch, the
 * "ignore" and "queue" policies and "stop this scene's sounds". Files that still hold them must
 * open, and the values must map to what they did for sounds played by hand.
 */

const storedSound = (id: string, fields: Record<string, unknown> = {}) => ({
  id,
  name: `Sound ${id}`,
  assetId: 'sting',
  volumeDb: 0,
  muted: false,
  enabled: true,
  loop: false,
  startTimeSec: 0,
  playbackRate: 1,
  maxInstances: 4,
  cooldownMs: 0,
  restartPolicy: 'allow',
  ...fields,
});

const fileWith = (sounds: unknown[], bus: Record<string, unknown> = {}) => {
  const file = createValidProjectFile();
  file.project.assets.push({
    id: 'sting',
    name: 'Sting',
    type: 'audio',
    location: { kind: 'remoteUrl', url: 'https://example.com/sting.mp3' },
    availability: 'available',
  });
  Object.assign(file.project.audioMixer.overlay, { sounds, maxInstances: 8, ...bus });
  return file;
};

const loaded = (file: ReturnType<typeof createValidProjectFile>) => {
  const parsed = parseProjectFile(file);
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) {
    throw new Error('The file did not open');
  }
  return parsed.project.audioMixer.overlay;
};

describe('overlay sound settings that no longer exist', () => {
  it('maps "ignore" and a limit of one voice to restart, "queue" to allow, and keeps the rest', () => {
    const overlay = loaded(
      fileWith([
        storedSound('ignore', { restartPolicy: 'ignore' }),
        storedSound('one-voice', { restartPolicy: 'allow', maxInstances: 1 }),
        storedSound('one-voice-queue', { restartPolicy: 'queue', maxInstances: 1 }),
        storedSound('queue', { restartPolicy: 'queue' }),
        storedSound('restart', { restartPolicy: 'restart' }),
        storedSound('allow', { restartPolicy: 'allow' }),
      ]),
    );
    expect(Object.fromEntries(overlay.sounds.map((sound) => [sound.id, sound.restartPolicy]))).toEqual({
      ignore: 'restart',
      'one-voice': 'restart',
      'one-voice-queue': 'restart',
      queue: 'allow',
      restart: 'restart',
      allow: 'allow',
    });
  });

  it('maps "stop this scene\'s sounds" to keep playing and leaves the other two settings alone', () => {
    const policy = (value: string) => loaded(fileWith([], { sceneChangePolicy: value })).sceneChangePolicy;
    expect(policy('stop-scene-sounds')).toBe('continue');
    expect(policy('continue')).toBe('continue');
    expect(policy('stop-all-overlay-sounds')).toBe('stop-all-overlay-sounds');
  });

  it('gives the same document when the mapped file is loaded again', () => {
    const first = parseProjectFile(
      fileWith(
        [
          storedSound('a', { restartPolicy: 'ignore' }),
          storedSound('b', { restartPolicy: 'queue' }),
          storedSound('c', { restartPolicy: 'restart', maxInstances: 1 }),
          storedSound('d'),
        ],
        { sceneChangePolicy: 'stop-scene-sounds' },
      ),
    );
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }
    const second = parseProjectFile(JSON.stringify(toProjectFile(first.project)));
    expect(second.ok).toBe(true);
    if (!second.ok) {
      return;
    }
    expect(second.project.audioMixer.overlay).toEqual(first.project.audioMixer.overlay);
    expect(toProjectFile(second.project)).toEqual(toProjectFile(first.project));
  });

  it('plays a sound that was stored switched off and drops the old fields from the file', () => {
    const file = fileWith([storedSound('off', { enabled: false, maxInstances: 8, cooldownMs: 5000 })]);
    const parsed = parseProjectFile(file);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    const [sound] = parsed.project.audioMixer.overlay.sounds;
    expect(decideOverlayPlay({ book: emptyOverlayPlaybackBook(), sound: sound! })).toEqual({
      kind: 'start',
      stopInstanceIds: [],
    });
    const text = JSON.stringify(toProjectFile(parsed.project));
    expect(text).not.toMatch(/"(enabled|maxInstances|cooldownMs)"/);
  });
});
