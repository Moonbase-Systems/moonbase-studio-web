import { describe, expect, it } from 'vitest';

import { BROWSER_TAB_AUDIO_DEVICE_ID, createDefaultAnimationSourceFields } from '../../models/source.domain';
import { animationSourceSettingsSchema } from '../../schemas/animation-source.schema';
import { createSessionWithProject, createTestContext } from '../../test-utils/studio-session-fixtures';
import { PLACEHOLDER_PANEL_ASSET_ID } from '../add-element-definitions';
import type { StudioSession } from '../session';
import { createEmptyStudioSession } from '../session';
import { createStudioService } from '../studio.service';
import { addLayer } from './layer-commands';
import {
  addSource,
  assignCameraDevice,
  assignScreenDisplay,
  findSource,
  removeSource,
  renameSource,
  replaceCameraDevices,
  setBrowserPageAudio,
  updateAnimationSource,
  updateBrowserSource,
  updateScreenSource,
} from './source-commands';

describe('source commands', () => {
  it('adds, renames, finds, and removes unused sources', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1', 's2', 'src-new']);
    let current = session;

    const added = addSource(current, { type: 'text', name: 'Lower Third', content: 'News' }, ctx);
    expect(added.ok).toBe(true);
    if (added.ok) {
      current = added.value;
      expect(current.project?.sources).toHaveLength(1);
    }

    const sourceId = current.project!.sources[0]!.id;
    const renamed = renameSource(current, sourceId, 'LT', ctx);
    expect(renamed.ok).toBe(true);
    if (renamed.ok) {
      current = renamed.value;
    }

    const found = findSource(current, sourceId);
    expect(found.ok).toBe(true);
    if (found.ok) {
      expect(found.value.name).toBe('LT');
    }

    const removed = removeSource(current, sourceId, ctx);
    expect(removed.ok).toBe(true);
    if (removed.ok) {
      expect(removed.value.project?.sources).toHaveLength(0);
    }
  });

  it('creates a missing asset placeholder when adding an image source', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1', 'src-img']);
    const added = addSource(session, { type: 'image', name: 'Photo', assetId: PLACEHOLDER_PANEL_ASSET_ID }, ctx);
    expect(added.ok).toBe(true);
    if (added.ok) {
      expect(added.value.project?.assets).toHaveLength(1);
      expect(added.value.project?.assets[0]?.availability).toBe('missing');
      expect(added.value.project?.sources).toHaveLength(1);
    }
  });

  it('updates a browser page address and rejects a value that is not a url', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1', 'src-browser']);
    const added = addSource(
      session,
      {
        type: 'browser',
        name: 'Overlay',
        url: 'https://example.com',
        width: 1920,
        height: 1080,
        refreshSettings: { intervalMs: null, refreshOnActivate: true, bypassCache: false },
      },
      ctx,
    );
    expect(added.ok).toBe(true);
    if (!added.ok) {
      return;
    }

    const sourceId = added.value.project!.sources[0]!.id;
    const updated = updateBrowserSource(
      added.value,
      sourceId,
      { url: 'https://streamlabs.com/alert-box/v3/demo' },
      ctx,
    );
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      const source = updated.value.project?.sources[0];
      expect(source?.type === 'browser' && source.url).toBe('https://streamlabs.com/alert-box/v3/demo');
    }

    const rejected = updateBrowserSource(added.value, sourceId, { url: 'alert-box' }, ctx);
    expect(rejected.ok).toBe(false);
    const unchanged = added.value.project?.sources[0];
    expect(unchanged?.type === 'browser' && unchanged.url).toBe('https://example.com');
  });

  it('points a screen source at another display and keeps the rest', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1', 'src-screen']);
    const added = addSource(
      session,
      { type: 'screen', name: 'Main', displayId: 'display-a', width: 1920, height: 1080 },
      ctx,
    );
    expect(added.ok).toBe(true);
    if (!added.ok) {
      return;
    }
    const sourceId = added.value.project!.sources[0]!.id;
    const moved = updateScreenSource(
      added.value,
      sourceId,
      { displayId: 'display-b', name: ' Second ', width: 2560, height: 1440 },
      ctx,
    );
    expect(moved.ok).toBe(true);
    if (!moved.ok) {
      return;
    }
    const source = moved.value.project?.sources[0];
    expect(source?.type === 'screen' && source).toMatchObject({
      displayId: 'display-b',
      name: 'Second',
      width: 2560,
      height: 1440,
      settings: { captureTarget: 'display' },
    });
  });

  it('refuses an empty display, a bad size, and a source that is not a screen', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1', 'src-screen', 'src-text']);
    const screen = addSource(session, { type: 'screen', name: 'Main', displayId: 'display-a' }, ctx);
    expect(screen.ok).toBe(true);
    if (!screen.ok) {
      return;
    }
    const text = addSource(screen.value, { type: 'text', name: 'Title', content: 'Hi' }, ctx);
    expect(text.ok).toBe(true);
    if (!text.ok) {
      return;
    }
    const [screenId, textId] = text.value.project!.sources.map((source) => source.id);
    expect(updateScreenSource(text.value, screenId!, { displayId: '' }, ctx).ok).toBe(false);
    expect(updateScreenSource(text.value, screenId!, { width: 0 }, ctx).ok).toBe(false);
    expect(updateScreenSource(text.value, screenId!, { name: '  ' }, ctx).ok).toBe(false);
    expect(updateScreenSource(text.value, textId!, { displayId: 'display-b' }, ctx).ok).toBe(false);
    expect(updateScreenSource(text.value, 'missing' as never, { displayId: 'display-b' }, ctx).ok).toBe(false);
  });

  it('forgets the window title when a window source turns to a display', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1', 'src-screen']);
    const added = addSource(
      session,
      {
        type: 'screen',
        name: 'Editor',
        width: 800,
        height: 600,
        settings: { captureTarget: 'window', windowTitle: 'Notes' },
      },
      ctx,
    );
    expect(added.ok).toBe(true);
    if (!added.ok) {
      return;
    }
    const moved = updateScreenSource(added.value, 'src-screen', { displayId: 'display-a' }, ctx);
    expect(moved.ok).toBe(true);
    const source = moved.ok ? moved.value.project?.sources[0] : undefined;
    expect(source?.type === 'screen' && source.settings).toEqual({ captureTarget: 'display' });
  });

  describe('assignScreenDisplay', () => {
    /** A scene with one screen layer on `source`. */
    const screenLayer = (source: { displayId?: string; width?: number; height?: number }, extraIds: string[] = []) => {
      const { session, ctx } = createSessionWithProject(['p1', 's1', 'src-old', 'layer-1', ...extraIds]);
      const added = addSource(session, { type: 'screen', name: 'Old', ...source }, ctx);
      if (!added.ok) {
        throw new Error('fixture');
      }
      const sceneId = added.value.project!.scenes[0]!.id;
      const layered = addLayer(added.value, sceneId, 'src-old', undefined, ctx);
      if (!layered.ok) {
        throw new Error('fixture');
      }
      return { session: layered.value, ctx, sceneId };
    };
    const choice = { id: 'display-b', name: 'Side', width: 2560, height: 1440 };

    it('points a source that already names a display at the new one', () => {
      const { session, ctx, sceneId } = screenLayer({ displayId: 'display-a', width: 1920, height: 1080 });
      const result = assignScreenDisplay(session, sceneId, 'layer-1', choice, ctx);
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      expect(result.value.project!.sources).toHaveLength(1);
      expect(result.value.project!.sources[0]).toMatchObject({ id: 'src-old', displayId: 'display-b', name: 'Side' });
      expect(result.value.project!.scenes[0]!.elements[0]).toMatchObject({ sourceId: 'src-old' });
    });

    it('adds a source for an empty one, links the layer to it and drops the empty one', () => {
      const { session, ctx, sceneId } = screenLayer({}, ['src-new']);
      const result = assignScreenDisplay(session, sceneId, 'layer-1', choice, ctx);
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      const project = result.value.project!;
      expect(project.sources.map((source) => source.id)).toEqual(['src-new']);
      expect(project.sources[0]).toMatchObject({
        type: 'screen',
        name: 'Side',
        displayId: 'display-b',
        width: 2560,
        height: 1440,
        settings: { captureTarget: 'display' },
      });
      const layer = project.scenes[0]!.elements[0]!;
      expect(layer).toMatchObject({ sourceId: 'src-new', transform: { width: 2560, height: 1440 } });
    });

    it('keeps the empty source while another layer still uses it', () => {
      const { session, ctx, sceneId } = screenLayer({}, ['layer-2', 'src-new']);
      const second = addLayer(session, sceneId, 'src-old', undefined, ctx);
      expect(second.ok).toBe(true);
      if (!second.ok) {
        return;
      }
      const result = assignScreenDisplay(second.value, sceneId, 'layer-1', choice, ctx);
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      expect(result.value.project!.sources.map((source) => source.id)).toEqual(['src-old', 'src-new']);
      expect(
        result.value.project!.scenes[0]!.elements.map((element) => 'sourceId' in element && element.sourceId),
      ).toEqual(['src-new', 'src-old']);
    });

    const chromeWindow = {
      id: 'window:chrome.exe:Chrome_WidgetWin_1:0x10',
      name: 'Docs',
      width: 1280,
      height: 720,
      target: 'window' as const,
      windowTitle: 'Docs',
    };

    it('picks a window for an empty source with its title', () => {
      const { session, ctx, sceneId } = screenLayer({}, ['src-new']);
      const result = assignScreenDisplay(session, sceneId, 'layer-1', chromeWindow, ctx);
      expect(result.ok).toBe(true);
      expect(result.ok && result.value.project!.sources[0]).toMatchObject({
        id: 'src-new',
        displayId: chromeWindow.id,
        settings: { captureTarget: 'window', windowTitle: 'Docs' },
      });
    });

    it('takes a window picked in the system dialog of Linux, without a title', () => {
      const { session, ctx, sceneId } = screenLayer({}, ['src-new']);
      const picked = { id: 'portal:9f2c', name: 'Window', target: 'window' as const };
      const result = assignScreenDisplay(session, sceneId, 'layer-1', picked, ctx);
      const source = result.ok ? result.value.project!.sources[0] : undefined;
      expect(source?.type === 'screen' && source.settings).toEqual({ captureTarget: 'window' });
    });

    it('turns a display source into a window and back', () => {
      const { session, ctx, sceneId } = screenLayer({ displayId: 'display-a', width: 1920, height: 1080 });
      const toWindow = assignScreenDisplay(session, sceneId, 'layer-1', chromeWindow, ctx);
      expect(toWindow.ok).toBe(true);
      if (!toWindow.ok) {
        return;
      }
      expect(toWindow.value.project!.sources[0]).toMatchObject({
        id: 'src-old',
        displayId: chromeWindow.id,
        name: 'Docs',
        settings: { captureTarget: 'window', windowTitle: 'Docs' },
      });
      const back = assignScreenDisplay(toWindow.value, sceneId, 'layer-1', choice, ctx);
      const source = back.ok ? back.value.project!.sources[0] : undefined;
      expect(source?.type === 'screen' && source.settings).toEqual({ captureTarget: 'display' });
    });

    it('updates the id and title when an ambiguous window is picked again', () => {
      const { session, ctx, sceneId } = screenLayer({}, ['src-new']);
      const first = assignScreenDisplay(session, sceneId, 'layer-1', chromeWindow, ctx);
      if (!first.ok) {
        throw new Error('fixture');
      }
      const again = assignScreenDisplay(
        first.value,
        sceneId,
        'layer-1',
        { ...chromeWindow, id: 'window:chrome.exe:Chrome_WidgetWin_1:0x99', name: 'Mail', windowTitle: 'Mail' },
        ctx,
      );
      expect(again.ok && again.value.project!.sources).toEqual([
        expect.objectContaining({
          id: 'src-new',
          displayId: 'window:chrome.exe:Chrome_WidgetWin_1:0x99',
          settings: { captureTarget: 'window', windowTitle: 'Mail' },
        }),
      ]);
    });

    it('refuses a window that is not a Bridge window id and cuts a long title', () => {
      const { session, ctx, sceneId } = screenLayer({}, ['src-new']);
      expect(assignScreenDisplay(session, sceneId, 'layer-1', { ...chromeWindow, id: 'display-a' }, ctx).ok).toBe(
        false,
      );
      const long = assignScreenDisplay(
        session,
        sceneId,
        'layer-1',
        { ...chromeWindow, windowTitle: 'x'.repeat(600) },
        ctx,
      );
      const source = long.ok ? long.value.project!.sources[0] : undefined;
      expect(source?.type === 'screen' && source.settings?.windowTitle).toHaveLength(512);
    });

    it('refuses an empty display, a bad size, an empty name and a layer that is not a screen', () => {
      const { session, ctx, sceneId } = screenLayer({}, ['src-text', 'layer-text']);
      expect(assignScreenDisplay(session, sceneId, 'layer-1', { ...choice, id: '' }, ctx).ok).toBe(false);
      expect(assignScreenDisplay(session, sceneId, 'layer-1', { ...choice, width: -1 }, ctx).ok).toBe(false);
      expect(assignScreenDisplay(session, sceneId, 'layer-1', { ...choice, name: ' ' }, ctx).ok).toBe(false);
      expect(assignScreenDisplay(session, sceneId, 'missing' as never, choice, ctx).ok).toBe(false);
      const text = addSource(session, { type: 'text', name: 'Title', content: 'Hi' }, ctx);
      const layered = text.ok ? addLayer(text.value, sceneId, 'src-text', undefined, ctx) : text;
      expect(layered.ok).toBe(true);
      if (layered.ok) {
        expect(assignScreenDisplay(layered.value, sceneId, 'layer-text', choice, ctx).ok).toBe(false);
      }
    });

    it('is one step in the history', () => {
      let session: StudioSession = createEmptyStudioSession();
      const service = createStudioService({
        state: {
          get: () => session,
          set: (next) => {
            session = next;
          },
        },
        context: createTestContext(['p1', 's1', 'h1', 'src-old', 'h2', 'layer-1', 'h3', 'src-new', 'h4', 'h5']),
      });
      service.initialize();
      service.createProject({ name: 'Demo' });
      service.createScene('Scene 1');
      const sceneId = session.project!.scenes[0]!.id;
      expect(service.addSource({ type: 'screen', name: 'Old' }).ok).toBe(true);
      expect(service.addLayer(sceneId, 'src-old').ok).toBe(true);
      const before = session.project!.history.past.length;

      expect(service.assignScreenDisplay(sceneId, 'layer-1', choice).ok).toBe(true);
      expect(session.project!.history.past).toHaveLength(before + 1);
      service.undo();
      expect(session.project!.sources.map((source) => source.id)).toEqual(['src-old']);
      expect(session.project!.scenes[0]!.elements[0]).toMatchObject({ sourceId: 'src-old' });
    });
  });

  describe('camera devices', () => {
    const MF_ID = '\\\\?\\usb#vid_046d&pid_0825';
    /** A scene with one camera layer on `src-cam`. */
    const cameraLayer = (extraIds: string[] = []) => {
      const { session, ctx } = createSessionWithProject(['p1', 's1', 'src-cam', 'layer-1', ...extraIds]);
      const added = addSource(
        session,
        {
          type: 'camera',
          name: 'Browser cam',
          deviceId: 'browser-1',
          settings: { width: 640, height: 480, audioInputDeviceId: 'mic' },
        },
        ctx,
      );
      if (!added.ok) {
        throw new Error('fixture');
      }
      const sceneId = added.value.project!.scenes[0]!.id;
      const layered = addLayer(added.value, sceneId, 'src-cam', undefined, ctx);
      if (!layered.ok) {
        throw new Error('fixture');
      }
      return { session: layered.value, ctx, sceneId };
    };
    const choice = { deviceId: MF_ID, name: 'Logitech', format: { width: 1280, height: 720, frameRate: 30 } };

    it('sets the device, the name and the format', () => {
      const { session, ctx, sceneId } = cameraLayer();
      const result = assignCameraDevice(session, sceneId, 'layer-1', choice, ctx);
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      expect(result.value.project!.sources[0]).toMatchObject({
        id: 'src-cam',
        deviceId: MF_ID,
        name: 'Logitech',
        settings: { width: 1280, height: 720, frameRate: 30, audioInputDeviceId: 'mic' },
      });
    });

    it('drops the format for Auto and keeps the microphone', () => {
      const { session, ctx, sceneId } = cameraLayer();
      const result = assignCameraDevice(session, sceneId, 'layer-1', { ...choice, format: null }, ctx);
      expect(result.ok).toBe(true);
      if (result.ok) {
        const source = result.value.project!.sources[0]!;
        expect(source.type === 'camera' && source.settings).toEqual({ audioInputDeviceId: 'mic' });
      }
    });

    it('moves every layer on the source', () => {
      const { session, ctx, sceneId } = cameraLayer(['layer-2']);
      const second = addLayer(session, sceneId, 'src-cam', undefined, ctx);
      expect(second.ok).toBe(true);
      if (!second.ok) {
        return;
      }
      const result = assignCameraDevice(second.value, sceneId, 'layer-2', choice, ctx);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.project!.sources).toHaveLength(1);
        expect(
          result.value.project!.scenes[0]!.elements.map((element) => 'sourceId' in element && element.sourceId),
        ).toEqual(['src-cam', 'src-cam']);
      }
    });

    it('refuses bad input', () => {
      const { session, ctx, sceneId } = cameraLayer(['src-text', 'layer-text']);
      expect(assignCameraDevice(session, sceneId, 'layer-1', { ...choice, deviceId: '' }, ctx).ok).toBe(false);
      expect(assignCameraDevice(session, sceneId, 'layer-1', { ...choice, name: ' ' }, ctx).ok).toBe(false);
      expect(
        assignCameraDevice(session, sceneId, 'layer-1', { ...choice, format: { width: 0, height: 720 } }, ctx).ok,
      ).toBe(false);
      expect(
        assignCameraDevice(
          session,
          sceneId,
          'layer-1',
          { ...choice, format: { width: 1280, height: 720, frameRate: -1 } },
          ctx,
        ).ok,
      ).toBe(false);
      expect(assignCameraDevice(session, sceneId, 'missing' as never, choice, ctx).ok).toBe(false);
      expect(assignCameraDevice(session, 'missing' as never, 'layer-1', choice, ctx).ok).toBe(false);
      const text = addSource(session, { type: 'text', name: 'Title', content: 'Hi' }, ctx);
      const layered = text.ok ? addLayer(text.value, sceneId, 'src-text', undefined, ctx) : text;
      expect(layered.ok).toBe(true);
      if (layered.ok) {
        expect(assignCameraDevice(layered.value, sceneId, 'layer-text', choice, ctx).ok).toBe(false);
      }
    });

    it('replaces browser ids on several sources and keeps their settings', () => {
      const { session, ctx } = cameraLayer(['src-cam-2', 'src-text']);
      const second = addSource(session, { type: 'camera', name: 'Second', deviceId: 'browser-2' }, ctx);
      expect(second.ok).toBe(true);
      if (!second.ok) {
        return;
      }
      const result = replaceCameraDevices(
        second.value,
        [
          { sourceId: 'src-cam', deviceId: MF_ID },
          { sourceId: 'src-cam-2', deviceId: '/dev/v4l/by-id/x', name: 'Integrated' },
        ],
        ctx,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      expect(result.value.project!.sources).toEqual([
        expect.objectContaining({
          id: 'src-cam',
          name: 'Browser cam',
          deviceId: MF_ID,
          settings: { width: 640, height: 480, audioInputDeviceId: 'mic' },
        }),
        expect.objectContaining({ id: 'src-cam-2', name: 'Integrated', deviceId: '/dev/v4l/by-id/x' }),
      ]);
      expect(replaceCameraDevices(second.value, [], ctx).ok).toBe(false);
      expect(replaceCameraDevices(second.value, [{ sourceId: 'nope', deviceId: MF_ID }], ctx).ok).toBe(false);
      expect(replaceCameraDevices(second.value, [{ sourceId: 'src-cam', deviceId: '' }], ctx).ok).toBe(false);
      const text = addSource(second.value, { type: 'text', name: 'T', content: '' }, ctx);
      expect(text.ok).toBe(true);
      if (text.ok) {
        expect(replaceCameraDevices(text.value, [{ sourceId: 'src-text', deviceId: MF_ID }], ctx).ok).toBe(false);
      }
    });

    it('is one step in the history for a pick and for a replacement', () => {
      let session: StudioSession = createEmptyStudioSession();
      const service = createStudioService({
        state: {
          get: () => session,
          set: (next) => {
            session = next;
          },
        },
        context: createTestContext([
          'p1',
          's1',
          'h1',
          'src-cam',
          'h2',
          'src-cam-2',
          'h3',
          'layer-1',
          'h4',
          'h5',
          'h6',
          'h7',
        ]),
      });
      service.initialize();
      service.createProject({ name: 'Demo' });
      service.createScene('Scene 1');
      const sceneId = session.project!.scenes[0]!.id;
      expect(service.addSource({ type: 'camera', name: 'One', deviceId: 'browser-1' }).ok).toBe(true);
      expect(service.addSource({ type: 'camera', name: 'Two', deviceId: 'browser-2' }).ok).toBe(true);
      expect(service.addLayer(sceneId, 'src-cam').ok).toBe(true);

      const before = session.project!.history.past.length;
      expect(
        service.replaceCameraDevices([
          { sourceId: 'src-cam', deviceId: MF_ID },
          { sourceId: 'src-cam-2', deviceId: '/dev/x' },
        ]).ok,
      ).toBe(true);
      expect(session.project!.history.past).toHaveLength(before + 1);
      service.undo();
      expect(session.project!.sources.map((source) => source.type === 'camera' && source.deviceId)).toEqual([
        'browser-1',
        'browser-2',
      ]);

      const beforePick = session.project!.history.past.length;
      expect(service.assignCameraDevice(sceneId, 'layer-1', choice).ok).toBe(true);
      expect(session.project!.history.past).toHaveLength(beforePick + 1);
      service.undo();
      expect(session.project!.sources[0]).toMatchObject({ deviceId: 'browser-1', name: 'One' });
    });
  });

  it('expands a default browser layer to the project frame when the page is an external overlay', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1', 'src-browser', 'layer-1']);
    const added = addSource(
      session,
      {
        type: 'browser',
        name: 'Overlay',
        url: '',
        width: 500,
        height: 500,
        refreshSettings: { intervalMs: null, refreshOnActivate: true, bypassCache: false },
      },
      ctx,
    );
    expect(added.ok).toBe(true);
    if (!added.ok) {
      return;
    }
    const sourceId = added.value.project!.sources[0]!.id;
    const sceneId = added.value.project!.scenes[0]!.id;
    const layered = addLayer(added.value, sceneId, sourceId, undefined, ctx);
    expect(layered.ok).toBe(true);
    if (!layered.ok) {
      return;
    }

    const updated = updateBrowserSource(
      layered.value,
      sourceId,
      { url: 'https://streamelements.com/overlay/example/token' },
      ctx,
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok) {
      return;
    }
    const source = updated.value.project?.sources[0];
    expect(source?.type === 'browser' && source.width).toBe(1920);
    expect(source?.type === 'browser' && source.height).toBe(1080);
    expect(updated.value.project?.scenes[0]?.elements[0]?.transform).toMatchObject({ width: 1920, height: 1080 });

    expect(updateBrowserSource(added.value, sourceId, { url: '/overlay/lab' }, ctx).ok).toBe(false);
    expect(updateBrowserSource(added.value, sourceId, { url: '//evil.example' }, ctx).ok).toBe(false);
    expect(updateBrowserSource(added.value, sourceId, { url: 'http://example.com/a' }, ctx).ok).toBe(true);
  });

  it('fills playback defaults for an older animation source', () => {
    const parsed = animationSourceSettingsSchema.safeParse({
      mediaKind: 'gif',
      startFrame: 0,
      startOffsetMs: 0,
      durationMs: null,
      trigger: 'on-activate',
      intervalMs: null,
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }
    expect(parsed.data.playbackMode).toBe('once');
    expect(parsed.data.repeatCount).toBe(1);
    expect(parsed.data.endBehavior).toBe('hold');
    expect(parsed.data.pauseOnHide).toBe(true);
    expect(parsed.data.volume).toBe(1);
  });

  it('updates an animation source and rejects a playback rate of zero', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1', 'src-anim']);
    const added = addSource(
      session,
      { type: 'animation', name: 'Logo', ...createDefaultAnimationSourceFields('gif') },
      ctx,
    );
    expect(added.ok).toBe(true);
    if (!added.ok) {
      return;
    }
    const sourceId = added.value.project!.sources[0]!.id;
    const updated = updateAnimationSource(
      added.value,
      sourceId,
      { mediaKind: 'video', format: 'webm', volume: 0.4 },
      ctx,
    );
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      const source = updated.value.project?.sources[0];
      expect(source?.type === 'animation' && source.mediaKind).toBe('video');
      expect(source?.type === 'animation' && source.format).toBe('webm');
      expect(source?.type === 'animation' && source.volume).toBe(0.4);
    }
    const rejected = updateAnimationSource(added.value, sourceId, { playbackRate: 0 }, ctx);
    expect(rejected.ok).toBe(false);
  });

  it('rejects animation updates for a source of another type', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1', 'src-text']);
    const added = addSource(session, { type: 'text', name: 'Caption', content: 'Hi' }, ctx);
    expect(added.ok).toBe(true);
    if (!added.ok) {
      return;
    }
    const sourceId = added.value.project!.sources[0]!.id;
    const rejected = updateAnimationSource(added.value, sourceId, { playbackRate: 1 }, ctx);
    expect(rejected.ok).toBe(false);
  });

  it('rejects removing sources referenced by layers', () => {
    const { session, ctx } = createSessionWithProject(['p1', 's1', 's2', 'layer1', 'src1']);
    let current = session;
    const source = addSource(current, { type: 'text', name: 'Caption', content: 'Hi' }, ctx);
    if (source.ok) {
      current = source.value;
    }
    const sourceId = current.project!.sources[0]!.id;
    const sceneId = current.project!.scenes[0]!.id;
    const layer = addLayer(current, sceneId, sourceId, undefined, ctx);
    if (layer.ok) {
      current = layer.value;
    }

    const before = structuredClone(current);
    const result = removeSource(current, sourceId, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('reference-conflict');
    }
    expect(current).toEqual(before);
  });

  it('adds one global channel for browser page audio and removes it when the last page turns it off', () => {
    const { session, ctx } = createSessionWithProject([
      'p1',
      's1',
      'browser-a',
      'tab-audio',
      'tab-channel',
      'browser-b',
    ]);
    const first = addSource(
      session,
      {
        type: 'browser',
        name: 'Alerts',
        url: 'https://example.com/overlay',
        width: 1920,
        height: 1080,
        refreshSettings: { intervalMs: null, refreshOnActivate: true, bypassCache: false },
      },
      ctx,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }
    const firstId = first.value.project!.sources[0]!.id;
    const enabled = setBrowserPageAudio(first.value, firstId, true, ctx);
    expect(enabled.ok).toBe(true);
    if (!enabled.ok || !enabled.value.project) {
      return;
    }
    const tab = enabled.value.project.sources.find((item) => item.type === 'audio');
    expect(tab?.type === 'audio' && tab.deviceId).toBe(BROWSER_TAB_AUDIO_DEVICE_ID);
    expect(enabled.value.project.audioMixer.channels).toEqual([
      expect.objectContaining({ name: 'Alerts', global: true, sourceIds: [tab?.id] }),
    ]);

    const second = addSource(
      enabled.value,
      {
        type: 'browser',
        name: 'Chat',
        url: 'https://example.com/chat',
        width: 1920,
        height: 1080,
        refreshSettings: { intervalMs: null, refreshOnActivate: true, bypassCache: false },
      },
      ctx,
    );
    expect(second.ok).toBe(true);
    if (!second.ok) {
      return;
    }
    const secondId = second.value.project!.sources.find((item) => item.name === 'Chat')!.id;
    const both = setBrowserPageAudio(second.value, secondId, true, ctx);
    expect(both.ok).toBe(true);
    if (!both.ok || !both.value.project) {
      return;
    }
    expect(both.value.project.sources.filter((item) => item.type === 'audio')).toHaveLength(1);
    expect(both.value.project.audioMixer.channels).toHaveLength(1);

    const oneOff = setBrowserPageAudio(both.value, firstId, false, ctx);
    expect(oneOff.ok).toBe(true);
    if (!oneOff.ok || !oneOff.value.project) {
      return;
    }
    expect(oneOff.value.project.audioMixer.channels).toHaveLength(1);
    const chat = oneOff.value.project.sources.find((item) => item.id === secondId);
    expect(chat?.type === 'browser' && chat.audio).toBe(true);

    const cleared = setBrowserPageAudio(oneOff.value, secondId, false, ctx);
    expect(cleared.ok).toBe(true);
    if (!cleared.ok || !cleared.value.project) {
      return;
    }
    expect(cleared.value.project.sources.some((item) => item.type === 'audio')).toBe(false);
    expect(cleared.value.project.audioMixer.channels).toHaveLength(0);
    const alerts = cleared.value.project.sources.find((item) => item.id === firstId);
    expect(alerts?.type === 'browser' && alerts.audio).toBe(false);
  });

  it('swaps microphone ids in one history step and keeps the names', () => {
    let session: StudioSession = createEmptyStudioSession();
    const service = createStudioService({
      state: {
        get: () => session,
        set: (next) => {
          session = next;
        },
      },
      context: createTestContext(['p1', 's1', 'h1', 'src-mic', 'h2', 'src-text', 'h3', 'h4']),
    });
    service.initialize();
    service.createProject({ name: 'Demo' });
    expect(service.addSource({ type: 'audio', name: 'Yeti', deviceId: 'browser-1' }).ok).toBe(true);
    expect(service.addSource({ type: 'text', name: 'T', content: '' }).ok).toBe(true);

    const [micId, textId] = session.project!.sources.map((source) => source.id);

    const before = session.project!.history.past.length;
    expect(service.replaceAudioDevices([{ sourceId: micId!, deviceId: '{mic}' }]).ok).toBe(true);
    expect(session.project!.history.past).toHaveLength(before + 1);
    expect(session.project!.sources[0]).toMatchObject({ name: 'Yeti', deviceId: '{mic}' });
    service.undo();
    expect(session.project!.sources[0]).toMatchObject({ deviceId: 'browser-1' });

    expect(service.replaceAudioDevices([]).ok).toBe(false);
    expect(service.replaceAudioDevices([{ sourceId: 'nope', deviceId: '{mic}' }]).ok).toBe(false);
    expect(service.replaceAudioDevices([{ sourceId: textId!, deviceId: '{mic}' }]).ok).toBe(false);
    expect(service.replaceAudioDevices([{ sourceId: micId!, deviceId: '' }]).ok).toBe(false);
  });
});
