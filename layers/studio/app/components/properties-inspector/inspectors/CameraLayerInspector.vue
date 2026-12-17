<script setup lang="ts">
import { cn } from '~/utils/index';

import {
  type BridgeCameraChoice,
  bridgeCameraPick,
  bridgeCameras,
  type CameraFormat,
  cameraFormatOf,
  formatForCameraSwitch,
  sameCameraFormat,
} from '../../../application/bridge-camera';
import type { BrowserCamera } from '../../../application/camera-device-match';
import { cameraIssueKey, cameraSourceIssue } from '../../../application/camera-source-status';
import { cameraMatchIssues } from '../../../composables/useCameraDeviceMatching';
import { useElementInspectorUpdate } from '../../../composables/useElementInspectorUpdate';
import { listBrowserCameras, requestBrowserCameraAccess } from '../../../infrastructure/camera/browser-cameras';
import type { SceneId } from '../../../models/ids.domain';
import type { CameraElement } from '../../../models/scene-elements';
import { useBridgeConnectionStore } from '../../../store/bridge-connection.store';
import { useStudioSessionStore } from '../../../store/studio-session.store';
import {
  inspectorBodyTextClass,
  inspectorChevronClass,
  inspectorControlTextClass,
  inspectorFieldShellClass,
  inspectorFocusRingClass,
  inspectorLabelClass,
  inspectorMenuItemClass,
  inspectorMenuPanelClass,
} from '../inspector-control-classes';
import InspectorLayerFrame from '../InspectorLayerFrame.vue';

const props = defineProps<{
  sceneId: SceneId;
  element: CameraElement;
}>();

const { t } = useI18n();
const store = useStudioSessionStore();
const bridge = useBridgeConnectionStore();
const { updateSettings } = useElementInspectorUpdate();

type Menu = 'camera' | 'format';
const menu = ref<Menu | null>(null);
const cameraTrigger = ref<HTMLButtonElement | null>(null);
const formatTrigger = ref<HTMLButtonElement | null>(null);
const panelStyle = ref<Record<string, string>>({ left: '0px', top: '0px' });
const browserChoices = ref<BrowserCamera[]>([]);
const listingBrowser = ref(false);

const textControlClass = inspectorControlTextClass;
const fieldShellClass = cn(inspectorFieldShellClass, 'min-w-[120px]');
const activeItemClass = 'bg-accent text-on-accent hover:bg-accent-dim';

const linkedCamera = computed(() => {
  const source = store.project?.sources.find((item) => item.id === props.element.sourceId);
  return source?.type === 'camera' ? source : null;
});

/** Bridge captures the cameras, so the picker offers its list instead of the browser's, even an empty one. */
const fromBridge = computed(() => bridge.isSessionUsable && bridge.canCaptureCameras);
const bridgeChoices = computed<BridgeCameraChoice[]>(() => (fromBridge.value ? bridgeCameras(bridge.devices) : []));
const currentBridgeCamera = computed(
  () => bridgeChoices.value.find((camera) => camera.id === linkedCamera.value?.deviceId) ?? null,
);
const currentFormat = computed(() => cameraFormatOf(linkedCamera.value));

const issue = computed(() =>
  cameraSourceIssue({
    source: linkedCamera.value,
    bridgeOwnsCameras: fromBridge.value,
    devices: bridge.devices,
    error: linkedCamera.value ? bridge.sourceErrors[linkedCamera.value.id] : undefined,
    matchIssue: linkedCamera.value ? cameraMatchIssues.value.get(linkedCamera.value.id) : undefined,
  }),
);

const previewCaption = computed(() =>
  issue.value ? t(cameraIssueKey(issue.value), { name: linkedCamera.value?.name ?? '' }) : props.element.name,
);

const sourceLabel = computed(() => {
  const source = linkedCamera.value;
  if (!fromBridge.value) {
    return source?.deviceId ? source.name : t('studio.properties.camera.choose');
  }
  const pick = bridgeCameraPick(source, bridge.devices);
  if (pick === 'listed' && source) {
    return source.name;
  }
  if (pick === 'missing' && source) {
    return cameraMatchIssues.value.get(source.id) === 'ambiguous'
      ? t('studio.properties.camera.ambiguous', { name: source.name })
      : t('studio.properties.camera.missingShort');
  }
  return t('studio.properties.camera.choose');
});

const formatFrameRate = (rate: number): string => (Number.isInteger(rate) ? String(rate) : rate.toFixed(2));

function formatLabel(format: CameraFormat | null): string {
  if (!format) {
    return t('studio.properties.camera.formatAuto');
  }
  if (format.frameRate === undefined) {
    return t('studio.properties.camera.formatSize', { width: format.width, height: format.height });
  }
  return t('studio.properties.camera.formatValue', {
    width: format.width,
    height: format.height,
    fps: formatFrameRate(format.frameRate),
  });
}

/** Auto, then the camera's formats. A stored format the camera does not list is kept as the current value. */
const formatChoices = computed<(CameraFormat | null)[]>(() => [null, ...(currentBridgeCamera.value?.formats ?? [])]);

const isCurrentFormat = (format: CameraFormat | null): boolean => {
  const current = currentFormat.value;
  if (!format || !current) {
    return format === current;
  }
  return sameCameraFormat(format, current);
};

const browserLabelsHidden = computed(
  () => browserChoices.value.length > 0 && browserChoices.value.every((camera) => !camera.label),
);

function placePanel(trigger: HTMLButtonElement | null) {
  if (!trigger) {
    return;
  }
  const rect = trigger.getBoundingClientRect();
  const width = 240;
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

async function loadBrowserCameras() {
  listingBrowser.value = true;
  try {
    browserChoices.value = await listBrowserCameras();
  } finally {
    listingBrowser.value = false;
  }
}

function toggleMenu(next: Menu) {
  if (menu.value === next) {
    menu.value = null;
    return;
  }
  placePanel(next === 'camera' ? cameraTrigger.value : formatTrigger.value);
  menu.value = next;
  if (next === 'camera' && !fromBridge.value) {
    void loadBrowserCameras();
  }
}

async function allowBrowserAccess() {
  if (await requestBrowserCameraAccess()) {
    await loadBrowserCameras();
  }
}

function assign(deviceId: string, name: string, format: CameraFormat | null) {
  menu.value = null;
  const source = linkedCamera.value;
  if (!source) {
    return;
  }
  const unchanged =
    source.deviceId === deviceId &&
    source.name === name &&
    (format === null
      ? currentFormat.value === null
      : currentFormat.value !== null && sameCameraFormat(format, currentFormat.value));
  if (unchanged) {
    return;
  }
  store.assignCameraDevice(props.sceneId, props.element.id, { deviceId, name, format });
}

function pickBridgeCamera(camera: BridgeCameraChoice) {
  const source = linkedCamera.value;
  const format =
    camera.id === source?.deviceId ? currentFormat.value : formatForCameraSwitch(currentFormat.value, camera);
  assign(camera.id, camera.name, format);
}

function pickBrowserCamera(camera: BrowserCamera) {
  // The label is kept as the source name: after connecting, Bridge's camera is found by it (D8).
  assign(camera.deviceId, camera.label || t('studio.properties.cardTitles.camera'), null);
}

function pickFormat(format: CameraFormat | null) {
  const source = linkedCamera.value;
  if (!source?.deviceId) {
    menu.value = null;
    return;
  }
  assign(source.deviceId, source.name, format);
}

function setMirror(value: boolean) {
  updateSettings(props.sceneId, props.element, { mirror: value });
}
</script>

<template>
  <InspectorLayerFrame
    :scene-id="sceneId"
    :element="element"
  >
    <template #preview>
      <p :class="cn(inspectorBodyTextClass, issue ? 'text-on-surface-dim' : 'text-on-surface', 'truncate')">
        {{ previewCaption }}
      </p>
    </template>
    <template #options>
      <div class="gap-x-sm flex w-full max-w-[464px] flex-col items-center">
        <div class="gap-x-sm flex items-center">
          <span :class="inspectorLabelClass">{{ t('studio.properties.labels.source') }}</span>
          <div :class="fieldShellClass">
            <button
              type="button"
              :class="cn('min-w-0 flex-1 truncate text-left', inspectorFocusRingClass)"
              :disabled="!linkedCamera"
              @click="toggleMenu('camera')"
            >
              {{ sourceLabel }}
            </button>
            <button
              ref="cameraTrigger"
              type="button"
              :class="
                cn(
                  inspectorChevronClass,
                  'hover:text-on-surface',
                  inspectorFocusRingClass,
                  menu === 'camera' && 'rotate-180',
                )
              "
              :aria-expanded="menu === 'camera'"
              :aria-label="t('studio.properties.labels.source')"
              :disabled="!linkedCamera"
              @click="toggleMenu('camera')"
            >
              &gt;
            </button>
          </div>
        </div>

        <div
          v-if="fromBridge && currentBridgeCamera"
          class="gap-x-sm flex items-center"
        >
          <span :class="inspectorLabelClass">{{ t('studio.properties.camera.format') }}</span>
          <div :class="fieldShellClass">
            <button
              type="button"
              :class="cn('min-w-0 flex-1 truncate text-left', inspectorFocusRingClass)"
              @click="toggleMenu('format')"
            >
              {{ formatLabel(currentFormat) }}
            </button>
            <button
              ref="formatTrigger"
              type="button"
              :class="
                cn(
                  inspectorChevronClass,
                  'hover:text-on-surface',
                  inspectorFocusRingClass,
                  menu === 'format' && 'rotate-180',
                )
              "
              :aria-expanded="menu === 'format'"
              :aria-label="t('studio.properties.camera.format')"
              @click="toggleMenu('format')"
            >
              &gt;
            </button>
          </div>
        </div>

        <BaseToggleDot
          :model-value="element.settings.mirror"
          label-typography="inspector"
          :label="t('studio.properties.fields.mirror')"
          @change="setMirror"
        />

        <Teleport to="body">
          <button
            v-if="menu"
            type="button"
            class="fixed inset-0 z-40 cursor-default bg-transparent"
            aria-label="close"
            @click="menu = null"
          />
          <div
            v-if="menu === 'camera'"
            :class="cn(inspectorMenuPanelClass, 'overflow-y-auto')"
            :style="panelStyle"
          >
            <template v-if="fromBridge">
              <p
                v-if="bridgeChoices.length === 0"
                :class="cn(textControlClass, 'px-xxx-sm text-on-surface-dim')"
              >
                {{ t('studio.properties.camera.noBridgeCameras') }}
              </p>
              <button
                v-for="camera in bridgeChoices"
                :key="camera.id"
                type="button"
                :class="cn(inspectorMenuItemClass(), camera.id === linkedCamera?.deviceId && activeItemClass)"
                @click="pickBridgeCamera(camera)"
              >
                <span class="truncate">{{ camera.name }}</span>
              </button>
            </template>
            <template v-else>
              <button
                v-if="!listingBrowser && (browserChoices.length === 0 || browserLabelsHidden)"
                type="button"
                :class="inspectorMenuItemClass()"
                @click="allowBrowserAccess"
              >
                {{ t('studio.properties.camera.allowAccess') }}
              </button>
              <p
                v-if="!listingBrowser && browserChoices.length === 0"
                :class="cn(textControlClass, 'px-xxx-sm text-on-surface-dim')"
              >
                {{ t('studio.properties.camera.noBrowserCameras') }}
              </p>
              <button
                v-for="(camera, index) in browserLabelsHidden ? [] : browserChoices"
                :key="camera.deviceId"
                type="button"
                :class="cn(inspectorMenuItemClass(), camera.deviceId === linkedCamera?.deviceId && activeItemClass)"
                @click="pickBrowserCamera(camera)"
              >
                <span class="truncate">{{
                  camera.label || `${t('studio.properties.cardTitles.camera')} ${index + 1}`
                }}</span>
              </button>
            </template>
          </div>
          <div
            v-if="menu === 'format'"
            :class="cn(inspectorMenuPanelClass, 'overflow-y-auto')"
            :style="panelStyle"
          >
            <button
              v-for="(format, index) in formatChoices"
              :key="index"
              type="button"
              :class="cn(inspectorMenuItemClass(), isCurrentFormat(format) && activeItemClass)"
              @click="pickFormat(format)"
            >
              <span class="truncate">{{ formatLabel(format) }}</span>
            </button>
          </div>
        </Teleport>
      </div>
    </template>
  </InspectorLayerFrame>
</template>
