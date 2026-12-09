import { computed, onMounted, ref } from 'vue';

import {
  type CreatorFrameRate,
  creatorRateAvailable,
  effectiveCreatorFrameRate,
  isCreatorFrameRate,
  refreshHzFromDeltas,
} from '../playback/frame-clock';

const STORAGE_KEY = 'moonbase.studio.creatorFrameRate';

const stored = ref<CreatorFrameRate>(60);
const refreshHz = ref<number | null>(null);
const hidden = ref(false);
let started = false;

const readStored = (): CreatorFrameRate => {
  if (typeof localStorage === 'undefined') {
    return 60;
  }
  const raw = Number(localStorage.getItem(STORAGE_KEY));
  return isCreatorFrameRate(raw) ? raw : 60;
};

const bindOnce = (): void => {
  if (started || typeof window === 'undefined') {
    return;
  }
  started = true;
  stored.value = readStored();
  hidden.value = document.hidden;
  document.addEventListener('visibilitychange', () => {
    hidden.value = document.hidden;
  });

  const deltas: number[] = [];
  let last = 0;
  let frames = 0;
  const step = (now: number): void => {
    if (last > 0) {
      deltas.push(now - last);
    }
    last = now;
    frames += 1;
    if (frames < 20) {
      requestAnimationFrame(step);
      return;
    }
    refreshHz.value = refreshHzFromDeltas(deltas);
  };
  requestAnimationFrame(step);
};

/**
 * Creator smoothness for this computer. 60 is the default. 120 and 144 stay disabled until a
 * refresh measurement clears them, and a hidden tab falls back to 60.
 */
export function useFrameClocks() {
  onMounted(bindOnce);
  if (typeof window !== 'undefined') {
    bindOnce();
  }

  const effective = computed(() => effectiveCreatorFrameRate(stored.value, refreshHz.value, hidden.value));

  const available = (rate: CreatorFrameRate): boolean => creatorRateAvailable(rate, refreshHz.value);

  const setCreatorFrameRate = (rate: CreatorFrameRate): void => {
    if (!available(rate)) {
      return;
    }
    stored.value = rate;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, String(rate));
    }
  };

  return {
    stored,
    refreshHz,
    effective,
    available,
    setCreatorFrameRate,
  };
}
