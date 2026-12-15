import { type GateState, type GateStep, stepGate, stepLimiter } from './dynamics-envelope';

/**
 * The gate and limiter gains of Studio's own `stepGate` and `stepLimiter`, for the Bridge DSP tests.
 *
 * `pnpm bridge:fixtures` writes `moonbase-bridge/crates/bridge-audio/tests/goldens/audio-dynamics.json`.
 * Bridge's ports of the two worklets must give these gains from the same signals.
 */

const SAMPLE_RATE = 48_000;
/** Every 37th gain is kept, so the file stays small and the sampling does not line up with any block size. */
const EVERY = 37;

/** `hz` absent means a constant `amplitude`. */
export type Segment = { frames: number; amplitude: number; hz?: number };
export type DynamicsCase<P> = { name: string; params: P; signal: Segment[]; gains: number[] };
export type LimiterStep = { ceilingDb: number; releaseMs: number };
export type BridgeDynamics = {
  sampleRate: typeof SAMPLE_RATE;
  every: typeof EVERY;
  gate: DynamicsCase<GateStep>[];
  limiter: DynamicsCase<LimiterStep>[];
};

const samples = (signal: Segment[]): Float32Array => {
  const total = signal.reduce((sum, segment) => sum + segment.frames, 0);
  const out = new Float32Array(total);
  let at = 0;
  for (const { frames, amplitude, hz } of signal) {
    for (let n = 0; n < frames; n += 1) {
      out[at + n] = hz ? amplitude * Math.sin((2 * Math.PI * hz * n) / SAMPLE_RATE) : amplitude;
    }
    at += frames;
  }
  return out;
};

const round = (gain: number): number => Number(gain.toFixed(9));

const gateCase = (name: string, params: GateStep, signal: Segment[]): DynamicsCase<GateStep> => {
  let state: GateState = { envelope: 1, holdSamplesLeft: 0 };
  const gains: number[] = [];
  samples(signal).forEach((sample, index) => {
    const step = stepGate(state, Math.abs(sample), params, SAMPLE_RATE);
    state = step.state;
    if (index % EVERY === 0) {
      gains.push(round(step.gain));
    }
  });
  return { name, params, signal, gains };
};

const limiterCase = (name: string, params: LimiterStep, signal: Segment[]): DynamicsCase<LimiterStep> => {
  let state = { gain: 1 };
  const gains: number[] = [];
  samples(signal).forEach((sample, index) => {
    const step = stepLimiter(state, Math.abs(sample), params, SAMPLE_RATE);
    state = step.state;
    if (index % EVERY === 0) {
      gains.push(round(step.gain));
    }
  });
  return { name, params, signal, gains };
};

export const bridgeDynamics = (): BridgeDynamics => ({
  sampleRate: SAMPLE_RATE,
  every: EVERY,
  gate: [
    gateCase('gate step', { thresholdDb: -40, attackMs: 5, holdMs: 80, releaseMs: 150, rangeDb: -60 }, [
      { frames: 2400, amplitude: 0 },
      { frames: 2400, amplitude: 0.5 },
      { frames: 24_000, amplitude: 0 },
    ]),
    gateCase('gate impulse', { thresholdDb: -30, attackMs: 1, holdMs: 10, releaseMs: 50, rangeDb: -80 }, [
      { frames: 4800, amplitude: 0 },
      { frames: 1, amplitude: 0.5 },
      { frames: 9600, amplitude: 0 },
    ]),
    gateCase('gate sine, no hold', { thresholdDb: -20, attackMs: 0.1, holdMs: 0, releaseMs: 5, rangeDb: -20 }, [
      { frames: 4800, amplitude: 0.5, hz: 200 },
      { frames: 4800, amplitude: 0.05, hz: 200 },
      { frames: 4800, amplitude: 0.5, hz: 200 },
    ]),
  ],
  limiter: [
    limiterCase('limiter step', { ceilingDb: -1, releaseMs: 80 }, [
      { frames: 2400, amplitude: 0.5 },
      { frames: 2400, amplitude: 2 },
      { frames: 12_000, amplitude: 0.1 },
    ]),
    limiterCase('limiter impulse', { ceilingDb: -6, releaseMs: 5 }, [
      { frames: 480, amplitude: 0 },
      { frames: 1, amplitude: 1 },
      { frames: 4800, amplitude: 0 },
    ]),
    limiterCase('limiter sine', { ceilingDb: -12, releaseMs: 500 }, [
      { frames: 9600, amplitude: 1, hz: 200 },
      { frames: 9600, amplitude: 0.1, hz: 200 },
    ]),
  ],
});
