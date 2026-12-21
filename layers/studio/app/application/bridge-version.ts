export type VersionCore = readonly [number, number, number];

const VERSION_PATTERN = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?$/;

/** `major.minor.patch` of a version such as `0.2.0`, `v0.2.0` or `0.2.0-dev`. A suffix is ignored. `null` when it is not one. */
export const parseVersionCore = (value: unknown): VersionCore | null => {
  if (typeof value !== 'string') {
    return null;
  }
  const match = VERSION_PATTERN.exec(value);
  if (!match) {
    return null;
  }
  const parts = [Number(match[1]), Number(match[2]), Number(match[3])] as const;
  return parts.every((part) => Number.isSafeInteger(part)) ? parts : null;
};

export const compareVersionCores = (a: VersionCore, b: VersionCore): -1 | 0 | 1 => {
  for (let index = 0; index < 3; index += 1) {
    const left = a[index] ?? 0;
    const right = b[index] ?? 0;
    if (left !== right) {
      return left < right ? -1 : 1;
    }
  }
  return 0;
};

/** `true` only when both versions parse and the installed one is older than the newest. */
export const isBridgeOutdated = (installed: string | null, latest: string | null): boolean => {
  const installedCore = parseVersionCore(installed);
  const latestCore = parseVersionCore(latest);
  return installedCore !== null && latestCore !== null && compareVersionCores(installedCore, latestCore) < 0;
};
