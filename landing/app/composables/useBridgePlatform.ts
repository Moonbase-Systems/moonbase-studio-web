import type { BridgePlatform } from '../models/bridge-release.domain';
import { detectBridgePlatform } from '../utils/bridge-platform.utils';

type NavigatorWithHints = Navigator & {
  userAgentData?: { getHighEntropyValues: (hints: string[]) => Promise<{ architecture?: string }> };
};

/** Detected only after mounting: the generated page is the same for everyone. */
export const useBridgePlatform = () => {
  const platform = ref<BridgePlatform | null>(null);

  onMounted(async () => {
    const { userAgent, maxTouchPoints, userAgentData } = navigator as NavigatorWithHints;
    const hints = await userAgentData?.getHighEntropyValues(['architecture']).catch(() => undefined);
    platform.value = detectBridgePlatform({ userAgent, maxTouchPoints, architecture: hints?.architecture });
  });

  return { platform };
};
