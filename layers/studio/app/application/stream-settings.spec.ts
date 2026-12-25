import { describe, expect, it } from 'vitest';

import { DEFAULT_STREAM_AUDIO, DEFAULT_STREAM_VIDEO } from '../models/stream-output.domain';
import { resolveStreamSettings, streamKeyMissing, streamSettingsIssue } from './stream-settings';

describe('stream settings', () => {
  it('fills missing parts with the Bridge defaults', () => {
    const resolved = resolveStreamSettings({});
    expect(resolved.video).toEqual(DEFAULT_STREAM_VIDEO);
    expect(resolved.audio).toEqual(DEFAULT_STREAM_AUDIO);
    expect(resolved.destination).toEqual({ service: 'custom', url: '', streamKey: '' });
  });

  it('keeps what the document sets', () => {
    const resolved = resolveStreamSettings({
      video: { bitrateKbps: 6000, encoder: 'h264_amf', keyframeIntervalSec: 2 },
    });
    expect(resolved.video.bitrateKbps).toBe(6000);
    expect(resolved.video.encoder).toBe('h264_amf');
  });

  it.each([
    [undefined, 'missing_destination'],
    [{}, 'missing_destination'],
    [{ destination: { service: 'custom', url: '  ', streamKey: '' } }, 'missing_url'],
    [{ destination: { service: 'custom', url: 'http://example.com/live', streamKey: '' } }, 'bad_scheme'],
    [{ destination: { service: 'custom', url: 'rtmp://', streamKey: '' } }, 'bad_scheme'],
    [{ destination: { service: 'youtube', url: 'rtmp://a.rtmp.youtube.com/live2/', streamKey: 'k' } }, null],
    [{ destination: { service: 'custom', url: 'RTMPS://ingest.example/app', streamKey: '' } }, null],
  ] as const)('%j → %s', (output, issue) => {
    expect(streamSettingsIssue(output)).toBe(issue);
  });
});

describe('streamKeyMissing', () => {
  const destination = { service: 'youtube' as const, url: 'rtmp://a.rtmp.youtube.com/live2', streamKey: '' };

  it('is true only for an address without a key', () => {
    expect(streamKeyMissing({ destination })).toBe(true);
    expect(streamKeyMissing({ destination: { ...destination, streamKey: 'abc' } })).toBe(false);
    expect(streamKeyMissing({ destination: { ...destination, url: ' ' } })).toBe(false);
    expect(streamKeyMissing(undefined)).toBe(false);
  });
});
