import type { AssetList } from '../../models/bridge/contract.generated';
import type { BridgeAssetUploader, BridgeAssetUploadError } from '../../ports/bridge-asset-uploader';
import { portErr, portOk, type PortResult } from '../../ports/result';

export type HttpBridgeAssetUploaderOptions = {
  baseUrl: string;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
};

export const missingAssetsUrl = (baseUrl: string): string => new URL('/assets/missing', baseUrl).toString();

export const assetUrl = (baseUrl: string, sha256: string): string =>
  new URL(`/assets/${encodeURIComponent(sha256)}`, baseUrl).toString();

const failure = (error: unknown): PortResult<never, BridgeAssetUploadError> =>
  portErr({ kind: 'network', message: error instanceof Error ? error.message : String(error) });

const isAssetList = (value: unknown): value is AssetList =>
  typeof value === 'object' &&
  value !== null &&
  Array.isArray((value as { sha256?: unknown }).sha256) &&
  (value as { sha256: unknown[] }).sha256.every((item) => typeof item === 'string');

/** `POST /assets/missing` and `PUT /assets/{sha256}` against the Bridge HTTP server. */
export const createHttpBridgeAssetUploader = (options: HttpBridgeAssetUploaderOptions): BridgeAssetUploader => {
  const request = options.fetch ?? ((url, init) => globalThis.fetch(url, init));

  return {
    async missing(sha256) {
      let response: Response;
      try {
        response = await request(missingAssetsUrl(options.baseUrl), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sha256 } satisfies AssetList),
        });
      } catch (error) {
        return failure(error);
      }
      if (!response.ok) {
        return portErr({ kind: 'http', status: response.status });
      }
      let body: unknown;
      try {
        body = await response.json();
      } catch (error) {
        return failure(error);
      }
      return isAssetList(body) ? portOk(body.sha256) : failure(new Error('unexpected /assets/missing body'));
    },

    async upload(sha256, bytes) {
      let response: Response;
      try {
        response = await request(assetUrl(options.baseUrl, sha256), {
          method: 'PUT',
          headers: { 'content-type': 'application/octet-stream' },
          body: bytes,
        });
      } catch (error) {
        return failure(error);
      }
      return response.ok ? portOk(undefined) : portErr({ kind: 'http', status: response.status });
    },
  };
};
