/**
 * The Pixi filters of the element effects. Every one is told its numbers by `EffectChain` and works
 * on a texture with one texel per output pixel.
 */
import {
  BlurFilter,
  type Bounds,
  defaultFilterVert,
  Filter,
  type FilterSystem,
  GlProgram,
  type RenderSurface,
  Texture,
  TexturePool,
  UniformGroup,
} from 'pixi.js';

import type { Affine } from './effect-geometry';
import { textureOrigin } from './effect-geometry';
import { type EdgePlan, type GradePlan, SIGMA_PER_STRENGTH } from './effect-plan';
import {
  COPY_FRAGMENT,
  EDGES_FRAGMENT,
  GRADE_FRAGMENT,
  PIXELATE_FRAGMENT,
  SHADE_FRAGMENT,
  SHARPEN_FRAGMENT,
} from './effect-shaders';
import type { LutTexture } from './lut-texture';

const program = (name: string, fragment: string): GlProgram =>
  GlProgram.from({ name, vertex: defaultFilterVert, fragment, preferredFragmentPrecision: 'highp' });

const vec = <T extends 2 | 3 | 4>(size: T) => ({ value: new Float32Array(size), type: `vec${size}<f32>` }) as const;

const float = (value: number) => ({ value, type: 'f32' }) as const;

const gradeUniforms = () =>
  new UniformGroup({
    uMode: vec(3),
    uKey: vec(4),
    uEdges: vec(4),
    uAdjust: vec(4),
    uHueR: vec(3),
    uHueG: vec(3),
    uHueB: vec(3),
    uGamma: float(1),
    uLut: vec(3),
    uLutMin: vec(3),
    uLutMax: vec(3),
    uDuoShadow: vec(4),
    uDuoHighlight: vec(3),
  });

const sharpenUniforms = () => new UniformGroup({ uStrength: float(0) });

const pixelateUniforms = () => new UniformGroup({ uOrigin: vec(3), uSize: float(1) });

const edgesUniforms = () =>
  new UniformGroup({ uShadow: vec(4), uGlow: vec(4), uOutline: vec(4), uAmount: vec(4), uOpacity: float(1) });

const shadeUniforms = () =>
  new UniformGroup({
    uOrigin: vec(3),
    uRowX: vec(3),
    uRowY: vec(3),
    uBox: vec(2),
    uVignette: vec(3),
    uFeather: float(0),
    uMask: vec(2),
    uOpacity: float(1),
  });

type GradeUniforms = ReturnType<typeof gradeUniforms>;
type SharpenUniforms = ReturnType<typeof sharpenUniforms>;
type PixelateUniforms = ReturnType<typeof pixelateUniforms>;
type EdgesUniforms = ReturnType<typeof edgesUniforms>;
type ShadeUniforms = ReturnType<typeof shadeUniforms>;

export class GradeFilter extends Filter {
  private readonly values: GradeUniforms;

  constructor() {
    // Pixi binds only the resources the constructor gets.
    const values = gradeUniforms();
    super({
      glProgram: program('moonbase-grade', GRADE_FRAGMENT),
      resources: { gradeUniforms: values, uLutTexture: Texture.EMPTY.source },
    });
    this.values = values;
  }

  /** The table of the plan's LUT; `null` while there is none, and then the LUT changes nothing. */
  setLut(lut: LutTexture | null, intensity: number): void {
    this.resources.uLutTexture = lut?.source ?? Texture.EMPTY.source;
    const u = this.values.uniforms;
    u.uLut.set(lut ? [lut.size, lut.source.width, intensity] : [0, 0, 0]);
    u.uLutMin.set(lut?.domainMin ?? [0, 0, 0]);
    u.uLutMax.set(lut?.domainMax ?? [1, 1, 1]);
  }

  set plan({ chroma, luma, color, duotone }: GradePlan) {
    const u = this.values.uniforms;
    u.uMode.set([chroma?.mode ?? 0, luma ? (luma.inverted ? 2 : 1) : 0, color ? 1 : 0]);
    u.uKey.set(chroma ? [...chroma.key, chroma.similarity] : [0, 0, 0, 0]);
    u.uEdges.set([chroma?.smoothness ?? 0, chroma?.spill ?? 0, luma?.threshold ?? 0, luma?.smoothness ?? 0]);
    u.uAdjust.set([color?.brightness ?? 0, color?.contrast ?? 0, color?.saturation ?? 0, color?.temperature ?? 0]);
    if (color) {
      u.uHueR.set(color.hue[0]);
      u.uHueG.set(color.hue[1]);
      u.uHueB.set(color.hue[2]);
    }
    u.uGamma = color?.gamma ?? 1;
    u.uDuoShadow.set(duotone ? [...duotone.shadow, duotone.amount] : [0, 0, 0, 0]);
    u.uDuoHighlight.set(duotone?.highlight ?? [0, 0, 0]);
  }
}

/** Where the output frame and the element box are, for a filter that needs to know. */
export type LayerPlace = {
  /** Screen position of the frame's top left corner and its scale. */
  frameX: number;
  frameY: number;
  scale: number;
  /** Output pixels to box pixels. */
  boxFromOutput: Affine;
  boxWidth: number;
  boxHeight: number;
};

/** The screen rectangle of the textures being filtered. Pixi offers it to no filter otherwise. */
const filterBounds = (filterManager: FilterSystem): Bounds =>
  (filterManager as unknown as { _activeFilterData: { bounds: Bounds } })._activeFilterData.bounds;

/** A filter that needs to know where its pixels are in the output frame. */
abstract class PlacedFilter extends Filter {
  place: LayerPlace | null = null;

  override apply(filterManager: FilterSystem, input: Texture, output: RenderSurface, clearMode: boolean): void {
    if (this.place) {
      this.placeAt(this.place, filterBounds(filterManager));
    }
    filterManager.applyFilter(this, input, output, clearMode);
  }

  protected abstract placeAt(place: LayerPlace, bounds: Bounds): void;
}

/** The output pixel at the textures' top left corner, and output pixels per screen pixel. */
const originOf = ({ frameX, frameY, scale }: LayerPlace, bounds: Bounds): [number, number, number] => [
  textureOrigin(bounds.minX, frameX, scale),
  textureOrigin(bounds.minY, frameY, scale),
  1 / scale,
];

export class SharpenFilter extends Filter {
  private readonly values: SharpenUniforms;

  constructor() {
    const values = sharpenUniforms();
    super({ glProgram: program('moonbase-sharpen', SHARPEN_FRAGMENT), resources: { sharpenUniforms: values } });
    this.values = values;
  }

  set strength(value: number) {
    this.values.uniforms.uStrength = value;
  }
}

export class PixelateFilter extends PlacedFilter {
  private readonly values: PixelateUniforms;

  constructor() {
    const values = pixelateUniforms();
    super({ glProgram: program('moonbase-pixelate', PIXELATE_FRAGMENT), resources: { pixelateUniforms: values } });
    this.values = values;
  }

  /** Side of a block in output pixels. */
  set size(value: number) {
    this.values.uniforms.uSize = value;
  }

  protected placeAt(place: LayerPlace, bounds: Bounds): void {
    this.values.uniforms.uOrigin.set(originOf(place, bounds));
  }
}

/**
 * Shadow, glow and outline under the layer, then the element's opacity. The blurs of the shadow and
 * the glow are Pixi's `BlurFilter` of the layer itself; the shader samples its alpha.
 */
export class EdgesFilter extends PlacedFilter {
  private readonly values: EdgesUniforms;
  private readonly shadowBlur = new BlurFilter();
  private readonly glowBlur = new BlurFilter();
  private readonly copy = new Filter({ glProgram: program('moonbase-copy', COPY_FRAGMENT), resources: {} });
  private edges: EdgePlan = { shadow: null, glow: null, outline: null };

  constructor() {
    const values = edgesUniforms();
    super({
      glProgram: program('moonbase-edges', EDGES_FRAGMENT),
      resources: { edgesUniforms: values, uShadowTexture: Texture.EMPTY.source, uGlowTexture: Texture.EMPTY.source },
    });
    this.values = values;
  }

  set opacity(value: number) {
    this.values.uniforms.uOpacity = value;
  }

  set plan(edges: EdgePlan) {
    this.edges = edges;
    const { shadow, glow, outline } = edges;
    const u = this.values.uniforms;
    u.uShadow.set(shadow ? [...shadow.color, shadow.opacity] : [0, 0, 0, 0]);
    u.uGlow.set(glow ? [...glow.color, glow.opacity] : [0, 0, 0, 0]);
    u.uOutline.set(outline ? [...outline.color, outline.opacity] : [0, 0, 0, 0]);
    u.uAmount.set([shadow?.offsetX ?? 0, shadow?.offsetY ?? 0, glow?.strength ?? 0, outline?.width ?? 0]);
  }

  /** `BlurFilter` strength is in screen pixels, so it follows the frame's scale. */
  protected placeAt({ scale }: LayerPlace): void {
    this.shadowBlur.strength = ((this.edges.shadow?.sigma ?? 0) / SIGMA_PER_STRENGTH) * scale;
    this.glowBlur.strength = ((this.edges.glow?.sigma ?? 0) / SIGMA_PER_STRENGTH) * scale;
  }

  override apply(filterManager: FilterSystem, input: Texture, output: RenderSurface, clearMode: boolean): void {
    if (this.place) {
      this.placeAt(this.place);
    }
    const borrowed: Texture[] = [];
    const blurred = (blur: BlurFilter): Texture => {
      if (blur.strength === 0) {
        return input;
      }
      // Pixi's blur passes back and forth through its input, so it gets a copy of the layer.
      const scratch = TexturePool.getSameSizeTexture(input);
      const target = TexturePool.getSameSizeTexture(input);
      this.copy.apply(filterManager, input, scratch, true);
      blur.apply(filterManager, scratch, target, true);
      borrowed.push(scratch, target);
      return target;
    };
    this.resources.uShadowTexture = (this.edges.shadow ? blurred(this.shadowBlur) : Texture.EMPTY).source;
    this.resources.uGlowTexture = (this.edges.glow ? blurred(this.glowBlur) : Texture.EMPTY).source;
    filterManager.applyFilter(this, input, output, clearMode);
    this.resources.uShadowTexture = Texture.EMPTY.source;
    this.resources.uGlowTexture = Texture.EMPTY.source;
    for (const texture of borrowed) {
      TexturePool.returnTexture(texture);
    }
  }

  override destroy(): void {
    this.shadowBlur.destroy();
    this.glowBlur.destroy();
    this.copy.destroy();
    super.destroy();
  }
}

/** Vignette, feather and mask, by where a pixel is in the element box, then the element's opacity. */
export class ShadeFilter extends PlacedFilter {
  private readonly values: ShadeUniforms;

  constructor() {
    const values = shadeUniforms();
    super({
      glProgram: program('moonbase-shade', SHADE_FRAGMENT),
      resources: { shadeUniforms: values, uMaskTexture: Texture.EMPTY.source },
    });
    this.values = values;
  }

  set vignette(value: { strength: number; size: number; softness: number } | null) {
    this.values.uniforms.uVignette.set(value ? [value.strength, value.size, value.softness] : [0, 0, 0]);
  }

  /** Width of the soft edge in box pixels, 0 for none. */
  set feather(value: number) {
    this.values.uniforms.uFeather = value;
  }

  set opacity(value: number) {
    this.values.uniforms.uOpacity = value;
  }

  setMask(texture: Texture | null, inverted: boolean): void {
    this.resources.uMaskTexture = (texture ?? Texture.EMPTY).source;
    this.values.uniforms.uMask.set([texture ? 1 : 0, inverted ? 1 : 0]);
  }

  protected placeAt(place: LayerPlace, bounds: Bounds): void {
    const u = this.values.uniforms;
    u.uOrigin.set(originOf(place, bounds));
    const m = place.boxFromOutput;
    u.uRowX.set([m.a, m.c, m.tx]);
    u.uRowY.set([m.b, m.d, m.ty]);
    u.uBox.set([place.boxWidth, place.boxHeight]);
  }
}
