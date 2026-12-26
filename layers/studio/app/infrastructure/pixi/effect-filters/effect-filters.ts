/**
 * The Pixi filters of the element effects. Every one is told its numbers by `EffectChain` and works
 * on a texture with one texel per output pixel.
 */
import {
  type Bounds,
  defaultFilterVert,
  Filter,
  type FilterSystem,
  GlProgram,
  type RenderSurface,
  Texture,
  UniformGroup,
} from 'pixi.js';

import type { Affine } from './effect-geometry';
import { textureOrigin } from './effect-geometry';
import type { GradePlan } from './effect-plan';
import { GRADE_FRAGMENT, PIXELATE_FRAGMENT, SHADE_FRAGMENT, SHARPEN_FRAGMENT } from './effect-shaders';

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
  });

const sharpenUniforms = () => new UniformGroup({ uStrength: float(0) });

const pixelateUniforms = () => new UniformGroup({ uOrigin: vec(3), uSize: float(1) });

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
type ShadeUniforms = ReturnType<typeof shadeUniforms>;

export class GradeFilter extends Filter {
  private readonly values: GradeUniforms;

  constructor() {
    // Pixi binds only the resources the constructor gets.
    const values = gradeUniforms();
    super({ glProgram: program('moonbase-grade', GRADE_FRAGMENT), resources: { gradeUniforms: values } });
    this.values = values;
  }

  set plan({ chroma, luma, color }: GradePlan) {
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
