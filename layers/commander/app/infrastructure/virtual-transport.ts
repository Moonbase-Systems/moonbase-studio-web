import type { VirtualCommander } from '@moonbase/commander-protocol/virtual';

import type { CommanderTransport } from '../ports/commander-transport';

/** The way to a Commander that lives in this page, for trying it out and for tests. */
export const createVirtualTransport = (device: VirtualCommander): CommanderTransport => ({
  open: async ({ onBytes }) => {
    let open = true;
    // Later, as on a cable: an answer never comes inside the call that sends the question.
    const later = (deliver: () => void) => queueMicrotask(() => open && deliver());
    const end = device.connect((frame) => later(() => onBytes(frame)));
    return {
      write: (frame) => later(() => end.receive(frame)),
      close: async () => {
        open = false;
        end.close();
      },
    };
  },
});
