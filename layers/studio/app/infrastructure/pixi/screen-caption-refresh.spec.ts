import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createEmptyScene, type Scene } from '../../models/scene.domain';
import { createSourceBackedElement } from '../../models/scene-element.domain';
import type { BridgePreviewFeed } from '../bridge/bridge-preview-feed';
import { createPixiCompositionEngine } from './pixi-composition-engine';

/** A display tree without a GPU: enough to read which captions the engine put on the canvas. */
const fake = vi.hoisted(() => {
  const point = () => ({ x: 0, y: 0, set: () => undefined });
  class Node {
    children: Node[] = [];
    parent: Node | null = null;
    destroyed = false;
    visible = true;
    alpha = 1;
    position = point();
    scale = point();
    pivot = point();
    anchor = point();
    skew = point();
    addChild(...added: Node[]) {
      for (const child of added) {
        this.addChildAt(child, this.children.length);
      }
    }
    addChildAt(child: Node, index: number) {
      child.parent?.removeChild(child);
      child.parent = this;
      this.children.splice(index, 0, child);
    }
    removeChild(child: Node) {
      this.children = this.children.filter((item) => item !== child);
      child.parent = null;
    }
    removeChildAt(index: number) {
      const child = this.children[index];
      if (child) {
        this.removeChild(child);
      }
    }
    removeChildren() {
      const removed = this.children;
      this.children = [];
      for (const child of removed) {
        child.parent = null;
      }
      return removed;
    }
    destroy() {
      this.parent?.removeChild(this);
      this.destroyed = true;
    }
    setSize() {}
    rect() {
      return this;
    }
    fill() {
      return this;
    }
    stroke() {
      return this;
    }
    clear() {
      return this;
    }
  }
  class Text extends Node {
    text: string;
    constructor(options: { text: string }) {
      super();
      this.text = options.text;
    }
  }
  /** A part of Pixi the captions never touch. */
  class Unused {
    readonly unused = true;
  }
  const stages: Node[] = [];
  class Application {
    stage = new Node();
    canvas = { style: {}, remove: () => undefined };
    renderer = {
      events: { setTargetElement: () => undefined },
      scheduler: {},
      render: () => undefined,
      resize: () => undefined,
    };
    constructor() {
      stages.push(this.stage);
    }
    init() {
      return Promise.resolve();
    }
    render() {}
    destroy() {}
  }
  const texts = (node: Node): Text[] => [
    ...(node instanceof Text ? [node] : []),
    ...node.children.flatMap((child) => texts(child)),
  ];
  return { Node, Text, Application, Unused, stages, texts };
});

vi.mock('pixi.js/unsafe-eval', () => ({}));
// Its filter classes need a real Pixi; no element here has effects.
vi.mock('./effect-filters/effect-chain', () => ({ EffectChain: fake.Unused }));
vi.mock('pixi.js', () => ({
  Application: fake.Application,
  Container: fake.Node,
  Graphics: fake.Node,
  Sprite: fake.Node,
  Text: fake.Text,
  BlurFilter: fake.Unused,
  BufferImageSource: fake.Unused,
  CanvasTextMetrics: fake.Unused,
  FillGradient: fake.Unused,
  ImageSource: fake.Unused,
  Rectangle: fake.Unused,
  RenderTexture: { create: () => ({ destroy: () => undefined }) },
  TextStyle: fake.Unused,
  Texture: fake.Unused,
  Ticker: { system: { remove: () => undefined } },
}));

const source = { id: 'src', type: 'screen' as const, name: 'Screen', displayId: 'portal:9f2c' };
const scene: Scene = {
  ...createEmptyScene({ id: 'scene', name: 'Scene' }),
  elements: [createSourceBackedElement({ id: 'layer', source, video: { width: 1920, height: 1080 } })],
};

const feed: BridgePreviewFeed = {
  id: 'feed-1',
  latest: () => null,
  status: () => 'waiting',
  setActive: () => undefined,
  subscribe: () => () => undefined,
  subscribeStatus: () => () => undefined,
  destroy: () => undefined,
} as unknown as BridgePreviewFeed;

const setup = async (withFeed: boolean) => {
  let problem: string | null = null;
  let missing = 'choose';
  const engine = createPixiCompositionEngine({
    getHost: () => ({ appendChild: () => undefined, clientWidth: 640, clientHeight: 360 }) as unknown as HTMLElement,
    getCompositionSize: () => ({ width: 1920, height: 1080 }),
    getRetainedSceneIds: () => ['scene'],
    resolveSourceAssetId: () => null,
    resolveAssetUrl: () => null,
    resolveScreenStream: () => null,
    resolveSourceFeed: () => (withFeed ? feed : null),
    bridgePreviewCaption: () => problem ?? 'waiting',
    screenProblem: () => problem,
    missingScreenCaption: () => missing,
  });
  expect((await engine.initialize({ width: 640, height: 360 })).ok).toBe(true);
  const stage = fake.stages.at(-1)!;
  const draw = async () => {
    expect(await engine.render(scene)).toEqual({ ok: true, value: undefined });
    return fake.texts(stage);
  };
  return {
    draw,
    setProblem: (next: string | null) => {
      problem = next;
    },
    setMissing: (next: string) => {
      missing = next;
    },
  };
};

describe('screen captions on the canvas', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { devicePixelRatio: 1, setInterval, clearInterval });
    vi.stubGlobal('document', {
      createElement: () => ({ dataset: {}, setAttribute: () => undefined, getContext: () => null }),
    });
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('follows a source error that arrives and goes, while the preview status stays', async () => {
    const { draw, setProblem } = await setup(true);
    const first = await draw();
    expect(first.map((text) => text.text)).toEqual(['Screen\nwaiting']);
    // Nothing new: the same text object stays.
    expect((await draw())[0]).toBe(first[0]);

    setProblem('sharing stopped');
    expect((await draw()).map((text) => text.text)).toEqual(['Screen\nsharing stopped']);
    setProblem(null);
    expect((await draw()).map((text) => text.text)).toEqual(['Screen\nwaiting']);
  });

  it('replaces the caption of a source without a preview, as for one picked on another system', async () => {
    const { draw, setMissing } = await setup(false);
    expect((await draw()).map((text) => text.text)).toEqual(['Screen\nchoose']);
    setMissing('picked elsewhere');
    expect((await draw()).map((text) => text.text)).toEqual(['Screen\npicked elsewhere']);
  });
});
