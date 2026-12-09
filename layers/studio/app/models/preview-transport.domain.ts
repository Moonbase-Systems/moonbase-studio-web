/**
 * How Bridge sends a source preview to this Studio.
 *
 * - `raw`: the small picture as it came off Bridge's GPU, tight RGBA, no encoding on either side.
 *   About 2 MB a frame at 960x540, so it is meant for Studio on the same computer as Bridge.
 * - `jpeg`: MJPEG. Works over any network, costs a JPEG encode in Bridge and a decode here.
 * - `auto`: `raw` when Bridge is on this computer (a loopback address), `jpeg` otherwise.
 */
export const PREVIEW_TRANSPORTS = ['auto', 'raw', 'jpeg'] as const;

export type PreviewTransport = (typeof PREVIEW_TRANSPORTS)[number];

/** What actually goes on the wire once `auto` is decided. */
export type PreviewWireFormat = 'raw' | 'jpeg';

export const DEFAULT_PREVIEW_TRANSPORT: PreviewTransport = 'auto';

export const isPreviewTransport = (value: unknown): value is PreviewTransport =>
  value === 'auto' || value === 'raw' || value === 'jpeg';

/** Whether `bridgeUrl` points at this computer. A malformed address is not local. */
export const isLoopbackBridge = (bridgeUrl: string): boolean => {
  let host: string;
  try {
    host = new URL(bridgeUrl).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (host === 'localhost' || host === '[::1]' || host === '::1') {
    return true;
  }
  return /^127(?:\.\d{1,3}){3}$/.test(host);
};

/** The wire format for a choice. A manual choice wins; `auto` follows where Bridge is. */
export const previewWireFormat = (transport: PreviewTransport, bridgeUrl: string): PreviewWireFormat => {
  if (transport === 'raw' || transport === 'jpeg') {
    return transport;
  }
  return isLoopbackBridge(bridgeUrl) ? 'raw' : 'jpeg';
};
