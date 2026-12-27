import { describe, expect, it } from 'vitest';

import {
  ack,
  bridgeHello,
  directorModulesState,
  directorModulesStateFailed,
  directorModulesStateVersions,
  directorState,
  directorStateFailed,
  errorInvalidFrame,
  health,
  hotkeysState,
  hotkeysStateDefault,
  hotkeysStateSystemKeys,
  sessionState,
} from '../../models/bridge/examples.generated';
import { parseHealthResponse, parseServerFrame } from './server-frame';

describe('parseServerFrame', () => {
  it('reads the committed examples', () => {
    for (const frame of [
      ack,
      bridgeHello,
      directorModulesState,
      directorModulesStateFailed,
      directorModulesStateVersions,
      directorState,
      directorStateFailed,
      errorInvalidFrame,
      hotkeysState,
      hotkeysStateDefault,
      hotkeysStateSystemKeys,
      sessionState,
    ]) {
      expect(parseServerFrame(JSON.stringify(frame))).toEqual(frame);
    }
  });

  it('refuses a director.modules.state that is not a list of packages', () => {
    for (const payload of [{}, { modules: 1 }, { modules: [{ id: 'face', state: 'ready' }] }, { modules: [1] }]) {
      expect(parseServerFrame(JSON.stringify({ type: 'director.modules.state', payload }))).toBeNull();
    }
  });

  it('refuses a director.modules.state with malformed versions', () => {
    const offered = [{ version: '158.0.7', sizeBytes: 1, installed: true }];
    const frame = (versions: unknown, version: unknown = '158.0.7') =>
      JSON.stringify({
        type: 'director.modules.state',
        payload: { modules: [{ id: 'browser', version, state: 'ready', sizeBytes: 1, signals: [], versions }] },
      });
    for (const versions of [
      undefined,
      null,
      { offered },
      { chosen: null, offered: [], next: null, notice: null },
      // A state or a code of a newer Bridge is text like any other.
      { offered, next: { version: '159.0.3', state: 'paused' }, notice: { code: 'new', version: '1' } },
    ]) {
      expect(parseServerFrame(frame(versions))).not.toBeNull();
    }
    for (const versions of [
      1,
      [],
      {},
      { offered: 1 },
      { offered: [1] },
      { offered: [{ version: 158, sizeBytes: 1, installed: true }] },
      { offered: [{ version: '158.0.7', sizeBytes: '1', installed: true }] },
      { offered: [{ version: '158.0.7', sizeBytes: 1 }] },
      { chosen: 158, offered },
      { offered, next: { version: '159.0.3' } },
      { offered, next: { state: 'waiting' } },
      { offered, next: { version: '159.0.3', state: 'downloading', progress: 'half' } },
      { offered, next: { version: '159.0.3', state: 'failed', error: 'network' } },
      { offered, notice: { code: 'withdrawn' } },
      { offered, notice: 'withdrawn' },
    ]) {
      expect(parseServerFrame(frame(versions)), JSON.stringify(versions)).toBeNull();
    }
    expect(parseServerFrame(frame({ offered }, 158))).toBeNull();
  });

  it('reads the keys the system assigned only as text', () => {
    const binding = { action: 'scene.1', keys: { modifiers: ['ctrl'], code: 'Digit1' }, registered: true };
    const frame = (systemKeys: unknown) =>
      JSON.stringify({ type: 'hotkeys.state', payload: { enabled: true, bindings: [{ ...binding, systemKeys }] } });
    expect(parseServerFrame(frame('Meta+1'))).not.toBeNull();
    expect(parseServerFrame(frame(5))).toBeNull();
  });

  it('refuses a hotkeys.state that is not a switch and a list of keys', () => {
    const keys = { modifiers: ['ctrl'], code: 'Digit1' };
    for (const payload of [
      {},
      { enabled: 'yes', bindings: [] },
      { enabled: true, bindings: [1] },
      { enabled: true, bindings: [{ action: 'scene.1', keys }] },
      { enabled: true, bindings: [{ action: 'scene.1', keys: { modifiers: [1], code: 'Digit1' }, registered: true }] },
      { enabled: true, bindings: [{ action: 'scene.1', keys: { modifiers: [] }, registered: true }] },
    ]) {
      expect(parseServerFrame(JSON.stringify({ type: 'hotkeys.state', payload }))).toBeNull();
    }
  });

  it('keeps unknown event types for the caller to ignore', () => {
    expect(parseServerFrame('{"type":"program.preview","payload":{}}')).toEqual({
      type: 'program.preview',
      payload: {},
    });
  });

  it('reads a director.state without failed and decision, and a null person', () => {
    const bare = { type: 'director.state', payload: { mode: 'auto', signals: [], scores: [] } };
    expect(parseServerFrame(JSON.stringify(bare))).toEqual(bare);
    const nullPerson = {
      type: 'director.state',
      payload: {
        mode: 'auto',
        signals: [],
        scores: [],
        decision: { sceneId: 's', at: 't', reason: { code: 'speaker', personId: null, cameraId: null } },
      },
    };
    expect(parseServerFrame(JSON.stringify(nullPerson))).toEqual(nullPerson);
  });

  it('rejects a director.state the bar cannot read', () => {
    const base = { mode: 'auto', signals: [], scores: [] };
    for (const payload of [
      { ...base, mode: 'auto_pilot' },
      { ...base, scores: [{ sceneId: 's', score: 'x', contributions: [] }] },
      { ...base, signals: {} },
      { ...base, decision: { sceneId: 's', at: 't', reason: {} } },
    ]) {
      expect(parseServerFrame(JSON.stringify({ type: 'director.state', payload }))).toBeNull();
    }
  });

  it('reads paused as a boolean and refuses anything else', () => {
    const base = { mode: 'auto', signals: [], scores: [] };
    const frame = (payload: object) => parseServerFrame(JSON.stringify({ type: 'director.state', payload }));
    expect(frame({ ...base, paused: true })).not.toBeNull();
    expect(frame(base)).not.toBeNull();
    expect(frame({ ...base, paused: 'yes' })).toBeNull();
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
