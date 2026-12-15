import { describe, expect, it, vi } from 'vitest';

import type { OverlayVoiceEnded } from '../models/bridge/contract.generated';
import { createOverlaySound } from '../models/overlay-sound.domain';
import type { BridgeCommandError } from '../ports/bridge-client';
import { portErr, portOk } from '../ports/result';
import { type BridgeOverlayIssue, createBridgeOverlayPort, sceneChangeFrom } from './bridge-overlay-port';
import {
  type OverlayAudioPort,
  type OverlayInstanceStart,
  OverlayPlaybackController,
} from './overlay-playback-session';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

type Deferred = { promise: Promise<unknown>; resolve: (value: unknown) => void; reject: (error: unknown) => void };

const deferred = (): Deferred => {
  let resolve!: (value: unknown) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<unknown>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const createHarness = (options: { active?: boolean; playable?: (assetId: string) => boolean } = {}) => {
  const state = { active: options.active ?? true };
  const decode = deferred();
  const browser = {
    loadBuffer: vi.fn(() => decode.promise),
    start: vi.fn<(request: OverlayInstanceStart) => void>(),
    stop: vi.fn<(instanceId: string) => void>(),
    setGain: vi.fn<(instanceId: string, volumeDb: number, muted: boolean) => void>(),
    retain: vi.fn(),
  } satisfies OverlayAudioPort;
  const sent: { type: string; payload: Record<string, unknown> }[] = [];
  let answer: () => { ok: true } | { ok: false; error: BridgeCommandError } = () => portOk(undefined);
  const issues: BridgeOverlayIssue[] = [];
  const finished: string[] = [];
  const port = createBridgeOverlayPort({
    browser,
    active: () => state.active,
    bridgeCanPlay: options.playable ?? ((assetId) => assetId !== 'remote'),
    send: ((type: string, payload: Record<string, unknown>) => {
      sent.push({ type, payload });
      return Promise.resolve(answer());
    }) as never,
    onIssue: (issue) => issues.push(issue),
    finish: (instanceId) => finished.push(instanceId),
  });
  const request = (fields: Partial<OverlayInstanceStart> = {}): OverlayInstanceStart => ({
    instanceId: 'v1',
    assetId: 'asset-1',
    buffer: { pcm: true },
    volumeDb: -3,
    muted: false,
    loop: false,
    playbackRate: 1,
    startTimeSec: 0,
    ...fields,
  });
  /** What the composable does with a loaded buffer: load, then start with the result. */
  const play = async (fields: Partial<OverlayInstanceStart> = {}) => {
    const loaded = await port.loadBuffer('key', 'blob:x', fields.assetId === undefined ? 'asset-1' : fields.assetId);
    port.start(request({ ...fields, buffer: loaded }));
    await flush();
  };
  const ended = (fields: Partial<OverlayVoiceEnded> = {}): OverlayVoiceEnded => ({
    instanceId: 'v1',
    reason: 'ended',
    ...fields,
  });
  return {
    state,
    decode,
    browser,
    sent,
    issues,
    finished,
    port,
    request,
    play,
    ended,
    answer: (next: typeof answer) => {
      answer = next;
    },
  };
};

describe('createBridgeOverlayPort without Bridge', () => {
  it('plays in the browser as before and lets the browser end the instance', async () => {
    const harness = createHarness({ active: false });
    harness.decode.resolve({ pcm: true });
    const loaded = await harness.port.loadBuffer('key', 'blob:x', 'asset-1');
    expect(loaded).toEqual({ pcm: true });
    harness.port.start(harness.request({ buffer: loaded }));
    expect(harness.browser.start).toHaveBeenCalledTimes(1);
    expect(harness.sent).toEqual([]);
    expect(harness.issues).toEqual([]);

    harness.port.setGain('v1', -6, false);
    expect(harness.browser.setGain).toHaveBeenCalledWith('v1', -6, false);
    expect(harness.port.browserEnded('v1')).toBe(true);
    expect(harness.port.browserEnded('v1')).toBe(true);
    expect(harness.sent).toEqual([]);
  });

  it('reports a decode failure through loadBuffer, as before', async () => {
    const harness = createHarness({ active: false });
    harness.decode.reject(new Error('bad'));
    await expect(harness.port.loadBuffer('key', 'blob:x', 'asset-1')).rejects.toThrow('bad');
  });
});

describe('createBridgeOverlayPort with Bridge', () => {
  it('sends to Bridge at once and starts the browser voice when the decode is done', async () => {
    const harness = createHarness();
    const loaded = await harness.port.loadBuffer('key', 'blob:x', 'asset-1');
    harness.port.start(harness.request({ buffer: loaded, endTimeSec: 2, loop: true, playbackRate: 9, volumeDb: 30 }));
    expect(harness.sent).toEqual([
      {
        type: 'overlay.voice.start',
        payload: {
          instanceId: 'v1',
          assetId: 'asset-1',
          volumeDb: 12,
          muted: false,
          loop: true,
          playbackRate: 4,
          startTimeSec: 0,
          endTimeSec: 2,
        },
      },
    ]);
    expect(harness.browser.start).not.toHaveBeenCalled();

    harness.decode.resolve({ pcm: 1 });
    await flush();
    expect(harness.browser.start).toHaveBeenCalledTimes(1);
    expect(harness.browser.start.mock.calls[0]?.[0].buffer).toEqual({ pcm: 1 });
    expect(harness.browser.start.mock.calls[0]?.[0].volumeDb).toBe(30);
  });

  it('leaves out the end time when there is none', async () => {
    const harness = createHarness();
    await harness.play();
    expect(harness.sent[0]?.payload).not.toHaveProperty('endTimeSec');
  });

  it('keeps a sound without an asset, or one Bridge cannot take, in the browser and says so', async () => {
    const harness = createHarness();
    harness.decode.resolve({ pcm: true });
    await harness.play({ assetId: null });
    expect(harness.sent).toEqual([]);
    expect(harness.browser.start).toHaveBeenCalledTimes(1);
    expect(harness.issues).toEqual(['browser-only']);
    expect(harness.port.browserEnded('v1')).toBe(true);

    await harness.play({ instanceId: 'v2', assetId: 'remote' });
    expect(harness.sent).toEqual([]);
    expect(harness.issues).toEqual(['browser-only', 'browser-only']);
    expect(harness.port.browserEnded('v2')).toBe(true);
  });

  it('keeps a browser decode failure to an issue while Bridge plays', async () => {
    const harness = createHarness();
    await harness.play();
    harness.decode.reject(new Error('bad'));
    await flush();
    expect(harness.issues).toEqual(['browser-decode']);
    expect(harness.browser.start).not.toHaveBeenCalled();
    expect(harness.finished).toEqual([]);
    expect(harness.port.voiceEnded(harness.ended())).toBe('v1');
  });

  it('sends stop to both and forgets the instance', async () => {
    const harness = createHarness();
    harness.decode.resolve({});
    await harness.play();
    harness.port.stop('v1');
    expect(harness.sent.at(-1)).toEqual({ type: 'overlay.voice.stop', payload: { instanceId: 'v1' } });
    expect(harness.browser.stop).toHaveBeenCalledWith('v1');
    expect(harness.port.voiceEnded(harness.ended({ reason: 'stopped' }))).toBeNull();
  });

  it('does not start the browser voice of an instance stopped while it decoded', async () => {
    const harness = createHarness();
    await harness.play();
    harness.port.stop('v1');
    harness.decode.resolve({});
    await flush();
    expect(harness.browser.start).not.toHaveBeenCalled();
  });

  it('sends a gain only when it changed, to both voices', async () => {
    const harness = createHarness();
    harness.decode.resolve({});
    await harness.play({ volumeDb: -3, muted: false });
    harness.sent.length = 0;

    harness.port.setGain('v1', -3, false);
    expect(harness.sent).toEqual([]);
    expect(harness.browser.setGain).not.toHaveBeenCalled();

    harness.port.setGain('v1', -9, true);
    harness.port.setGain('v1', -9, true);
    expect(harness.sent).toEqual([
      { type: 'overlay.voice.gain', payload: { instanceId: 'v1', volumeDb: -9, muted: true } },
    ]);
    expect(harness.browser.setGain).toHaveBeenCalledTimes(1);
  });

  it('applies a gain that changed during the decode when the browser voice starts', async () => {
    const harness = createHarness();
    await harness.play({ volumeDb: -3 });
    harness.port.setGain('v1', -12, false);
    expect(harness.browser.setGain).not.toHaveBeenCalled();
    harness.decode.resolve({});
    await flush();
    expect(harness.browser.start.mock.calls[0]?.[0].volumeDb).toBe(-12);
  });
});

describe('who ends an instance while Bridge plays', () => {
  it('lets only Bridge end it, even when the browser voice ends first', async () => {
    const harness = createHarness();
    harness.decode.resolve({});
    await harness.play();
    expect(harness.port.browserEnded('v1')).toBe(false);
    expect(harness.port.voiceEnded(harness.ended())).toBe('v1');
    expect(harness.port.voiceEnded(harness.ended())).toBeNull();
    expect(harness.finished).toEqual([]);
  });

  it('stops the browser voice when Bridge ends first, and the second end is not an end', async () => {
    const harness = createHarness();
    harness.decode.resolve({});
    await harness.play();
    expect(harness.port.voiceEnded(harness.ended())).toBe('v1');
    expect(harness.browser.stop).toHaveBeenCalledWith('v1');
    // The engine reports the stopped voice. The instance is gone from the port: it is the
    // controller's job to ignore a second end of an instance it has dropped.
    expect(harness.port.browserEnded('v1')).toBe(true);
  });

  it('does not start the browser voice of an instance Bridge already ended', async () => {
    const harness = createHarness();
    await harness.play();
    expect(harness.port.voiceEnded(harness.ended())).toBe('v1');
    harness.decode.resolve({});
    await flush();
    expect(harness.browser.start).not.toHaveBeenCalled();
  });

  it('ignores events of unknown voices and of voices the browser plays alone', async () => {
    const harness = createHarness();
    expect(harness.port.voiceEnded(harness.ended({ instanceId: 'nobody' }))).toBeNull();
    harness.decode.resolve({});
    await harness.play({ assetId: null });
    expect(harness.port.voiceEnded(harness.ended())).toBeNull();
    expect(harness.port.browserEnded('v1')).toBe(true);
  });

  it('hands a failed voice to the browser, which then ends it', async () => {
    const harness = createHarness();
    harness.decode.resolve({});
    await harness.play();
    expect(harness.port.voiceEnded(harness.ended({ reason: 'failed', code: 'asset_missing' }))).toBeNull();
    expect(harness.issues).toEqual(['bridge-missing']);
    expect(harness.port.browserEnded('v1')).toBe(true);
  });

  it('names a decode failure of Bridge', async () => {
    const harness = createHarness();
    harness.decode.resolve({});
    await harness.play();
    harness.port.voiceEnded(harness.ended({ reason: 'failed', code: 'decode_failed' }));
    expect(harness.issues).toEqual(['bridge-decode']);
  });

  it('finishes a failed voice at once when no browser voice is left', async () => {
    const harness = createHarness();
    await harness.play();
    harness.decode.reject(new Error('bad'));
    await flush();
    expect(harness.port.voiceEnded(harness.ended({ reason: 'failed', code: 'decode_failed' }))).toBe('v1');
    expect(harness.port.browserEnded('v1')).toBe(true);
  });

  it('finishes a failed voice whose browser voice ended while Bridge held it', async () => {
    const harness = createHarness();
    harness.decode.resolve({});
    await harness.play();
    expect(harness.port.browserEnded('v1')).toBe(false);
    expect(harness.port.voiceEnded(harness.ended({ reason: 'failed', code: 'asset_missing' }))).toBe('v1');
  });

  it('treats a stop Studio did not ask for like a loss of Bridge', async () => {
    const harness = createHarness();
    harness.decode.resolve({});
    await harness.play({ loop: true });
    expect(harness.port.voiceEnded(harness.ended({ reason: 'stopped' }))).toBeNull();
    expect(harness.issues).toEqual([]);
    expect(harness.port.browserEnded('v1')).toBe(true);
  });
});

describe('an answer that is not an ack', () => {
  it('keeps the browser voice and says the document is missing on invalid_payload', async () => {
    const harness = createHarness();
    harness.answer(() => portErr({ kind: 'rejected', code: 'invalid_payload', message: 'unknown asset' }));
    harness.decode.resolve({});
    await harness.play();
    expect(harness.issues).toEqual(['bridge-missing']);
    expect(harness.browser.start).toHaveBeenCalledTimes(1);
    expect(harness.finished).toEqual([]);
    expect(harness.port.browserEnded('v1')).toBe(true);
  });

  it('finishes the instance when the browser voice had already ended', async () => {
    const harness = createHarness();
    let release!: () => void;
    harness.answer(() => portErr({ kind: 'rejected', code: 'invalid_payload', message: 'unknown asset' }));
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const loaded = await harness.port.loadBuffer('key', 'blob:x', 'asset-1');
    harness.decode.resolve({});
    harness.port.start(harness.request({ buffer: loaded }));
    // The browser voice ends before the answer is looked at.
    expect(harness.port.browserEnded('v1')).toBe(false);
    release();
    await gate;
    await flush();
    expect(harness.finished).toEqual(['v1']);
  });

  it('says only the browser plays it on other refusals', async () => {
    const harness = createHarness();
    harness.answer(() => portErr({ kind: 'rejected', code: 'not_supported', message: 'no' }));
    harness.decode.resolve({});
    await harness.play();
    expect(harness.issues).toEqual(['browser-only']);
  });

  it('falls back quietly when Bridge is not connected', async () => {
    const harness = createHarness();
    harness.answer(() => portErr({ kind: 'not-connected' }));
    harness.decode.resolve({});
    await harness.play();
    expect(harness.issues).toEqual([]);
    expect(harness.port.browserEnded('v1')).toBe(true);
  });

  it('tells Bridge to stop after a timeout, so it does not play on unheard', async () => {
    const harness = createHarness();
    harness.answer(() => portErr({ kind: 'timeout' }));
    harness.decode.resolve({});
    await harness.play();
    expect(harness.sent.map((item) => item.type)).toEqual(['overlay.voice.start', 'overlay.voice.stop']);
    expect(harness.port.browserEnded('v1')).toBe(true);
  });

  it('ignores an answer for an instance that is gone', async () => {
    const harness = createHarness();
    harness.answer(() => portErr({ kind: 'rejected', code: 'invalid_payload', message: 'x' }));
    const loaded = await harness.port.loadBuffer('key', 'blob:x', 'asset-1');
    harness.port.start(harness.request({ buffer: loaded }));
    harness.port.stop('v1');
    await flush();
    expect(harness.issues).toEqual([]);
    expect(harness.finished).toEqual([]);
  });
});

describe('Bridge going away and coming back', () => {
  it('stops sending and lets the browser voice end the instance', async () => {
    const harness = createHarness();
    harness.decode.resolve({});
    await harness.play();
    harness.state.active = false;
    harness.port.activeChanged(false);
    expect(harness.finished).toEqual([]);
    expect(harness.port.browserEnded('v1')).toBe(true);
  });

  it('finishes an instance whose browser voice already ended while Bridge held it', async () => {
    const harness = createHarness();
    harness.decode.resolve({});
    await harness.play();
    expect(harness.port.browserEnded('v1')).toBe(false);
    harness.port.activeChanged(false);
    expect(harness.finished).toEqual(['v1']);
    harness.port.activeChanged(false);
    expect(harness.finished).toEqual(['v1']);
  });

  it('finishes an instance that never had a browser voice', async () => {
    const harness = createHarness();
    await harness.play();
    harness.decode.reject(new Error('bad'));
    await flush();
    harness.port.activeChanged(false);
    expect(harness.finished).toEqual(['v1']);
  });

  it('tells Bridge to stop what it may still play, in case it is another project', async () => {
    const harness = createHarness();
    harness.decode.resolve({});
    await harness.play({ loop: true });
    harness.sent.length = 0;
    harness.port.activeChanged(false);
    expect(harness.sent).toEqual([{ type: 'overlay.voice.stop', payload: { instanceId: 'v1' } }]);
  });

  it('starts the looping voices again with their last gain, and not the one-shots', async () => {
    const harness = createHarness({ active: false });
    harness.decode.resolve({});
    await harness.play({ instanceId: 'loop', loop: true, volumeDb: -3 });
    await harness.play({ instanceId: 'shot', loop: false });
    await harness.play({ instanceId: 'url', loop: true, assetId: null });
    harness.port.setGain('loop', -8, true);

    harness.state.active = true;
    harness.port.activeChanged(true);
    await flush();
    expect(harness.sent).toEqual([
      {
        type: 'overlay.voice.start',
        payload: {
          instanceId: 'loop',
          assetId: 'asset-1',
          volumeDb: -8,
          muted: true,
          loop: true,
          playbackRate: 1,
          startTimeSec: 0,
        },
      },
    ]);
    // From now on Bridge decides when it ends.
    expect(harness.port.browserEnded('loop')).toBe(false);
    expect(harness.port.browserEnded('shot')).toBe(true);
  });

  it('does not start a loop again that Bridge refused', async () => {
    const harness = createHarness();
    harness.decode.resolve({});
    await harness.play({ loop: true });
    harness.port.voiceEnded(harness.ended({ reason: 'failed', code: 'asset_missing' }));
    harness.sent.length = 0;
    harness.port.activeChanged(false);
    harness.port.activeChanged(true);
    await flush();
    expect(harness.sent).toEqual([]);
  });

  it('drops the answer to a start sent before Bridge went away and came back', async () => {
    const harness = createHarness({ active: false });
    harness.decode.resolve({});
    await harness.play({ loop: true });
    let answers = 0;
    harness.answer(() => {
      answers += 1;
      return answers === 1 ? portErr({ kind: 'rejected', code: 'invalid_payload', message: 'old' }) : portOk(undefined);
    });
    harness.state.active = true;
    harness.port.activeChanged(true);
    harness.port.activeChanged(false);
    harness.port.activeChanged(true);
    await flush();
    expect(harness.issues).toEqual([]);
  });
});

describe('with the playback controller', () => {
  const sound = createOverlaySound({
    id: 'sting',
    name: 'Sting',
    assetId: 'asset-1',
    maxInstances: 1,
    restartPolicy: 'queue',
  });

  const setup = (active: boolean) => {
    const harness = createHarness({ active });
    harness.decode.resolve({ pcm: true });
    let id = 0;
    const controller = new OverlayPlaybackController({
      port: harness.port,
      now: () => 0,
      createId: () => `v${++id}`,
      resolve: () => ({ cacheKey: 'asset-1:key', url: 'blob:sting' }),
    });
    /** What the composable does: the controller hears every end, and ends an instance once. */
    const finish = (instanceId: string) => controller.onEnded(instanceId, [sound], 16);
    const browserEnds = async (instanceId: string) => {
      if (harness.port.browserEnded(instanceId)) {
        await finish(instanceId);
      }
    };
    const bridgeEnds = async (event: OverlayVoiceEnded) => {
      const instanceId = harness.port.voiceEnded(event);
      if (instanceId) {
        await finish(instanceId);
      }
    };
    return { harness, controller, finish, browserEnds, bridgeEnds };
  };

  const startedIds = (harness: ReturnType<typeof createHarness>) =>
    harness.sent.filter((item) => item.type === 'overlay.voice.start').map((item) => item.payload.instanceId);

  it('starts the queued sound once, when Bridge ends the first, not when the browser does', async () => {
    const { harness, controller, browserEnds, bridgeEnds } = setup(true);
    await controller.play(sound, 'scene-a', 16);
    await controller.play(sound, 'scene-a', 16);
    expect(startedIds(harness)).toEqual(['v1']);

    await browserEnds('v1');
    expect(startedIds(harness)).toEqual(['v1']);
    expect(controller.instances.map((item) => item.id)).toEqual(['v1']);

    await bridgeEnds({ instanceId: 'v1', reason: 'ended' });
    await bridgeEnds({ instanceId: 'v1', reason: 'ended' });
    await browserEnds('v1');
    expect(startedIds(harness)).toEqual(['v1', 'v2']);
    expect(controller.instances.map((item) => item.id)).toEqual(['v2']);
  });

  it('starts the queued sound once when both ends arrive, Bridge first', async () => {
    const { harness, controller, browserEnds, bridgeEnds } = setup(true);
    await controller.play(sound, 'scene-a', 16);
    await controller.play(sound, 'scene-a', 16);
    await bridgeEnds({ instanceId: 'v1', reason: 'ended' });
    // Stopping the browser voice makes the engine report its end.
    await browserEnds('v1');
    expect(startedIds(harness)).toEqual(['v1', 'v2']);
    expect(controller.instances.map((item) => item.id)).toEqual(['v2']);
  });

  it('ends the instance once when the operator stops it, whatever Bridge says after', async () => {
    const { harness, controller, browserEnds, bridgeEnds } = setup(true);
    await controller.play(sound, 'scene-a', 16);
    await controller.play(sound, 'scene-a', 16);
    await controller.stop('v1', [sound], 16);
    await browserEnds('v1');
    await bridgeEnds({ instanceId: 'v1', reason: 'stopped' });
    await bridgeEnds({ instanceId: 'v1', reason: 'ended' });
    expect(startedIds(harness)).toEqual(['v1', 'v2']);
    expect(controller.instances.map((item) => item.id)).toEqual(['v2']);
    expect(harness.sent.filter((item) => item.type === 'overlay.voice.stop')).toEqual([
      { type: 'overlay.voice.stop', payload: { instanceId: 'v1' } },
    ]);
  });

  it('keeps the queue waiting when Bridge goes away and the browser voice plays on', async () => {
    const { harness, controller, browserEnds } = setup(true);
    await controller.play(sound, 'scene-a', 16);
    await controller.play(sound, 'scene-a', 16);
    harness.state.active = false;
    harness.port.activeChanged(false);
    expect(startedIds(harness)).toEqual(['v1']);
    expect(controller.instances.map((item) => item.id)).toEqual(['v1']);

    await browserEnds('v1');
    expect(controller.instances.map((item) => item.id)).toEqual(['v2']);
    expect(harness.browser.start).toHaveBeenCalledTimes(2);
  });

  it('finishes the instance and starts the queued sound when Bridge goes away after the browser ended', async () => {
    const { harness, controller, finish, browserEnds } = setup(true);
    const finishViaPort = vi.fn((instanceId: string) => finish(instanceId));
    harness.finished.push = ((instanceId: string) => {
      void finishViaPort(instanceId);
      return 1;
    }) as never;
    await controller.play(sound, 'scene-a', 16);
    await controller.play(sound, 'scene-a', 16);
    await browserEnds('v1');
    expect(controller.instances.map((item) => item.id)).toEqual(['v1']);

    harness.state.active = false;
    harness.port.activeChanged(false);
    await flush();
    expect(finishViaPort).toHaveBeenCalledTimes(1);
    expect(controller.instances.map((item) => item.id)).toEqual(['v2']);
    // The second sound starts in the browser only: Bridge is gone.
    expect(startedIds(harness)).toEqual(['v1']);
    expect(harness.browser.start).toHaveBeenCalledTimes(2);
  });
});

describe('sceneChangeFrom', () => {
  it('gives the previous scene on a change of scene', () => {
    expect(sceneChangeFrom({ active: true, sceneId: 'a' }, { active: true, sceneId: 'b' })).toBe('a');
    expect(sceneChangeFrom({ active: false, sceneId: 'a' }, { active: false, sceneId: null })).toBe('a');
  });

  it('gives nothing without a change, without a previous scene, or when only the source changed', () => {
    expect(sceneChangeFrom({ active: true, sceneId: 'a' }, { active: true, sceneId: 'a' })).toBeNull();
    expect(sceneChangeFrom({ active: true, sceneId: null }, { active: true, sceneId: 'a' })).toBeNull();
    expect(sceneChangeFrom({ active: false, sceneId: 'a' }, { active: true, sceneId: 'b' })).toBeNull();
    expect(sceneChangeFrom({ active: true, sceneId: 'b' }, { active: false, sceneId: 'a' })).toBeNull();
  });
});
