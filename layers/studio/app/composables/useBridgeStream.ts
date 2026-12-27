import { computed, ref } from 'vue';

import { type PendingStreamCommand, streamControls } from '../application/stream-controls';
import { streamSettingsIssue } from '../application/stream-settings';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useBridgeProjectSyncStore } from '../store/bridge-project-sync.store';
import { useStudioSessionStore } from '../store/studio-session.store';

const STREAM_COMMANDS = {
  start: 'stream.start',
  stop: 'stream.stop',
  resume: 'stream.resume',
} as const;

/**
 * Stream command sent and not answered yet. The buttons wait; the state still comes from Bridge.
 * Shared, so everything that steers the stream waits for the same answer.
 */
const pending = ref<PendingStreamCommand>(null);

/** The stream Bridge sends out: what may be done with it now, and the commands. */
export function useBridgeStream() {
  const bridge = useBridgeConnectionStore();
  const projectSync = useBridgeProjectSyncStore();
  const studio = useStudioSessionStore();

  /** Why the document cannot stream yet, by the same rule Bridge applies to `stream.start`. */
  const issue = computed(() => streamSettingsIssue(studio.project?.settings.output));

  const stream = computed(() =>
    streamControls({
      session: bridge.sessionState,
      rtmp: bridge.rtmpState,
      canPublish: bridge.canPublish,
      inSync: projectSync.inSync,
      configured: issue.value === null,
      pending: pending.value,
    }),
  );

  /** When RTMP went live, in ms of the clock. `null` while it is not live. */
  const since = computed(() => {
    const state = bridge.state;
    const started = state.status === 'connected' ? state.rtmp?.since : undefined;
    return started && stream.value.status === 'live' ? Date.parse(started) || null : null;
  });

  async function send(command: keyof typeof STREAM_COMMANDS) {
    if (pending.value) {
      return;
    }
    pending.value = command;
    const type = STREAM_COMMANDS[command];
    const result = await bridge.send(type, {});
    pending.value = null;
    if (!result.ok) {
      console.warn(`[bridge] ${type} failed`, result.error);
    }
  }

  return { issue, stream, pending, since, send };
}
