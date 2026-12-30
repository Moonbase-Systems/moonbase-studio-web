import { computed, shallowRef } from 'vue';

import { useTheme } from '#layers/moonbase-core/app/composables/useTheme';

import type { AudioEffectLocation } from '../../../studio/app/application/commands/audio-effect-commands';
import { directorReasonText } from '../../../studio/app/components/studio-plan/director-deck-text';
import { useBridgeRecording } from '../../../studio/app/composables/useBridgeRecording';
import { useBridgeStream } from '../../../studio/app/composables/useBridgeStream';
import { useDirectorDeck } from '../../../studio/app/composables/useDirectorDeck';
import { useFilmControl } from '../../../studio/app/composables/useFilmControl';
import { useStudioOverlayPlayback } from '../../../studio/app/composables/useStudioOverlayPlayback';
import { useStudioRecording } from '../../../studio/app/composables/useStudioRecording';
import type { Project } from '../../../studio/app/models/project.domain';
import { filmTransport } from '../../../studio/app/playback/film-transport';
import { useBridgeConnectionStore } from '../../../studio/app/store/bridge-connection.store';
import { useBridgeProjectSyncStore } from '../../../studio/app/store/bridge-project-sync.store';
import { useOutputRehearsalStore } from '../../../studio/app/store/output-rehearsal.store';
import { useStudioSessionStore } from '../../../studio/app/store/studio-session.store';
import { findEffect } from '../application/commander-actions';
import { type CommanderHolds, holdValue, NO_HOLDS, projectWithHolds } from '../application/commander-holds';
import { createMixerSender } from '../application/commander-mixer';
import { shownRecording } from '../application/commander-recording';
import type {
  CommanderCommand,
  CommanderFacts,
  CommanderOutput,
  CommanderStrip,
  CommanderStripChange,
  CommanderStudio,
} from '../models/commander-live.domain';

const effectLocation = (project: Project, effectId: string): AudioEffectLocation | null => {
  const { channels, master, overlay } = project.audioMixer;
  const has = ({ effects }: { effects: readonly { id: string }[] }) => effects.some(({ id }) => id === effectId);
  const channel = channels.find(has);
  if (channel) {
    return { scope: 'channel', channelId: channel.id };
  }
  return has(master) ? { scope: 'master' } : has(overlay) ? { scope: 'overlay' } : null;
};

/**
 * Studio as the Commander sees it: the state its controls show, and the commands of its actions.
 * The one place that knows the stores of Studio. Call it below `StudioWorkspace`, which provides
 * the overlay sounds and the recording.
 */
export function useCommanderStudio(): CommanderStudio {
  const store = useStudioSessionStore();
  const bridge = useBridgeConnectionStore();
  const projectSync = useBridgeProjectSyncStore();
  const director = useDirectorDeck();
  const stream = useBridgeStream();
  const recording = useBridgeRecording();
  const browserRecording = useStudioRecording();
  const rehearsal = useOutputRehearsalStore();
  const sounds = useStudioOverlayPlayback();
  const films = useFilmControl();
  const { theme } = useTheme();
  const { t, locale } = useI18n();

  const sendMixer = createMixerSender((payload) => bridge.send('mixer.set', payload));
  /** Bridge plays this document and takes single values of the mixer. */
  const mixesLive = () => bridge.controlsMixer && projectSync.inSync;

  const holds = shallowRef<CommanderHolds>(NO_HOLDS);
  /** A step of undo opened here, and not by a drag with the mouse. */
  let ownStep = false;

  const openStep = () => {
    if (!ownStep && !store.gestureActive) {
      store.beginGesture();
      ownStep = true;
    }
  };

  const closeStep = () => {
    if (ownStep) {
      store.endGesture();
      ownStep = false;
    }
  };

  const streamOutput = computed<CommanderFacts['stream']>(() => {
    const { active, canStart, canStop, canResume, status } = stream.stream.value;
    const pending = stream.pending.value;
    const state: CommanderOutput['state'] =
      pending === 'stop'
        ? 'stopping'
        : pending !== null
          ? 'starting'
          : bridge.rtmpState === 'error' && !rehearsal.active
            ? 'error'
            : !active
              ? 'idle'
              : status === 'live'
                ? 'live'
                : bridge.sessionState === 'stopping'
                  ? 'stopping'
                  : 'starting';
    return { state, canStart, canStop, canResume, since: stream.since.value };
  });

  const recordingOutput = computed<CommanderOutput>(() => {
    const { canStart, canStop } = recording.controls.value;
    const state = rehearsal.recording ? 'recording' : recording.state.value?.state;
    return shownRecording(
      {
        state: state === 'recording' ? 'live' : (state ?? 'idle'),
        canStart,
        canStop,
        since: recording.recordingSince.value,
      },
      browserRecording.state.value,
    );
  });

  const directorFacts = computed<CommanderFacts['director']>(() => {
    const bar = director.bar.value;
    const deck = director.deck.value;
    return {
      available: director.availability.value === 'ready' && (bar?.status === 'auto' || bar?.status === 'manual'),
      mode: bar?.status === 'auto' ? 'auto' : 'manual',
      paused: bar?.paused ?? false,
      canPause: director.pauseSupported.value,
      nextSceneId: deck.canCut ? (deck.next?.sceneId ?? null) : null,
      countdownMs: Math.max(0, deck.countdownMs ?? 0),
      reason: deck.next ? directorReasonText(t, locale.value, deck.next.reason) : '',
    };
  });

  /**
   * The demo project works also without Bridge, which plays Program: the scene in the preview stands for it. The same
   * when Bridge does not take the project, as an older one with a newer format.
   */
  const withoutBridge = computed(() => store.lent && (!bridge.isOnline || projectSync.refusal !== null));

  const facts = computed<CommanderFacts>(() => {
    const { project } = store;
    return {
      project: project && projectWithHolds(project, holds.value),
      previewSceneId: store.activeSceneId,
      programSceneId: withoutBridge.value ? store.activeSceneId : director.programSceneId.value,
      canSetProgram: withoutBridge.value || director.canPick.value,
      stream: streamOutput.value,
      recording: recordingOutput.value,
      rehearsal: rehearsal.active,
      director: directorFacts.value,
      playingSoundIds: new Set(sounds.instances.value.map(({ soundId }) => soundId)),
      playingFilmIds: new Set(
        project?.sources.filter(({ id }) => filmTransport.stateOf(id) === 'playing').map(({ id }) => id) ?? [],
      ),
      theme: theme.value,
    };
  });

  const writeStrip = (strip: CommanderStrip, change: CommanderStripChange) => {
    if (strip.kind === 'channel') {
      store.updateAudioChannel(strip.id, change);
    } else if (strip.kind === 'master') {
      store.updateAudioMaster(change);
    } else {
      store.updateOverlayBus(change);
    }
  };

  const setStrip = ({ strip, change, moving }: Extract<CommanderCommand, { type: 'strip' }>) => {
    if (mixesLive()) {
      sendMixer(strip, change);
      if (moving) {
        holds.value = holdValue(holds.value, strip, change);
        return;
      }
    } else if (moving) {
      openStep();
    }
    writeStrip(strip, change);
  };

  /** Only what differs goes into the document: a microphone opened and closed again leaves no step of undo. */
  const writeHolds = () => {
    const mixer = store.project?.audioMixer;
    const held = [...holds.value.values()];
    holds.value = NO_HOLDS;
    if (!mixer) {
      return;
    }
    for (const { strip, change } of held) {
      const now = strip.kind === 'channel' ? mixer.channels.find(({ id }) => id === strip.id) : mixer[strip.kind];
      const different = Object.entries(change).filter(
        ([field, value]) => now && (now as Record<string, unknown>)[field] !== value,
      );
      if (different.length > 0) {
        openStep();
        writeStrip(strip, Object.fromEntries(different));
      }
    }
  };

  const setEffect = (effectId: string, write: (location: AudioEffectLocation) => void) => {
    const location = store.project && effectLocation(store.project, effectId);
    if (location) {
      write(location);
    }
  };

  const run = (command: CommanderCommand) => {
    switch (command.type) {
      case 'program':
        if (withoutBridge.value) {
          store.setActiveScene(command.sceneId);
        } else {
          void director.pickScene(command.sceneId);
        }
        break;
      case 'preview':
        store.setActiveScene(command.sceneId);
        break;
      case 'director-mode':
        void director.setMode(command.mode);
        break;
      case 'director-pause':
        void director.pause();
        break;
      case 'stream':
        void stream.send(command.command);
        break;
      case 'recording':
        void (command.command === 'start' ? recording.start() : recording.stop());
        break;
      case 'strip':
        setStrip(command);
        break;
      case 'solo':
        store.updateAudioChannel(command.channelId, { solo: command.solo });
        break;
      case 'monitor':
        store.updateAudioChannel(command.channelId, { monitoring: command.on ? 'monitor-and-output' : 'off' });
        break;
      case 'effect-enabled':
        setEffect(command.effectId, (location) =>
          store.setAudioEffectEnabled(location, command.effectId, command.enabled),
        );
        break;
      case 'effect-parameter':
        openStep();
        setEffect(command.effectId, (location) =>
          store.updateAudioEffectParameters(location, command.effectId, {
            ...(store.project && findEffect(store.project, command.effectId)?.parameters),
            [command.parameter]: command.value,
          }),
        );
        break;
      case 'sound':
        if (command.play) {
          void sounds.play(command.soundId);
        } else {
          for (const { id, soundId } of sounds.instances.value) {
            if (soundId === command.soundId) {
              void sounds.stop(id);
            }
          }
        }
        break;
      case 'film':
        films.control(command.sourceId, command.action);
        break;
      case 'layer':
        store.setLayerVisibility(command.sceneId, command.layerId, command.visible);
        break;
    }
  };

  return {
    facts: () => facts.value,
    run,
    // The step opens with the first change, so a touch that changes nothing leaves no trace.
    beginGesture: () => undefined,
    endGesture: () => {
      writeHolds();
      closeStep();
    },
  };
}
