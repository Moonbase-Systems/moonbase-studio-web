import { ModuleType } from '@moonbase/commander-protocol';
import { VirtualCommander } from '@moonbase/commander-protocol/virtual';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import pl from '../../../../i18n/locales/pl/commander.json';
import { createVirtualTransport } from '../infrastructure/virtual-transport';
import type { CommanderDevice } from '../models/commander-device.domain';
import { type CommanderSession, createCommanderSession } from './commander-session';
import { logEntries, placeText, versionReport } from './commander-version-report';
import { buildText, commonFirmware, serialText, versionRows } from './commander-versions';

const t = (key: string, values: Record<string, string | number> = {}): string => {
  const text = key.split('.').reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], pl);
  if (typeof text !== 'string') {
    throw new Error(`no text ${key}`);
  }
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));
};

describe('versions of the set', () => {
  let session: CommanderSession;
  let virtual: VirtualCommander;

  const device = (): CommanderDevice => {
    const state = session.getState();
    if (state.status !== 'connected') {
      throw new Error(state.status);
    }
    return state.device;
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    session = createCommanderSession();
    virtual = new VirtualCommander();
    await session.connect(createVirtualTransport(virtual));
    await vi.advanceTimersByTimeAsync(0);
  });
  afterEach(async () => {
    await session.disconnect();
    vi.useRealTimers();
  });

  /** An older channel strip takes the place of the last one. */
  const withOldStrip = async () => {
    const strip = virtual.inventory.findLast(({ type }) => type === ModuleType.STRIP_CHANNEL);
    if (strip) {
      virtual.detach(strip.uid);
      virtual.attach({ ...strip, fwVersion: 0x000109 });
    }
    await vi.advanceTimersByTimeAsync(0);
  };

  it('hears the versions right after the handshake', () => {
    const rows = versionRows(device());
    expect(rows).toHaveLength(9);
    expect(rows.every(({ due }) => due === false)).toBe(true);
    const core = rows.find(({ module }) => module.type === 'core');
    expect(core?.version).toMatchObject({ previous: '0.1.0', oldest: '0.1.0', needed: null, radio: '2.3.1' });
    expect(core?.module.board).toBe(1);
    const strip = rows.find(({ module }) => module.type === 'strip-master');
    expect(strip?.version?.fader).toEqual({ firmware: '2.1.0', protocol: '6.0' });
    expect(strip?.version?.build).toEqual({ commit: 'a3f91c2b', time: 1798070400, modified: false });
  });

  it('finds the module that is older than core needs', async () => {
    await withOldStrip();
    const rows = versionRows(device());
    expect(rows.filter(({ due }) => due)).toMatchObject([{ firmware: '0.1.9', needed: '0.2.0' }]);
    expect(commonFirmware(rows)).toBe('0.2.0');
  });

  it('says nothing about a device that does not send its versions', () => {
    const rows = versionRows({ ...device(), versions: null });
    expect(rows.every(({ due, firmware }) => due === null && firmware === '0.2.0')).toBe(true);
  });

  it('writes builds, numbers and places as people read them', () => {
    expect(serialText('e66138a407c20011')).toBe('E661-38A4-07C2-0011');
    expect(buildText({ commit: 'a3f91c2b', time: 1798070400, modified: true })).toBe('a3f91c2b+ · 24.12.2026');
    expect(buildText({ commit: 'a3f91c2b', time: null, modified: false })).toBe('a3f91c2b');
    const places = versionRows(device()).map((row) => placeText(row, t));
    expect(places).toEqual([
      'lewa 1',
      'Bay, przód',
      'Bay, tył',
      'środek',
      'prawa 1',
      'prawa 2',
      'prawa 3',
      'prawa 4',
      'prawa 5',
    ]);
  });

  it('makes a report with every module, the cell and the log', async () => {
    await withOldStrip();
    session.refreshVersions();
    await vi.advanceTimersByTimeAsync(0);
    const report = versionReport(device(), { studio: '0.1.0', bridge: '0.6.1' }, t);
    expect(report).toContain('Protokół 2.0');
    expect(report).toContain('Studio 0.1.0 · Bridge 0.6.1');
    expect(report).toContain('Ogniwo 64%');
    expect(report).toMatch(/Kanał · prawa 5 · 0\.1\.9 .* do aktualizacji, potrzebna 0\.2\.0/);
    expect(report).toContain('Ostatni restart: włączenie zasilania');
    expect(report.split('\n').filter((line) => line.includes(' · SN '))).toHaveLength(9);
  });

  it('shows a hardware test without a day when the device did not know the time', async () => {
    session.refreshVersions();
    await vi.advanceTimersByTimeAsync(0);
    const tests = (hardwareTestWarnings: number) =>
      logEntries({ ...device().log!, hardwareTestTime: null, hardwareTestWarnings }, t).filter(
        ({ label }) => label === 'Ostatni test sprzętu',
      );
    expect(tests(1)).toEqual([{ label: 'Ostatni test sprzętu', value: 'uwagi: 1', day: null }]);
    expect(tests(0)).toEqual([]);
  });
});
