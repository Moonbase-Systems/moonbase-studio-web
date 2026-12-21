import type { BufferGeometry, Material, Object3D } from 'three';

type Disposable = { geometry?: BufferGeometry; material?: Material | Material[] };

/** Frees the GPU data of an object tree and takes it out of its parent. CSS labels remove their element on `removed`. */
export const disposeObjectTree = (root: Object3D): void => {
  root.traverse((object) => {
    const { geometry, material } = object as Object3D & Disposable;
    // A CSS2D label is a child here: only the root gets the `removed` event, so drop its element by hand.
    (object as { element?: Element }).element?.remove();
    geometry?.dispose();
    if (Array.isArray(material)) {
      material.forEach((item) => item.dispose());
    } else {
      material?.dispose();
    }
  });
  root.removeFromParent();
};
