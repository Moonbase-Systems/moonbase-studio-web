import { describe, expect, it, vi } from 'vitest';

import { createOverlaySound } from '../models/overlay-sound.domain';
import {
  type OverlayAudioPort,
  type OverlayInstanceStart,
  OverlayPlaybackController,
} from './overlay-playback-session';

const sound = createOverlaySound({ id: 'sting', name: 'Sting', assetId: 'asset-1' });

const createController = (
  overrides: {
    loadBuffer?: OverlayAudioPort['loadBuffer'];
    resolve?: () => { cacheKey: string; url: string } | null;
  } = {},
) => {
  const started: OverlayInstanceStart[] = [];
  const stopped: string[] = [];
  const loads: string[] = [];
  let id = 0;
  const port: OverlayAudioPort = {
    loadBuffer:
      overrides.loadBuffer ??
      (async (cacheKey) => {
        loads.push(cacheKey);
        return { cacheKey };
      }),
    start: (request) => {
      started.push(request);
    },
    stop: (instanceId) => {
      stopped.push(instanceId);
    },
    setGain: vi.fn(),
    retain: vi.fn(),
  };
  const controller = new OverlayPlaybackController({
    port,
    createId: () => `voice-${++id}`,
    resolve: overrides.resolve ?? (() => ({ cacheKey: 'asset-1:key', url: 'blob:sting' })),
  });
  return { controller, started, stopped, loads, port };
};

describe('OverlayPlaybackController', () => {
  it('layers a second voice of the same sound and removes each when it ends', async () => {
    const { controller, started } = createController();
    await controller.play(sound);
    await controller.play(sound);
    expect(started.map((item) => item.instanceId)).toEqual(['voice-1', 'voice-2']);
    expect(controller.instances.map((item) => item.id)).toEqual(['voice-1', 'voice-2']);

    await controller.onEnded('voice-1');
    expect(controller.instances.map((item) => item.id)).toEqual(['voice-2']);
    await controller.onEnded('voice-1');
    expect(controller.instances.map((item) => item.id)).toEqual(['voice-2']);
  });

  it('stops the first voice when a restart sound is played again', async () => {
    const { controller, stopped } = createController();
    const restarting = { ...sound, restartPolicy: 'restart' as const };
    await controller.play(restarting);
    await controller.play(restarting);
    expect(stopped).toEqual(['voice-1']);
    expect(controller.instances.map((item) => item.id)).toEqual(['voice-2']);
  });

  it('does not start the fifth voice of one sound', async () => {
    const { controller, started } = createController();
    for (let index = 0; index < 5; index += 1) {
      await controller.play(sound);
    }
    expect(started).toHaveLength(4);
    expect(controller.instances).toHaveLength(4);
  });

  it('does not start the seventeenth voice on the bus', async () => {
    const { controller, started } = createController();
    for (let index = 0; index < 17; index += 1) {
      await controller.play(createOverlaySound({ id: `sound-${index}`, name: `S${index}`, assetId: 'asset-1' }));
    }
    expect(started).toHaveLength(16);
  });

  it('tells the port which asset a voice plays', async () => {
    const loads: string[] = [];
    const starts: string[] = [];
    const { controller } = createController({
      loadBuffer: async (_key, _url, assetId) => {
        loads.push(assetId);
        return {};
      },
    });
    await controller.play(sound);
    expect(loads).toEqual(['asset-1']);
    expect(starts).toEqual([]);
  });

  it('stops one voice and keeps the others', async () => {
    const { controller, stopped } = createController();
    await controller.play(sound);
    await controller.play(sound);
    await controller.stop('voice-1');
    expect(stopped).toEqual(['voice-1']);
    expect(controller.instances.map((item) => item.id)).toEqual(['voice-2']);
  });

  it('leaves nothing playing when the operator pressed stop all while a file was still loading', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { controller, stopped } = createController({
      loadBuffer: async () => {
        await gate;
        return {};
      },
    });
    const loading = controller.play(sound);
    const stopping = controller.stopAll();
    release();
    await loading;
    await stopping;
    expect(controller.instances).toEqual([]);
    expect(stopped).toEqual(['voice-1']);
    // A sound played after stop all starts as usual.
    await expect(controller.play(sound)).resolves.toBe('started');
  });

  it('stops every voice on a scene change only when the setting says so', async () => {
    const { controller, stopped } = createController();
    await controller.play(sound);
    await controller.applySceneChange('continue');
    expect(controller.instances).toHaveLength(1);
    await controller.applySceneChange('stop-all-overlay-sounds');
    expect(stopped).toEqual(['voice-1']);
    expect(controller.instances).toEqual([]);
  });

  it('reports a missing file instead of throwing', async () => {
    const { controller } = createController({ resolve: () => null });
    await expect(controller.play(sound)).resolves.toBe('missing-bytes');
  });

  it('reports a decode failure', async () => {
    const { controller } = createController({
      loadBuffer: async () => {
        throw new Error('decode');
      },
    });
    await expect(controller.play(sound)).resolves.toBe('decode-failed');
    expect(controller.instances).toEqual([]);
  });

  it('stops the voices of a sound that was deleted and keeps those of the others', async () => {
    const other = createOverlaySound({ id: 'other', name: 'Other', assetId: 'asset-2' });
    const { controller, stopped } = createController();
    await controller.play(sound);
    await controller.play(other);

    await controller.syncSounds([other]);
    expect(stopped).toEqual(['voice-1']);
    expect(controller.instances.map((item) => item.id)).toEqual(['voice-2']);
  });
});
