import { computed, onScopeDispose, shallowReactive, shallowRef, watch } from 'vue';

import { useStudioSessionStore } from '../../../studio/app/store/studio-session.store';
import { useTourStore } from '../../../tour/app/store/tour.store';
import {
  type CommanderTourProfileState,
  createCommanderTourProfile,
  hasNewAction,
  tourProfile,
} from '../application/commander-tour-profile';
import { browserTourTraces } from '../infrastructure/browser-tour-traces';
import type { CommanderCommand, CommanderStudio } from '../models/commander-live.domain';
import { useCommanderStore } from '../store/commander.store';
import { useCommanderAccessStore } from '../store/commander-access.store';
import { useCommanderProfileStore } from '../store/commander-profile.store';

/** The tour of Studio about working with the Commander. Its steps are registered by the layer of Studio. */
export const COMMANDER_STUDIO_TOUR_ID = 'commander';

const REFUSED = {
  'no-space': 'commander.tour.profile.noSpace',
  failed: 'commander.tour.profile.failed',
} as const;

/**
 * What the tour of Studio about the Commander needs: a profile of its own on the device, and what the steps wait for.
 * Mount once, below `StudioWorkspace`. Returns the listener for the commands of the controls, called
 * before they run.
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

  const state = shallowRef<CommanderTourProfileState>({ kind: 'none' });
  /** What the hand has done on the controls in this tour. */
  const hand = shallowReactive({ scene: false, level: false, parameter: false });

  const running = computed(() => tours.tour?.id === COMMANDER_STUDIO_TOUR_ID);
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

  const made = computed(() => (state.value.kind === 'ready' ? state.value.made : null));
  const has = (count: 'faders' | 'encoders') => commander.device?.modules.some((module) => module[count] > 0) ?? false;

  /** A key that shows the scene that is on already would teach nothing, so another scene comes first. */
  watch(
    () => running.value && tours.step?.waitFor === 'commander-scene-switched',
    (opens) => {
      const { project, programSceneId, canSetProgram } = live.facts();
      const other = project?.scenes.findLast(({ id }) => id !== programSceneId);
      if (opens && !hand.scene && canSetProgram && other && programSceneId === project?.scenes[0]?.id) {
        live.run({ type: 'program', sceneId: other.id });
      }
    },
  );

  const conditions: Record<string, () => boolean> = {
    'commander-connected': () => listed.value !== null,
    'commander-action-assigned': () => made.value !== null && hasNewAction(made.value, profiles.draft),
    'commander-profile-saved': () => made.value !== null && !profiles.dirty && hasNewAction(made.value, profiles.saved),
    'commander-scene-switched': () => hand.scene,
    'commander-level-changed': () => hand.level,
    'commander-parameter-changed': () => hand.parameter,
  };

  const unregister = [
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
      isMet: () => has('faders'),
      reasonKey: 'tour.requires.module',
    }),
    tours.registerRequirement('commander-encoders', {
      isMet: () => has('encoders'),
      reasonKey: 'tour.requires.module',
    }),
  ];

  onScopeDispose(() => {
    void profile.end();
    unregister.forEach((remove) => remove());
  });

  return {
    ran: (command) => {
      if (command.type === 'program' || command.type === 'preview') {
        const { programSceneId, previewSceneId } = live.facts();
        hand.scene ||= command.sceneId !== (command.type === 'program' ? programSceneId : previewSceneId);
      } else if (command.type === 'strip' && (command.change.faderDb ?? command.change.volume) !== undefined) {
        hand.level = true;
      } else if (command.type === 'effect-parameter') {
        hand.parameter = true;
      }
    },
  };
}
