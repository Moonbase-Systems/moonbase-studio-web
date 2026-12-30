import { broadcastStripView } from '../application/broadcast-strip-view';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';

const EMPTY = '—';

/** The numbers of the stream as text, the same in the Studio view and under the mixer of the editor. */
export const useBroadcastReadout = () => {
  const { locale } = useI18n();
  const bridge = useBridgeConnectionStore();

  const now = ref(Date.now());
  let timer: ReturnType<typeof setInterval> | null = null;
  onMounted(() => {
    timer = setInterval(() => {
      now.value = Date.now();
    }, 1000);
  });
  onBeforeUnmount(() => {
    if (timer !== null) {
      clearInterval(timer);
    }
  });

  const view = computed(() => {
    const state = bridge.state;
    return broadcastStripView({
      connected: state.status === 'connected',
      stats: state.status === 'connected' ? state.stats : [],
      rtmp: bridge.rtmpState,
      simulated: bridge.isSimulated,
      now: now.value,
    });
  });

  const whole = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 0 }));
  const oneDecimal = computed(
    () => new Intl.NumberFormat(locale.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  );
  const upToOneDecimal = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }));

  const text = (value: number | null, format: Intl.NumberFormat) => (value === null ? EMPTY : format.format(value));
  const fpsText = computed(() => text(view.value.fps, whole.value));
  const bitrateText = computed(() => text(view.value.bitrateMbps, oneDecimal.value));
  const lostText = computed(() => text(view.value.lostPercent, upToOneDecimal.value));

  return { view, fpsText, bitrateText, lostText };
};
