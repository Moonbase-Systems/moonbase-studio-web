import { describe, expect, it } from 'vitest';

import { screenPicked, screenPickedCancelled } from '../models/bridge/examples.generated';
import { portErr, portOk } from '../ports/result';
import { isPortalScreen, readScreenPick, screenRepickReason } from './bridge-portal';

describe('isPortalScreen', () => {
  it('knows a pick of the system dialog by its prefix', () => {
    expect(isPortalScreen(screenPicked.payload.displayId)).toBe(true);
    for (const id of ['window:a.exe:C:0x1', 'display-1', '', undefined, null]) {
      expect(isPortalScreen(id)).toBe(false);
    }
  });
});

describe('readScreenPick', () => {
  it('reads a pick with its size', () => {
    expect(readScreenPick(portOk(screenPicked.payload))).toEqual({
      kind: 'picked',
      id: screenPicked.payload.displayId,
      target: 'window',
      width: 1280,
      height: 720,
    });
  });

  it('leaves the size out when the system does not say it', () => {
    const { width: _width, height: _height, ...payload } = screenPicked.payload;
    expect(readScreenPick(portOk(payload))).toEqual({ kind: 'picked', id: payload.displayId, target: 'window' });
  });

  it('refuses a pick without a portal id', () => {
    expect(readScreenPick(portOk({ ...screenPicked.payload, displayId: 'display-1' }))).toEqual({
      kind: 'problem',
      problem: 'failed',
    });
  });

  it('reads a closed dialog', () => {
    expect(readScreenPick(portOk(screenPickedCancelled.payload))).toEqual({ kind: 'cancelled' });
  });

  it.each([
    [{ commandId: 'c', outcome: 'busy' }, 'busy'],
    [{ commandId: 'c', outcome: 'failed', code: 'permission_denied' }, 'denied'],
    [{ commandId: 'c', outcome: 'failed', code: 'unsupported' }, 'unsupported'],
    [{ commandId: 'c', outcome: 'failed', code: 'device_lost' }, 'failed'],
  ] as const)('reads %j as a problem', (payload, problem) => {
    expect(readScreenPick(portOk(payload))).toEqual({ kind: 'problem', problem });
  });

  it('tells a lost connection from a refusal', () => {
    expect(readScreenPick(portErr({ kind: 'not-connected' }))).toEqual({ kind: 'problem', problem: 'disconnected' });
    expect(readScreenPick(portErr({ kind: 'timeout' }))).toEqual({ kind: 'problem', problem: 'failed' });
  });
});

describe('screenRepickReason', () => {
  it('asks to pick again on another system, or after sharing stopped', () => {
    expect(screenRepickReason('elsewhere', undefined)).toBe('elsewhere');
    expect(screenRepickReason('portal', { code: 'permission_denied' })).toBe('stopped');
    expect(screenRepickReason('portal', { code: 'device_lost' })).toBeNull();
    expect(screenRepickReason('portal', undefined)).toBeNull();
    expect(screenRepickReason('listed', { code: 'permission_denied' })).toBeNull();
  });
});
