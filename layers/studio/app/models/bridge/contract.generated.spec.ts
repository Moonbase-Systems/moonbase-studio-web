import { describe, expect, it } from 'vitest';

import { BRIDGE_CONTRACT, type ClientFrame, type HealthResponse, type ServerFrame } from './contract.generated';
import {
  ack,
  bridgeHello,
  devicesChanged,
  devicesList,
  errorInvalidFrame,
  errorRevisionConflict,
  health,
  hello,
  programSetScene,
  projectUpdate,
  rtmpState,
  runtimeStats,
  sessionLoad,
  sessionState,
  sourceError,
  sourceRecovered,
  streamPause,
  streamResume,
  streamStart,
  streamStop,
} from './examples.generated';

describe('bridge contract examples', () => {
  it('accepts every committed frame without a cast', () => {
    const commands = [
      hello satisfies ClientFrame,
      sessionLoad satisfies ClientFrame,
      projectUpdate satisfies ClientFrame,
      programSetScene satisfies ClientFrame,
      streamStart satisfies ClientFrame,
      streamStop satisfies ClientFrame,
      streamPause satisfies ClientFrame,
      streamResume satisfies ClientFrame,
      devicesList satisfies ClientFrame,
    ];
    const events = [
      ack satisfies ServerFrame,
      errorRevisionConflict satisfies ServerFrame,
      errorInvalidFrame satisfies ServerFrame,
      bridgeHello satisfies ServerFrame,
      sessionState satisfies ServerFrame,
      rtmpState satisfies ServerFrame,
      devicesChanged satisfies ServerFrame,
      runtimeStats satisfies ServerFrame,
      sourceError satisfies ServerFrame,
      sourceRecovered satisfies ServerFrame,
    ];

    expect(commands.map((frame) => frame.type)).toEqual([
      'hello',
      'session.load',
      'project.update',
      'program.setScene',
      'stream.start',
      'stream.stop',
      'stream.pause',
      'stream.resume',
      'devices.list',
    ]);
    expect(events.map((frame) => frame.type)).toEqual([
      'ack',
      'error',
      'error',
      'bridge.hello',
      'session.state',
      'rtmp.state',
      'devices.changed',
      'runtime.stats',
      'source.error',
      'source.recovered',
    ]);
    expect(health satisfies HealthResponse).toMatchObject({
      contract: { major: 1, minor: 0 },
    });
    expect(runtimeStats.payload.fps).toBeNull();
  });

  it('keeps command and event names as literals', () => {
    const helloCommand: Extract<ClientFrame, { type: 'hello' }> = hello;
    const sessionEvent: Extract<ServerFrame, { type: 'session.state' }> = sessionState;

    expect(helloCommand.payload.client.name).toBe('studio');
    expect(sessionEvent.payload.state).toBe('ready');
  });

  it('speaks the contract version of the Bridge examples', () => {
    expect(BRIDGE_CONTRACT).toEqual(hello.payload.contract);
    expect(BRIDGE_CONTRACT).toEqual(health.contract);
  });
});
