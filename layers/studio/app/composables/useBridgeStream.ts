import { computed, ref } from 'vue';

import { heldStreamControls, rehearsalStreamControls } from '../application/output-rehearsal';
import { type PendingStreamCommand, streamControls } from '../application/stream-controls';
import { streamSettingsIssue } from '../application/stream-settings';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useBridgeProjectSyncStore } from '../store/bridge-project-sync.store';
import { useOutputRehearsalStore } from '../store/output-rehearsal.store';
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

/**
 * The stream Bridge sends out: what may be done with it now, and the commands. While a tour teaches the output,
 * both belong to its rehearsal and nothing goes to Bridge.
 */
export function useBridgeStream() {
  const bridge = useBridgeConnectionStore();
  const projectSync = useBridgeProjectSyncStore();
  const studio = useStudioSessionStore();
  const rehearsal = useOutputRehearsalStore();

  /** Why the document cannot stream yet, by the same rule Bridge applies to `stream.start`. */
  const issue = computed(() => streamSettingsIssue(studio.project?.settings.output));

  const real = computed(() =>
    streamControls({
      session: bridge.sessionState,
      rtmp: bridge.rtmpState,
      canPublish: bridge.canPublish,
      inSync: projectSync.inSync,
      configured: issue.value === null,
      pending: pending.value,
    }),
  );

  const stream = computed(() => {
    if (rehearsal.active) {
      return rehearsalStreamControls(rehearsal.state);
    }
    return rehearsal.held ? heldStreamControls(real.value) : real.value;
  });

  /** When RTMP went live, in ms of the clock. `null` while it is not live. */
  const since = computed(() => {
    if (rehearsal.active) {
      return rehearsal.state.streamSince;
    }
    const state = bridge.state;
    const started = state.status === 'connected' ? state.rtmp?.since : undefined;
    return started && stream.value.status === 'live' ? Date.parse(started) || null : null;
  });

  async function send(command: keyof typeof STREAM_COMMANDS) {
    if (rehearsal.active) {
      if (command !== 'resume') {
        rehearsal.run({ output: 'stream', command });
      }
      return;
    }
    if (rehearsal.held && command !== 'stop') {
      return;
    }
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
