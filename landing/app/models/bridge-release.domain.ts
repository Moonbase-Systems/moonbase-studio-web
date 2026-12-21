export type BridgeOs = 'windows';
export type BridgeArch = 'x64';
export type BridgeAssetKind = 'installer' | 'archive';

export type BridgeAsset = {
  os: BridgeOs;
  arch: BridgeArch;
  kind: BridgeAssetKind;
  fileName: string;
  url: string;
};

export type BridgeRelease = {
  version: string;
  tag: string;
  url: string;
  assets: BridgeAsset[];
};
