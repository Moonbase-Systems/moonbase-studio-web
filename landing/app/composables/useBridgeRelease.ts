import { BRIDGE_RELEASE_FALLBACK, BRIDGE_RELEASE_STATE_KEY } from '../constants/bridge-release';
import type { BridgeRelease } from '../models/bridge-release.domain';
import { loadLatestBridgeRelease } from '../utils/bridge-release.utils';

/* One request per app instance, however many components ask. */
const requests = new WeakMap<object, Promise<void>>();

/**
 * The latest Bridge release. It is written into the page when the site is generated (the payload gives the browser the
 * same data for hydration) and refreshed after mounting.
 */
export const useBridgeRelease = () => {
  const nuxtApp = useNuxtApp();
  const state = useState<BridgeRelease>(BRIDGE_RELEASE_STATE_KEY, () => BRIDGE_RELEASE_FALLBACK);

  const refresh = () => {
    let request = requests.get(nuxtApp);
    if (!request) {
      request = loadLatestBridgeRelease(state.value).then((release) => {
        state.value = release;
      });
      requests.set(nuxtApp, request);
    }
    return request;
  };

  onServerPrefetch(refresh);
  onMounted(refresh);

  return { release: computed(() => state.value) };
};
