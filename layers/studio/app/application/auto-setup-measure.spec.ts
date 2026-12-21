import { describe, expect, it } from 'vitest';

import type { BenchmarkResult, BenchmarkStatePayload } from '../models/bridge/contract.generated';
import {
  benchmarkStateCancelled,
  benchmarkStateCompleted,
  benchmarkStateFailed,
  benchmarkStateRunning,
} from '../models/bridge/examples.generated';
import {
  benchmarkInputOf,
  checkMeasurement,
  endedOutcome,
  estimatedSeconds,
  type MeasureInput,
  MEASUREMENT_MAX_AGE_MS,
  measurePhase,
  refusedOutcome,
} from './auto-setup-measure';
import { recommendStream } from './stream-recommendation';

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const result = (): BenchmarkResult => clone(benchmarkStateCompleted.payload.result) as unknown as BenchmarkResult;
const state = (frame: { payload: unknown }): BenchmarkStatePayload => clone(frame.payload) as BenchmarkStatePayload;

const measuredAt = Date.parse(result().measuredAt);
const now = (offsetMs = 0, adapter: string | null = result().adapter) => ({ adapter, at: measuredAt + offsetMs });

describe('checkMeasurement', () => {
  it('uses a fresh result of the same card', () => {
    expect(checkMeasurement(result(), now(60_000))).toBe('usable');
  });

  it('is usable up to a day old and not a millisecond longer', () => {
    expect(checkMeasurement(result(), now(MEASUREMENT_MAX_AGE_MS))).toBe('usable');
    expect(checkMeasurement(result(), now(MEASUREMENT_MAX_AGE_MS + 1))).toBe('too_old');
  });

  it('measures again for another card, or when the card is not known', () => {
    expect(checkMeasurement(result(), now(0, 'Other GPU'))).toBe('other_card');
    expect(checkMeasurement(result(), now(0, null))).toBe('other_card');
  });

  it('allows a small clock difference, not a large one', () => {
    expect(checkMeasurement(result(), now(-4 * 60_000))).toBe('usable');
    expect(checkMeasurement(result(), now(-6 * 60_000))).toBe('too_old');
  });

  it('does not use a time it cannot read, or a result without numbers', () => {
    expect(checkMeasurement({ ...result(), measuredAt: 'yesterday' }, now())).toBe('too_old');
    expect(checkMeasurement({ ...result(), render: [] }, now())).toBe('empty');
    expect(checkMeasurement({ ...result(), encoders: [{ id: 'x', samples: [] }] }, now())).toBe('empty');
    expect(checkMeasurement(null, now())).toBe('empty');
  });
});

describe('benchmarkInputOf', () => {
  it('hands the samples to the rules without the error text', () => {
    const input = benchmarkInputOf(result());
    expect(input.render).toEqual(result().render);
    expect(input.encoders.map((entry) => entry.id)).toEqual(['h264_amf', 'libx264', 'h264_nvenc']);
    expect(input.encoders[2]).toEqual({ id: 'h264_nvenc', samples: [] });
  });

  it('is what the recommendation reads: a measured basis', () => {
    const recommendation = recommendStream({
      service: 'twitch',
      priority: 'motion',
      uploadMbps: 20,
      provenVideoKbps: null,
      frame: { width: 1920, height: 1080 },
      audioBitrateKbps: 160,
      encoders: [
        { id: 'h264_amf', hardware: true },
        { id: 'libx264', hardware: false },
      ],
      rendererSoftware: false,
      displays: [{ width: 2560, height: 1440 }],
      logicalCores: 8,
      benchmark: benchmarkInputOf(result()),
    });
    expect(recommendation.basis).toBe('measured');
    expect(recommendation.warnings).not.toContain('estimate');
  });
});

describe('estimatedSeconds', () => {
  it('grows with the encoders and never passes the limit of the run', () => {
    expect(estimatedSeconds(1)).toBe(15);
    expect(estimatedSeconds(2)).toBe(25);
    expect(estimatedSeconds(3)).toBe(30);
    expect(estimatedSeconds(20)).toBe(60);
    expect(estimatedSeconds(0)).toBe(15);
  });
});

describe('endedOutcome', () => {
  it('has its own outcome for each way a run ends', () => {
    const cancelled = (reason: string): BenchmarkStatePayload => ({ state: 'cancelled', reason });
    expect(endedOutcome(cancelled('user'))).toBe('stopped');
    expect(endedOutcome(cancelled('stream_started'))).toBe('stream_started');
    expect(endedOutcome(cancelled('recording_started'))).toBe('recording_started');
    expect(endedOutcome(cancelled('no_clients'))).toBe('lost');
    expect(endedOutcome(state(benchmarkStateFailed))).toBe('timed_out');
    expect(endedOutcome({ state: 'failed', reason: 'render_failed' })).toBe('render_failed');
    expect(endedOutcome({ state: 'failed', reason: 'encoders_failed' })).toBe('encoders_failed');
  });

  it('reads a reason from a newer Bridge, or none, as a general failure', () => {
    expect(endedOutcome({ state: 'cancelled', reason: 'thermal' })).toBe('failed');
    expect(endedOutcome({ state: 'cancelled' })).toBe('failed');
    expect(endedOutcome({ state: 'failed', reason: 'gpu_lost' })).toBe('failed');
  });
});

describe('refusedOutcome', () => {
  const rejected = (reason: unknown, code: 'invalid_state' | 'not_supported' = 'invalid_state') =>
    refusedOutcome({ kind: 'rejected', code, message: 'no', details: { reason } });

  it('names the three refusals', () => {
    expect(rejected('stream_active')).toBe('stream_active');
    expect(rejected('recording_active')).toBe('recording_active');
    expect(rejected('benchmark_active')).toBe('benchmark_active');
  });

  it('reads the rest as a failure, and a lost socket as a lost Bridge', () => {
    expect(rejected('something_new')).toBe('failed');
    expect(rejected('stream_active', 'not_supported')).toBe('failed');
    expect(refusedOutcome({ kind: 'timeout' })).toBe('failed');
    expect(refusedOutcome({ kind: 'not-connected' })).toBe('lost');
  });
});

describe('measurePhase', () => {
  const idle: BenchmarkStatePayload = { state: 'idle' };
  const done = state(benchmarkStateCompleted);
  const base: MeasureInput = {
    available: true,
    state: idle,
    baseline: idle,
    engaged: false,
    sending: false,
    accepted: false,
    refused: null,
    blockedBy: null,
  };
  const phase = (change: Partial<MeasureInput>) => measurePhase({ ...base, ...change });

  it('is ready to measure with nothing going on', () => {
    expect(phase({})).toEqual({ kind: 'ready' });
    expect(phase({ state: null, baseline: null })).toEqual({ kind: 'ready' });
  });

  it('does not take the old result Bridge repeats for the outcome of a run not yet started', () => {
    expect(phase({ state: done, baseline: done })).toEqual({ kind: 'ready' });
    expect(phase({ state: done, baseline: done, engaged: true })).toEqual({ kind: 'ready' });
    const stale = state(benchmarkStateCancelled);
    expect(phase({ state: stale, baseline: stale })).toEqual({ kind: 'ready' });
  });

  it('shows the run, also one another tab started', () => {
    const running = state(benchmarkStateRunning);
    expect(phase({ state: running })).toEqual({ kind: 'running', progress: running.progress });
    expect(phase({ state: { state: 'running' } })).toEqual({ kind: 'running', progress: null });
  });

  it('is starting from the click until the first state arrives, in either order of ack and event', () => {
    expect(phase({ engaged: true, sending: true, baseline: done, state: done })).toEqual({ kind: 'starting' });
    expect(phase({ engaged: true, accepted: true, baseline: done, state: done })).toEqual({ kind: 'starting' });
  });

  it('completes only with a result that came after the attempt began', () => {
    const fresh = state(benchmarkStateCompleted);
    expect(phase({ engaged: true, accepted: true, baseline: done, state: fresh })).toEqual({ kind: 'completed' });
    expect(phase({ engaged: true, accepted: true, baseline: null, state: fresh })).toEqual({ kind: 'completed' });
  });

  it('does not complete a run this tab did not take part in', () => {
    expect(phase({ engaged: false, baseline: idle, state: state(benchmarkStateCompleted) })).toEqual({ kind: 'ready' });
  });

  it('ends with the reason Bridge gave, once the attempt began', () => {
    const cancelled = state(benchmarkStateCancelled);
    expect(phase({ engaged: true, accepted: true, baseline: null, state: cancelled })).toEqual({
      kind: 'ended',
      outcome: 'stream_started',
    });
    expect(phase({ engaged: true, accepted: true, baseline: null, state: state(benchmarkStateFailed) })).toEqual({
      kind: 'ended',
      outcome: 'timed_out',
    });
  });

  it('shows a refusal, and the refusal wins over an old state', () => {
    expect(phase({ engaged: true, refused: 'stream_active', baseline: done, state: done })).toEqual({
      kind: 'ended',
      outcome: 'stream_active',
    });
  });

  it('says so when Bridge is gone, and whether a run was lost', () => {
    expect(phase({ available: false, state: null })).toEqual({ kind: 'ended', outcome: 'offline' });
    expect(phase({ available: false, state: null, engaged: true })).toEqual({ kind: 'ended', outcome: 'lost' });
  });

  it('shows the repeated state of a reconnect: still running, or ended by the lost Studio', () => {
    const running = state(benchmarkStateRunning);
    expect(phase({ engaged: true, baseline: null, state: running }).kind).toBe('running');
    expect(phase({ engaged: true, baseline: null, state: { state: 'cancelled', reason: 'no_clients' } })).toEqual({
      kind: 'ended',
      outcome: 'lost',
    });
  });

  it('is blocked while a stream or a recording is on, unless a run is going', () => {
    expect(phase({ blockedBy: 'stream' })).toEqual({ kind: 'blocked', by: 'stream' });
    expect(phase({ blockedBy: 'recording' })).toEqual({ kind: 'blocked', by: 'recording' });
    expect(phase({ blockedBy: 'stream', state: state(benchmarkStateRunning) }).kind).toBe('running');
  });
});
