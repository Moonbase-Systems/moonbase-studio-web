import { ref } from 'vue';

const streams = new Map<string, MediaStream>();
let activeConstraints: MediaTrackConstraints | null = null;
let heldFrameRate = 30;

/** The capture clock new streams ask for. The project sets this; it is not the program rate. */
export function noteScreenCaptureFrameRate(rate: number): void {
  if (rate > 0) {
    heldFrameRate = rate;
  }
}
export const screenStreamRevision = ref(0);

const touchStreams = (): void => {
  screenStreamRevision.value += 1;
};

const applyToStream = async (stream: MediaStream, constraints: MediaTrackConstraints): Promise<void> => {
  await Promise.all(
    stream
      .getVideoTracks()
      .filter((track) => track.readyState === 'live')
      .map((track) => track.applyConstraints(constraints).catch(() => undefined)),
  );
};

export function holdScreenPreviewStream(sourceId: string, stream: MediaStream) {
  const previous = streams.get(sourceId);
  if (previous && previous !== stream) {
    for (const track of previous.getTracks()) {
      track.stop();
    }
  }
  streams.set(sourceId, stream);
  touchStreams();
  for (const track of stream.getVideoTracks()) {
    track.addEventListener('ended', () => {
      if (streams.get(sourceId) !== stream) {
        return;
      }
      streams.delete(sourceId);
      touchStreams();
    });
  }
  // Prefer a steady frame rate so Chromium's WGC 0 Hz path does not leave the track silent after a
  // minimise/restore. `getDisplayMedia` itself rejects `min`/`exact`; `applyConstraints` accepts ideal.
  void Promise.all(
    stream
      .getVideoTracks()
      .map((track) =>
        track.applyConstraints({ frameRate: { ideal: heldFrameRate, max: heldFrameRate } }).catch(() => undefined),
      ),
  );
  if (activeConstraints) {
    void applyToStream(stream, activeConstraints);
  }
}

/** Stops and forgets the capture held for `sourceId`. */
export function releaseScreenPreviewStream(sourceId: string): void {
  const stream = streams.get(sourceId);
  if (!stream) {
    return;
  }
  streams.delete(sourceId);
  for (const track of stream.getTracks()) {
    track.stop();
  }
  touchStreams();
}

export function peekScreenPreviewStream(sourceId: string) {
  return streams.get(sourceId);
}

/** Resizes every held capture; new captures pick up the same bounds when they are held. */
export async function applyScreenCaptureConstraints(constraints: MediaTrackConstraints): Promise<void> {
  activeConstraints = constraints;
  await Promise.all([...streams.values()].map((stream) => applyToStream(stream, constraints)));
}
