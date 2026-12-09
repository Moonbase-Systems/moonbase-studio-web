import { BRIDGE_PREVIEW_FPS } from '../../application/bridge-screen-preview';

export type BridgeScreenStream = {
  /** Frames of the source as Bridge shows it. Stopping its track ends the preview. */
  stream: MediaStream;
  /** Closes the connection to Bridge. Also runs when the track is stopped. */
  dispose: () => void;
};

type Options = {
  /** Address of the MJPEG stream. `attempt` counts from 0 and changes with every retry. */
  url: (attempt: number) => string;
  fps?: number;
  /** Wait before opening the stream again after it failed. Bridge answers 404 until it has the project. */
  retryMs?: number;
};

/**
 * Turns Bridge's `/sources/{id}.mjpeg` into a `MediaStream`, so the editor draws a Bridge
 * source through the same path as a source the browser captured itself.
 *
 * An `<img>` receives the multipart stream. A canvas copies its current picture and
 * `captureStream` hands the canvas out as a video track.
 */
export function createBridgeScreenStream(options: Options): BridgeScreenStream {
  const fps = options.fps ?? BRIDGE_PREVIEW_FPS;
  const retryMs = options.retryMs ?? 1500;
  const image = new Image();
  // Bridge is another origin. Without this the canvas is tainted and `captureStream` stays empty.
  // Bridge answers with `Access-Control-Allow-Origin` for the origins it trusts.
  image.crossOrigin = 'anonymous';
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 9;
  const context = canvas.getContext('2d');
  // Without a rate the track carries every change of the canvas, with no wait of its own.
  const stream = canvas.captureStream();
  // The canvas looks for a new picture twice as often as Bridge sends one, so a frame waits
  // at most half a Bridge period before the editor sees it.
  const drawEvery = 1000 / (fps * 2);

  let disposed = false;
  let attempt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let frameRequest = 0;
  let lastDrawn = 0;

  const open = () => {
    image.src = options.url(attempt);
  };
  image.onerror = () => {
    if (disposed) {
      return;
    }
    retryTimer = setTimeout(() => {
      attempt += 1;
      open();
    }, retryMs);
  };

  const draw = (now: number) => {
    if (disposed) {
      return;
    }
    frameRequest = requestAnimationFrame(draw);
    if (!context || now - lastDrawn < drawEvery || image.naturalWidth === 0) {
      return;
    }
    lastDrawn = now;
    if (canvas.width !== image.naturalWidth || canvas.height !== image.naturalHeight) {
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
    }
    context.drawImage(image, 0, 0);
  };

  const dispose = () => {
    if (disposed) {
      return;
    }
    disposed = true;
    cancelAnimationFrame(frameRequest);
    if (retryTimer) {
      clearTimeout(retryTimer);
    }
    image.onerror = null;
    // Dropping the address closes the connection, and Bridge lets the capture go.
    image.removeAttribute('src');
    for (const track of stream.getTracks()) {
      track.stop();
    }
  };

  for (const track of stream.getVideoTracks()) {
    const stop = track.stop.bind(track);
    track.stop = () => {
      dispose();
      stop();
    };
  }

  open();
  frameRequest = requestAnimationFrame(draw);
  return { stream, dispose };
}
