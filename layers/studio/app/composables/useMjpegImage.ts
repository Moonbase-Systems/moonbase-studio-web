import { onBeforeUnmount, type Ref, ref, watch } from 'vue';

/**
 * An `<img>` that reads an MJPEG stream from Bridge. The browser keeps the stream of a removed `<img>` open, and
 * it opens at most six connections to one host, so a few forgotten streams leave the next request without an
 * answer. Dropping the address closes the stream.
 *
 * `key` names the stream: use it as the `:key` of the element, so a new stream is a new element.
 */
export const useMjpegImage = (key: Readonly<Ref<string | null>>) => {
  const image = ref<HTMLImageElement | null>(null);
  const close = () => image.value?.removeAttribute('src');

  // Runs before the DOM changes: `image` is still the element being removed.
  watch(key, close);
  onBeforeUnmount(close);

  return { image };
};
