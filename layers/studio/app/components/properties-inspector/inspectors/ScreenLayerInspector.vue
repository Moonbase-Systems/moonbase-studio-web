<script setup lang="ts">
import { cn } from '~/utils/index';

import { type ScreenPickProblem, screenRepickReason } from '../../../application/bridge-portal';
import { type BridgeDisplayChoice, bridgeDisplays, bridgeScreenPick } from '../../../application/bridge-source-preview';
import {
  type BridgeWindowChoice,
  bridgeWindows,
  isCurrentWindow,
  windowChoiceName,
  windowSourceProblem,
} from '../../../application/bridge-window';
import { useElementInspectorUpdate } from '../../../composables/useElementInspectorUpdate';
import { useSystemScreenPick } from '../../../composables/useSystemScreenPick';
import { captureFrameRateOf } from '../../../models/capture-rate.domain';
import type { SceneId } from '../../../models/ids.domain';
import { outputFrame } from '../../../models/output-profile.domain';
import type { ScreenElement } from '../../../models/scene-elements';
import type { ScreenSource, Source } from '../../../models/source.domain';
import { captureConstraints, projectCaptureFrame } from '../../../playback/screen-capture-constraints';
import { reuseScreenSourceOnPick } from '../../../playback/screen-recapture';
import { useBridgeConnectionStore } from '../../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../../store/studio-session.store';
import {
  inspectorChevronClass,
  inspectorControlTextClass,
  inspectorFieldShellClass,
  inspectorFocusRingClass,
  inspectorLabelClass,
  inspectorMenuItemClass,
  inspectorMenuPanelClass,
} from '../inspector-control-classes';
import InspectorLayerFrame from '../InspectorLayerFrame.vue';
import InspectorScreenPreview from '../InspectorScreenPreview.vue';
import { holdScreenPreviewStream, peekScreenPreviewStream, screenStreamRevision } from '../screen-preview-stream';

const props = defineProps<{
  sceneId: SceneId;
  element: ScreenElement;
  linkedSource?: Source;
}>();

const { t } = useI18n();
const store = useStudioSessionStore();
const bridge = useBridgeConnectionStore();
const { applyUpdate, updateSettings } = useElementInspectorUpdate();

const open = ref(false);
const triggerRef = ref<HTMLButtonElement | null>(null);
const panelStyle = ref<Record<string, string>>({ left: '0px', top: '0px' });
const picking = ref(false);

const textControlClass = inspectorControlTextClass;
const fieldShellClass = cn(inspectorFieldShellClass, 'min-w-[120px]');

const linkedScreen = computed(() => (props.linkedSource?.type === 'screen' ? props.linkedSource : null));

const screenSources = computed(() => store.project?.sources.filter((source) => source.type === 'screen') ?? []);

/** Bridge captures the screens, so the picker offers its list instead of the browser's, even an empty one. */
const fromBridge = computed(() => bridge.isSessionUsable && bridge.canCaptureScreens);
const bridgeChoices = computed<BridgeDisplayChoice[]>(() => (fromBridge.value ? bridgeDisplays(bridge.devices) : []));

/** Bridge also captures single windows: the panel offers "Display / Window". */
const canPickWindows = computed(() => fromBridge.value && bridge.canCaptureWindows);
const mode = ref<'display' | 'window'>(linkedScreen.value?.settings?.captureTarget === 'window' ? 'window' : 'display');
/** Linux: the system dialog picks, and Bridge lists neither displays nor windows. */
const picksInSystem = computed(() => fromBridge.value && bridge.canPickScreen);
const showsWindows = computed(() => canPickWindows.value && !picksInSystem.value && mode.value === 'window');
const { pick: pickInSystem } = useSystemScreenPick();
const waitingForSystem = computed(() => bridge.systemPick?.state === 'waiting');
const systemProblemKeys: Record<ScreenPickProblem, string> = {
  busy: 'studio.properties.screen.pickBusy',
  denied: 'studio.properties.screen.pickDenied',
  unsupported: 'studio.properties.screen.pickUnsupported',
  failed: 'studio.properties.screen.pickFailed',
  disconnected: 'studio.properties.screen.pickDisconnected',
};
const systemNote = computed(() => {
  const current = bridge.systemPick;
  if (!current || current.elementId !== props.element.id) {
    return null;
  }
  return t(current.state === 'waiting' ? 'studio.properties.screen.pickWaiting' : systemProblemKeys[current.state]);
});
/** What the source names, as this Bridge reads it. */
const bridgePick = computed(() => bridgeScreenPick(linkedScreen.value, bridge.devices, picksInSystem.value));
const repickReason = computed(() =>
  fromBridge.value ? screenRepickReason(bridgePick.value, bridge.sourceErrors[linkedScreen.value?.id ?? '']) : null,
);

function chooseInSystem(target: 'display' | 'window') {
  open.value = false;
  void pickInSystem({
    sceneId: props.sceneId,
    elementId: props.element.id,
    target,
    name: t(target === 'window' ? 'studio.properties.screen.systemWindow' : 'studio.properties.screen.systemDisplay'),
  });
}
const windowChoices = computed<BridgeWindowChoice[]>(() => (showsWindows.value ? bridgeWindows(bridge.windows) : []));
/** A `windows.list` is on its way. The previous list stays visible meanwhile. */
const loadingWindows = ref(false);
const windowProblem = computed(() => windowSourceProblem(linkedScreen.value, bridge.sourceErrors));

watch(
  () => bridge.windows,
  () => {
    loadingWindows.value = false;
  },
);

/** Asks Bridge for its windows now: the list changes all the time, so it is never cached for long. */
async function refreshWindows() {
  loadingWindows.value = true;
  const sent = await bridge.requestWindows();
  if (!sent.ok) {
    loadingWindows.value = false;
  }
}

function setMode(next: 'display' | 'window') {
  mode.value = next;
  if (next === 'window' && !picksInSystem.value) {
    void refreshWindows();
  }
}

const captureLive = computed(() => {
  void screenStreamRevision.value;
  const sourceId = linkedScreen.value?.id;
  return Boolean(sourceId && peekScreenPreviewStream(sourceId));
});

const sourceLabel = computed(() => {
  const source = linkedScreen.value;
  if (fromBridge.value) {
    const pick = bridgePick.value;
    if (repickReason.value) {
      return t('studio.properties.screen.pickAgainShort');
    }
    if (pick === 'portal' && source) {
      return source.name;
    }
    if (pick === 'window' && source) {
      if (windowProblem.value === 'ambiguous') {
        return t('studio.properties.screen.windowAmbiguousShort');
      }
      return windowProblem.value === 'lost' ? t('studio.properties.screen.windowMissingShort') : source.name;
    }
    if (pick === 'listed' && source) {
      return source.name;
    }
    return pick === 'missing'
      ? t('studio.properties.screen.displayMissingShort')
      : t('studio.properties.screen.choose');
  }
  if (!captureLive.value || !source || !source.width || !source.height) {
    return t('studio.properties.screen.choose');
  }
  return source.name;
});

function placePanel() {
  const trigger = triggerRef.value;
  if (!trigger) {
    return;
  }
  const rect = trigger.getBoundingClientRect();
  // Windows have a title and an "app · size" line, so their list needs more room.
  const width = canPickWindows.value ? 300 : 220;
  const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
  const spaceBelow = window.innerHeight - rect.bottom - 8;
  const spaceAbove = rect.top - 8;
  const openBelow = spaceBelow >= spaceAbove;
  const maxHeight = Math.max(96, Math.min(280, openBelow ? spaceBelow : spaceAbove));
  panelStyle.value = openBelow
    ? { left: `${left}px`, top: `${rect.bottom + 4}px`, width: `${width}px`, maxHeight: `${maxHeight}px` }
    : {
        left: `${left}px`,
        bottom: `${window.innerHeight - rect.top + 4}px`,
        width: `${width}px`,
        maxHeight: `${maxHeight}px`,
      };
}

function togglePanel() {
  if (!open.value) {
    placePanel();
    if (showsWindows.value) {
      void refreshWindows();
    }
  }
  open.value = !open.value;
}

/** Opens the picker on the window list, for a window Bridge could not find without guessing. */
function repickWindow() {
  mode.value = 'window';
  if (!open.value) {
    togglePanel();
  } else {
    void refreshWindows();
  }
}

function setShowCursor(value: boolean) {
  updateSettings(props.sceneId, props.element, { showCursor: value });
  // Apply on the live track; do not rebuild the Pixi screen (that would flash black after a minimise).
  const stream = peekScreenPreviewStream(props.element.sourceId);
  if (!stream) {
    return;
  }
  void Promise.all(
    stream
      .getVideoTracks()
      .map((track) =>
        track.applyConstraints({ cursor: value ? 'always' : 'never' } as MediaTrackConstraints).catch(() => undefined),
      ),
  );
}

function selectScreen(sourceId: string) {
  const ok = applyUpdate(props.sceneId, props.element.id, { sourceId });
  if (ok) {
    open.value = false;
  }
}

function isEmptyScreen(source: ScreenSource) {
  return !(source.width && source.height);
}

async function readCaptureSize(stream: MediaStream) {
  const track = stream.getVideoTracks()[0];
  const settings = track?.getSettings();
  if (settings?.width && settings?.height) {
    return { width: settings.width, height: settings.height, label: track?.label ?? '' };
  }

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  const size = await new Promise<{ width?: number; height?: number }>((resolve) => {
    const finish = (width?: number, height?: number) => {
      video.srcObject = null;
      resolve({ width, height });
    };
    video.onloadedmetadata = () => {
      finish(
        video.videoWidth > 0 ? video.videoWidth : undefined,
        video.videoHeight > 0 ? video.videoHeight : undefined,
      );
    };
    video.onerror = () => finish();
  });
  return { width: size.width, height: size.height, label: track?.label ?? '' };
}

function pickBridgeDisplay(display: BridgeDisplayChoice) {
  open.value = false;
  const frame = store.project ? outputFrame(store.project) : null;
  const width = display.width ?? frame?.width;
  const height = display.height ?? frame?.height;
  store.assignScreenDisplay(props.sceneId, props.element.id, {
    id: display.id,
    name: display.name,
    ...(width && height ? { width, height } : {}),
  });
}

function pickBridgeWindow(choice: BridgeWindowChoice) {
  open.value = false;
  const frame = store.project ? outputFrame(store.project) : null;
  const width = choice.width || frame?.width;
  const height = choice.height || frame?.height;
  store.assignScreenDisplay(props.sceneId, props.element.id, {
    id: choice.id,
    name: windowChoiceName(choice),
    ...(width && height ? { width, height } : {}),
    target: 'window',
    windowTitle: choice.title,
  });
}

async function pickDisplay() {
  if (fromBridge.value) {
    togglePanel();
    return;
  }
  if (!navigator.mediaDevices?.getDisplayMedia || picking.value) {
    return;
  }
  picking.value = true;
  open.value = false;
  let stream: MediaStream | null = null;
  const frame = store.project ? outputFrame(store.project) : null;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        ...(frame ? captureConstraints(projectCaptureFrame(frame, captureFrameRateOf(store.project))) : {}),
        cursor: props.element.settings.showCursor ? 'always' : 'never',
      } as MediaTrackConstraints,
      audio: false,
    });
    const size = await readCaptureSize(stream);
    const width = size.width ?? frame?.width;
    const height = size.height ?? frame?.height;
    const name = (size.label || t('studio.properties.cardTitles.screen')).slice(0, 128);
    const previous = linkedScreen.value;
    if (previous && reuseScreenSourceOnPick(previous)) {
      holdScreenPreviewStream(previous.id, stream);
      stream = null;
      if (name !== previous.name) {
        store.renameSource(previous.id, name);
      }
      return;
    }

    const sourceIdsBefore = new Set(store.project?.sources.map((source) => source.id) ?? []);
    const previousSourceId = props.element.sourceId;
    const previousWasEmpty = previous ? isEmptyScreen(previous) : false;

    const added = store.addSource({
      type: 'screen',
      name,
      ...(width && height ? { width, height } : {}),
    });
    if (!added.ok) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      return;
    }

    const created = store.project?.sources.find((source) => !sourceIdsBefore.has(source.id));
    if (!created) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      return;
    }

    holdScreenPreviewStream(created.id, stream);
    stream = null;
    const linked = store.updateLayer(props.sceneId, props.element.id, { sourceId: created.id });
    if (!linked.ok) {
      return;
    }
    if (previousWasEmpty && previousSourceId !== created.id) {
      store.removeSource(previousSourceId);
    }
  } catch {
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }
  } finally {
    picking.value = false;
  }
}
</script>

<template>
  <InspectorLayerFrame
    :scene-id="sceneId"
    :element="element"
  >
    <template #preview>
      <InspectorScreenPreview :element="element" />
    </template>
    <template #options>
      <div class="gap-x-sm flex w-full max-w-[464px] flex-col items-center">
        <div class="gap-x-sm flex items-center">
          <span :class="inspectorLabelClass">{{ t('studio.properties.labels.source') }}</span>
          <div :class="fieldShellClass">
            <button
              type="button"
              :class="cn('disabled:text-on-surface-dim min-w-0 flex-1 truncate text-left', inspectorFocusRingClass)"
              :disabled="picking"
              @click="pickDisplay"
            >
              {{ sourceLabel }}
            </button>
            <button
              ref="triggerRef"
              type="button"
              :class="cn(inspectorChevronClass, 'hover:text-on-surface', inspectorFocusRingClass, open && 'rotate-180')"
              :aria-expanded="open"
              :aria-label="t('studio.properties.labels.source')"
              @click="togglePanel"
            >
              &gt;
            </button>
          </div>
        </div>

        <div
          v-if="repickReason"
          class="gap-x-sm flex items-center"
        >
          <p :class="cn(textControlClass, 'text-on-surface-dim')">
            {{
              t(
                repickReason === 'elsewhere'
                  ? 'studio.properties.screen.pickedElsewhere'
                  : 'studio.properties.screen.sharingStopped',
                { name: linkedScreen?.name ?? '' },
              )
            }}
          </p>
          <button
            type="button"
            :class="cn(inspectorMenuItemClass(), 'w-auto shrink-0')"
            :disabled="picksInSystem && waitingForSystem"
            @click="
              picksInSystem
                ? chooseInSystem(linkedScreen?.settings?.captureTarget === 'window' ? 'window' : 'display')
                : togglePanel()
            "
          >
            {{ t(picksInSystem ? 'studio.properties.screen.chooseInSystem' : 'studio.properties.screen.choose') }}
          </button>
        </div>

        <p
          v-if="systemNote"
          role="status"
          :class="cn(textControlClass, 'text-on-surface-dim')"
        >
          {{ systemNote }}
        </p>

        <div
          v-if="fromBridge && !repickReason && windowProblem === 'ambiguous'"
          class="gap-x-sm flex items-center"
        >
          <p :class="cn(textControlClass, 'text-on-surface-dim')">
            {{ t('studio.properties.screen.windowAmbiguous', { name: linkedScreen?.name ?? '' }) }}
          </p>
          <button
            type="button"
            :class="cn(inspectorMenuItemClass(), 'w-auto shrink-0')"
            @click="repickWindow"
          >
            {{ t('studio.properties.screen.chooseWindow') }}
          </button>
        </div>

        <BaseToggleDot
          :model-value="element.settings.showCursor"
          label-typography="inspector"
          :label="t('studio.properties.labels.cursor')"
          @change="setShowCursor"
        />

        <Teleport to="body">
          <button
            v-if="open"
            type="button"
            class="fixed inset-0 z-40 cursor-default bg-transparent"
            aria-label="close"
            @click="open = false"
          />
          <div
            v-if="open"
            :class="cn(inspectorMenuPanelClass, 'overflow-y-auto')"
            :style="panelStyle"
          >
            <div
              v-if="canPickWindows"
              class="gap-x-xxx-sm mb-xxx-sm flex"
              role="group"
            >
              <button
                v-for="target in ['display', 'window'] as const"
                :key="target"
                type="button"
                :aria-pressed="mode === target"
                :class="
                  cn(
                    inspectorMenuItemClass(),
                    'flex-1 justify-center',
                    mode === target && 'bg-accent text-on-accent hover:bg-accent-dim',
                  )
                "
                @click="setMode(target)"
              >
                {{
                  target === 'display'
                    ? t('studio.properties.screen.targetDisplay')
                    : t('studio.properties.screen.targetWindow')
                }}
              </button>
            </div>
            <button
              v-if="picksInSystem"
              type="button"
              :class="inspectorMenuItemClass()"
              :disabled="waitingForSystem"
              @click="chooseInSystem(canPickWindows ? mode : 'display')"
            >
              {{ t('studio.properties.screen.chooseInSystem') }}
            </button>
            <template v-else-if="showsWindows">
              <p
                v-if="loadingWindows"
                :class="cn(textControlClass, 'px-xxx-sm text-on-surface-dim')"
              >
                {{ t('studio.properties.screen.loadingWindows') }}
              </p>
              <p
                v-else-if="windowChoices.length === 0"
                :class="cn(textControlClass, 'px-xxx-sm text-on-surface-dim')"
              >
                {{ t('studio.properties.screen.noBridgeWindows') }}
              </p>
              <button
                v-for="choice in windowChoices"
                :key="choice.id"
                type="button"
                :class="
                  cn(
                    inspectorControlTextClass,
                    inspectorFocusRingClass,
                    'px-xxx-sm py-tiny duration-short hover:bg-surface-container-high flex w-full shrink-0 flex-col items-start gap-y-[2px] text-left transition-colors',
                    isCurrentWindow(choice, linkedScreen) && 'bg-accent text-on-accent hover:bg-accent-dim',
                  )
                "
                @click="pickBridgeWindow(choice)"
              >
                <span class="block w-full truncate leading-snug">{{ windowChoiceName(choice) }}</span>
                <span class="block w-full truncate text-xs leading-snug opacity-70">
                  {{
                    t('studio.properties.screen.windowSize', {
                      app: choice.app,
                      width: choice.width,
                      height: choice.height,
                    })
                  }}
                </span>
              </button>
            </template>
            <template v-else-if="fromBridge">
              <p
                v-if="bridgeChoices.length === 0"
                :class="cn(textControlClass, 'px-xxx-sm text-on-surface-dim')"
              >
                {{ t('studio.properties.screen.noBridgeDisplays') }}
              </p>
              <button
                v-for="display in bridgeChoices"
                :key="display.id"
                type="button"
                :class="
                  cn(
                    inspectorMenuItemClass(),
                    display.id === linkedScreen?.displayId && 'bg-accent text-on-accent hover:bg-accent-dim',
                  )
                "
                @click="pickBridgeDisplay(display)"
              >
                <span class="truncate">{{ display.name }}</span>
              </button>
            </template>
            <button
              v-else
              type="button"
              :class="inspectorMenuItemClass()"
              @click="pickDisplay"
            >
              {{ t('studio.properties.screen.choose') }}
            </button>
            <p
              v-if="!fromBridge && screenSources.length === 0"
              :class="cn(textControlClass, 'px-xxx-sm text-on-surface-dim')"
            >
              {{ t('studio.properties.noScreens') }}
            </p>
            <button
              v-for="source in fromBridge ? [] : screenSources"
              :key="source.id"
              type="button"
              :class="
                cn(
                  inspectorMenuItemClass(),
                  source.id === element.sourceId && 'bg-accent text-on-accent hover:bg-accent-dim',
                )
              "
              @click="selectScreen(source.id)"
            >
              <span class="truncate">{{ source.name }}</span>
            </button>
          </div>
        </Teleport>
      </div>
    </template>
  </InspectorLayerFrame>
</template>
