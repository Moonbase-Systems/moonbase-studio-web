/**
 * The filters of one element, in the pipeline order of `element-effects.md`. Kept between syncs, so
 * an edit changes uniforms and not shaders.
 *
 * Filter textures get the resolution `1 / frame scale`: one texel per output pixel, in the preview
 * as in the output frame, so lengths in the shaders are the spec's output pixels.
 */
import { type BLEND_MODES, BlurFilter, type Container, type Filter, Rectangle, type Texture } from 'pixi.js';

import {
  EdgesFilter,
  GradeFilter,
  type LayerPlace,
  PixelateFilter,
  ShadeFilter,
  SharpenFilter,
} from './effect-filters';
import { type Affine, type Box, compose, IDENTITY, intersect, invert, screenPadding } from './effect-geometry';
import { type EffectPlan, type EffectStage, planStages } from './effect-plan';
import type { LutTexture } from './lut-texture';

export type EffectChainState = {
  plan: EffectPlan;
  /** The element's opacity times its group's. */
  opacity: number;
  blendMode: BLEND_MODES;
  /** The mask picture, once it has loaded. */
  mask: Texture | null;
  /** The table of the LUT, once it has loaded. */
  lut: LutTexture | null;
  box: { width: number; height: number };
  /** The content is a picture clipped to the box, so the layer is no larger than the box. */
  clippedToBox: boolean;
};

/** Content space to the space of `frame`, from the local transforms: valid before Pixi renders. */
export const transformTo = (frame: Container, content: Container): Affine => {
  let matrix = IDENTITY;
  for (let node: Container | null = content; node && node !== frame; node = node.parent) {
    node.updateLocalTransform();
    matrix = compose(node.localTransform, matrix);
  }
  return matrix;
};

export class EffectChain {
  private grade: GradeFilter | null = null;
  private sharpen: SharpenFilter | null = null;
  private pixelate: PixelateFilter | null = null;
  private blur: BlurFilter | null = null;
  private shade: ShadeFilter | null = null;
  private edges: EdgesFilter | null = null;
  private stages: EffectStage[] = [];
  private state: EffectChainState | null = null;

  constructor(private readonly content: Container) {}

  update(state: EffectChainState): void {
    this.state = state;
    const { plan } = state;
    const stages = planStages(plan);
    const changed = stages.join() !== this.stages.join();
    this.stages = stages;
    const filters = stages.map((stage) => this.filterFor(stage, plan));
    this.grade?.setLut(state.lut, plan.grade?.lut?.intensity ?? 0);

    if (this.shade) {
      // Opacity comes last: when edge effects follow, they apply it.
      this.shade.opacity = plan.edges ? 1 : state.opacity;
      this.shade.vignette = plan.vignette;
      this.shade.feather = plan.feather ?? 0;
      this.shade.setMask(plan.mask ? state.mask : null, plan.mask?.inverted ?? false);
    }
    if (this.edges) {
      this.edges.opacity = state.opacity;
    }
    filters.forEach((filter, index) => {
      filter.blendMode = index === filters.length - 1 ? state.blendMode : 'normal';
    });
    if (changed) {
      this.content.filters = filters;
    }
  }

  /** `null` lets go of a picture that is about to be released. */
  setMask(texture: Texture | null): void {
    if (this.state?.plan.mask) {
      this.state.mask = texture;
      this.shade?.setMask(texture, this.state.plan.mask.inverted);
    }
  }

  /** `null` lets go of a table that is about to be released. */
  setLut(lut: LutTexture | null): void {
    if (this.state) {
      this.state.lut = lut;
      this.grade?.setLut(lut, this.state.plan.grade?.lut?.intensity ?? 0);
    }
  }

  private filterFor(stage: EffectStage, plan: EffectPlan): Filter {
    switch (stage) {
      case 'grade': {
        this.grade ??= new GradeFilter();
        this.grade.plan = plan.grade!;
        return this.grade;
      }
      case 'sharpen': {
        this.sharpen ??= new SharpenFilter();
        this.sharpen.strength = plan.sharpen!;
        return this.sharpen;
      }
      case 'pixelate': {
        this.pixelate ??= new PixelateFilter();
        this.pixelate.size = plan.pixelate!;
        return this.pixelate;
      }
      case 'blur': {
        this.blur ??= new BlurFilter();
        return this.blur;
      }
      case 'shade': {
        this.shade ??= new ShadeFilter();
        return this.shade;
      }
      case 'edges': {
        this.edges ??= new EdgesFilter();
        this.edges.plan = plan.edges!;
        return this.edges;
      }
    }
  }

  private byStage(): Record<EffectStage, Filter | null> {
    const { grade, sharpen, pixelate, blur, shade, edges } = this;
    return { grade, sharpen, pixelate, blur, shade, edges };
  }

  private get filters(): Filter[] {
    const byStage = this.byStage();
    return this.stages.map((stage) => byStage[stage]!);
  }

  /**
   * Sizes the chain for the way `frame` is drawn now. Call before each render. While `cropping`,
   * the picture outside the box is shown too.
   */
  prepare(frame: Container, cropping = false): void {
    const state = this.state;
    const scale = frame.scale.x;
    if (!state || !(scale > 0)) {
      return;
    }
    if (this.blur && state.plan.blur !== null) {
      this.blur.strength = state.plan.blur * scale;
    }
    this.filters.forEach((filter, index) => {
      filter.resolution = 1 / scale;
      filter.antialias = 'inherit';
      // Pixi adds up the paddings of a chain; the first filter carries the whole layer's.
      filter.padding = index === 0 ? screenPadding(state.plan.padding, scale) : 0;
    });

    const toFrame = transformTo(frame, this.content);
    const place: LayerPlace = {
      frameX: frame.position.x,
      frameY: frame.position.y,
      scale,
      boxFromOutput: invert(toFrame) ?? { a: 0, b: 0, c: 0, d: 0, tx: -1, ty: -1 },
      boxWidth: state.box.width,
      boxHeight: state.box.height,
    };
    for (const filter of [this.pixelate, this.shade, this.edges]) {
      if (filter) {
        filter.place = place;
      }
    }
    this.content.filterArea = this.layerArea(state.box, state.clippedToBox && !cropping) as Rectangle;
  }

  /** The content's own bounds: the layer the filters work on, before its padding. */
  private layerArea(box: EffectChainState['box'], clippedToBox: boolean): Rectangle | undefined {
    const bounds = this.content.getLocalBounds();
    let area: Box | null = { x: bounds.minX, y: bounds.minY, width: bounds.width, height: bounds.height };
    if (clippedToBox) {
      area = intersect(area, { x: 0, y: 0, width: box.width, height: box.height });
    }
    return area ? new Rectangle(area.x, area.y, area.width, area.height) : undefined;
  }

  destroy(): void {
    if (!this.content.destroyed) {
      this.content.filters = null;
      this.content.filterArea = undefined as unknown as Rectangle;
    }
    for (const filter of Object.values(this.byStage())) {
      filter?.destroy();
    }
    this.grade = null;
    this.sharpen = null;
    this.pixelate = null;
    this.blur = null;
    this.shade = null;
    this.edges = null;
    this.stages = [];
    this.state = null;
  }
}
