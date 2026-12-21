/**
 * Whether a monitor picture is worth reading from Bridge: the tab is visible and `root` is in the
 * viewport. A stream that nobody sees keeps Bridge drawing, so the monitor drops it.
 */
export const useMonitorPlaying = (root: Readonly<Ref<HTMLElement | null>>) => {
  const pageVisible = ref(true);
  const inView = ref(true);
  const playing = computed(() => pageVisible.value && inView.value);

  function onVisibility() {
    pageVisible.value = document.visibilityState === 'visible';
  }

  let observer: IntersectionObserver | null = null;

  onMounted(() => {
    document.addEventListener('visibilitychange', onVisibility);
    if (typeof IntersectionObserver === 'undefined') {
      return;
    }
    observer = new IntersectionObserver((entries) => {
      inView.value = entries.some((entry) => entry.isIntersecting);
    });
    if (root.value) {
      observer.observe(root.value);
    }
  });

  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibility);
    observer?.disconnect();
  });

  return { playing };
};
