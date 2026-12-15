import { describe, expect, it } from 'vitest';

import type { AudioChannel } from '../models/audio.domain';
import type { SourceError } from '../models/bridge/contract.generated';
import { type AudioSource, BROWSER_TAB_AUDIO_DEVICE_ID, type Source } from '../models/source.domain';
import { bridgeAudioIssue, bridgeMicrophoneStatus } from './bridge-audio-source';

const source = (deviceId: string, id = 'source'): AudioSource => ({ id, name: 'Mic', type: 'audio', deviceId });
const error = (code: string, sourceId = 'source'): SourceError => ({ sourceId, code, message: 'text' });

describe('bridgeAudioIssue', () => {
  it('names each code Bridge sends for audio', () => {
    const mic = source('mic-1');
    expect(bridgeAudioIssue(mic, error('device_lost'))).toBe('lost');
    expect(bridgeAudioIssue(mic, error('device_busy'))).toBe('busy');
    expect(bridgeAudioIssue(mic, error('permission_denied'))).toBe('denied');
    expect(bridgeAudioIssue(mic, error('asset_missing'))).toBe('fileMissing');
    expect(bridgeAudioIssue(mic, error('decode_failed'))).toBe('fileBroken');
  });

  it('tells the three kinds of unsupported source apart by their device id', () => {
    expect(bridgeAudioIssue(source('system'), error('unsupported'))).toBe('system');
    expect(bridgeAudioIssue(source(BROWSER_TAB_AUDIO_DEVICE_ID), error('unsupported'))).toBe('tab');
    expect(bridgeAudioIssue(source('mic-1'), error('unsupported'))).toBe('unsupported');
  });

  it('says a system source Bridge cannot capture is a failure of the whole channel', () => {
    const system = source('system');
    expect(bridgeAudioIssue(system, error('device_lost'))).toBe('systemFailed');
    expect(bridgeAudioIssue(system, error('something_new'))).toBe('systemFailed');
    expect(bridgeAudioIssue(system, error('unsupported'))).toBe('system');
    expect(bridgeAudioIssue(system, error('device_busy'))).toBe('busy');
    expect(bridgeAudioIssue(source('mic-1'), error('device_lost'))).toBe('lost');
  });

  it('calls a code it does not know a failure, and no error nothing', () => {
    expect(bridgeAudioIssue(source('mic-1'), error('something_new'))).toBe('failed');
    expect(bridgeAudioIssue(source('mic-1'), undefined)).toBeNull();
  });
});

describe('bridgeMicrophoneStatus', () => {
  const sources: Source[] = [source('mic-1', 'a'), source('mic-2', 'b'), source('mic-3', 'unused')];
  const channels = [
    { id: 'ch-a', sourceIds: ['a'] },
    { id: 'ch-b', sourceIds: ['b'] },
  ] as AudioChannel[];
  const status = (deviceId: string, errors: Record<string, SourceError> = {}) =>
    bridgeMicrophoneStatus({ deviceId, sources, channels, errors });

  it('is active for a microphone a channel uses and Bridge has no error for', () => {
    expect(status('mic-1')).toBe('active');
  });

  it('is disconnected for a lost device and a start error for any other error', () => {
    expect(status('mic-1', { a: error('device_lost', 'a') })).toBe('disconnected');
    expect(status('mic-2', { b: error('device_busy', 'b') })).toBe('start-error');
    expect(status('mic-2', { a: error('device_lost', 'a') })).toBe('active');
  });

  it('is available for a source outside every channel and for a device no source names', () => {
    expect(status('mic-3', { unused: error('device_lost', 'unused') })).toBe('available');
    expect(status('mic-9')).toBe('available');
  });
});
