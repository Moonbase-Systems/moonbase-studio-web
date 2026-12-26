import { ref } from 'vue';

import { useBridgeConnectionStore } from '../store/bridge-connection.store';

/**
 * The commands of the package `id`. The effect comes back as the state of the package, never from the
 * answer. `refused` is about the last command.
 */
export const useBridgePackageCommands = (id: string) => {
  const bridge = useBridgeConnectionStore();
  const installing = ref(false);
  const refused = ref(false);
  let last = 0;

  const run = async (command: () => ReturnType<typeof bridge.installDirectorModule>) => {
    last += 1;
    const mine = last;
    refused.value = false;
    const result = await command();
    if (mine === last) {
      refused.value = !result.ok;
    }
  };

  /** Asks Bridge to download the package. */
  const install = async () => {
    if (installing.value) {
      return;
    }
    installing.value = true;
    await run(() => bridge.installDirectorModule(id));
    installing.value = false;
  };

  /** Chooses the version of the package. `null`: Bridge updates it by itself. */
  const choose = (version: string | null) => run(() => bridge.chooseDirectorModule(id, version));

  return { installing, refused, install, choose };
};
