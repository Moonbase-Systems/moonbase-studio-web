import { onBeforeUnmount, onMounted, watch } from 'vue';

import {
  createBridgeAssetUploadState,
  type OfferedAsset,
  offeredAssets,
  uploadQueue,
  uploadTrigger,
} from '../application/bridge-asset-upload';
import { peekAssetBlob } from '../infrastructure/assets/asset-session';
import { createHttpBridgeAssetUploader } from '../infrastructure/bridge/http-bridge-asset-uploader';
import type { BridgeAssetUploader } from '../ports/bridge-asset-uploader';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';

/**
 * Sends Bridge the asset files of the open document that it lacks. Client only.
 *
 * Runs after the handshake, when the document gains a digest, and when Bridge reports
 * `asset_missing`. One pass at a time: a trigger during a pass runs one more pass after it.
 * Bridge redraws a picture on its own once the file arrives.
 */
export function useBridgeAssetUpload(options: { uploader?: BridgeAssetUploader } = {}) {
  const bridge = useBridgeConnectionStore();
  const session = useStudioSessionStore();
  const config = useRuntimeConfig();
  const uploader = options.uploader ?? createHttpBridgeAssetUploader({ baseUrl: String(config.public.bridgeUrl) });
  let stop: (() => void) | null = null;
  let running = false;
  let again = false;
  let disposed = false;

  const log = (message: string, detail?: unknown) => console.warn(`[bridge] ${message}`, detail ?? '');

  const pass = async (offered: OfferedAsset[]): Promise<void> => {
    bridge.setAssetUpload({ active: true, remaining: 0, failed: 0 });
    const missing = await uploader.missing(offered.map((item) => item.sha256));
    if (!missing.ok) {
      log('asset check failed', missing.error);
      bridge.setAssetUpload({ active: false, remaining: 0, failed: offered.length });
      return;
    }
    const queue = uploadQueue(offered, missing.value);
    let failed = 0;
    for (const [index, item] of queue.entries()) {
      if (disposed || !bridge.canUploadAssets) {
        return;
      }
      bridge.setAssetUpload({ active: true, remaining: queue.length - index, failed });
      const blob = peekAssetBlob(item.assetId);
      if (!blob) {
        failed += 1;
        continue;
      }
      const sent = await uploader.upload(item.sha256, blob);
      if (!sent.ok) {
        log('asset upload failed', { assetId: item.assetId, error: sent.error });
        failed += 1;
      }
    }
    bridge.setAssetUpload({ active: false, remaining: 0, failed });
  };

  const run = async (): Promise<void> => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        const offered = bridge.canUploadAssets ? offeredAssets(session.project) : [];
        if (offered.length === 0) {
          bridge.setAssetUpload(createBridgeAssetUploadState());
          continue;
        }
        await pass(offered);
      } while (again && !disposed);
    } finally {
      running = false;
    }
  };

  onMounted(() => {
    stop = watch(
      () => (bridge.canUploadAssets ? uploadTrigger(offeredAssets(session.project), bridge.sourceErrors) : null),
      (trigger) => {
        if (trigger === null) {
          bridge.setAssetUpload(createBridgeAssetUploadState());
          return;
        }
        void run();
      },
      { immediate: true },
    );
  });

  onBeforeUnmount(() => {
    disposed = true;
    stop?.();
    bridge.setAssetUpload(createBridgeAssetUploadState());
  });
}
