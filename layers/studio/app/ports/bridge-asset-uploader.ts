import type { PortResult } from './result';

export type BridgeAssetUploadError =
  /** Bridge answered with a status other than success. 413: above its size limit. */
  | { kind: 'http'; status: number }
  /** No answer: Bridge is gone or the request failed. */
  | { kind: 'network'; message: string };

/**
 * Hands asset files to the local Bridge (contract 1.4, `asset_upload`).
 *
 * Studio owns the bytes. Bridge keeps a copy named by its SHA-256 (ADR-010).
 */
export type BridgeAssetUploader = {
  /** The digests from `sha256` that Bridge has no file for. */
  missing(sha256: string[]): Promise<PortResult<string[], BridgeAssetUploadError>>;
  /** Sends one file. Bridge refuses bytes whose digest differs from `sha256`. */
  upload(sha256: string, bytes: Blob): Promise<PortResult<void, BridgeAssetUploadError>>;
};
