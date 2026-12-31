import {
  DirectorMode,
  FADER_POSITION_MAX,
  fitText,
  KeyUiState,
  LIMITS,
  type MessageBody,
  OutputState,
  RingStyle,
  type StateUpdate,
  Theme,
} from '@moonbase/commander-protocol';

import { type CommanderControl, controlKey } from '../models/commander-device.domain';
import type { CommanderFacts, CommanderOutput, CommanderShown } from '../models/commander-live.domain';
import { toControl } from './commander-messages';
import { toRef } from './commander-profile-messages';

/** The one place where the state of Studio becomes messages for the device. */

const KEY_STATES: Record<CommanderShown['state'], KeyUiState> = {
  idle: KeyUiState.IDLE,
  active: KeyUiState.ACTIVE,
  disabled: KeyUiState.DISABLED,
  warning: KeyUiState.WARNING,
  waiting: KeyUiState.WAITING,
};

const OUTPUT_STATES: Record<CommanderOutput['state'], OutputState> = {
  idle: OutputState.IDLE,
  starting: OutputState.STARTING,
  live: OutputState.LIVE,
  stopping: OutputState.STOPPING,
  error: OutputState.ERROR,
};

const RING_MAX = 127;
/** `Director.reason` in protocol.options. The package does not export it. */
const DIRECTOR_REASON_BYTES = 48;

export type ControlShown = { control: CommanderControl; page: number; shown: CommanderShown };

type ControlStates = Extract<MessageBody, { case: 'stateUpdate' }>['value']['controls'];

const valueOf = (kind: CommanderControl['kind'], { state, onProgram, value, centered, muted }: CommanderShown) => {
  switch (kind) {
    case 'key':
      return { case: 'key' as const, value: { state: KEY_STATES[state], onProgram } };
    case 'encoder':
      return {
        case: 'encoder' as const,
        value: {
          value: Math.round((value ?? 0) * RING_MAX),
          style: value === null ? RingStyle.OFF : centered ? RingStyle.CENTER : RingStyle.LEVEL,
          muted,
        },
      };
    case 'fader':
      return { case: 'fader' as const, value: { position: Math.round((value ?? 0) * FADER_POSITION_MAX), muted } };
  }
};

const nameOfState = (state: KeyUiState): CommanderShown['state'] =>
  (Object.keys(KEY_STATES) as CommanderShown['state'][]).find((name) => KEY_STATES[name] === state) ?? 'idle';

/** What the controls show in a demo, as the device tells it. By `controlKey`. */
export const shownInDemo = ({ controls }: StateUpdate): Map<string, CommanderShown> => {
  const shown = new Map<string, CommanderShown>();
  for (const { control: ref, value, text } of controls) {
    const control = toControl(ref);
    if (!control) {
      continue;
    }
    const base: CommanderShown = {
      state: 'idle',
      onProgram: false,
      value: null,
      centered: false,
      muted: false,
      text,
    };
    switch (value.case) {
      case 'key':
        shown.set(controlKey(control), {
          ...base,
          state: nameOfState(value.value.state),
          onProgram: value.value.onProgram,
        });
        break;
      case 'encoder':
        shown.set(controlKey(control), {
          ...base,
          value: value.value.style === RingStyle.OFF ? null : Math.min(1, value.value.value / RING_MAX),
          centered: value.value.style === RingStyle.CENTER,
          muted: value.value.muted,
        });
        break;
      case 'fader':
        shown.set(controlKey(control), {
          ...base,
          value: Math.min(1, value.value.position / FADER_POSITION_MAX),
          muted: value.value.muted,
        });
        break;
    }
  }
  return shown;
};

/** One message holds a limited number of controls, so many of them take several messages. */
export const stateUpdates = (controls: readonly ControlShown[]): MessageBody[] => {
  const states: NonNullable<ControlStates> = controls.map(({ control, page, shown }) => ({
    control: toRef(control),
    page,
    value: valueOf(control.kind, shown),
    text: fitText(shown.text, LIMITS.stateText),
  }));
  return Array.from({ length: Math.ceil(states.length / LIMITS.stateControls) }, (_, index) => ({
    case: 'stateUpdate',
    value: { controls: states.slice(index * LIMITS.stateControls, (index + 1) * LIMITS.stateControls) },
  }));
};

const outputMessage = ({ state, since }: CommanderOutput, now: number) => ({
  state: OUTPUT_STATES[state],
  elapsedS: since === null ? 0 : Math.max(0, Math.floor((now - since) / 1000)),
});

const NO_OUTPUT: CommanderOutput = { state: 'idle', canStart: false, canStop: false, since: null };

/** What the 7 inch screen shows of the session. `channelIds` are the slots of the levels. */
export const sessionState = (facts: CommanderFacts, channelIds: readonly string[], now: number): MessageBody => {
  const { project, director } = facts;
  const sceneName = (id: string | null) =>
    fitText(project?.scenes.find((scene) => scene.id === id)?.name ?? '', LIMITS.label);
  const auto = director.available && director.mode === 'auto';
  return {
    case: 'sessionState',
    value: {
      activeScene: sceneName(facts.programSceneId),
      nextScene: sceneName(auto ? director.nextSceneId : facts.previewSceneId),
      stream: outputMessage(facts.rehearsal ? NO_OUTPUT : facts.stream, now),
      recording: outputMessage(facts.rehearsal ? NO_OUTPUT : facts.recording, now),
      // Apart from the real outputs, because the device closes itself for those.
      rehearsal: facts.rehearsal
        ? { stream: outputMessage(facts.stream, now), recording: outputMessage(facts.recording, now) }
        : undefined,
      director: {
        mode: !director.available ? DirectorMode.UNAVAILABLE : auto ? DirectorMode.AUTO : DirectorMode.MANUAL,
        paused: director.paused,
        countdownMs: Math.round(director.countdownMs),
        reason: fitText(director.reason, DIRECTOR_REASON_BYTES),
      },
      channels: channelIds.map((id) => {
        const channel = project?.audioMixer.channels.find((item) => item.id === id);
        return { label: fitText(channel?.name ?? '', LIMITS.label), muted: channel?.muted ?? false };
      }),
      hostTheme: facts.theme === 'light' ? Theme.LIGHT : Theme.DARK,
    },
  };
};

/** Levels are 0 to 1, in the order of the slots. */
export const levelsMessage = (levels: readonly number[]): MessageBody => ({
  case: 'levels',
  value: {
    levels: levels.map((level, slot) => {
      const value = Math.round(Math.min(1, Math.max(0, level)) * RING_MAX);
      return { slot, left: value, right: value };
    }),
  },
});
