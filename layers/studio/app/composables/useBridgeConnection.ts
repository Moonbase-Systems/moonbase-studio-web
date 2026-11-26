import { onBeforeUnmount, onMounted } from 'vue';

import { createWebSocketBridgeClient } from '../infrastructure/bridge/websocket-bridge-client';
import type { BridgeClient } from '../ports/bridge-client';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';

let client: BridgeClient | null = null;

/** One client per page. Another tab gets its own module, its own socket and its own handshake. */
export const getBridgeClient = (options: { baseUrl: string; clientVersion: string }): BridgeClient => {
  client ??= createWebSocketBridgeClient({
    ...options,
    log: (message, detail) => console.warn(`[bridge] ${message}`, detail ?? ''),
  });
  return client;
};

/** Keeps the Bridge connection open while the studio workspace is mounted. Client only. */
export function useBridgeConnection() {
  const store = useBridgeConnectionStore();
  const config = useRuntimeConfig();

  onMounted(() => {
    store.connect(
      getBridgeClient({
        baseUrl: String(config.public.bridgeUrl),
        clientVersion: String(config.public.studioVersion),
      }),
    );
  });

  onBeforeUnmount(() => {
    store.disconnect();
  });

  return store;
}
