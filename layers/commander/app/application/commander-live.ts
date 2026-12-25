import { LIMITS, type MessageBody } from '@moonbase/commander-protocol';

import {
  type CommanderControl,
  type CommanderControlEvent,
  type CommanderDevice,
  controlKey,
} from '../models/commander-device.domain';
import type { CommanderInput, CommanderStudio } from '../models/commander-live.domain';
import {
  type CommanderGesture,
  type CommanderMapping,
  type CommanderProfile,
  sameControl,
} from '../models/commander-profile.domain';
import { ACTIONS, commandOf, shownOf } from './commander-actions';
import { type ControlShown, levelsMessage, sessionState, stateUpdates } from './commander-state-messages';

/** An encoder does not say when the hand leaves it, so a pause ends the turn. */
export const TURN_END_MS = 600;

export type CommanderLive = {
  /** The active profile and the device it is on. `null`: nothing to steer. */
  setProfile(profile: CommanderProfile | null): void;
  setDevice(device: Pick<CommanderDevice, 'modules' | 'keyPages'> | null): void;
  handle(event: CommanderControlEvent): void;
  /** Sends what changed since the last time. */
  refresh(): void;
  /** Forgets what the device was told: a new link, or a device that started again. */
  forget(): void;
  /** Levels by channel, 0 to 1. */
  sendLevels(level: (channelId: string) => number): void;
  /** Ends everything a hand holds, as when the cable comes out. */
  letGo(): void;
};

/** The gesture whose action a control shows: first the value, then the press, then the hold. */
const SHOWN_FIRST: readonly CommanderGesture[] = ['move', 'turn', 'press', 'hold'];

/** Turns events of the hand into commands for Studio, and the state of Studio into what the controls show. */
export const createCommanderLive = (deps: {
  studio: CommanderStudio;
  tell(body: MessageBody): void;
  /** Everything the controls show now, for the picture of the set in Studio. */
  onShown?(shown: ReadonlyMap<string, ControlShown>): void;
  now?: () => number;
}): CommanderLive => {
  const { studio, tell, now = Date.now } = deps;
  let profile: CommanderProfile | null = null;
  let device: Pick<CommanderDevice, 'modules' | 'keyPages'> | null = null;
  const sent = new Map<string, string>();
  /** Keys that are down, with the mapping they had when they went down: a page can change under the finger. */
  const down = new Map<string, CommanderMapping>();
  const pressedEncoders = new Set<string>();
  /** Controls a hand moves now. The first one opens a step of undo, the last one closes it. */
  const moving = new Map<string, ReturnType<typeof setTimeout> | null>();

  const startMoving = (key: string, endAfter: number | null) => {
    if (moving.size === 0) {
      studio.beginGesture();
    }
    clearTimeout(moving.get(key) ?? undefined);
    moving.set(key, endAfter === null ? null : setTimeout(() => stopMoving(key), endAfter));
  };

  const stopMoving = (key: string) => {
    if (!moving.has(key)) {
      return;
    }
    clearTimeout(moving.get(key) ?? undefined);
    moving.delete(key);
    if (moving.size === 0) {
      studio.endGesture();
    }
    // The device did not listen while the hand was on the fader.
    sent.delete(key);
    refresh();
  };

  const find = (control: CommanderControl, page: number, gesture: CommanderGesture) =>
    profile?.mappings.find(
      (mapping) => mapping.gesture === gesture && mapping.page === page && sameControl(mapping.control, control),
    );

  const input = (mapping: CommanderMapping | undefined, given: CommanderInput) => {
    const command = mapping && commandOf(mapping.action, mapping.range, given, studio.facts());
    if (command) {
      studio.run(command);
    }
  };

  const isPush = ({ action }: CommanderMapping) => action.kind === 'push-to-talk' || action.kind === 'push-to-mute';

  const press = (key: string, mapping: CommanderMapping | undefined) => {
    if (!mapping) {
      return;
    }
    down.set(key, mapping);
    if (isPush(mapping)) {
      startMoving(key, null);
    }
    input(mapping, { type: 'press' });
  };

  const release = (key: string) => {
    const mapping = down.get(key);
    down.delete(key);
    input(mapping, { type: 'release' });
    if (mapping && isPush(mapping)) {
      stopMoving(key);
    }
  };

  const handle = (event: CommanderControlEvent) => {
    const { control } = event;
    const key = controlKey(control);
    switch (event.type) {
      case 'key':
        if (event.phase === 'down') {
          press(key, find(control, event.page, 'press'));
        } else if (event.phase === 'held') {
          input(find(control, event.page, 'hold'), { type: 'press' });
        } else {
          release(key);
        }
        break;
      case 'encoder':
        if (event.pressed !== pressedEncoders.has(key)) {
          if (event.pressed) {
            pressedEncoders.add(key);
            press(key, find(control, 0, 'press'));
          } else {
            pressedEncoders.delete(key);
            release(key);
          }
        }
        if (event.delta !== 0) {
          const mapping = find(control, 0, 'turn');
          if (mapping) {
            startMoving(key, TURN_END_MS);
            input(mapping, { type: 'steps', steps: event.delta });
          }
        }
        break;
      case 'fader': {
        const mapping = find(control, 0, 'move');
        if (!mapping) {
          break;
        }
        if (event.touched) {
          startMoving(key, null);
          input(mapping, { type: 'position', position: event.position });
        } else if (moving.has(key)) {
          input(mapping, { type: 'position', position: event.position });
          stopMoving(key);
        }
        break;
      }
    }
    refresh();
  };

  /** Deck keys of a hidden page wait: the device shows one page. */
  const isVisible = ({ control, page }: CommanderMapping) => {
    const deck = device?.modules.find(({ uid, type }) => uid === control.moduleUid && type === 'deck');
    return !deck || (device?.keyPages[deck.uid]?.page ?? 0) === page;
  };

  const shownControls = (): Map<string, ControlShown> => {
    const facts = studio.facts();
    const mappings = [...(profile?.mappings ?? [])]
      .filter((mapping) => !ACTIONS[mapping.action.kind].local && isVisible(mapping))
      .sort((left, right) => SHOWN_FIRST.indexOf(left.gesture) - SHOWN_FIRST.indexOf(right.gesture));
    const controls = new Map<string, ControlShown>();
    for (const { control, page, action, range } of mappings) {
      const key = controlKey(control);
      if (!controls.has(key)) {
        controls.set(key, { control, page, shown: shownOf(action, range, facts) });
      }
    }
    return controls;
  };

  /** Channels with a slot on the screen: those this profile steers, then the rest in the order of the mixer. */
  const slots = (): string[] => {
    const channels = studio.facts().project?.audioMixer.channels.map(({ id }) => id as string) ?? [];
    const mapped = (profile?.mappings ?? []).map(({ action }) => action.targetId).filter((id) => channels.includes(id));
    return [...new Set([...mapped, ...channels])].slice(0, LIMITS.channels);
  };

  const refresh = () => {
    if (!device) {
      return;
    }
    const changed: ControlShown[] = [];
    const controls = shownControls();
    deps.onShown?.(controls);
    for (const [key, shown] of controls) {
      if (shown.control.kind === 'fader' && moving.has(key)) {
        continue;
      }
      const print = JSON.stringify([shown.page, shown.shown]);
      if (sent.get(key) !== print) {
        sent.set(key, print);
        changed.push(shown);
      }
    }
    stateUpdates(changed).forEach(tell);

    const session = sessionState(studio.facts(), slots(), now());
    const print = JSON.stringify(session);
    if (sent.get('session') !== print) {
      sent.set('session', print);
      tell(session);
    }
  };

  const letGo = () => {
    [...down.keys()].forEach(release);
    [...moving.keys()].forEach(stopMoving);
    pressedEncoders.clear();
  };

  return {
    setProfile: (next) => {
      if (next?.id !== profile?.id) {
        letGo();
      }
      if (next?.id !== profile?.id || next?.revision !== profile?.revision) {
        sent.clear();
      }
      profile = next;
      refresh();
    },
    setDevice: (next) => {
      if (!next) {
        letGo();
        sent.clear();
      }
      device = next;
      refresh();
    },
    handle,
    refresh,
    forget: () => sent.clear(),
    sendLevels: (level) => {
      if (device) {
        tell(levelsMessage(slots().map(level)));
      }
    },
    letGo,
  };
};
