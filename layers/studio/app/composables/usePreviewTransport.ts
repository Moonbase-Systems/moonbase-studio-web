import { readonly, ref } from 'vue';

import {
  DEFAULT_PREVIEW_TRANSPORT,
  isPreviewTransport,
  type PreviewTransport,
} from '../models/preview-transport.domain';

const STORAGE_KEY = 'moonbase.studio.previewTransport';

const stored = ref<PreviewTransport>(DEFAULT_PREVIEW_TRANSPORT);
let loaded = false;

const load = (): void => {
  if (loaded || typeof localStorage === 'undefined') {
    return;
  }
  loaded = true;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    stored.value = isPreviewTransport(raw) ? raw : DEFAULT_PREVIEW_TRANSPORT;
  } catch {
    stored.value = DEFAULT_PREVIEW_TRANSPORT;
  }
};

/**
 * Preview transport for this computer. It depends on where Bridge runs, not on the project, so it
 * lives in the browser and not in the document.
 */
export function usePreviewTransport() {
  load();

  const setPreviewTransport = (value: PreviewTransport): void => {
    if (!isPreviewTransport(value)) {
      return;
    }
    stored.value = value;
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // A private window keeps the choice only for this page.
    }
  };

  return { transport: readonly(stored), setPreviewTransport };
}
