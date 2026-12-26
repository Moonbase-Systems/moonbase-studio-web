import { useBridgeConnectionStore } from '../store/bridge-connection.store';

/** Asks Bridge to download the package `id`. The progress comes back as the state of the package. */
export const useBridgePackageInstall = (id: string) => {
  const bridge = useBridgeConnectionStore();
  const installing = ref(false);
  const refused = ref(false);

  const install = async () => {
    if (installing.value) {
      return;
    }
    installing.value = true;
    refused.value = false;
    const result = await bridge.installDirectorModule(id);
    installing.value = false;
    refused.value = !result.ok;
  };

  return { installing, refused, install };
};
