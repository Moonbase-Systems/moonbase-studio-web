import type { BridgeArch, BridgeAsset, BridgePlatform } from '../models/bridge-release.domain';

type BrowserHints = {
  userAgent: string;
  maxTouchPoints: number;
  /** `userAgentData` architecture, only in Chromium: `x86` or `arm`. */
  architecture?: string;
};

const archOf = ({ userAgent, architecture }: BrowserHints): BridgeArch | undefined => {
  if (architecture) return architecture === 'arm' ? 'arm64' : 'x64';
  return /aarch64|arm64/i.test(userAgent) ? 'arm64' : undefined;
};

/** The desktop system of the visitor; `null` on phones, tablets and anything unknown. */
export const detectBridgePlatform = (hints: BrowserHints): BridgePlatform | null => {
  const { userAgent, maxTouchPoints } = hints;
  // Android also says "Linux", iPhone and iPad also say "Mac OS X".
  if (/android|iphone|ipad|ipod|mobile|cros/i.test(userAgent)) return null;
  if (/windows/i.test(userAgent)) return { os: 'windows', arch: archOf(hints) };
  // An iPad in desktop mode calls itself a Macintosh, but it has a touch screen.
  if (/macintosh/i.test(userAgent)) return maxTouchPoints > 1 ? null : { os: 'macos', arch: archOf(hints) };
  if (/linux/i.test(userAgent)) return { os: 'linux', arch: archOf(hints) };
  return null;
};

/** The index of the file to highlight: same system and architecture, then same system, then the first one. */
export const primaryAssetIndex = (assets: BridgeAsset[], platform: BridgePlatform | null): number => {
  if (!platform) return 0;
  const sameOs = assets.findIndex((asset) => asset.os === platform.os);
  const exact = assets.findIndex((asset) => asset.os === platform.os && asset.arch === platform.arch);
  return Math.max(exact >= 0 ? exact : sameOs, 0);
};
