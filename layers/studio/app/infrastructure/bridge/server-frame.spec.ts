import { describe, expect, it } from 'vitest';

import {
  ack,
  bridgeHello,
  directorModulesState,
  directorModulesStateFailed,
  directorModulesStateVersions,
  directorPluginsState,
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
      directorPluginsState,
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

  it('refuses a director.plugins.state the tab cannot draw', () => {
    const base = { dir: 'd', plugins: [] };
    const frame = (payload: object) => parseServerFrame(JSON.stringify({ type: 'director.plugins.state', payload }));
    const plugin = { id: 'a', folder: 'a', state: 'running' };
    expect(frame(base)).not.toBeNull();
    expect(frame({ ...base, plugins: [plugin, { folder: 'b', state: 'invalid' }] })).not.toBeNull();
    for (const payload of [
      { plugins: [] },
      { ...base, selected: { id: 'a' } },
      { ...base, canOpenFolder: 'yes' },
      { ...base, plugins: [{ folder: 'a' }] },
      { ...base, plugins: [{ ...plugin, fields: {} }] },
      { ...base, plugins: [{ ...plugin, fields: [{ id: 'x', type: 'slider', default: 1 }] }] },
      { ...base, plugins: [{ ...plugin, tools: [{ id: 't' }] }] },
    ]) {
      expect(frame(payload), JSON.stringify(payload)).toBeNull();
    }
    // A field type of a later API does not cost the whole list.
    expect(frame({ ...base, plugins: [{ ...plugin, fields: [{ id: 'x', type: 'color' }] }] })).not.toBeNull();
  });

  it('reads the announced scene of a director.state and refuses a broken one', () => {
    const base = { mode: 'auto', signals: [], scores: [] };
    const frame = (payload: object) => parseServerFrame(JSON.stringify({ type: 'director.state', payload }));
    const next = { id: 'n-1', sceneId: 's', at: null, reason: { code: 'speaker' } };
    expect(frame({ ...base, next, plugin: 'a' })).not.toBeNull();
    expect(frame({ ...base, next: null, plugin: null })).not.toBeNull();
    expect(frame({ ...base, next: { ...next, reason: {} } })).toBeNull();
    expect(frame({ ...base, next: { sceneId: 's', reason: { code: 'x' } } })).toBeNull();
    expect(frame({ ...base, plugin: 7 })).toBeNull();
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
