import { create, toBinary } from '@bufbuild/protobuf';
import {
  DemoContent,
  Link,
  ModuleType,
  ReleaseNotesSchema,
  Role,
  updateHeader,
  type UpdateImage,
  UpdateState,
} from '@moonbase/commander-protocol';
import { VirtualCommander } from '@moonbase/commander-protocol/virtual';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readFirmwareFile } from '../application/commander-firmware-file';
import { compareVersions, updateChoices, updateProgress } from '../application/commander-update';
import { createVirtualFirmware } from '../infrastructure/virtual-firmware';
import { createVirtualTransport } from '../infrastructure/virtual-transport';
import type { CommanderUpdateStep } from '../models/commander-update.domain';
import type { CommanderTransport, CommanderWireHandlers } from '../ports/commander-transport';
import { useCommanderStore } from './commander.store';
import { useCommanderUpdateStore } from './commander-update.store';

const owner = { claim: () => Promise.resolve(true), release: () => {} };
const UID = Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8);

/** A `core` that speaks another version of the protocol, and can restart. */
const oldCore = (answers: { busy?: number; protocolVersion?: number } = {}) => {
  let handlers: CommanderWireHandlers | null = null;
  let busy = answers.busy ?? 0;
  const installs: number[] = [];
  const make = () =>
    new Link({
      side: 'device',
      write: (frame) => queueMicrotask(() => handlers?.onBytes(frame)),
      onMessage: ({ body }, seq) => {
        if (body.case === 'firmwareInstall') {
          installs.push(body.value.fwVersion);
          link.send({ case: 'result', value: { requestSeq: seq, code: 1 } });
        }
      },
      onTransferBegin: () => (busy-- > 0 ? 9 : 1),
      onTransfer: () => 1,
    });
  let link = make();
  const transport: CommanderTransport = {
    open: async (given) => {
      handlers = given;
      return { write: (frame) => queueMicrotask(() => link.receive(frame)), close: async () => undefined };
    },
  };
  const hello = (protocolVersion: number, fwVersion: number) =>
    link.send({
      case: 'hello',
      value: { role: Role.CORE, deviceUid: UID, name: 'Old', fwVersion, protocolVersion },
    });
  const say = (state: UpdateState, percent = 0) =>
    link.send({ case: 'firmwareStatus', value: { moduleUid: UID, state, percent, fwVersion: 0x000300 } });
  const restart = () => {
    handlers?.onLost();
    link = make();
  };
  return { transport, hello, say, restart, installs };
};

describe('commander update', () => {
  let commander: ReturnType<typeof useCommanderStore>;
  let update: ReturnType<typeof useCommanderUpdateStore>;

  beforeEach(() => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
    commander = useCommanderStore();
    update = useCommanderUpdateStore();
  });
  afterEach(async () => {
    await commander.disconnect();
    vi.useRealTimers();
  });

  const virtual = async () => {
    const device = new VirtualCommander();
    await commander.connect(createVirtualTransport(device), owner);
    await vi.advanceTimersByTimeAsync(0);
    return device;
  };

  it('compares versions by number', () => {
    expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0', '1.0.1')).toBeLessThan(0);
    expect(compareVersions('1.2.3', '1.2.3')).toBe(0);
  });

  it('refuses a file that is something else', () => {
    expect(readFirmwareFile(new TextEncoder().encode('{"profile": 1}'))).toBeNull();
  });

  it('reads the images of a file and its list of changes', () => {
    const about = { fwVersion: 0x000300, oldestAllowed: 0x000200, signature: new Uint8Array(64).fill(7) };
    const part = (moduleType: ModuleType, content: Uint8Array<ArrayBuffer>) => {
      const image: UpdateImage = { ...about, moduleType, content };
      return [...updateHeader(image), ...image.signature, ...content];
    };
    const notes = toBinary(
      ReleaseNotesSchema,
      create(ReleaseNotesSchema, {
        ...about,
        notes: [{ titlePl: 'Nowość', titleEn: 'News', textPl: 'Opis', textEn: 'Text' }],
      }),
    );
    const file = [...part(ModuleType.CORE, Uint8Array.of(1, 2)), ...part(ModuleType.UNSPECIFIED, notes)];
    const { signature } = about;
    expect(readFirmwareFile(Uint8Array.from(file))).toEqual({
      firmwares: [{ type: 'core', version: '0.3.0', oldest: '0.2.0', signature, content: Uint8Array.of(1, 2) }],
      release: {
        version: '0.3.0',
        oldest: '0.2.0',
        notes: [{ title: { pl: 'Nowość', en: 'News' }, text: { pl: 'Opis', en: 'Text' } }],
        signature,
        content: notes,
      },
    });
  });

  it('says that a version is too old for the device', async () => {
    await virtual();
    const image = { type: 'core' as const, signature: new Uint8Array(64), content: new Uint8Array(100) };
    const sent = commander.sendFirmware({ ...image, version: '0.0.9', oldest: '0.0.9' }, () => undefined);
    await vi.advanceTimersByTimeAsync(100);
    expect(await sent).toEqual({ ok: false, reason: 'too-old' });
  });

  it('says what a file means for each module', () => {
    const image = { signature: new Uint8Array(64), content: new Uint8Array(1) };
    const at = (type: 'core' | 'deck' | 'bay' | 'strip-master', firmware: string) => ({
      uid: type,
      type,
      firmware,
      bay: null,
    });
    const choices = updateChoices(
      [at('core', '0.1.0'), at('deck', '0.2.0'), at('strip-master', '0.3.0'), at('bay', '0.1.0')],
      (['core', 'deck', 'strip-master'] as const).map((type) => ({
        ...image,
        type,
        version: '0.2.0',
        oldest: '0.1.0',
      })),
    );
    expect(choices.map(({ relation }) => relation)).toEqual(['newer', 'same', 'older', 'missing']);
  });

  it('updates the whole set, core last, with a bar that never goes back', async () => {
    const device = await virtual();
    update.show();
    update.choose(createVirtualFirmware(update.modules));
    expect(update.chosen.size).toBe(9);
    const seen: number[] = [];
    const running = update.start();
    for (let tick = 0; tick < 400 && update.phase !== 'over'; tick += 1) {
      await vi.advanceTimersByTimeAsync(50);
      seen.push(update.progress);
    }
    await running;
    expect(update.phase).toBe('over');
    expect(update.failed).toEqual([]);
    expect(update.steps.at(-1)?.type).toBe('core');
    expect(seen).toEqual(seen.toSorted((left, right) => left - right));
    expect(seen.at(-1)).toBe(1);
    expect(new Set(device.inventory.map(({ fwVersion }) => fwVersion))).toEqual(new Set([0x000300]));
    expect(update.choices.every(({ relation }) => relation === 'same')).toBe(true);
  });

  it('goes on when one module fails, and tries only that one again', async () => {
    const device = await virtual();
    const strip = device.inventory.find(({ type }) => type === ModuleType.STRIP_MASTER);
    update.choose(createVirtualFirmware(update.modules));
    void update.start();
    const master = () => update.steps.find(({ type }) => type === 'strip-master');
    for (let tick = 0; tick < 400 && master()?.state !== 'writing'; tick += 1) {
      await vi.advanceTimersByTimeAsync(20);
    }
    if (strip) {
      device.detach(strip.uid);
    }
    await vi.advanceTimersByTimeAsync(20_000);
    expect(update.phase).toBe('over');
    expect(update.failed.map(({ type }) => type)).toEqual(['strip-master']);
    if (strip) {
      device.attach(strip);
    }
    await vi.advanceTimersByTimeAsync(100);
    void update.retry();
    await vi.advanceTimersByTimeAsync(5000);
    expect(update.steps.map(({ type, state }) => [type, state])).toEqual([['strip-master', 'done']]);
  });

  it('brings back a device of another protocol, right after its start and over its restart', async () => {
    const core = oldCore({ busy: 2 });
    const opening = commander.connect(core.transport, owner);
    await vi.advanceTimersByTimeAsync(0);
    core.hello(99, 0x000100);
    await opening;
    await vi.advanceTimersByTimeAsync(0);
    expect(commander.status).toBe('incompatible');
    expect(update.modules).toMatchObject([{ type: 'core', firmware: '0.1.0' }]);

    update.choose({
      release: null,
      firmwares: [
        {
          type: 'core',
          version: '0.3.0',
          oldest: '0.1.0',
          signature: new Uint8Array(64),
          content: new Uint8Array(5000),
        },
      ],
    });
    void update.start();
    await vi.advanceTimersByTimeAsync(3000);
    expect(update.phase).toBe('sending');
    expect(update.shownSteps[0]?.state).toBe('waiting');
    await vi.advanceTimersByTimeAsync(3000);
    expect(core.installs).toEqual([0x000300]);
    core.say(UpdateState.WAITING);
    await vi.advanceTimersByTimeAsync(0);
    expect(update.shownSteps).toMatchObject([{ state: 'waiting', percent: 100 }]);
    core.say(UpdateState.RESTARTING, 100);
    await vi.advanceTimersByTimeAsync(0);
    core.restart();
    await vi.advanceTimersByTimeAsync(3000);
    expect(commander.status).toBe('failed');
    expect(update.steps[0]?.state).toBe('restarting');

    const again = commander.connect(core.transport, owner);
    await vi.advanceTimersByTimeAsync(0);
    core.hello(99, 0x000300);
    await again;
    core.say(UpdateState.DONE, 100);
    await vi.advanceTimersByTimeAsync(0);
    expect(update.phase).toBe('over');
    expect(update.failed).toEqual([]);
  });

  it('gives a device up that does not come back', async () => {
    const core = oldCore();
    const opening = commander.connect(core.transport, owner);
    await vi.advanceTimersByTimeAsync(0);
    core.hello(99, 0x000100);
    await opening;
    await vi.advanceTimersByTimeAsync(0);
    update.choose({
      release: null,
      firmwares: [
        {
          type: 'core',
          version: '0.3.0',
          oldest: '0.1.0',
          signature: new Uint8Array(64),
          content: new Uint8Array(5000),
        },
      ],
    });
    void update.start();
    await vi.advanceTimersByTimeAsync(500);
    core.say(UpdateState.RESTARTING, 100);
    await vi.advanceTimersByTimeAsync(0);
    core.restart();
    await vi.advanceTimersByTimeAsync(121_000);
    expect(update.steps).toMatchObject([{ state: 'failed', reason: 'no-connection' }]);
    expect(update.phase).toBe('over');
  });

  it('shows an update that something else has started', async () => {
    const core = oldCore();
    const opening = commander.connect(core.transport, owner);
    await vi.advanceTimersByTimeAsync(0);
    core.hello(99, 0x000100);
    await opening;
    core.say(UpdateState.WRITING, 40);
    await vi.advanceTimersByTimeAsync(0);
    expect(update.open).toBe(true);
    expect(update.steps).toMatchObject([{ type: 'core', from: '0.1.0', to: '0.3.0', state: 'writing', percent: 40 }]);
  });

  /** Until the link has brought the list of changes and the offer over. */
  const settled = () => vi.advanceTimersByTimeAsync(500);

  it('offers the update on the device and starts it with a yes there', async () => {
    const device = await virtual();
    update.choose(createVirtualFirmware(update.modules));
    await settled();
    expect(device.offer).toMatchObject({ fwVersion: 0x000300, moduleCount: 9, durationS: update.seconds });
    expect(update.offered).toBe('shown');

    const [first] = update.chosen;
    update.toggle(first ?? '');
    await settled();
    expect(device.offer?.moduleCount).toBe(8);

    device.answerOffer(true);
    await settled();
    expect(update.open).toBe(true);
    expect(update.running).toBe(true);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(update.phase).toBe('over');
    expect(update.failed).toEqual([]);
    expect(update.offered).toBeNull();
  });

  it('keeps the update here after a no on the device', async () => {
    const device = await virtual();
    update.choose(createVirtualFirmware(update.modules));
    await settled();
    device.answerOffer(false);
    await settled();
    expect(update.offered).toBe('later');
    expect(update.phase).toBe('choosing');
  });

  it('takes the offer back when nothing new is chosen, and offers nothing older', async () => {
    const device = await virtual();
    const file = createVirtualFirmware(update.modules);
    update.choose(file);
    await settled();
    [...update.chosen].forEach(update.toggle);
    await settled();
    expect(device.offer).toBeUndefined();
    expect(update.offered).toBeNull();

    update.choose({ ...file, release: file.release && { ...file.release, version: '0.0.9' } });
    await settled();
    expect(device.offer).toBeUndefined();
  });

  it('waits with the offer until the shop mode ends', async () => {
    const device = await virtual();
    device.demo.shopCodeSet = true;
    device.demo.start(DemoContent.SHOW, false, true);
    await settled();
    update.choose(createVirtualFirmware(update.modules));
    await settled();
    expect(device.offer).toBeUndefined();
    device.demo.stop();
    await settled();
    expect(device.offer).toBeDefined();
  });

  it('weighs the slow way into a bay', () => {
    const step = (type: 'deck' | 'core', inBay: boolean, state: 'done' | 'waiting'): CommanderUpdateStep => ({
      uid: type,
      type,
      inBay,
      from: '',
      to: '',
      state,
      percent: 0,
      reason: null,
    });
    const images = (['deck', 'core'] as const).map((type) => ({
      type,
      version: '1.0.0',
      oldest: '0.1.0',
      signature: new Uint8Array(64),
      content: new Uint8Array(1_400_000),
    }));
    const part = (inBay: boolean) =>
      updateProgress([step('deck', inBay, 'waiting'), step('core', false, 'done')], images, 2_800_000);
    expect(part(true)).toBeLessThan(0.15);
    expect(part(false)).toBeGreaterThan(0.75);
  });
});
