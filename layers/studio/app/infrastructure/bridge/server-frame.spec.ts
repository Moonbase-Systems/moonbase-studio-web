import { describe, expect, it } from 'vitest';

import { ack, bridgeHello, errorInvalidFrame, health, sessionState } from '../../models/bridge/examples.generated';
import { parseHealthResponse, parseServerFrame } from './server-frame';

describe('parseServerFrame', () => {
  it('reads the committed examples', () => {
    for (const frame of [ack, bridgeHello, errorInvalidFrame, sessionState]) {
      expect(parseServerFrame(JSON.stringify(frame))).toEqual(frame);
    }
  });

  it('keeps unknown event types for the caller to ignore', () => {
    expect(parseServerFrame('{"type":"program.preview","payload":{}}')).toEqual({
      type: 'program.preview',
      payload: {},
    });
  });

  it('rejects bytes that are not a frame', () => {
    for (const text of [
      'not json',
      '[]',
      '{"type":"ack"}',
      '{"payload":{}}',
      '{"type":"ack","payload":{}}',
      '{"type":"ack","id":7,"payload":{}}',
      '{"type":"error","payload":{"message":"x"}}',
      '{"type":"bridge.hello","payload":{"bridgeVersion":"1.0.0","contract":{"major":"1","minor":0}}}',
    ]) {
      expect(parseServerFrame(text), text).toBeNull();
    }
  });
});

describe('parseHealthResponse', () => {
  it('reads the committed example and rejects other bodies', () => {
    expect(parseHealthResponse(health)).toEqual(health);
    expect(parseHealthResponse({ ...health, contract: { major: 1 } })).toBeNull();
    expect(parseHealthResponse('ok')).toBeNull();
  });
});
