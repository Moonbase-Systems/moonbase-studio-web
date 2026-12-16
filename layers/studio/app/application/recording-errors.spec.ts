import { describe, expect, it } from 'vitest';

import { recordingStateError } from '../models/bridge/examples.generated';
import { gigabytes, RECORDING_FAILURE_REASONS, recordingCommandFailure, recordingFailure } from './recording-errors';

describe('recording failures', () => {
  it('reads the reason, the encoder and the free space from the error', () => {
    expect(recordingFailure(recordingStateError.payload.error)).toEqual({
      reason: 'disk_low',
      encoder: 'libx264',
      freeBytes: 805_306_368,
    });
  });

  it('knows every reason of the contract', () => {
    for (const reason of RECORDING_FAILURE_REASONS) {
      const failure = recordingFailure({ code: 'recording_failed', message: 'x', details: { reason } });
      expect(failure?.reason).toBe(reason);
    }
  });

  it('gives an unknown or missing reason a general failure', () => {
    expect(
      recordingFailure({ code: 'recording_failed', message: 'x', details: { reason: 'from_the_future' } }),
    ).toEqual({ reason: 'unknown', encoder: null, freeBytes: null });
    expect(recordingFailure({ code: 'recording_failed', message: 'x' })?.reason).toBe('unknown');
    expect(recordingFailure(null)).toBeNull();
    expect(recordingFailure(undefined)).toBeNull();
  });

  it('ignores details of the wrong type', () => {
    const failure = recordingFailure({
      code: 'recording_failed',
      message: 'x',
      details: { reason: 'encoder_failed', encoder: 5, freeBytes: 'lots' },
    });
    expect(failure).toEqual({ reason: 'encoder_failed', encoder: null, freeBytes: null });
  });

  it('explains a refused command', () => {
    expect(
      recordingCommandFailure({
        kind: 'rejected',
        code: 'recording_failed',
        message: 'x',
        details: { reason: 'profile_invalid', field: 'width' },
      }).reason,
    ).toBe('profile_invalid');
    expect(recordingCommandFailure({ kind: 'rejected', code: 'invalid_state', message: 'x' }).reason).toBe('busy');
    expect(recordingCommandFailure({ kind: 'rejected', code: 'not_supported', message: 'x' }).reason).toBe('unknown');
    expect(recordingCommandFailure({ kind: 'timeout' }).reason).toBe('no_answer');
    expect(recordingCommandFailure({ kind: 'not-connected' }).reason).toBe('no_answer');
  });

  it('rounds gigabytes to one decimal', () => {
    expect(gigabytes(805_306_368)).toBe(0.8);
    expect(gigabytes(1.5 * 1024 ** 3)).toBe(1.5);
  });
});
