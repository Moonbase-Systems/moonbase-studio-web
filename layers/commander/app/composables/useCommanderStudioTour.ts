import { computed, h, onScopeDispose, shallowReactive, shallowRef, watch } from 'vue';

import { audibleChannels } from '../../../studio/app/application/audio-meters';
import { useStudioSessionStore } from '../../../studio/app/store/studio-session.store';
import { useTourStore } from '../../../tour/app/store/tour.store';
import { hasFader } from '../application/commander-demo-profile';
import {
  type CommanderTourProfileState,
  createCommanderTourProfile,
  doesTourStep,
  mappingOfTourStep,
  tourProfile,
} from '../application/commander-tour-profile';
import CommanderTryControl from '../components/commander-view/CommanderTryControl.vue';
import { browserTourTraces } from '../infrastructure/browser-tour-traces';
import type { CommanderControl } from '../models/commander-device.domain';
import type { CommanderCommand, CommanderStudio } from '../models/commander-live.domain';
import { type CommanderProfile, sameControl } from '../models/commander-profile.domain';
import { useCommanderStore } from '../store/commander.store';
import { useCommanderAccessStore } from '../store/commander-access.store';
import { useCommanderProfileStore } from '../store/commander-profile.store';
import { COMMANDER_TOUR } from '../tours/commander.tour';
import { useCommanderConnection } from './useCommanderConnection';

const REFUSED = {
  'no-space': 'commander.tour.profile.noSpace',
  failed: 'commander.tour.profile.failed',
} as const;

/**
 * The tour of Studio about working with the Commander, and what it needs: a profile of its own on the device, what the
 * steps wait for, and a hand for the virtual set. Mount once, below `StudioWorkspace`. Returns the listener for the
 * commands of the controls, called before they run.
 */
export function useCommanderStudioTour(live: Pick<CommanderStudio, 'facts' | 'run'>): {
  ran: (command: CommanderCommand) => void;
} {
  const { t } = useI18n();
  const tours = useTourStore();
  const studio = useStudioSessionStore();
  const commander = useCommanderStore();
  const access = useCommanderAccessStore();
  const profiles = useCommanderProfileStore();
  const { virtualDevice } = useCommanderConnection();

  const state = shallowRef<CommanderTourProfileState>({ kind: 'none' });
  /** What the hand has done on the controls in this tour. */
  const hand = shallowReactive({ scene: false, level: false, parameter: false });

  const running = computed(() => tours.tour?.id === COMMANDER_TOUR.id);
  /** Known only when the device has listed its profiles. */
  const listed = computed(() => {
    const { device } = commander;
    return device && device.activeProfileId !== null && device.profiles.length > 0
      ? { uid: device.uid, activeProfileId: device.activeProfileId, profiles: device.profiles }
      : null;
  });

  const profile = createCommanderTourProfile({
    device: () => listed.value,
    closed: () => access.closed,
    build: (as) =>
      studio.project &&
      tourProfile(studio.project, commander.device?.modules ?? [], as, (parameter) =>
        t(`commander.parameter.${parameter}`),
      ),
    name: () => t('commander.tour.profile.name'),
    create: profiles.create,
    activate: commander.activateProfile,
    remove: commander.deleteProfile,
    setAside: profiles.setAside,
    dropAside: profiles.dropAside,
    traces: browserTourTraces,
    onState: (next) => {
      state.value = next;
    },
  });

  watch(
    [running, () => listed.value?.uid ?? null, () => access.closed] as const,
    ([runs, uid], before) => {
      if (runs && !before?.[0]) {
        Object.assign(hand, { scene: false, level: false, parameter: false });
      }
      if (uid === null) {
        profile.lost();
      } else if (runs) {
        void profile.begin();
      } else {
        void profile.end();
      }
    },
    { immediate: true },
  );

  const modules = computed(() => commander.device?.modules ?? []);

  /** The mixer shows only the channels of the scene on Program: another level would change unseen. */
  const channels = computed(() => {
    const { project, programSceneId } = live.facts();
    return new Set(project ? audibleChannels(project, programSceneId).map(({ id }) => id) : []);
  });
  /** The control the step is about. */
  const stepMapping = computed(() => mappingOfTourStep(profiles.saved, tours.step?.waitFor, channels.value));

  /** A key with the scene that is on already would show nothing, so another scene comes first. */
  watch(
    () => running.value && tours.step?.waitFor === 'commander-scene-switched',
    (opens) => {
      const { project, programSceneId, canSetProgram } = live.facts();
      const key = stepMapping.value;
      const other = project?.scenes.find(({ id }) => id !== programSceneId);
      if (opens && !hand.scene && canSetProgram && other && key?.action.targetId === programSceneId) {
        live.run({ type: 'program', sceneId: other.id });
      }
    },
  );
  /** The control moved last. Its event comes before the command it gives. */
  let moved: CommanderControl | null = null;
  const stopEvents = commander.onControlEvent(({ control }) => (moved = control));
  const movedFor = (waitFor: string) =>
    profiles.saved?.mappings.some(
      (mapping) =>
        moved !== null && sameControl(mapping.control, moved) && doesTourStep(mapping, waitFor, channels.value),
    ) ?? false;

  /** The profile of the tour is the open one. */
  const onOwn = (profile: CommanderProfile | null) => state.value.kind === 'ready' && profile?.id === state.value.id;
  const conditions: Record<string, () => boolean> = {
    'commander-connected': () => listed.value !== null,
    'commander-profile-saved': () => onOwn(profiles.saved) && !profiles.dirty,
    'commander-scene-switched': () => hand.scene,
    'commander-level-changed': () => hand.level,
    'commander-parameter-changed': () => hand.parameter,
  };

  const unregister = [
    tours.registerTour(COMMANDER_TOUR),
    // Only the virtual set has no controls to touch.
    tours.registerWidget('commander-hand', {
      component: () =>
        virtualDevice.value &&
        stepMapping.value &&
        h(CommanderTryControl, { device: virtualDevice.value, control: stepMapping.value.control, turnOnly: true }),
      isShown: () => virtualDevice.value !== null && stepMapping.value !== null,
    }),
    ...Object.entries(conditions).map(([name, holds]) => tours.registerCondition(name, holds)),
    tours.registerRequirement('commander-tour-profile', {
      // While the profile is being made the steps count as open: the tour must not pass over them.
      isMet: () => listed.value !== null && state.value.kind !== 'refused' && !access.closed,
      get reasonKey() {
        if (listed.value === null) {
          return 'tour.requires.commander';
        }
        const now = state.value;
        if (now.kind === 'refused' && now.reason !== 'closed') {
          return REFUSED[now.reason];
        }
        return access.shopMode ? 'commander.access.closedShop' : 'commander.access.closedLock';
      },
    }),
    tours.registerRequirement('commander-faders', {
      isMet: () => hasFader(modules.value),
      reasonKey: 'tour.requires.module',
    }),
    tours.registerRequirement('commander-encoders', {
      isMet: () => modules.value.some(({ type, state }) => type === 'encoder-deck' && state === 'ready'),
      reasonKey: 'tour.requires.module',
    }),
  ];

  onScopeDispose(() => {
    void profile.end();
    stopEvents();
    unregister.forEach((remove) => remove());
  });

  return {
    ran: (command) => {
      if (command.type === 'program' || command.type === 'preview') {
        const { programSceneId, previewSceneId } = live.facts();
        hand.scene ||= command.sceneId !== (command.type === 'program' ? programSceneId : previewSceneId);
      } else if (command.type === 'strip') {
        // Only a real change gives a command: a touch of a fader, or a knob at its end, gives none.
        hand.level ||= movedFor('commander-level-changed');
        hand.parameter ||= movedFor('commander-parameter-changed');
      }
    },
  };
}
