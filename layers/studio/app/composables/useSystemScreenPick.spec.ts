import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ScreenPickedPayload } from '../models/bridge/contract.generated';
import { screenPicked, screenPickedCancelled } from '../models/bridge/examples.generated';
import type { BridgeClient, BridgeCommandError } from '../ports/bridge-client';
import { portErr, portOk, type PortResult } from '../ports/result';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { useSystemScreenPick } from './useSystemScreenPick';

type Answer = PortResult<ScreenPickedPayload, BridgeCommandError>;

const setup = () => {
  const store = useStudioSessionStore();
  store.initialize();
  expect(store.createProject({ name: 'Show' }).ok).toBe(true);
  expect(store.createScene('Scene').ok).toBe(true);
  const added = store.addSource({ type: 'screen', name: 'Screen' });
  expect(added.ok).toBe(true);
  const sceneId = store.project!.scenes[0]!.id;
  expect(store.addLayer(sceneId, store.project!.sources[0]!.id).ok).toBe(true);
  const elementId = store.project!.scenes[0]!.elements[0]!.id;

  const answers: ((answer: Answer) => void)[] = [];
  const bridge = useBridgeConnectionStore();
  const client = {
    start: vi.fn(),
    stop: vi.fn(),
    getState: () => ({ status: 'stopped' }),
    subscribe: () => () => undefined,
    subscribeAudioLevels: () => () => undefined,
    subscribeVoiceEnded: () => () => undefined,
    subscribeDirectorState: () => () => undefined,
    send: vi.fn(),
    pickScreen: vi.fn(() => new Promise<Answer>((resolve) => answers.push(resolve))),
  } satisfies BridgeClient;
  bridge.connect(client);
  const request = { sceneId, elementId, target: 'window' as const, name: 'Window from the system' };
  return { store, bridge, client, answers, elementId, request, ...useSystemScreenPick() };
};

const screenOf = (store: ReturnType<typeof useStudioSessionStore>) =>
  store.project!.sources.find((source) => source.type === 'screen')!;

describe('useSystemScreenPick', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('stores a pick as one step of undo, without a window title', async () => {
    const { store, bridge, answers, request, pick } = setup();
    const done = pick(request);
    expect(bridge.systemPick).toEqual({ elementId: request.elementId, state: 'waiting' });
    answers[0]!(portOk(screenPicked.payload));
    await done;

    expect(bridge.systemPick).toBeNull();
    const source = screenOf(store);
    expect(source).toMatchObject({
      displayId: screenPicked.payload.displayId,
      name: 'Window from the system',
      width: 1280,
      height: 720,
    });
    expect(source.type === 'screen' && source.settings).toEqual({ captureTarget: 'window' });
    expect(store.undo().ok).toBe(true);
    expect(screenOf(store)).not.toHaveProperty('displayId');
    expect(store.project!.sources).toHaveLength(1);
  });

  it('changes nothing when the dialog is closed', async () => {
    const { store, bridge, answers, request, pick } = setup();
    const before = store.project;
    const done = pick(request);
    answers[0]!(portOk(screenPickedCancelled.payload));
    await done;
    expect(store.project).toBe(before);
    expect(bridge.systemPick).toBeNull();
  });

  it('keeps the problem for the layer that asked', async () => {
    const { store, bridge, answers, request, pick } = setup();
    const before = store.project;
    const done = pick(request);
    answers[0]!(portErr({ kind: 'not-connected' }));
    await done;
    expect(store.project).toBe(before);
    expect(bridge.systemPick).toEqual({ elementId: request.elementId, state: 'disconnected' });
  });

  it('opens one dialog at a time', async () => {
    const { client, answers, request, pick } = setup();
    const first = pick(request);
    await pick(request);
    expect(client.pickScreen).toHaveBeenCalledOnce();
    answers[0]!(portOk(screenPickedCancelled.payload));
    await first;
  });

  it('drops a pick that arrives after another project was opened', async () => {
    const { store, answers, request, pick } = setup();
    const done = pick(request);
    expect(store.createProject({ name: 'Other' }).ok).toBe(true);
    const other = store.project;
    answers[0]!(portOk(screenPicked.payload));
    await done;
    expect(store.project).toBe(other);
  });
});
