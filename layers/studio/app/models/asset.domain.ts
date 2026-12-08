import type { AssetId } from './ids.domain';

export type AssetType = 'image' | 'video' | 'audio' | 'gif' | 'other';

export type AssetAvailability = 'available' | 'missing' | 'pending';

export type AssetLocation = { kind: 'storageKey'; key: string } | { kind: 'remoteUrl'; url: string };

export type AssetMetadata = {
  mimeType?: string;
  byteSize?: number;
  width?: number;
  height?: number;
  durationMs?: number;
  /** Lowercase hex SHA-256 of the file bytes. Bridge keeps its copy of the file under this name. */
  sha256?: string;
};

export type Asset = {
  id: AssetId;
  name: string;
  type: AssetType;
  location: AssetLocation;
  availability: AssetAvailability;
  metadata?: AssetMetadata;
};
