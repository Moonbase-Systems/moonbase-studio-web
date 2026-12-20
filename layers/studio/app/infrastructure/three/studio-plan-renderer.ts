import {
  MOUSE,
  type Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

import { perspectivePose, topViewFrustum } from '../../application/studio-geometry';
import type { StudioPlanModel } from '../../application/studio-plan-model';
import type { StudioItemRef } from '../../models/editor.domain';
import { pickAt } from './studio-plan-pick';
import { createPlanScene } from './studio-plan-scene';
import type { StudioPlanColors } from './three-colors';

export type StudioPlanView = 'perspective' | 'top';

export type StudioPlanCallbacks = {
  select(ref: StudioItemRef | null): void;
};

/** Pointer travel (px) under which a press and release count as a click. */
const CLICK_SLOP_PX = 3;
const TOP_VIEW_HEIGHT_M = 20;
const TOP_VIEW_MARGIN_M = 0.5;

/**
 * The only place that owns a WebGL context. It draws on demand (no animation loop, no damping),
 * so there is nothing to slow down for `prefers-reduced-motion`.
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
    Object.assign(labelRenderer.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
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
    return new CSS2DObject(element);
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

  // The pointer listeners come first (capture phase), so gestures can later keep the controls out of the way.
  const raycaster = new Raycaster();
  let pressed: { x: number; y: number } | null = null;

  const ndcOf = (event: PointerEvent) => {
    const box = renderer.domElement.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * 2 - 1,
      y: -(((event.clientY - box.top) / box.height) * 2 - 1),
    };
  };

  const onPointerDown = (event: PointerEvent) => {
    pressed = { x: event.clientX, y: event.clientY };
  };
  const onPointerCancel = () => {
    pressed = null;
  };
  const onPointerUp = (event: PointerEvent) => {
    const start = pressed;
    pressed = null;
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) >= CLICK_SLOP_PX) {
      return;
    }
    const hit = pickAt(raycaster, activeCamera(), ndcOf(event), planScene.root);
    if (hit?.kind === 'handle') {
      return;
    }
    callbacks.select(hit ? hit.ref : null);
  };

  renderer.domElement.addEventListener('pointerdown', onPointerDown, { capture: true });
  renderer.domElement.addEventListener('pointerup', onPointerUp, { capture: true });
  renderer.domElement.addEventListener('pointercancel', onPointerCancel, { capture: true });

  const controls: OrbitControls = new OrbitControls(perspective, renderer.domElement);
  controls.enableDamping = false;

  let frame = 0;
  let disposed = false;
  const render = () => {
    frame = 0;
    if (disposed) {
      return;
    }
    renderer.render(scene, activeCamera());
    labelRenderer.render(scene, activeCamera());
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
    const pose = perspectivePose(model.room);
    perspective.position.set(pose.position.x, pose.position.y, pose.position.z);
    targets.perspective.set(pose.target.x, pose.target.y, pose.target.z);
    perspective.up.set(0, 1, 0);
    perspective.lookAt(targets.perspective);

    const centre = new Vector3(model.room.width / 2, 0, model.room.depth / 2);
    targets.top.copy(centre);
    top.position.set(centre.x, TOP_VIEW_HEIGHT_M, centre.z);
    top.up.set(0, 0, -1);
    top.zoom = 1;
    top.lookAt(centre);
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

  resize();

  const dispose = () => {
    if (disposed) {
      return;
    }
    disposed = true;
    if (frame !== 0) {
      cancelAnimationFrame(frame);
    }
    renderer.domElement.removeEventListener('pointerdown', onPointerDown, { capture: true });
    renderer.domElement.removeEventListener('pointerup', onPointerUp, { capture: true });
    renderer.domElement.removeEventListener('pointercancel', onPointerCancel, { capture: true });
    resizeObserver.disconnect();
    controls.dispose();
    planScene.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
    labelRenderer.domElement.remove();
  };

  return { update, setView, dispose };
}

export type StudioPlanRenderer = ReturnType<typeof createStudioPlanRenderer>;
