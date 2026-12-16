import { describe, expect, it } from 'vitest';

import { STREAM_LIMITS, type StreamService } from '../models/stream-output.domain';
import {
  type BenchmarkInput,
  passesSpeed,
  type Recommendation,
  type RecommendationInput,
  recommendStream,
  scaledFrame,
  speedAt,
  type SpeedSample,
} from './stream-recommendation';

const HW = { id: 'h264_nvenc', hardware: true };
const HW2 = { id: 'h264_amf', hardware: true };
const SW = { id: 'libx264', hardware: false };

const frame1080 = { width: 1920, height: 1080 };
const display4k = { width: 3840, height: 2160 };

const fast = (id: string, fps = 1000): { id: string; samples: SpeedSample[] } => ({
  id,
  samples: [{ width: 2560, height: 1440, fps }],
});

const benchmark = (renderFps: number, encoders: BenchmarkInput['encoders']): BenchmarkInput => ({
  render: [{ width: 2560, height: 1440, fps: renderFps }],
  encoders,
});

const base = (over: Partial<RecommendationInput> = {}): RecommendationInput => ({
  service: 'twitch',
  priority: 'detail',
  uploadMbps: 100,
  provenVideoKbps: null,
  frame: frame1080,
  audioBitrateKbps: 160,
  encoders: [HW, SW],
  rendererSoftware: false,
  displays: [display4k],
  logicalCores: 16,
  benchmark: benchmark(1000, [fast(HW.id), fast(SW.id)]),
  ...over,
});

const label = (r: Recommendation): string => `${r.height}p${r.frameRate}`;

describe('scaledFrame', () => {
  it('keeps a landscape ratio', () => {
    expect(scaledFrame({ width: 1920, height: 1080 }, 720)).toEqual({ width: 1280, height: 720 });
    expect(scaledFrame({ width: 1920, height: 1080 }, 1440)).toEqual({ width: 2560, height: 1440 });
  });

  it('turns portrait 1080x1920 into 720x1280', () => {
    expect(scaledFrame({ width: 1080, height: 1920 }, 720)).toEqual({ width: 720, height: 1280 });
  });

  it('keeps both sides even for 4:5', () => {
    for (const short of [720, 1080, 1440]) {
      const size = scaledFrame({ width: 1080, height: 1350 }, short);
      expect(size.width % 2).toBe(0);
      expect(size.height % 2).toBe(0);
    }
    expect(scaledFrame({ width: 1000, height: 1250 }, 720)).toEqual({ width: 720, height: 900 });
    expect(scaledFrame({ width: 1001, height: 1000 }, 720).width % 2).toBe(0);
  });
});

describe('speedAt', () => {
  const samples: SpeedSample[] = [
    { width: 1280, height: 720, fps: 400 },
    { width: 1920, height: 1080, fps: 200 },
  ];

  it('is null without samples', () => {
    expect(speedAt([], 1000)).toBeNull();
  });

  it('uses the highest fps among measurements that cover the pixels', () => {
    expect(speedAt(samples, 1280 * 720)).toBe(400);
    expect(speedAt(samples, 1600 * 900)).toBe(200);
  });

  it('scales the largest measurement by pixels when none covers', () => {
    expect(speedAt(samples, 1920 * 1080 * 2)).toBeCloseTo(100);
  });
});

describe('passesSpeed', () => {
  it('passes at exactly 1.5x and fails one fps less', () => {
    expect(passesSpeed(90, 90, 30, 1.5)).toBe(true);
    expect(passesSpeed(89, 90, 30, 1.5)).toBe(false);
    expect(passesSpeed(180, 180, 60, 1.5)).toBe(true);
    expect(passesSpeed(179, 180, 60, 1.5)).toBe(false);
  });

  it('passes at exactly 2.0x and fails one fps less', () => {
    expect(passesSpeed(120, 120, 30, 2)).toBe(true);
    expect(passesSpeed(119, 120, 30, 2)).toBe(false);
  });
});

describe('recommendStream ladders', () => {
  /** Render and one hardware encoder reach the same fps at each size. Combined they reach half. */
  const reach = (service: StreamService, priority: 'motion' | 'detail', fps: [number, number, number]): string => {
    const samples = (): SpeedSample[] => [
      { width: 2560, height: 1440, fps: fps[0] },
      { width: 1920, height: 1080, fps: fps[1] },
      { width: 1280, height: 720, fps: fps[2] },
    ];
    return label(
      recommendStream(
        base({
          service,
          priority,
          encoders: [HW],
          benchmark: { render: samples(), encoders: [{ id: HW.id, samples: samples() }] },
        }),
      ),
    );
  };

  it('walks every rung of the motion ladder on YouTube', () => {
    // 60 fps needs 180 at a size (1.5 x 60 x 2), 30 fps needs 90.
    expect(reach('youtube', 'motion', [180, 180, 180])).toBe('1440p60');
    expect(reach('youtube', 'motion', [100, 180, 180])).toBe('1080p60');
    expect(reach('youtube', 'motion', [100, 100, 180])).toBe('720p60');
    expect(reach('youtube', 'motion', [100, 100, 100])).toBe('1080p30');
    expect(reach('youtube', 'motion', [50, 50, 100])).toBe('720p30');
  });

  it('walks every rung of the detail ladder on YouTube, 1440p30 included', () => {
    expect(reach('youtube', 'detail', [180, 180, 180])).toBe('1440p60');
    expect(reach('youtube', 'detail', [100, 180, 180])).toBe('1440p30');
    expect(reach('youtube', 'detail', [50, 180, 180])).toBe('1080p60');
    expect(reach('youtube', 'detail', [50, 100, 180])).toBe('1080p30');
    expect(reach('youtube', 'detail', [50, 50, 180])).toBe('720p60');
    expect(reach('youtube', 'detail', [50, 50, 100])).toBe('720p30');
  });

  it('walks the rungs Twitch and a custom server offer, and skips 1440p', () => {
    for (const service of ['twitch', 'custom'] as const) {
      expect(reach(service, 'motion', [180, 180, 180])).toBe('1080p60');
      expect(reach(service, 'motion', [100, 100, 180])).toBe('720p60');
      expect(reach(service, 'motion', [100, 100, 100])).toBe('1080p30');
      expect(reach(service, 'motion', [50, 50, 100])).toBe('720p30');
      expect(reach(service, 'detail', [1000, 1000, 1000])).toBe('1080p60');
      expect(reach(service, 'detail', [100, 100, 180])).toBe('1080p30');
      expect(reach(service, 'detail', [50, 50, 180])).toBe('720p60');
    }
  });
});

describe('recommendStream rules', () => {
  it('applies margin 1.5 to hardware and 2.0 to software', () => {
    const at = (encoder: typeof HW, fps: number) =>
      recommendStream(
        base({
          service: 'twitch',
          priority: 'motion',
          encoders: [encoder],
          displays: [],
          benchmark: {
            render: [{ width: 1920, height: 1080, fps: fps }],
            encoders: [{ id: encoder.id, samples: [{ width: 1920, height: 1080, fps }] }],
          },
        }),
      );
    // r = e = fps gives fps / 2. 1080p30 needs 45 (hardware) or 60 (software).
    expect(label(at(HW, 90))).toBe('1080p30');
    expect(label(at(SW, 120))).toBe('1080p30');
    expect(label(at(SW, 118))).not.toBe('1080p30');
  });

  it('combines render and encode as a sum of times, not with min', () => {
    // min(100, 100) = 100 would pass 1080p60 at margin 1.5 (needs 90); the real combined speed is 50.
    const result = recommendStream(
      base({
        service: 'twitch',
        priority: 'motion',
        encoders: [HW],
        displays: [],
        benchmark: {
          render: [{ width: 1920, height: 1080, fps: 100 }],
          encoders: [{ id: HW.id, samples: [{ width: 1920, height: 1080, fps: 100 }] }],
        },
      }),
    );
    expect(label(result)).not.toBe('1080p60');
    expect(label(result)).toBe('1080p30');
  });

  it('is limited by the slower stage', () => {
    const result = recommendStream(
      base({
        service: 'twitch',
        priority: 'motion',
        encoders: [HW],
        displays: [],
        benchmark: {
          render: [{ width: 1920, height: 1080, fps: 40 }],
          encoders: [{ id: HW.id, samples: [{ width: 1920, height: 1080, fps: 10000 }] }],
        },
      }),
    );
    expect(label(result)).toBe('720p30');
  });

  it('picks software when the hardware encoder is too slow and software fast enough', () => {
    const result = recommendStream(
      base({
        service: 'twitch',
        priority: 'motion',
        encoders: [HW, SW],
        displays: [],
        benchmark: {
          render: [{ width: 1920, height: 1080, fps: 100000 }],
          encoders: [
            { id: HW.id, samples: [{ width: 1920, height: 1080, fps: 20 }] },
            { id: SW.id, samples: [{ width: 1920, height: 1080, fps: 200 }] },
          ],
        },
      }),
    );
    expect(result.encoderId).toBe(SW.id);
    expect(result.encoder).toBe(SW.id);
    expect(result.warnings).toContain('software_encoder');
  });

  it('prefers hardware over a software encoder that Bridge listed first', () => {
    const result = recommendStream(base({ encoders: [SW, HW] }));
    expect(result.encoderId).toBe(HW.id);
    expect(result.encoder).toBe(HW.id);
  });

  it('writes auto for the first encoder and the id for the second', () => {
    const slowFirst = (first: typeof HW, second: typeof HW, secondFps: number) =>
      recommendStream(
        base({
          service: 'twitch',
          priority: 'motion',
          encoders: [first, second],
          displays: [],
          benchmark: {
            render: [{ width: 1920, height: 1080, fps: 100000 }],
            encoders: [
              { id: first.id, samples: [{ width: 1920, height: 1080, fps: 10 }] },
              { id: second.id, samples: [{ width: 1920, height: 1080, fps: secondFps }] },
            ],
          },
        }),
      );
    expect(recommendStream(base({ encoders: [HW, HW2] })).encoder).toBe('auto');
    const second = slowFirst(HW, HW2, 1000);
    expect(second.encoderId).toBe(HW2.id);
    expect(second.encoder).toBe(HW2.id);
  });

  it('never gives Twitch or a custom server 1440p or more than 6000 kb/s', () => {
    for (const service of ['twitch', 'custom'] as const) {
      const result = recommendStream(base({ service, uploadMbps: 1000 }));
      expect(result.height).toBeLessThan(1440);
      expect(result.bitrateKbps).toBeLessThanOrEqual(6000);
    }
    expect(recommendStream(base({ service: 'youtube', uploadMbps: 1000 })).height).toBe(1440);
  });

  it('does not offer 1440p without a display that large or without a measurement', () => {
    const noDisplay = recommendStream(base({ service: 'youtube', displays: [{ width: 1920, height: 1080 }] }));
    expect(noDisplay.height).toBe(1080);
    const noBenchmark = recommendStream(base({ service: 'youtube', benchmark: null }));
    expect(noBenchmark.height).toBeLessThan(1440);
  });

  it('keeps the bitrate within what the link allows', () => {
    const result = recommendStream(base({ service: 'youtube', uploadMbps: 10 }));
    // 10 Mb/s -> 7000 - 160 = 6840 usable
    expect(result.bitrateKbps).toBeLessThanOrEqual(6840);
    expect(result.bitrateKbps % 100).toBe(0);
    expect(result.height).toBe(1080);
    expect(result.frameRate).toBe(60);
    expect(result.bitrateKbps).toBe(6800);
  });

  it('caps an unknown upload at 6000 and warns', () => {
    const result = recommendStream(base({ service: 'youtube', uploadMbps: null }));
    expect(result.bitrateKbps).toBeLessThanOrEqual(6000);
    expect(result.warnings).toContain('upload_unknown');
    expect(recommendStream(base({ uploadMbps: 50 })).warnings).not.toContain('upload_unknown');
  });

  it('uses a proven bitrate instead of the typed speed', () => {
    const result = recommendStream(base({ uploadMbps: 1, provenVideoKbps: 6000 }));
    expect(result.bitrateKbps).toBe(6000);
    expect(result.warnings).not.toContain('upload_unknown');
  });

  it('limits YouTube audio to 160 and leaves other services alone', () => {
    expect(recommendStream(base({ service: 'youtube', audioBitrateKbps: 320 })).audioBitrateKbps).toBe(160);
    expect(recommendStream(base({ service: 'twitch', audioBitrateKbps: 320 })).audioBitrateKbps).toBe(320);
  });

  it('keeps the frame ratio and a 2 s keyframe', () => {
    const result = recommendStream(
      base({
        frame: { width: 1080, height: 1920 },
        service: 'twitch',
        priority: 'motion',
        benchmark: benchmark(1000, [fast(HW.id, 1000)]),
      }),
    );
    expect(result.keyframeIntervalSec).toBe(2);
    expect(result.width * 16).toBe(result.height * 9);
  });

  it('falls back to 720p30 with a warning when the link is too slow, never below the limits', () => {
    const result = recommendStream(base({ uploadMbps: 0.1 }));
    expect(label(result)).toBe('720p30');
    expect(result.warnings).toContain('link_too_slow');
    expect(result.bitrateKbps).toBeGreaterThanOrEqual(STREAM_LIMITS.videoBitrateKbps.min);
    expect(result.bitrateKbps).toBeGreaterThanOrEqual(500);
  });

  it('falls back with a computer warning when no encoder is fast enough', () => {
    const result = recommendStream(
      base({
        benchmark: {
          render: [{ width: 1280, height: 720, fps: 5 }],
          encoders: [{ id: HW.id, samples: [{ width: 1280, height: 720, fps: 5 }] }],
        },
        encoders: [HW],
      }),
    );
    expect(label(result)).toBe('720p30');
    expect(result.warnings).toContain('computer_too_slow');
    expect(result.encoder).toBe('auto');
  });
});

describe('recommendStream without a measurement', () => {
  const estimate = (over: Partial<RecommendationInput>) => recommendStream(base({ benchmark: null, ...over }));

  it('says it is an estimate', () => {
    const result = estimate({});
    expect(result.basis).toBe('estimate');
    expect(result.warnings).toContain('estimate');
  });

  it('gives hardware 1080p60 at most', () => {
    expect(label(estimate({ priority: 'motion', encoders: [HW] }))).toBe('1080p60');
    expect(label(estimate({ priority: 'detail', encoders: [HW], service: 'youtube' }))).toBe('1080p60');
  });

  it('gives a software encoder 1080p30 with 8 threads and 720p30 with fewer', () => {
    expect(label(estimate({ encoders: [SW], logicalCores: 8 }))).toBe('1080p30');
    expect(label(estimate({ encoders: [SW], logicalCores: 7 }))).toBe('720p30');
    expect(label(estimate({ encoders: [SW], logicalCores: null }))).toBe('720p30');
  });

  it('gives a software renderer 720p30', () => {
    const result = estimate({ encoders: [HW], rendererSoftware: true });
    expect(label(result)).toBe('720p30');
    expect(result.warnings).toContain('software_renderer');
  });

  it('gives no Bridge 1080p30 with encoder auto', () => {
    const result = estimate({ encoders: [], service: 'youtube' });
    expect(label(result)).toBe('1080p30');
    expect(result.encoder).toBe('auto');
    expect(result.encoderId).toBeNull();
  });

  it('treats a benchmark without samples as no measurement', () => {
    expect(recommendStream(base({ benchmark: { render: [], encoders: [] } })).basis).toBe('estimate');
  });
});
