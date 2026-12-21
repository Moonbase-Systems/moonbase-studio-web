import { describe, expect, it } from 'vitest';

import type { BridgeHello, Device } from '../models/bridge/contract.generated';
import { createValidProject } from '../test-utils/project-fixtures';
import {
  autoSetupAvailability,
  autoSetupChanges,
  autoSetupRecordingActive,
  autoSetupStepCount,
  autoSetupStepNumber,
  defaultAnswers,
  measureBlockedBy,
  parseUploadMbps,
  proposalRows,
  recommendationInput,
  showsFitReason,
  uploadAnswered,
} from './auto-setup';
import { recommendStream } from './stream-recommendation';

const SECRET = 'live_sentinel_key_98765';
const SECRET_URL = 'rtmp://secret-host.example/app';

const project = () => {
  const value = createValidProject();
  value.settings.output = {
    destination: { service: 'twitch', url: SECRET_URL, streamKey: SECRET },
    audio: { bitrateKbps: 192 },
  };
  return value;
};

const hello = {
  capabilities: {
    encoders: [
      { id: 'h264_nvenc', name: 'NVIDIA', hardware: true },
      { id: 'libx264', name: 'x264', hardware: false },
    ],
    features: [],
    renderer: { adapter: 'GPU', backend: 'dx12', software: false },
  },
} as unknown as BridgeHello;

const devices = [
  { id: 'd1', kind: 'display', name: 'Main', isDefault: true, video: { width: 3840, height: 2160 } },
  { id: 'c1', kind: 'camera', name: 'Cam', isDefault: false },
] as unknown as Device[];

const answers = { ...defaultAnswers(project()), uploadText: '20' };

describe('autoSetupAvailability', () => {
  const ok = { hasProject: true, session: 'ready' as const, recordingActive: false };

  it('allows applying when nothing is live', () => {
    expect(autoSetupAvailability(ok)).toEqual({ canApply: true, reason: null });
    expect(autoSetupAvailability({ ...ok, session: null })).toEqual({ canApply: true, reason: null });
  });

  it('blocks without a project, while live or stopping, and while recording', () => {
    expect(autoSetupAvailability({ ...ok, hasProject: false })).toEqual({ canApply: false, reason: 'no_project' });
    expect(autoSetupAvailability({ ...ok, session: 'running' })).toEqual({ canApply: false, reason: 'live' });
    expect(autoSetupAvailability({ ...ok, session: 'stopping' })).toEqual({ canApply: false, reason: 'live' });
    expect(autoSetupAvailability({ ...ok, recordingActive: true })).toEqual({ canApply: false, reason: 'recording' });
  });
});

describe('recording counts for the setup', () => {
  it('counts the browser recorder while it holds the frame', () => {
    for (const state of ['preparing', 'recording', 'paused', 'finalizing']) {
      expect(autoSetupRecordingActive(state, null), state).toBe(true);
    }
    expect(autoSetupRecordingActive('idle', null)).toBe(false);
    expect(autoSetupRecordingActive('error', null)).toBe(false);
  });

  it('counts a Bridge recording while its file is open, also when the stream is off', () => {
    for (const state of ['starting', 'recording', 'stopping'] as const) {
      expect(autoSetupRecordingActive('idle', { state }), state).toBe(true);
    }
    expect(autoSetupRecordingActive('idle', { state: 'idle' })).toBe(false);
    expect(autoSetupRecordingActive('idle', { state: 'error' })).toBe(false);
  });
});

describe('upload answer', () => {
  it('parses a speed with a comma or a dot and refuses the rest', () => {
    expect(parseUploadMbps('12,5')).toBe(12.5);
    expect(parseUploadMbps(' 20 ')).toBe(20);
    for (const bad of ['', '0', '-3', 'abc', '1e9']) {
      expect(parseUploadMbps(bad), bad).toBeNull();
    }
  });

  it('counts "I don\'t know" as an answer', () => {
    expect(uploadAnswered({ ...answers, uploadText: '' })).toBe(false);
    expect(uploadAnswered({ ...answers, uploadText: '', uploadUnknown: true })).toBe(true);
    expect(uploadAnswered(answers)).toBe(true);
  });

  it('prefills the service from the document', () => {
    expect(defaultAnswers(project()).service).toBe('twitch');
    expect(defaultAnswers(null).service).toBe('custom');
  });
});

describe('recommendationInput', () => {
  it('reads the frame, audio, encoders, renderer and displays', () => {
    const input = recommendationInput({
      project: project(),
      hello,
      devices,
      answers,
      benchmark: null,
      logicalCores: 12,
    });
    expect(input.frame).toEqual({ width: 1920, height: 1080 });
    expect(input.audioBitrateKbps).toBe(192);
    expect(input.encoders).toEqual([
      { id: 'h264_nvenc', hardware: true },
      { id: 'libx264', hardware: false },
    ]);
    expect(input.displays).toEqual([{ width: 3840, height: 2160 }]);
    expect(input.uploadMbps).toBe(20);
    expect(input.logicalCores).toBe(12);
  });

  it('works without Bridge', () => {
    const input = recommendationInput({
      project: project(),
      hello: null,
      devices: [],
      answers: { ...answers, uploadUnknown: true },
      benchmark: null,
      logicalCores: null,
    });
    expect(input.encoders).toEqual([]);
    expect(input.uploadMbps).toBeNull();
    expect(recommendStream(input).encoderId).toBeNull();
  });

  it('does not carry the stream key or the address', () => {
    const input = recommendationInput({
      project: project(),
      hello,
      devices,
      answers,
      benchmark: null,
      logicalCores: 8,
    });
    const text = JSON.stringify(input);
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain(SECRET_URL);
    expect(text).not.toContain('secret-host');
    expect(JSON.stringify(recommendStream(input))).not.toContain(SECRET);
  });
});

describe('autoSetupChanges', () => {
  const recommend = (service: 'twitch' | 'youtube') =>
    recommendStream(
      recommendationInput({
        project: project(),
        hello,
        devices,
        answers: { ...answers, service, uploadText: '50' },
        benchmark: null,
        logicalCores: 8,
      }),
    );

  it('raises the capture rate for a 60 fps proposal', () => {
    const recommendation = recommend('twitch');
    expect(recommendation.frameRate).toBe(60);
    expect(autoSetupChanges(recommendation).captureFrameRate).toBe(60);
  });

  it('leaves the capture rate alone for 30 fps', () => {
    const recommendation = { ...recommend('twitch'), frameRate: 30 as const };
    expect(autoSetupChanges(recommendation).captureFrameRate).toBeNull();
  });

  it('carries video, encoder and audio', () => {
    const recommendation = recommend('youtube');
    const changes = autoSetupChanges(recommendation);
    expect(changes.video).toEqual({
      bitrateKbps: recommendation.bitrateKbps,
      encoder: recommendation.encoder,
      keyframeIntervalSec: 2,
    });
    expect(changes.audioBitrateKbps).toBe(160);
  });
});

describe('proposalRows', () => {
  it('lists current next to proposed', () => {
    const doc = project();
    const recommendation = recommendStream(
      recommendationInput({ project: doc, hello, devices, answers, benchmark: null, logicalCores: 8 }),
    );
    const rows = proposalRows(doc, recommendation);
    expect(rows.map((row) => row.id)).toEqual(['frame', 'frameRate', 'capture', 'bitrate', 'encoder', 'audio']);
    expect(rows[0]).toEqual({ id: 'frame', current: '1920×1080', proposed: '1920×1080' });
    expect(rows.find((row) => row.id === 'audio')).toMatchObject({ current: '192', proposed: '192' });
    expect(rows.find((row) => row.id === 'capture')?.proposed).toBe('60');
  });
});

describe('showsFitReason', () => {
  const recommend = (uploadText: string) =>
    recommendStream(
      recommendationInput({
        project: project(),
        hello,
        devices,
        answers: { ...answers, uploadText },
        benchmark: null,
        logicalCores: 8,
      }),
    );

  it('shows the reason when a target was picked', () => {
    expect(showsFitReason(recommend('50'))).toBe(true);
    expect(showsFitReason({ warnings: ['estimate', 'upload_unknown', 'software_encoder'] })).toBe(true);
  });

  it('hides it when nothing fitted', () => {
    expect(recommend('0.5').warnings).toContain('link_too_slow');
    expect(showsFitReason(recommend('0.5'))).toBe(false);
    expect(showsFitReason({ warnings: ['computer_too_slow'] })).toBe(false);
  });
});

describe('step counter', () => {
  it('counts three steps with the measurement and two without, and ends on the result', () => {
    expect([1, 2, 3].map((n) => n === autoSetupStepCount(true))).toEqual([false, false, true]);
    expect(autoSetupStepCount(false)).toBe(2);
    expect(['questions', 'measure', 'result'].map((step) => autoSetupStepNumber(step as 'questions', true))).toEqual([
      1, 2, 3,
    ]);
    expect(['questions', 'result'].map((step) => autoSetupStepNumber(step as 'questions', false))).toEqual([1, 2]);
  });
});

describe('measureBlockedBy', () => {
  it('is blocked by a stream or a Bridge recording, not by a browser recording or an idle session', () => {
    expect(measureBlockedBy('running', null)).toBe('stream');
    expect(measureBlockedBy('stopping', null)).toBe('stream');
    expect(measureBlockedBy('ready', { state: 'recording' })).toBe('recording');
    expect(measureBlockedBy('ready', { state: 'stopping' })).toBe('recording');
    expect(measureBlockedBy('ready', { state: 'error' })).toBeNull();
    expect(measureBlockedBy('ready', { state: 'idle' })).toBeNull();
    expect(measureBlockedBy(null, null)).toBeNull();
  });
});
