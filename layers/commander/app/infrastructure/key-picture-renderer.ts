import type { KeyFrame } from '../application/commander-gif';
import { encodeIconGif } from '../application/commander-gif';
import { iconFileName, KEY_ICONS, type KeyIconId } from '../application/commander-icons';
import { type CommanderPicture, KEY_SIDE, pictureOf } from '../models/commander-picture.domain';

const ICON_SIDE = 84;
/** Icons are drawn bigger first, so a growing one stays sharp. */
const ICON_DRAWN = ICON_SIDE * 2;
const ICON_FRAMES = 12;
const ICON_FRAME_MS = 30;
/** The address where @nuxt/icon serves the icons that come with Studio. */
const ICON_API = '/api/_nuxt_icon/mdi.json';

type Canvas2d = CanvasRenderingContext2D;

const keyCanvas = (): Canvas2d => {
  const canvas = document.createElement('canvas');
  canvas.width = KEY_SIDE;
  canvas.height = KEY_SIDE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) {
    throw new Error('No canvas');
  }
  return context;
};

const loadImage = async (url: string): Promise<HTMLImageElement> => {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
};

const loadIcons = async (names: readonly string[]): Promise<HTMLImageElement[]> => {
  const { icons } = await $fetch<{ icons: Record<string, { body: string }> }>(ICON_API, {
    query: { icons: [...new Set(names)].join(',') },
  });
  return Promise.all(
    names.map((name) => {
      const body = icons[name]?.body;
      if (!body) {
        throw new Error(`No icon ${name}`);
      }
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ICON_DRAWN}" height="${ICON_DRAWN}" viewBox="0 0 24 24" color="#fff">${body}</svg>`;
      return loadImage(`data:image/svg+xml,${encodeURIComponent(svg)}`);
    }),
  );
};

/** Fast at the start, a little too far, and back. */
const overshoot = (part: number) => 1 + 2.2 * (part - 1) ** 3 + 1.2 * (part - 1) ** 2;

/** One icon goes away, the other one comes in. The last frame is the second icon alone. */
const drawChange = (from: HTMLImageElement, to: HTMLImageElement): Uint8ClampedArray[] => {
  const context = keyCanvas();
  const put = (icon: HTMLImageElement, size: number, light: number) => {
    context.globalAlpha = light;
    context.drawImage(icon, (KEY_SIDE - size) / 2, (KEY_SIDE - size) / 2, size, size);
  };
  return Array.from({ length: ICON_FRAMES }, (_, number) => {
    const part = (number + 1) / ICON_FRAMES;
    context.globalAlpha = 1;
    context.fillStyle = '#000';
    context.fillRect(0, 0, KEY_SIDE, KEY_SIDE);
    if (part < 0.5) {
      put(from, ICON_SIDE * (1 - part * 0.6), 1 - part * 2);
    }
    put(to, ICON_SIDE * (0.6 + 0.4 * overshoot(part)), Math.min(1, part * 1.6));
    const { data } = context.getImageData(0, 0, KEY_SIDE, KEY_SIDE);
    return Uint8ClampedArray.from({ length: KEY_SIDE * KEY_SIDE }, (__, pixel) => data[pixel * 4]!);
  });
};

/** Both files of an icon key. A key without animation shows only their last frames. */
export const renderIcon = async (icon: KeyIconId): Promise<{ off: CommanderPicture; on: CommanderPicture }> => {
  const [off, on] = await loadIcons(KEY_ICONS[icon]);
  const file = async (state: 'off' | 'on', from: HTMLImageElement, to: HTMLImageElement) =>
    pictureOf('gif', iconFileName(icon, state), await encodeIconGif(drawChange(from, to), ICON_FRAME_MS));
  return { off: await file('off', on!, off!), on: await file('on', off!, on!) };
};

/** The middle square of a picture, on a whole key. */
const drawSquare = (context: Canvas2d, source: CanvasImageSource, width: number, height: number) => {
  const side = Math.min(width, height);
  context.imageSmoothingQuality = 'high';
  context.fillStyle = '#000';
  context.fillRect(0, 0, KEY_SIDE, KEY_SIDE);
  context.drawImage(source, (width - side) / 2, (height - side) / 2, side, side, 0, 0, KEY_SIDE, KEY_SIDE);
};

const jpegOf = async (context: Canvas2d, quality: number): Promise<Uint8Array<ArrayBuffer>> => {
  const blob = await new Promise<Blob | null>((resolve) => context.canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) {
    throw new Error('No JPEG');
  }
  return new Uint8Array(await blob.arrayBuffer());
};

/** Time of one picture of a film. */
const FILM_FRAME_MS = 50;
/** An animation frame that comes sooner after the last one gives it its time. */
const SHORTEST_FRAME_MS = 40;

export type KeyMedia =
  | { kind: 'still'; jpeg: Uint8Array<ArrayBuffer> }
  | { kind: 'moving'; durationMs: number; frames(startMs: number, lengthMs: number): Promise<KeyFrame[]> };

const seek = (video: HTMLVideoElement, seconds: number) =>
  new Promise<void>((resolve, reject) => {
    video.onseeked = () => resolve();
    video.onerror = () => reject(video.error ?? new Error('Cannot read the film'));
    video.currentTime = seconds;
  });

const readVideo = async (file: File): Promise<KeyMedia> => {
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  video.muted = true;
  video.preload = 'auto';
  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () => reject(video.error ?? new Error('Cannot read the film'));
    video.src = url;
  });
  if (!Number.isFinite(video.duration)) {
    // A recording of a browser does not say how long it is until its end was read.
    await seek(video, Number.MAX_SAFE_INTEGER);
  }
  const durationMs = Math.round(video.duration * 1000);
  return {
    kind: 'moving',
    durationMs,
    frames: async (startMs, lengthMs) => {
      const context = keyCanvas();
      const count = Math.max(1, Math.round(Math.min(lengthMs, durationMs - startMs) / FILM_FRAME_MS));
      const frames: KeyFrame[] = [];
      for (let number = 0; number < count; number += 1) {
        await seek(video, (startMs + number * FILM_FRAME_MS) / 1000);
        drawSquare(context, video, video.videoWidth, video.videoHeight);
        frames.push({ rgba: context.getImageData(0, 0, KEY_SIDE, KEY_SIDE).data, delayMs: FILM_FRAME_MS });
      }
      return frames;
    },
  };
};

/** GIF, animated WebP, APNG and AVIF. `null`: a picture that does not move. */
const readAnimation = async (file: File): Promise<KeyMedia | null> => {
  if (!('ImageDecoder' in globalThis) || !(await ImageDecoder.isTypeSupported(file.type))) {
    return null;
  }
  const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type: file.type });
  await decoder.tracks.ready;
  await decoder.completed;
  const count = decoder.tracks.selectedTrack?.frameCount ?? 1;
  if (count < 2) {
    decoder.close();
    return null;
  }
  const context = keyCanvas();
  const frames: (KeyFrame & { startMs: number })[] = [];
  let durationMs = 0;
  for (let frameIndex = 0; frameIndex < count; frameIndex += 1) {
    const { image } = await decoder.decode({ frameIndex });
    const delayMs = (image.duration ?? 100_000) / 1000;
    const last = frames.at(-1);
    if (last && last.delayMs < SHORTEST_FRAME_MS) {
      last.delayMs += delayMs;
    } else {
      drawSquare(context, image, image.displayWidth, image.displayHeight);
      frames.push({ rgba: context.getImageData(0, 0, KEY_SIDE, KEY_SIDE).data, delayMs, startMs: durationMs });
    }
    durationMs += delayMs;
    image.close();
  }
  decoder.close();
  return {
    kind: 'moving',
    durationMs: Math.round(durationMs),
    frames: (startMs, lengthMs) => {
      const inside = frames.filter((frame) => frame.startMs >= startMs && frame.startMs < startMs + lengthMs);
      return Promise.resolve(inside.length > 0 ? inside : frames.slice(-1));
    },
  };
};

/** Reads a file of the person. Throws when the browser cannot. */
export const readMedia = async (file: File): Promise<KeyMedia> => {
  if (file.type.startsWith('video/')) {
    return readVideo(file);
  }
  const animation = await readAnimation(file);
  if (animation) {
    return animation;
  }
  const bitmap = await createImageBitmap(file);
  const context = keyCanvas();
  drawSquare(context, bitmap, bitmap.width, bitmap.height);
  bitmap.close();
  return { kind: 'still', jpeg: await jpegOf(context, 0.9) };
};

let stillContext: Canvas2d | null = null;

/** What a camera opened in this page shows now. `null`: no picture yet. */
export const stillOfVideo = async (video: HTMLVideoElement): Promise<Uint8Array<ArrayBuffer> | null> => {
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.videoWidth === 0) {
    return null;
  }
  stillContext ??= keyCanvas();
  drawSquare(stillContext, video, video.videoWidth, video.videoHeight);
  return jpegOf(stillContext, 0.8);
};
