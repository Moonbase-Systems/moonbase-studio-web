import { describe, expect, it } from 'vitest';

import { createOverlaySound, OVERLAY_BUS_VOICE_LIMIT, OVERLAY_SOUND_VOICE_LIMIT } from '../models/overlay-sound.domain';
import {
  acceptOverlayPlay,
  decideOverlayPlay,
  emptyOverlayPlaybackBook,
  noteOverlayInstance,
  overlayStopsForSceneChange,
  stopAllOverlayPlayback,
} from './overlay-playback';

const sound = (patch: Partial<Parameters<typeof createOverlaySound>[0]> = {}) =>
  createOverlaySound({ id: 'sting', name: 'Sting', assetId: 'asset-1', ...patch });

const playing = (ids: string[], soundId: string) =>
  ids.reduce((book, id) => noteOverlayInstance(book, { id, soundId }), emptyOverlayPlaybackBook());

describe('decideOverlayPlay', () => {
  it('layers voices of one sound until its limit and then ignores the call', () => {
    const layered = sound({ restartPolicy: 'allow' });
    for (let count = 0; count < OVERLAY_SOUND_VOICE_LIMIT; count += 1) {
      const book = playing(
        Array.from({ length: count }, (_, index) => `v${index}`),
        layered.id,
      );
      expect(decideOverlayPlay({ book, sound: layered })).toEqual({ kind: 'start', stopInstanceIds: [] });
    }
    const full = playing(
      Array.from({ length: OVERLAY_SOUND_VOICE_LIMIT }, (_, index) => `v${index}`),
      layered.id,
    );
    expect(decideOverlayPlay({ book: full, sound: layered })).toEqual({ kind: 'ignore' });
  });

  it('keeps the voice of another sound when one sound is at its limit', () => {
    const other = sound({ id: 'other' });
    const book = playing(
      Array.from({ length: OVERLAY_SOUND_VOICE_LIMIT }, (_, index) => `v${index}`),
      'sting',
    );
    expect(decideOverlayPlay({ book, sound: other })).toEqual({ kind: 'start', stopInstanceIds: [] });
  });

  it('ignores a call when the bus is full', () => {
    const book = emptyOverlayPlaybackBook();
    book.instances = Array.from({ length: OVERLAY_BUS_VOICE_LIMIT }, (_, index) => ({
      id: `v${index}`,
      soundId: `other-${index}`,
    }));
    expect(decideOverlayPlay({ book, sound: sound() })).toEqual({ kind: 'ignore' });
  });

  it('stops the previous voices of a restart and starts one', () => {
    const restarting = sound({ restartPolicy: 'restart' });
    const book = playing(['old-1', 'old-2'], restarting.id);
    const decision = decideOverlayPlay({ book, sound: restarting });
    expect(decision).toEqual({ kind: 'start', stopInstanceIds: ['old-1', 'old-2'] });
    expect(acceptOverlayPlay(book, decision).instances).toEqual([]);
  });

  it('does not restart when every other voice already fills the bus', () => {
    const restarting = sound({ restartPolicy: 'restart' });
    const book = emptyOverlayPlaybackBook();
    book.instances = Array.from({ length: OVERLAY_BUS_VOICE_LIMIT }, (_, index) => ({
      id: `v${index}`,
      soundId: `other-${index}`,
    }));
    expect(decideOverlayPlay({ book, sound: restarting })).toEqual({ kind: 'ignore' });
  });
});

describe('stop all and scene change', () => {
  it('stops every voice on stop all', () => {
    const stopped = stopAllOverlayPlayback(playing(['a', 'b'], 'sting'));
    expect(stopped.stoppedIds).toEqual(['a', 'b']);
    expect(stopped.book.instances).toEqual([]);
  });

  it('keeps the voices on "keep playing" and stops them all on "stop all"', () => {
    const book = playing(['a', 'b'], 'sting');
    expect(overlayStopsForSceneChange('continue', book).stoppedIds).toEqual([]);
    expect(overlayStopsForSceneChange('continue', book).book.instances).toHaveLength(2);
    expect(overlayStopsForSceneChange('stop-all-overlay-sounds', book).stoppedIds).toEqual(['a', 'b']);
  });
});
