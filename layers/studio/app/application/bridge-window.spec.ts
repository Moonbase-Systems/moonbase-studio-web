import { describe, expect, it } from 'vitest';

import type { SourceError } from '../models/bridge/contract.generated';
import type { SourceId } from '../models/ids.domain';
import type { ScreenSource } from '../models/source.domain';
import {
  type BridgeWindowChoice,
  bridgeWindows,
  isCurrentWindow,
  windowChoiceName,
  windowSourceProblem,
} from './bridge-window';

const chrome = (hwnd: string, title: string): BridgeWindowChoice => ({
  id: `window:chrome.exe:Chrome_WidgetWin_1:${hwnd}`,
  title,
  app: 'chrome.exe',
  width: 1280,
  height: 720,
});

const windowSource = (displayId: string, windowTitle?: string): ScreenSource => ({
  id: 'source-1' as SourceId,
  name: 'Docs',
  type: 'screen',
  displayId,
  settings: { captureTarget: 'window', ...(windowTitle === undefined ? {} : { windowTitle }) },
});

const error = (code: string): SourceError => ({ sourceId: 'source-1', code, message: 'm' }) as SourceError;

describe('bridgeWindows', () => {
  it('keeps the order Bridge sent and is empty before an answer', () => {
    const list = [chrome('0x1', 'A'), chrome('0x2', 'B')];
    expect(bridgeWindows(list).map((window) => window.id)).toEqual(list.map((window) => window.id));
    expect(bridgeWindows(null)).toEqual([]);
  });
});

describe('isCurrentWindow', () => {
  it('marks the window with the saved id', () => {
    expect(isCurrentWindow(chrome('0x1', 'Inbox'), windowSource(chrome('0x1', 'Docs').id, 'Docs'))).toBe(true);
  });

  it('marks the same program and title after the handle changed', () => {
    const source = windowSource(chrome('0x1', 'Docs').id, 'Docs');
    expect(isCurrentWindow(chrome('0x9', 'Docs'), source)).toBe(true);
    expect(isCurrentWindow(chrome('0x9', 'Mail'), source)).toBe(false);
  });

  it('does not mark anything for a display source', () => {
    const display: ScreenSource = { id: 'source-1' as SourceId, name: 'D', type: 'screen', displayId: 'display-1' };
    expect(isCurrentWindow(chrome('0x1', 'Docs'), display)).toBe(false);
    expect(isCurrentWindow(chrome('0x1', 'Docs'), null)).toBe(false);
  });
});

describe('windowSourceProblem', () => {
  const source = windowSource('window:chrome.exe:Chrome_WidgetWin_1:0x1', 'Docs');

  it('reads window_ambiguous and device_lost of a window source', () => {
    expect(windowSourceProblem(source, { 'source-1': error('window_ambiguous') })).toBe('ambiguous');
    expect(windowSourceProblem(source, { 'source-1': error('device_lost') })).toBe('lost');
    expect(windowSourceProblem(source, {})).toBeNull();
    expect(windowSourceProblem(source, { 'source-1': error('device_busy') })).toBeNull();
  });

  it('ignores display sources', () => {
    const display: ScreenSource = { id: 'source-1' as SourceId, name: 'D', type: 'screen', displayId: 'display-1' };
    expect(windowSourceProblem(display, { 'source-1': error('device_lost') })).toBeNull();
  });
});

describe('windowChoiceName', () => {
  it('uses the title, else the program, cut to 128 characters', () => {
    expect(windowChoiceName(chrome('0x1', 'Docs'))).toBe('Docs');
    expect(windowChoiceName(chrome('0x1', '  '))).toBe('chrome.exe');
    expect(windowChoiceName(chrome('0x1', 'x'.repeat(300)))).toHaveLength(128);
  });
});
