/**
 * `backdrop-blur` in the scene graph. A `BackdropGlass` is a sibling right before its element: two
 * meshes over the element's box that replace the frame under it with a blurred copy of what is
 * drawn there. The copy is made before the frame is drawn: the engine renders everything under the
 * glass into a texture at output resolution and hands it to `blur`.
 */
import {
  type BLEND_MODES,
  Container,
  GlProgram,
  Mesh,
  MeshGeometry,
  RenderTexture,
  Shader,
  Texture,
  UniformGroup,
  type WebGLRenderer,
} from 'pixi.js';

import { backdropRegion, type BlurKernel, blurKernel, textureSide } from './backdrop-plan';
import {
  BLUR_PASS_FRAGMENT,
  BLUR_PASS_VERTEX,
  GLASS_ADD_FRAGMENT,
  GLASS_ERASE_FRAGMENT,
  GLASS_VERTEX,
} from './backdrop-shaders';
import { type Affine, type Box, invert } from './effect-geometry';

const vec = <T extends 2 | 3 | 4>(size: T) => ({ value: new Float32Array(size), type: `vec${size}<f32>` }) as const;
const float = (value: number) => ({ value, type: 'f32' }) as const;

const quad = () =>
  new MeshGeometry({
    positions: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
    uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });

/** Two textures the passes go back and forth between; after an even count the second holds the result. */
type Pair = [RenderTexture, RenderTexture];

const createTarget = (width: number, height: number): RenderTexture =>
  RenderTexture.create({ width, height, resolution: 1 });

const passUniforms = () => new UniformGroup({ uSourceSize: vec(2), uOffset: vec(2), uStep: vec(2), uBounds: vec(4) });

/** The blur passes, shared by every glass. */
export class BackdropBlurrer {
  private readonly uniforms = passUniforms();
  private readonly shader: Shader;
  private readonly mesh: Mesh<MeshGeometry, Shader>;

  constructor() {
    this.shader = new Shader({
      glProgram: GlProgram.from({
        name: 'moonbase-backdrop-pass',
        vertex: BLUR_PASS_VERTEX,
        fragment: BLUR_PASS_FRAGMENT,
      }),
      resources: { passUniforms: this.uniforms, uTexture: Texture.EMPTY.source },
    });
    this.mesh = new Mesh({ geometry: quad(), shader: this.shader });
  }

  /** Blurs `region` of `source` into the second texture of the pair. */
  blur(renderer: WebGLRenderer, source: RenderTexture, region: Box, { steps }: BlurKernel, pair: Pair): void {
    const u = this.uniforms.uniforms;
    let from = source;
    let offset = [region.x, region.y];
    const axes = [
      [1, 0],
      [0, 1],
    ] as const;
    let target = 0;
    for (const [dx, dy] of axes) {
      for (const step of steps) {
        const [x, y] = offset as [number, number];
        u.uSourceSize.set([from.width, from.height]);
        u.uOffset.set([x, y]);
        u.uStep.set([dx * step, dy * step]);
        u.uBounds.set([x + 0.5, y + 0.5, x + region.width - 0.5, y + region.height - 0.5]);
        this.uniforms.update();
        this.shader.resources.uTexture = from.source;
        renderer.render({ container: this.mesh, target: pair[target]!, clear: true });
        from = pair[target]!;
        target = 1 - target;
        offset = [0, 0];
      }
    }
    this.shader.resources.uTexture = Texture.EMPTY.source;
  }

  destroy(): void {
    this.mesh.destroy();
    this.shader.destroy();
  }
}

const glassUniforms = () =>
  new UniformGroup({
    uRowX: vec(3),
    uRowY: vec(3),
    uBoxSize: vec(2),
    uRadius: float(0),
    uOpacity: float(1),
    uRegion: vec(4),
    uSourceSize: vec(2),
  });

export type GlassSettings = {
  /** Sigma of the blur in output pixels, above zero. */
  sigma: number;
  /** The element's opacity times its group's. */
  opacity: number;
  width: number;
  height: number;
  cornerRadius: number;
};

export class BackdropGlass {
  /** Goes into the scene graph before the element. */
  readonly view = new Container();
  private readonly uniforms = glassUniforms();
  private readonly geometry = quad();
  private readonly meshes: Mesh<MeshGeometry, Shader>[];
  private readonly add: Shader;
  private readonly shaders: Shader[];
  private pair: Pair | null = null;
  private settings: GlassSettings | null = null;

  constructor() {
    const shader = (name: string, fragment: string, resources: Record<string, unknown>) =>
      new Shader({ glProgram: GlProgram.from({ name, vertex: GLASS_VERTEX, fragment }), resources });
    const erase = shader('moonbase-glass-erase', GLASS_ERASE_FRAGMENT, { glassUniforms: this.uniforms });
    this.add = shader('moonbase-glass-add', GLASS_ADD_FRAGMENT, {
      glassUniforms: this.uniforms,
      uTexture: Texture.EMPTY.source,
    });
    this.shaders = [erase, this.add];
    const mesh = (of: Shader, blendMode: BLEND_MODES) => {
      const created = new Mesh({ geometry: this.geometry, shader: of });
      created.blendMode = blendMode;
      this.view.addChild(created);
      return created;
    };
    this.meshes = [mesh(erase, 'erase'), mesh(this.add, 'add')];
  }

  /** `toParent` places box pixels in the element's parent, as the element itself is placed. */
  update(settings: GlassSettings, toParent: Affine): void {
    this.settings = settings;
    const { a, b, c, d, tx, ty } = toParent;
    this.view.visible = invert(toParent) !== null && settings.width > 0 && settings.height > 0;
    if (this.view.visible) {
      this.view.setFromMatrix(this.view.localTransform.set(a, b, c, d, tx, ty));
    }
    const u = this.uniforms.uniforms;
    u.uBoxSize.set([settings.width, settings.height]);
    u.uRadius = Math.max(0, settings.cornerRadius);
    u.uOpacity = Math.min(1, Math.max(0, settings.opacity));
    this.uniforms.update();
  }

  /**
   * The part of the frame this glass needs, given where its box is in the frame and how much the
   * frame is scaled where it is drawn smallest. `null` when there is nothing to draw.
   */
  prepare(toFrame: Affine, scale: number, frame: { width: number; height: number }): Box | null {
    const settings = this.settings;
    const stretch = Math.sqrt(Math.abs(toFrame.a * toFrame.d - toFrame.b * toFrame.c)) * scale;
    if (!settings || !this.view.visible || settings.opacity <= 0 || !(stretch > 0)) {
      this.hide();
      return null;
    }
    const { width, height } = settings;
    const corners = [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height],
    ].map(
      ([x, y]) => [toFrame.a * x! + toFrame.c * y! + toFrame.tx, toFrame.b * x! + toFrame.d * y! + toFrame.ty] as const,
    );
    const region = backdropRegion(corners, blurKernel(settings.sigma).reach, frame);
    if (!region) {
      this.hide();
      return null;
    }
    // Room for the antialiased edge, whatever the sides are scaled by.
    const margin =
      2 / Math.max(1e-3, Math.min(Math.hypot(toFrame.a, toFrame.b), Math.hypot(toFrame.c, toFrame.d)) * scale);
    const [left, top, right, bottom] = [-margin, -margin, width + margin, height + margin];
    this.geometry.positions = new Float32Array([left, top, right, top, right, bottom, left, bottom]);
    const u = this.uniforms.uniforms;
    u.uRowX.set([toFrame.a, toFrame.c, toFrame.tx]);
    u.uRowY.set([toFrame.b, toFrame.d, toFrame.ty]);
    this.uniforms.update();
    for (const mesh of this.meshes) {
      mesh.renderable = true;
    }
    return region;
  }

  /** Blurs `region` of the picture under the glass for the meshes to draw. */
  blur(renderer: WebGLRenderer, blurrer: BackdropBlurrer, below: RenderTexture, region: Box): void {
    const width = textureSide(region.width);
    const height = textureSide(region.height);
    this.pair ??= [createTarget(width, height), createTarget(width, height)];
    for (const texture of this.pair) {
      texture.source.resize(width, height);
    }
    blurrer.blur(renderer, below, region, blurKernel(this.settings!.sigma), this.pair);
    const result = this.pair[1];
    this.add.resources.uTexture = result.source;
    const u = this.uniforms.uniforms;
    u.uRegion.set([region.x, region.y, region.width, region.height]);
    u.uSourceSize.set([width, height]);
    this.uniforms.update();
  }

  private hide(): void {
    for (const mesh of this.meshes) {
      mesh.renderable = false;
    }
  }

  destroy(): void {
    this.add.resources.uTexture = Texture.EMPTY.source;
    this.view.destroy({ children: true });
    for (const shader of this.shaders) {
      shader.destroy();
    }
    this.geometry.destroy();
    for (const texture of this.pair ?? []) {
      texture.destroy(true);
    }
    this.pair = null;
    this.settings = null;
  }
}
