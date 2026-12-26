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
import { GRADE_FRAGMENT, SHADE_FRAGMENT } from './effect-shaders';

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

const shadeUniforms = () =>
  new UniformGroup({
    uOrigin: vec(3),
    uRowX: vec(3),
    uRowY: vec(3),
    uBox: vec(2),
    uMask: vec(2),
    uOpacity: float(1),
  });

type GradeUniforms = ReturnType<typeof gradeUniforms>;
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

/** Mask, then the element's opacity. */
export class ShadeFilter extends Filter {
  private readonly values: ShadeUniforms;
  place: LayerPlace | null = null;

  constructor() {
    const values = shadeUniforms();
    super({
      glProgram: program('moonbase-shade', SHADE_FRAGMENT),
      resources: { shadeUniforms: values, uMaskTexture: Texture.EMPTY.source },
    });
    this.values = values;
  }

  set opacity(value: number) {
    this.values.uniforms.uOpacity = value;
  }

  setMask(texture: Texture | null, inverted: boolean): void {
    this.resources.uMaskTexture = (texture ?? Texture.EMPTY).source;
    this.values.uniforms.uMask.set([texture ? 1 : 0, inverted ? 1 : 0]);
  }

  override apply(filterManager: FilterSystem, input: Texture, output: RenderSurface, clearMode: boolean): void {
    const place = this.place;
    if (place) {
      const u = this.values.uniforms;
      const bounds = filterBounds(filterManager);
      // The third number turns screen pixels into output pixels.
      u.uOrigin.set([
        textureOrigin(bounds.minX, place.frameX, place.scale),
        textureOrigin(bounds.minY, place.frameY, place.scale),
        1 / place.scale,
      ]);
      const m = place.boxFromOutput;
      u.uRowX.set([m.a, m.c, m.tx]);
      u.uRowY.set([m.b, m.d, m.ty]);
      u.uBox.set([place.boxWidth, place.boxHeight]);
    }
    filterManager.applyFilter(this, input, output, clearMode);
  }
}
