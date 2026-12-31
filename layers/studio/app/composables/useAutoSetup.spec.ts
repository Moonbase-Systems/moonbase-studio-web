import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';

import type { Tour } from '../../../tour/app/models/tour.domain';
import { useTourStore } from '../../../tour/app/store/tour.store';
import { useTourProgressStore } from '../../../tour/app/store/tour-progress.store';
import type { BridgeConnectionState } from '../application/bridge-connection';
import type { BenchmarkStatePayload, RecordingStatePayload } from '../models/bridge/contract.generated';
import {
  benchmarkStateCancelled,
  benchmarkStateCompleted,
  benchmarkStateRunning,
  bridgeHello,
  sessionState,
} from '../models/bridge/examples.generated';
import type { BridgeClient, BridgeCommandError } from '../ports/bridge-client';
import { portErr, portOk, type PortResult } from '../ports/result';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { useAutoSetup } from './useAutoSetup';

vi.mock('./useStudioRecording', () => ({ useStudioRecording: () => ({ state: ref('idle') }) }));

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const payload = (frame: { payload: unknown }): BenchmarkStatePayload => clone(frame.payload) as BenchmarkStatePayload;
const ADAPTER = 'AMD Radeon RX 9070 XT';
/** Ten minutes after the example result was measured. */
const NOW = Date.parse('2026-12-16T15:30:41Z');

const connected = (
  benchmark: BenchmarkStatePayload | null,
  options: { features?: string[]; session?: 'ready' | 'running'; recording?: RecordingStatePayload | null } = {},
): BridgeConnectionState => ({
  status: 'connected',
  hello: {
    ...bridgeHello.payload,
    capabilities: {
      ...bridgeHello.payload.capabilities,
      features: options.features ?? ['benchmark'],
      renderer: { adapter: ADAPTER, backend: 'dx12', software: false },
      encoders: [
        { id: 'h264_amf', name: 'AMD AMF', hardware: true },
        { id: 'libx264', name: 'x264', hardware: false },
      ],
    },
  },
  session: { ...sessionState.payload, state: options.session ?? 'ready' },
  rtmp: null,
  devices: [],
  stats: [],
  sourceErrors: {},
  monitor: null,
  recording: options.recording ?? null,
  benchmark,
  media: null,
  modules: null,
  plugins: null,
  hotkeys: null,
  windows: null,
});

const scopes: ReturnType<typeof effectScope>[] = [];

const setup = (
  answer: () => Promise<PortResult<void, BridgeCommandError>> = () => Promise.resolve(portOk(undefined)),
) => {
  const bridge = useBridgeConnectionStore();
  let listener: ((state: BridgeConnectionState) => void) | null = null;
  const send = vi.fn<(type: string, body: unknown) => Promise<PortResult<void, BridgeCommandError>>>(answer);
  const client = {
    getState: () => ({ status: 'stopped' }) as BridgeConnectionState,
    subscribe: (next: (state: BridgeConnectionState) => void) => {
      listener = next;
      return () => undefined;
    },
    subscribeAudioLevels: () => () => undefined,
    subscribeVoiceEnded: () => () => undefined,
    subscribeDirectorState: () => () => undefined,
    start: () => undefined,
    stop: () => undefined,
    send,
  } as unknown as BridgeClient;
  bridge.connect(client);
  const emit = (state: BridgeConnectionState) => listener?.(state);
  const session = useStudioSessionStore();
  session.initialize();
  session.createProject({ name: 'Test' });
  const scope = effectScope();
  scopes.push(scope);
  const wizard = scope.run(() => useAutoSetup());
  if (!wizard) {
    throw new Error('no wizard');
  }
  wizard.open();
  wizard.answers.uploadUnknown = true;
  const commands = () => send.mock.calls.map((call) => call[0]);
  return { wizard, emit, send, commands, scope };
};

describe('useAutoSetup, the measuring step', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    for (const scope of scopes.splice(0)) {
      scope.stop();
    }
    vi.useRealTimers();
  });

  it('goes from the questions to the measuring step with the feature, and counts three steps', () => {
    const { wizard, emit } = setup();
    emit(connected({ state: 'idle' }));
    expect(wizard.stepTotal.value).toBe(3);
    wizard.next();
    expect(wizard.step.value).toBe('measure');
    expect(wizard.stepNumber.value).toBe(2);
    expect(wizard.phase.value).toEqual({ kind: 'ready' });
  });

  it('has no measuring step without the feature, and counts two steps', () => {
    const { wizard, emit, commands } = setup();
    emit(connected(null, { features: [] }));
    expect(wizard.stepTotal.value).toBe(2);
    wizard.next();
    expect(wizard.step.value).toBe('result');
    expect(wizard.stepNumber.value).toBe(2);
    expect(wizard.recommendation.value?.basis).toBe('estimate');
    expect(commands()).toEqual([]);
  });

  it('has no measuring step without Bridge, and the result is an estimate', () => {
    const { wizard } = setup();
    wizard.next();
    expect(wizard.step.value).toBe('result');
    expect(wizard.stepTotal.value).toBe(2);
    expect(wizard.recommendation.value?.warnings).toContain('estimate');
  });

  it('runs, shows progress, and goes on to a measured result', async () => {
    const { wizard, emit, commands } = setup();
    emit(connected({ state: 'idle' }));
    wizard.next();
    await wizard.measure();
    expect(commands()).toEqual(['benchmark.start']);
    // The ack came first. The state has not arrived yet.
    expect(wizard.phase.value).toEqual({ kind: 'starting' });
    emit(connected(payload(benchmarkStateRunning)));
    expect(wizard.phase.value.kind).toBe('running');
    emit(connected(payload(benchmarkStateCompleted)));
    expect(wizard.step.value).toBe('result');
    expect(wizard.stepNumber.value).toBe(3);
    expect(wizard.recommendation.value?.basis).toBe('measured');
    expect(wizard.recommendation.value?.warnings).not.toContain('estimate');
    expect(wizard.measured.value).toEqual({ at: '2026-12-16T15:20:41Z', adapter: ADAPTER });
  });

  it('works when the state comes before the ack', async () => {
    let release: () => void = () => undefined;
    const { wizard, emit } = setup(
      () =>
        new Promise((resolve) => {
          release = () => resolve(portOk(undefined));
        }),
    );
    emit(connected({ state: 'idle' }));
    wizard.next();
    const pending = wizard.measure();
    emit(connected(payload(benchmarkStateRunning)));
    emit(connected(payload(benchmarkStateCompleted)));
    release();
    await pending;
    expect(wizard.step.value).toBe('result');
    expect(wizard.recommendation.value?.basis).toBe('measured');
  });

  it('uses a finished result at once, and measures again on request', () => {
    const { wizard, emit } = setup();
    emit(connected(payload(benchmarkStateCompleted)));
    wizard.next();
    expect(wizard.step.value).toBe('result');
    expect(wizard.recommendation.value?.basis).toBe('measured');
    wizard.remeasure();
    expect(wizard.step.value).toBe('measure');
    expect(wizard.phase.value).toEqual({ kind: 'ready' });
    expect(wizard.earlier.value).not.toBeNull();
    wizard.useEarlier();
    expect(wizard.step.value).toBe('result');
  });

  it('measures instead when the result is older than a day, or from another card', () => {
    const { wizard, emit } = setup();
    vi.setSystemTime(NOW + 25 * 60 * 60 * 1000);
    emit(connected(payload(benchmarkStateCompleted)));
    wizard.next();
    expect(wizard.step.value).toBe('measure');

    const other = setup();
    const state = connected(payload(benchmarkStateCompleted));
    vi.setSystemTime(NOW);
    if (state.status === 'connected' && state.benchmark?.result) {
      state.benchmark.result.adapter = 'Another GPU';
    }
    other.emit(state);
    other.wizard.next();
    expect(other.wizard.step.value).toBe('measure');
  });

  it('skips with the estimate, even when Bridge holds a measurement', () => {
    const { wizard, emit } = setup();
    emit(connected(payload(benchmarkStateCompleted)));
    wizard.next();
    wizard.remeasure();
    wizard.skip();
    expect(wizard.step.value).toBe('result');
    expect(wizard.recommendation.value?.basis).toBe('estimate');
    expect(wizard.measured.value).toBeNull();
  });

  it('stops a run and says it was stopped', async () => {
    const { wizard, emit, commands } = setup();
    emit(connected({ state: 'idle' }));
    wizard.next();
    await wizard.measure();
    emit(connected(payload(benchmarkStateRunning)));
    await wizard.stop();
    expect(commands()).toEqual(['benchmark.start', 'benchmark.cancel']);
    emit(connected({ state: 'cancelled', reason: 'user' }));
    expect(wizard.phase.value).toEqual({ kind: 'ended', outcome: 'stopped' });
  });

  it('stops the run it started when the dialog closes, and not one it did not start', async () => {
    const { wizard, emit, commands } = setup();
    emit(connected({ state: 'idle' }));
    wizard.next();
    await wizard.measure();
    emit(connected(payload(benchmarkStateRunning)));
    wizard.close();
    await nextTick();
    expect(commands()).toEqual(['benchmark.start', 'benchmark.cancel']);

    const other = setup();
    other.emit(connected(payload(benchmarkStateRunning)));
    other.wizard.next();
    expect(other.wizard.phase.value.kind).toBe('running');
    other.wizard.close();
    await nextTick();
    expect(other.commands()).toEqual([]);
  });

  it('does not cancel a run of another tab after its own has ended', async () => {
    const { wizard, emit, commands } = setup();
    emit(connected({ state: 'idle' }));
    wizard.next();
    await wizard.measure();
    emit(connected(payload(benchmarkStateRunning)));
    emit(connected(payload(benchmarkStateCompleted)));
    emit(connected(payload(benchmarkStateRunning)));
    wizard.close();
    await nextTick();
    expect(commands()).toEqual(['benchmark.start']);
  });

  it('says a stream started during the run, and offers the estimate', async () => {
    const { wizard, emit } = setup();
    emit(connected({ state: 'idle' }));
    wizard.next();
    await wizard.measure();
    emit(connected(payload(benchmarkStateRunning)));
    emit(connected(payload(benchmarkStateCancelled), { session: 'running' }));
    expect(wizard.phase.value).toEqual({ kind: 'ended', outcome: 'stream_started' });
    wizard.skip();
    expect(wizard.recommendation.value?.basis).toBe('estimate');
  });

  it('says a recording started during the run', async () => {
    const { wizard, emit } = setup();
    emit(connected({ state: 'idle' }));
    wizard.next();
    await wizard.measure();
    emit(connected(payload(benchmarkStateRunning)));
    emit(connected({ state: 'cancelled', reason: 'recording_started' }));
    expect(wizard.phase.value).toEqual({ kind: 'ended', outcome: 'recording_started' });
  });

  it('is blocked while a stream or a Bridge recording is on, and does not send', async () => {
    const { wizard, emit, commands } = setup();
    emit(connected({ state: 'idle' }, { session: 'running' }));
    wizard.next();
    expect(wizard.phase.value).toEqual({ kind: 'blocked', by: 'stream' });
    await wizard.measure();
    expect(commands()).toEqual([]);
    emit(connected({ state: 'idle' }, { recording: { state: 'recording', since: 'x', lowDisk: false } }));
    expect(wizard.phase.value).toEqual({ kind: 'blocked', by: 'recording' });
  });

  it('shows a refusal by Bridge in its own words', async () => {
    const { wizard, emit } = setup(() =>
      Promise.resolve(
        portErr({ kind: 'rejected', code: 'invalid_state', message: 'x', details: { reason: 'stream_active' } }),
      ),
    );
    emit(connected({ state: 'idle' }));
    wizard.next();
    await wizard.measure();
    expect(wizard.phase.value).toEqual({ kind: 'ended', outcome: 'stream_active' });
  });

  it('says Bridge was lost, and recovers a run that is still going after a reconnect', async () => {
    const { wizard, emit } = setup();
    emit(connected({ state: 'idle' }));
    wizard.next();
    await wizard.measure();
    emit(connected(payload(benchmarkStateRunning)));
    emit({ status: 'offline', attempt: 1 });
    expect(wizard.phase.value).toEqual({ kind: 'ended', outcome: 'lost' });
    expect(wizard.step.value).toBe('measure');
    expect(wizard.stepTotal.value).toBe(3);
    // The newest state, repeated after the handshake: the run is still going.
    emit(connected(payload(benchmarkStateRunning)));
    expect(wizard.phase.value.kind).toBe('running');
  });

  it('says Bridge was lost when the repeated state is the end Bridge gave the run', async () => {
    const { wizard, emit } = setup();
    emit(connected({ state: 'idle' }));
    wizard.next();
    await wizard.measure();
    emit(connected(payload(benchmarkStateRunning)));
    emit({ status: 'offline', attempt: 1 });
    emit(connected({ state: 'cancelled', reason: 'no_clients' }));
    expect(wizard.phase.value).toEqual({ kind: 'ended', outcome: 'lost' });
  });

  it('does not treat the old result of a reconnect as the end of a run it has not started', () => {
    const { wizard, emit } = setup();
    emit(connected({ state: 'idle' }));
    wizard.next();
    emit(connected(payload(benchmarkStateCancelled)));
    expect(wizard.phase.value).toEqual({ kind: 'ready' });
  });
});

describe('useAutoSetup, the offer', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    for (const scope of scopes.splice(0)) {
      scope.stop();
    }
  });

  const TRIAL: Tour = {
    id: 'trial',
    nameKey: 'name',
    project: 'current',
    steps: [{ id: 'one', titleKey: 'title', bodyKey: 'body' }],
  };

  const visible = () => {
    const { wizard, emit } = setup();
    emit(connected(null));
    wizard.close();
    return wizard.offerVisible;
  };

  it('is there at once when no tour is proposed', () => {
    expect(visible().value).toBe(true);
  });

  it('is not there while a demo has its project open', () => {
    const offer = visible();
    const session = useStudioSessionStore();
    session.lendProject({ ...session.project!, id: 'lent' });
    expect(session.lent).toBe(true);
    expect(offer.value).toBe(false);
  });

  it('waits for the proposed tour to be finished', () => {
    const tours = useTourStore();
    tours.registerTour(TRIAL);
    tours.registerOffer(TRIAL.id);
    const offer = visible();
    expect(offer.value).toBe(false);
    tours.start(TRIAL.id);
    expect(offer.value).toBe(false);
    tours.next();
    expect(offer.value).toBe(true);
  });

  it('waits for the proposal to be skipped, or the hints to be off and that answered', () => {
    const tours = useTourStore();
    const progress = useTourProgressStore();
    tours.registerTour(TRIAL);
    tours.registerOffer(TRIAL.id);
    const offer = visible();
    progress.turnHintsOff();
    expect(offer.value).toBe(false);
    progress.closeHintsOffNotice();
    expect(offer.value).toBe(true);
    progress.undoHintsOff();
    expect(offer.value).toBe(false);
    progress.skipOffer();
    expect(offer.value).toBe(true);
  });
});
