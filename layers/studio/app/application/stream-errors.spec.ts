import { describe, expect, it } from 'vitest';

import { rtmpFailure } from './stream-errors';

describe('rtmp failure', () => {
  it('reads the reason and encoder', () => {
    expect(
      rtmpFailure({
        code: 'output_failed',
        message: 'ffmpeg exited',
        details: { reason: 'encoder_failed', encoder: 'h264_nvenc' },
      }),
    ).toEqual({ reason: 'encoder_failed', encoder: 'h264_nvenc' });
  });

  it('treats an unknown or missing reason as unknown', () => {
    expect(rtmpFailure({ code: 'output_failed', message: 'x', details: { reason: 'solar_flare' } })?.reason).toBe(
      'unknown',
    );
    expect(rtmpFailure({ code: 'internal', message: 'x' })?.reason).toBe('unknown');
    expect(rtmpFailure(null)).toBeNull();
  });
});
