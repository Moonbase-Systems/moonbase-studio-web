import { describe, expect, it } from 'vitest';

import { DEFAULT_STREAM_AUDIO } from '../../models/stream-output.domain';
import { parseProjectFile, toProjectFile } from '../../serialization/project-file';
import { createSessionWithProject } from '../../test-utils/studio-session-fixtures';
import { updateStreamOutput } from './project-commands';

describe('updateStreamOutput', () => {
  it('sets the destination and fills the rest from defaults', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1']);
    const result = updateStreamOutput(
      session,
      { destination: { service: 'youtube', url: 'rtmp://a.rtmp.youtube.com/live2', streamKey: 'abc' } },
      ctx,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const output = result.value.project?.settings.output;
    expect(output?.destination).toEqual({
      service: 'youtube',
      url: 'rtmp://a.rtmp.youtube.com/live2',
      streamKey: 'abc',
    });
    expect(output?.video).toBeUndefined();
    expect(result.value.isDirty).toBe(true);
  });

  it('merges a partial edit onto the current values', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1']);
    const first = updateStreamOutput(session, { video: { bitrateKbps: 6000 } }, ctx);
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }
    const second = updateStreamOutput(
      first.value,
      { video: { encoder: 'h264_amf' }, audio: { bitrateKbps: 128 } },
      ctx,
    );
    expect(second.ok).toBe(true);
    if (!second.ok) {
      return;
    }
    expect(second.value.project?.settings.output.video).toEqual({
      bitrateKbps: 6000,
      encoder: 'h264_amf',
      keyframeIntervalSec: 2,
    });
    expect(second.value.project?.settings.output.audio).toEqual({ bitrateKbps: 128 });
  });

  it('rejects numbers outside the limits', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1']);
    expect(updateStreamOutput(session, { video: { bitrateKbps: 0 } }, ctx).ok).toBe(false);
    expect(updateStreamOutput(session, { video: { keyframeIntervalSec: 60 } }, ctx).ok).toBe(false);
    expect(updateStreamOutput(session, { audio: { bitrateKbps: 1.5 } }, ctx).ok).toBe(false);
  });

  it('an edit that changes nothing leaves the session as it was', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1']);
    const result = updateStreamOutput(session, { audio: { bitrateKbps: DEFAULT_STREAM_AUDIO.bitrateKbps } }, ctx);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.project?.settings.output.audio).toEqual(DEFAULT_STREAM_AUDIO);
    }
    const again = result.ok ? updateStreamOutput(result.value, { audio: { bitrateKbps: 160 } }, ctx) : null;
    expect(again?.ok && result.ok && again.value === result.value).toBe(true);
  });

  it('survives a save and load', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1']);
    const result = updateStreamOutput(
      session,
      {
        destination: { service: 'custom', url: 'rtmp://127.0.0.1:1935/live', streamKey: 'moonbase' },
        video: { bitrateKbps: 3000 },
      },
      ctx,
    );
    expect(result.ok).toBe(true);
    if (!result.ok || !result.value.project) {
      return;
    }
    const parsed = parseProjectFile(JSON.parse(JSON.stringify(toProjectFile(result.value.project))));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.project.settings.output.destination?.streamKey).toBe('moonbase');
      expect(parsed.project.settings.output.video?.bitrateKbps).toBe(3000);
    }
  });
});
