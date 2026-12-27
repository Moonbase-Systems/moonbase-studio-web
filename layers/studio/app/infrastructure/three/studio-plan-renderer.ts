import {
  MOUSE,
  type Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

import { clampToRoom, floorPointFromRay, headingDeg, snapDeg, topViewFrustum } from '../../application/studio-geometry';
import { sameStudioPlanRotation, type StudioPlanRotation } from '../../application/studio-plan-gizmo';
import { declutterPlanLabels } from '../../application/studio-plan-labels';
import type { StudioPlanModel } from '../../application/studio-plan-model';
import type { StudioItemRef } from '../../models/editor.domain';
import type { FloorPoint } from '../../models/studio.domain';
import { placeStartViews, rotationOf } from './studio-plan-camera';
import { pickAt, type StudioPick } from './studio-plan-pick';
import { createPlanScene } from './studio-plan-scene';
import type { StudioPlanColors } from './three-colors';

export type StudioPlanView = 'perspective' | 'top';

export type StudioPlanCallbacks = {
  select(ref: StudioItemRef | null): void;
  /** A drag of an item, or of the rotation handle of a camera (`{ kind: 'camera', id }`), begins. */
  dragStart(ref: StudioItemRef): void;
  dragMove(ref: StudioItemRef, position: FloorPoint): void;
  rotateMove(cameraId: string, rotationDeg: number): void;
  dragEnd(cancelled: boolean): void;
  /** The view camera turned (orbit, projection, Reset). Called after a drawn frame, only on a change. */
  viewChange(rotation: StudioPlanRotation): void;
};

/** Pointer travel (px) under which a press and release count as a click. */
const CLICK_SLOP_PX = 3;
const TOP_VIEW_MARGIN_M = 0.5;
/** Who keeps their label where labels meet; 0 and 1 are the hovered and the selected item. */
const LABEL_RANK: Record<StudioItemRef['kind'], number> = { camera: 2, person: 3, microphone: 4 };

/**
 * The only place that owns a WebGL context. It draws on demand (no animation loop, no damping),
 * so there is nothing to slow down for `prefers-reduced-motion`. Reset and a change of projection
 * jump at once, without a camera animation.
 */
type RendererOptions = {
  host: HTMLElement;
  colors: StudioPlanColors;
  /** Tailwind classes of a label. They are written in a `.vue` file so Tailwind scans them. */
  labelClass: string;
  callbacks: StudioPlanCallbacks;
};

/** Creates the WebGL context. When the rest of the set-up throws, the context is given back. */
export function createStudioPlanRenderer(options: RendererOptions) {
  const { host, colors } = options;
  const renderer = new WebGLRenderer({ antialias: true, alpha: false });
  const labelRenderer = new CSS2DRenderer();
  try {
    renderer.setClearColor(colors.surface);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    host.appendChild(renderer.domElement);
    // A stacking context of its own: the labels carry z-indexes and must stay under the buttons over the view.
    Object.assign(labelRenderer.domElement.style, {
      position: 'absolute',
      inset: '0',
      pointerEvents: 'none',
      zIndex: '0',
    });
    host.appendChild(labelRenderer.domElement);
    return buildStudioPlanRenderer(renderer, labelRenderer, options);
  } catch (error) {
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
    labelRenderer.domElement.remove();
    throw error;
  }
}

function buildStudioPlanRenderer(renderer: WebGLRenderer, labelRenderer: CSS2DRenderer, options: RendererOptions) {
  const { host, colors, labelClass, callbacks } = options;

  const createLabel = (text: string): Object3D => {
    const element = document.createElement('div');
    element.className = labelClass;
    element.textContent = text;
    const label = new CSS2DObject(element);
    // The bottom edge of the text sits on the anchor point, so a label stands above its item.
    label.center.set(0.5, 1);
    return label;
  };

  const scene = new Scene();
  const planScene = createPlanScene(colors, createLabel);
  scene.add(planScene.root);

  const perspective = new PerspectiveCamera(40, 1, 0.1, 200);
  const top = new OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
  let view: StudioPlanView = 'perspective';
  let model: StudioPlanModel | null = null;
  let roomSignature = '';
  const targets = { perspective: new Vector3(), top: new Vector3() };

  const activeCamera = () => (view === 'perspective' ? perspective : top);

  // The pointer listeners come first (capture phase) so a press on an item can switch the controls off
  // before they see it.
  const raycaster = new Raycaster();
  const canvas = renderer.domElement;

  type Press = {
    pointerId: number;
    x: number;
    y: number;
    hit: StudioPick;
    /** Grab offset: item position minus the floor point under the pointer at the press. */
    offset: FloorPoint;
    started: boolean;
    /** Value to go back to on Escape. */
    original: { position: FloorPoint } | { rotationDeg: number } | null;
  };
  let press: Press | null = null;

  const ndcOf = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * 2 - 1,
      y: -(((event.clientY - box.top) / box.height) * 2 - 1),
    };
  };

  /** The point of the floor under the pointer, or `null` when the ray does not reach it. */
  const floorPointAt = (event: PointerEvent): FloorPoint | null => {
    const ndc = ndcOf(event);
    raycaster.setFromCamera(new Vector2(ndc.x, ndc.y), activeCamera());
    return floorPointFromRay(raycaster.ray.origin, raycaster.ray.direction);
  };

  const itemOf = (ref: StudioItemRef) => model?.items.find((item) => item.kind === ref.kind && item.id === ref.id);

  const endPress = () => {
    const finished = press;
    press = null;
    window.removeEventListener('keydown', onKeyDown);
    controls.enabled = true;
    canvas.style.cursor = '';
    if (finished && canvas.hasPointerCapture(finished.pointerId)) {
      canvas.releasePointerCapture(finished.pointerId);
    }
  };

  /** Puts the value from before the drag back and ends the gesture as cancelled. */
  function cancelPress() {
    const current = press;
    if (!current) {
      return;
    }
    const { hit, original, started } = current;
    if (started && original) {
      if (hit?.kind === 'handle' && 'rotationDeg' in original) {
        callbacks.rotateMove(hit.cameraId, original.rotationDeg);
      } else if (hit?.kind === 'item' && 'position' in original) {
        callbacks.dragMove(hit.ref, original.position);
      }
    }
    endPress();
    if (started) {
      callbacks.dragEnd(true);
    }
  }

  /** Escape during a drag cancels it. */
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !press?.started) {
      return;
    }
    event.preventDefault();
    cancelPress();
  }

  const onPointerDown = (event: PointerEvent) => {
    if (press || event.button !== 0) {
      return;
    }
    const hit = pickAt(raycaster, activeCamera(), ndcOf(event), planScene.root);
    const floor = floorPointAt(event);
    let offset: FloorPoint = { x: 0, z: 0 };
    let original: Press['original'] = null;
    if (hit?.kind === 'item') {
      const item = itemOf(hit.ref);
      if (item && floor) {
        offset = { x: item.position.x - floor.x, z: item.position.z - floor.z };
        original = { position: { ...item.position } };
      }
    } else if (hit?.kind === 'handle') {
      const item = itemOf({ kind: 'camera', id: hit.cameraId });
      if (item?.kind === 'camera') {
        original = { rotationDeg: item.rotationDeg };
      }
    }
    press = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, hit, offset, started: false, original };
    if (hit && original) {
      // The controls would turn the view. Keep the press for the item.
      controls.enabled = false;
      canvas.setPointerCapture(event.pointerId);
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    const current = press;
    if (current && event.pointerId !== current.pointerId) {
      return;
    }
    if (!current) {
      const under = pickAt(raycaster, activeCamera(), ndcOf(event), planScene.root);
      canvas.style.cursor = under ? 'grab' : '';
      hover(under?.kind === 'item' ? under.ref : null);
      return;
    }
    if (!current.hit || !current.original) {
      return;
    }
    if (!current.started) {
      if (Math.hypot(event.clientX - current.x, event.clientY - current.y) < CLICK_SLOP_PX) {
        return;
      }
      current.started = true;
      canvas.style.cursor = 'grabbing';
      window.addEventListener('keydown', onKeyDown);
      const ref: StudioItemRef =
        current.hit.kind === 'handle' ? { kind: 'camera', id: current.hit.cameraId } : current.hit.ref;
      callbacks.select(ref);
      callbacks.dragStart(ref);
    }
    const floor = floorPointAt(event);
    if (!floor || !model) {
      return;
    }
    if (current.hit.kind === 'handle') {
      const camera = itemOf({ kind: 'camera', id: current.hit.cameraId });
      if (camera) {
        const heading = headingDeg(camera.position, floor);
        callbacks.rotateMove(current.hit.cameraId, event.shiftKey ? snapDeg(heading, 15) : Math.round(heading));
      }
    } else {
      const target = clampToRoom({ x: floor.x + current.offset.x, z: floor.z + current.offset.z }, model.room);
      callbacks.dragMove(current.hit.ref, target);
    }
  };

  const onPointerUp = (event: PointerEvent) => {
    const current = press;
    if (!current || current.pointerId !== event.pointerId) {
      return;
    }
    const moved = Math.hypot(event.clientX - current.x, event.clientY - current.y) >= CLICK_SLOP_PX;
    endPress();
    if (current.started) {
      callbacks.dragEnd(false);
    } else if (!moved) {
      // A click. A handle is not a selectable thing: the camera stays selected.
      if (current.hit?.kind !== 'handle') {
        callbacks.select(current.hit ? current.hit.ref : null);
      }
    }
  };

  /** A cancelled pointer, or one that lost its capture, ends the drag like Escape does. */
  const onPointerCancel = (event: PointerEvent) => {
    if (press && event.pointerId === press.pointerId) {
      cancelPress();
    }
  };

  const onPointerLeave = () => hover(null);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('pointerdown', onPointerDown, { capture: true });
  canvas.addEventListener('pointermove', onPointerMove, { capture: true });
  canvas.addEventListener('pointerup', onPointerUp, { capture: true });
  canvas.addEventListener('pointercancel', onPointerCancel, { capture: true });
  canvas.addEventListener('lostpointercapture', onPointerCancel, { capture: true });

  const controls: OrbitControls = new OrbitControls(perspective, renderer.domElement);
  controls.enableDamping = false;

  let frame = 0;
  let disposed = false;
  let reported: StudioPlanRotation | null = null;
  /** Tells the gizmo how the view camera turned. Pan and zoom keep the rotation, so they report nothing. */
  const reportView = () => {
    const rotation = rotationOf(activeCamera());
    if (sameStudioPlanRotation(reported, rotation)) {
      return;
    }
    reported = rotation;
    callbacks.viewChange(rotation);
  };
  /** The item under the pointer: its label wins over the others. */
  let hovered: StudioItemRef | null = null;
  const rankOf = (label: Object3D) => {
    const ref = label.parent?.userData.studioRef as StudioItemRef | undefined;
    if (!ref) {
      return LABEL_RANK.microphone;
    }
    if (hovered?.kind === ref.kind && hovered.id === ref.id) {
      return 0;
    }
    return itemOf(ref)?.selected ? 1 : LABEL_RANK[ref.kind];
  };
  /** Labels that would cover each other step up or hide; `visibility` and the margin are not the renderer's. */
  const declutterLabels = () => {
    const labels: CSS2DObject[] = [];
    planScene.root.traverse((object) => {
      // A label behind the camera is not displayed and takes no room.
      if (object instanceof CSS2DObject && object.element.style.display !== 'none') {
        object.element.style.marginTop = '';
        labels.push(object);
      }
    });
    const boxes = labels.map((label) => {
      const { left, top, width, height } = label.element.getBoundingClientRect();
      return { left, top, width, height, rank: rankOf(label) };
    });
    // The buttons that lie over the view.
    const stage = host.closest('[data-studio-plan-stage]');
    const taken = [...(stage?.querySelectorAll('[data-plan-overlay] button, [data-studio-plan-navigator]') ?? [])].map(
      (element) => element.getBoundingClientRect(),
    );
    declutterPlanLabels(boxes, taken).forEach((lift, index) => {
      const { style } = labels[index]!.element;
      style.visibility = lift === null ? 'hidden' : '';
      style.marginTop = lift ? `-${lift}px` : '';
    });
  };
  const hover = (ref: StudioItemRef | null) => {
    if (hovered?.kind !== ref?.kind || hovered?.id !== ref?.id) {
      hovered = ref;
      requestRender();
    }
  };

  const render = () => {
    frame = 0;
    if (disposed) {
      return;
    }
    renderer.render(scene, activeCamera());
    labelRenderer.render(scene, activeCamera());
    reportView();
    declutterLabels();
  };
  const requestRender = () => {
    if (frame === 0 && !disposed) {
      frame = requestAnimationFrame(render);
    }
  };
  controls.addEventListener('change', requestRender);

  const applyFrustum = () => {
    if (!model) {
      return;
    }
    const aspect = Math.max(perspective.aspect, 0.01);
    const bounds = topViewFrustum(model.room, aspect, TOP_VIEW_MARGIN_M);
    Object.assign(top, bounds);
    top.updateProjectionMatrix();
  };

  const resetPoses = () => {
    if (!model) {
      return;
    }
    placeStartViews({ perspective, top, targets }, model.room);
    applyFrustum();
  };

  const configureControls = () => {
    controls.object = activeCamera();
    controls.target.copy(view === 'perspective' ? targets.perspective : targets.top);
    if (view === 'perspective') {
      controls.enableRotate = true;
      controls.minPolarAngle = 0.1;
      controls.maxPolarAngle = Math.PI / 2 - 0.05;
      controls.minDistance = 2;
      controls.maxDistance = 40;
      controls.mouseButtons.LEFT = MOUSE.ROTATE;
    } else {
      controls.enableRotate = false;
      controls.minPolarAngle = 0;
      controls.maxPolarAngle = Math.PI;
      controls.minDistance = 0;
      controls.maxDistance = Infinity;
      controls.mouseButtons.LEFT = MOUSE.PAN;
    }
    controls.update();
  };

  const resize = () => {
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (width === 0 || height === 0) {
      return;
    }
    renderer.setSize(width, height, false);
    labelRenderer.setSize(width, height);
    perspective.aspect = width / height;
    perspective.updateProjectionMatrix();
    applyFrustum();
    requestRender();
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);

  const update = (next: StudioPlanModel) => {
    model = next;
    planScene.sync(next);
    const signature = JSON.stringify(next.room);
    if (signature !== roomSignature) {
      roomSignature = signature;
      resetPoses();
      configureControls();
    }
    requestRender();
  };

  const setColors = (next: StudioPlanColors) => {
    renderer.setClearColor(next.surface);
    planScene.setColors(next);
    if (model) {
      planScene.sync(model);
    }
    requestRender();
  };

  const setView = (next: StudioPlanView) => {
    if (next === view) {
      return;
    }
    // Remember where the view of the other camera was left.
    targets[view].copy(controls.target);
    view = next;
    configureControls();
    requestRender();
  };

  /** Back to the start view in both projections; the projection stays. No animation. */
  const resetView = () => {
    if (!model) {
      return;
    }
    resetPoses();
    configureControls();
    requestRender();
  };

  resize();
  // The first measure of the labels may use the fallback font.
  void document.fonts.ready.then(requestRender);

  const dispose = () => {
    if (disposed) {
      return;
    }
    disposed = true;
    if (frame !== 0) {
      cancelAnimationFrame(frame);
    }
    window.removeEventListener('keydown', onKeyDown);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('pointerdown', onPointerDown, { capture: true });
    canvas.removeEventListener('pointermove', onPointerMove, { capture: true });
    canvas.removeEventListener('pointerup', onPointerUp, { capture: true });
    canvas.removeEventListener('pointercancel', onPointerCancel, { capture: true });
    canvas.removeEventListener('lostpointercapture', onPointerCancel, { capture: true });
    resizeObserver.disconnect();
    controls.dispose();
    planScene.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
    labelRenderer.domElement.remove();
  };

  return { update, setView, resetView, setColors, dispose };
}

export type StudioPlanRenderer = ReturnType<typeof createStudioPlanRenderer>;
