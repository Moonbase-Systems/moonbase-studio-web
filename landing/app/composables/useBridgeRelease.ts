import { BRIDGE_RELEASE_FALLBACK, BRIDGE_RELEASE_STATE_KEY } from '../constants/bridge-release';
import type { BridgeRelease } from '../models/bridge-release.domain';

export const useBridgeRelease = () => {
  const state = useState<BridgeRelease>(BRIDGE_RELEASE_STATE_KEY, () => BRIDGE_RELEASE_FALLBACK);
  return { release: computed(() => state.value) };
};
