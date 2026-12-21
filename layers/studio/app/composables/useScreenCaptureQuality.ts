import type { Ref } from 'vue';

import {
  applyScreenCaptureConstraints,
  noteScreenCaptureFrameRate,
} from '../components/properties-inspector/screen-preview-stream';
import { outputFrame } from '../models/output-profile.domain';
import { sourceCaptureFrameRate } from '../models/project-frame-rates';
import {
  BACKGROUND_PREVIEW_FRAME_RATE,
  captureConstraints,
  projectCaptureFrame,
} from '../playback/screen-capture-constraints';
import { useStudioSessionStore } from '../store/studio-session.store';

const live = ref(false);
let projectConstraints = captureConstraints(projectCaptureFrame(outputFrame(null), 30));

/**
 * Recording and streaming call this before they start: captures go back to the project size
 * and stay there while the studio window is in the background.
 */
export async function setScreenCaptureLive(value: boolean): Promise<void> {
  live.value = value;
  if (value) {
    await applyScreenCaptureConstraints(projectConstraints);
  }
}

export type ScreenCaptureQuality = {
  /** Frames per second a capture texture may be uploaded. Lower while a recording is in the background. */
  previewFrameRateCap: Readonly<Ref<number>>;
};

/**
 * Keeps screen-capture ceilings at the project size.
 *
 * Do not call `applyConstraints` when the studio window blurs: Chromium's window-capture path
 * (Windows Graphics Capture) can permanently freeze or go black if the track is renegotiated while
 * the shared window is minimised or mid-restore. Preview cost while unfocused is handled only by
 * capping how often Pixi uploads frames (`previewFrameRateCap`).
 */
export function useScreenCaptureQuality(): ScreenCaptureQuality {
  const store = useStudioSessionStore();
  const foreground = ref(true);

  const refreshForeground = (): void => {
    foreground.value = document.visibilityState === 'visible' && document.hasFocus();
  };

  const video = computed(() => outputFrame(store.project));
  const captureRate = computed(() => sourceCaptureFrameRate(store.project));
  // Size follows the output frame. The rate is the capture clock, so a program-rate edit does not
  // renegotiate the track.
  const target = computed(() => {
    const { width, height } = video.value;
    return JSON.stringify([width, height, captureRate.value]);
  });

  let pendingWhileHidden = false;

  const applyIfForeground = (): void => {
    if (!import.meta.client) {
      return;
    }
    if (!foreground.value) {
      pendingWhileHidden = true;
      return;
    }
    pendingWhileHidden = false;
    void applyScreenCaptureConstraints(projectConstraints);
  };

  watch(
    target,
    () => {
      noteScreenCaptureFrameRate(captureRate.value);
      projectConstraints = captureConstraints(projectCaptureFrame(video.value, captureRate.value));
      applyIfForeground();
    },
    { immediate: true },
  );

  watch(foreground, (isForeground) => {
    if (isForeground && pendingWhileHidden) {
      pendingWhileHidden = false;
      void applyScreenCaptureConstraints(projectConstraints);
    }
  });

  onMounted(() => {
    refreshForeground();
    window.addEventListener('focus', refreshForeground);
    window.addEventListener('blur', refreshForeground);
    document.addEventListener('visibilitychange', refreshForeground);
  });

  onBeforeUnmount(() => {
    window.removeEventListener('focus', refreshForeground);
    window.removeEventListener('blur', refreshForeground);
    document.removeEventListener('visibilitychange', refreshForeground);
  });

  return {
    previewFrameRateCap: computed(() => {
      const rate = captureRate.value;
      if (live.value && !foreground.value) {
        return Math.min(BACKGROUND_PREVIEW_FRAME_RATE, rate);
      }
      return rate;
    }),
  };
}
