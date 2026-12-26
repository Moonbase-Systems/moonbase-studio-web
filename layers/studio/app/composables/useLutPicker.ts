import { addEffect, setEffectParameter } from '../application/effect-list';
import { importLutFile, type LutImportError } from '../infrastructure/assets/lut-file';
import type { AssetId, ElementId, SceneId } from '../models/ids.domain';
import { useStudioSessionStore } from '../store/studio-session.store';

const ERROR_KEYS: Record<LutImportError['kind'], string> = {
  'too-large': 'studio.properties.appearance.lut.tooLarge',
  'invalid-lut': 'studio.properties.appearance.lut.invalid',
  'not-added': 'studio.properties.appearance.lut.notAdded',
};

export type LutPickTarget = {
  sceneId: SceneId;
  elementId: ElementId;
  /** The LUT effect that takes the file; `null` adds a new one. */
  effectId: string | null;
};

/**
 * What happens between "choose a .cube file" and the effect that uses it. The target is kept from
 * the moment the dialog opens, and the layer is read again after the file: it may have changed.
 */
export function useLutPicker(onAdded: (effectId: string) => void) {
  const store = useStudioSessionStore();
  const target = ref<LutPickTarget | null>(null);
  const error = ref<{ effectId: string | null; key: string } | null>(null);

  function use(to: LutPickTarget, assetId: AssetId) {
    const element = store.project?.scenes
      .find((scene) => scene.id === to.sceneId)
      ?.elements.find((item) => item.id === to.elementId);
    if (!element) {
      return;
    }
    const id = to.effectId ?? crypto.randomUUID();
    const effects = to.effectId
      ? setEffectParameter(element.effects, to.effectId, 'assetId', assetId)
      : addEffect(element.type, element.effects, 'lut', id, undefined, assetId);
    if (effects && store.updateLayer(to.sceneId, to.elementId, { effects }).ok && !to.effectId) {
      onAdded(id);
    }
  }

  async function take(file: File) {
    const to = target.value;
    if (!to) {
      return;
    }
    error.value = null;
    // A new file and the effect that uses it are one undo step. The gesture opens when the file is
    // added, after it was read, so nothing else can happen inside it.
    let gesture = false;
    const imported = await importLutFile(
      {
        getProject: () => store.project,
        addAsset: (draft) => {
          gesture = true;
          store.beginGesture();
          return store.addAsset(draft);
        },
      },
      file,
    );
    if (imported.ok) {
      use(to, imported.value);
    } else {
      error.value = { effectId: to.effectId, key: ERROR_KEYS[imported.error.kind] };
    }
    if (gesture) {
      store.endGesture();
    }
  }

  return {
    error,
    use,
    take,
    aim: (next: LutPickTarget) => {
      target.value = next;
      error.value = null;
    },
    clearError: () => {
      error.value = null;
    },
  };
}
