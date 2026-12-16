import { describe, expect, it } from 'vitest';

import { resolveBrowserPageUrl } from '../schemas/browser-source.schema';
import { createValidProjectFile } from '../test-utils/project-fixtures';
import { parseProjectFile, toProjectFile } from './project-file';

/**
 * A browser layer takes web addresses only and has no zoom. A file saved before that may hold a
 * path on this Studio origin (the removed Overlay Lab was one) and a zoom. It must open, and the
 * layer keeps its place and size but shows the "no address" state.
 */

const fileWithBrowser = (fields: Record<string, unknown>) => {
  const file = createValidProjectFile();
  Object.assign(file.project, {
    sources: [
      {
        id: 'page',
        name: 'Page',
        type: 'browser',
        url: 'https://example.com/widget',
        width: 640,
        height: 360,
        zoom: 1,
        audio: false,
        refreshSettings: { intervalMs: null, refreshOnActivate: true, bypassCache: false },
        ...fields,
      },
    ],
  });
  file.project.scenes[0]!.elements.push({
    id: 'layer',
    name: 'Page layer',
    parentGroupId: null,
    transform: {
      x: 100,
      y: 50,
      width: 320,
      height: 180,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      anchorX: 0.5,
      anchorY: 0.5,
      flipX: false,
      flipY: false,
      keepAspectRatio: false,
    },
    crop: { top: 0, right: 0, bottom: 0, left: 0 },
    appearance: { opacity: 1 },
    effects: [],
    visibility: true,
    locked: false,
    type: 'browser',
    sourceId: 'page',
    settings: {},
  } as never);
  return file;
};

describe('browser layers saved with an own-origin address or a zoom', () => {
  it('opens a stored /overlay/lab as no address and keeps place and size', () => {
    const parsed = parseProjectFile(fileWithBrowser({ url: '/overlay/lab', zoom: 2 }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    const source = parsed.project.sources[0];
    expect(source?.type === 'browser' && source.url).toBe('');
    expect(source?.type === 'browser' && source.width).toBe(640);
    expect(source?.type === 'browser' && source.height).toBe(360);
    expect(source?.type === 'browser' && resolveBrowserPageUrl(source.url)).toBeNull();
    const layer = parsed.project.scenes[0]!.elements.find((element) => element.id === 'layer');
    expect(layer?.transform).toMatchObject({ x: 100, y: 50, width: 320, height: 180 });
  });

  it('drops the zoom and never writes it again', () => {
    const parsed = parseProjectFile(fileWithBrowser({ zoom: 3 }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    const source = parsed.project.sources[0];
    expect(source && 'zoom' in source).toBe(false);
    expect(JSON.stringify(toProjectFile(parsed.project))).not.toContain('zoom"');
  });

  it('keeps a web address and gives the same document when loaded twice', () => {
    const first = parseProjectFile(fileWithBrowser({ url: 'https://example.com/widget' }));
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }
    const source = first.project.sources[0];
    expect(source?.type === 'browser' && source.url).toBe('https://example.com/widget');
    const second = parseProjectFile(JSON.stringify(toProjectFile(first.project)));
    expect(second.ok && second.project.sources).toEqual(first.project.sources);
  });

  it('still refuses an address that only looks like a path', () => {
    expect(parseProjectFile(fileWithBrowser({ url: '//evil.example/page' })).ok).toBe(false);
    expect(parseProjectFile(fileWithBrowser({ url: 'not-a-url' })).ok).toBe(false);
  });
});
