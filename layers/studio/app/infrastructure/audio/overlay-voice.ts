import { dbToGain } from '../../models/audio.domain';

export const OVERLAY_GAIN_RAMP_SEC = 0.02;

export type OverlayGainParam = {
  value: number;
  cancelScheduledValues: (time: number) => void;
  setValueAtTime: (value: number, time: number) => void;
  linearRampToValueAtTime: (value: number, time: number) => void;
};

export type OverlayVoiceSource = {
  buffer: unknown;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  playbackRate: { value: number };
  connect: (node: OverlayVoiceGain) => void;
  disconnect: () => void;
  start: (when: number, offset: number, duration?: number) => void;
  stop: () => void;
  onended: (() => void) | null;
};

export type OverlayVoiceGain = {
  gain: OverlayGainParam;
  connect: (node: unknown) => void;
  disconnect: () => void;
};

const bufferDuration = (buffer: unknown): number => {
  const duration = (buffer as { duration?: unknown } | null)?.duration;
  return typeof duration === 'number' && Number.isFinite(duration) && duration > 0 ? duration : 0;
};

export const rampOverlayGain = (param: OverlayGainParam, value: number, now: number): void => {
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(value, now + OVERLAY_GAIN_RAMP_SEC);
};

/**
 * One buffer source into the overlay sum. Stop and the natural end both disconnect the nodes.
 * `source.stop()` is what fires `onended` for a voice that was started.
 */
export const attachOverlayVoice = (input: {
  source: OverlayVoiceSource;
  gain: OverlayVoiceGain;
  destination: unknown;
  buffer: unknown;
  volumeDb: number;
  muted: boolean;
  loop: boolean;
  playbackRate: number;
  startTimeSec: number;
  endTimeSec?: number;
  now: number;
  onEnded: () => void;
}): { stop: () => void } => {
  const { source, gain } = input;
  source.buffer = input.buffer;
  source.loop = input.loop;
  source.playbackRate.value = input.playbackRate;
  // An end at or before the start is ignored, as Bridge does: the sound plays to the end of the file.
  const end = input.endTimeSec !== undefined && input.endTimeSec > input.startTimeSec ? input.endTimeSec : undefined;
  if (input.loop) {
    // The loop returns to `startTimeSec`. A `loopEnd` of 0 would mean the whole buffer from 0.
    source.loopStart = input.startTimeSec;
    source.loopEnd = end ?? bufferDuration(input.buffer);
  }
  gain.gain.setValueAtTime(input.muted ? 0 : dbToGain(input.volumeDb), input.now);
  source.connect(gain);
  gain.connect(input.destination);

  let closed = false;
  const finish = () => {
    if (closed) {
      return;
    }
    closed = true;
    source.disconnect();
    gain.disconnect();
    input.onEnded();
  };
  source.onended = finish;

  // A looping voice has no duration: it would stop the loop after one pass.
  if (!input.loop && end !== undefined) {
    source.start(input.now, input.startTimeSec, end - input.startTimeSec);
  } else {
    source.start(input.now, input.startTimeSec);
  }

  return {
    stop: () => {
      if (closed) {
        return;
      }
      closed = true;
      source.disconnect();
      gain.disconnect();
      try {
        source.stop();
      } catch {
        // The node can already be stopped when the session and the engine both shut down.
      }
      input.onEnded();
    },
  };
};
