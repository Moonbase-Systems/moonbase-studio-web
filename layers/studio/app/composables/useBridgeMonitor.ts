import type { Ref } from 'vue';
import { onScopeDispose, shallowRef, watch } from 'vue';

import type { BridgeConnectionState } from '../application/bridge-connection';
import {
  initialMonitorSplit,
  MONITOR_HOLD_MS,
  type MonitorSplit,
  nextMonitorSplit,
} from '../application/bridge-monitor';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';

/**
 * Who plays the headphone monitor now, for the project id `projectId` of this tab.
 *
 * The watch is synchronous so no connection state is skipped: the table in `nextMonitorSplit`
 * depends on the step from one state to the next. While Bridge is the player and the connection
 * is not `connected`, the browser takes over after `MONITOR_HOLD_MS`.
 */
export function useBridgeMonitor(projectId: () => string | null): Readonly<Ref<MonitorSplit>> {
  const bridge = useBridgeConnectionStore();
  const split = shallowRef<MonitorSplit>(initialMonitorSplit);
  let holdTimer: ReturnType<typeof setTimeout> | null = null;

  const clearHold = () => {
    if (holdTimer !== null) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
  };

  const update = (from: BridgeConnectionState, id: string | null) => {
    split.value = nextMonitorSplit({ previous: split.value, from, to: bridge.state, projectId: id });
    clearHold();
    if (split.value.player === 'bridge' && bridge.state.status !== 'connected') {
      holdTimer = setTimeout(() => {
        holdTimer = null;
        if (split.value.player === 'bridge' && bridge.state.status !== 'connected') {
          split.value = { ...split.value, player: 'browser' };
        }
      }, MONITOR_HOLD_MS);
    }
  };

  let last = bridge.state;
  const stop = watch(
    () => [bridge.state, projectId()] as const,
    ([state, id]) => {
      const from = last;
      last = state;
      update(from, id);
    },
    { flush: 'sync', immediate: true },
  );

  onScopeDispose(() => {
    stop();
    clearHold();
  });

  return split;
}
