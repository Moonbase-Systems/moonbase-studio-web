import { afterEach, describe, expect, it, vi } from 'vitest';

import { createAudioEffect } from '../../../models/audio-effect.domain';
import { buildEffect } from './build-effect';

const createNode = () => ({
  connect: vi.fn(),
  disconnect: vi.fn(),
});

const createContext = () => {
  const gains: Array<{
    gain: { value: number };
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];
  const context = {
    currentTime: 0,
    audioWorklet: { addModule: vi.fn(async () => undefined) },
    createGain: () => {
      const node = { ...createNode(), gain: { value: 1 } };
      gains.push(node);
      return node;
    },
    createDelay: () => ({ ...createNode(), delayTime: { setTargetAtTime: vi.fn() } }),
  };
  return { context: context as unknown as AudioContext, gains };
};

describe('build effect', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('zeroes the limiter vca gain so the detector output sets the gain', async () => {
    const detector = { ...createNode(), parameters: new Map() };
    const workletNode = vi.fn(() => detector);
    vi.stubGlobal('AudioWorkletNode', workletNode);
    const { context, gains } = createContext();

    const built = await buildEffect(context, createAudioEffect({ id: 'limiter', type: 'limiter' }));

    const vca = gains[1];
    expect(built.output).toBe(vca);
    expect(vca?.gain.value).toBe(0);
    expect(detector.connect).toHaveBeenCalledWith(vca?.gain);
  });

  it('gives the limiter detector one output channel so a stereo input keeps its gain', async () => {
    const detector = { ...createNode(), parameters: new Map() };
    const workletNode = vi.fn(() => detector);
    vi.stubGlobal('AudioWorkletNode', workletNode);
    const { context } = createContext();

    await buildEffect(context, createAudioEffect({ id: 'limiter', type: 'limiter' }));

    expect(workletNode).toHaveBeenCalledWith(context, 'moonbase-limiter-gain', { outputChannelCount: [1] });
  });
});
