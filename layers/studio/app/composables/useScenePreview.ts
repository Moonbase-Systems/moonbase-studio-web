import { scenePreviewStep } from '../application/scene-preview-schedule';
import type { MonitorNext } from '../application/studio-monitors-view';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';

/**
 * Tells Bridge which scene `/preview.mjpeg` draws: the next one while the monitor is seen, none
 * otherwise and after the monitor is gone. Bridge sends nothing back, the picture is the proof.
 *
 * Returns the scene Bridge was last told to draw: until it is the next one, a picture on the
 * stream is of another scene. `commands` counts the commands sent, so each one can have its own stream.
 */
export const useScenePreview = (next: Readonly<Ref<MonitorNext | null>>, playing: Readonly<Ref<boolean>>) => {
  const bridge = useBridgeConnectionStore();

  const usable = computed(() => bridge.isOnline && bridge.canPreviewScene);
  const wanted = computed(() => (bridge.isSessionUsable && playing.value ? (next.value?.sceneId ?? null) : null));

  // An announcement with its change still coming. Without one (manual, paused, nothing next) the settle wait stays.
  const announced = () => wanted.value !== null && ['in', 'announced'].includes(next.value?.wait.kind ?? '');

  let sent: string | null | undefined;
  const told = shallowRef<string | null>(null);
  const commands = ref(0);
  let sentAt: number | null = null;
  let changedAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | null = null;

  function cancel() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function send(sceneId: string | null) {
    sent = sceneId;
    told.value = sceneId;
    commands.value += 1;
    sentAt = Date.now();
    // A refused or lost command only means there is no picture.
    void bridge.setPreviewScene(sceneId);
  }

  function run() {
    cancel();
    if (!usable.value) {
      return;
    }
    const step = scenePreviewStep({
      wanted: wanted.value,
      announced: announced(),
      sent,
      sentAt,
      changedAt,
      now: Date.now(),
    });
    if (step.kind === 'send') {
      send(wanted.value);
    } else if (step.kind === 'wait') {
      timer = setTimeout(run, step.ms);
    }
  }

  watch(wanted, () => {
    changedAt = Date.now();
    run();
  });
  watch(usable, (on) => {
    // A new connection may be a new Bridge, which has no scene.
    if (on) {
      sent = undefined;
      told.value = null;
    }
    run();
  });
  onMounted(run);
  onBeforeUnmount(() => {
    cancel();
    if (usable.value && sent !== null) {
      send(null);
    }
  });

  return { told: readonly(told), commands: readonly(commands) };
};
