import type { AudioTrackPresence } from '../models/audio.domain';
import type { ElementId, SceneId, SourceId } from '../models/ids.domain';
import type { Project } from '../models/project.domain';
import type { AnimationFormat, AnimationMediaKind } from '../models/source.domain';
import type { createStudioService } from './studio.service';

type Service = ReturnType<typeof createStudioService>;

export type AnimationFileStore = Pick<
  Service,
  | 'runTransaction'
  | 'addAsset'
  | 'updateAnimationSource'
  | 'renameSource'
  | 'settleVisualSoundAfterFile'
  | 'updateLayer'
> & { getProject: () => Project | null };

export type PickedAnimationFile = {
  name: string;
  sourceName: string;
  mimeType: string | undefined;
  byteSize: number;
  width: number | undefined;
  height: number | undefined;
  /** Bridge knows the file by it. Without one the layer and its sound stay in the browser. */
  sha256: string | undefined;
  mediaKind: AnimationMediaKind;
  format: AnimationFormat;
  /** The track of the file that was there. `unknown` when its bytes are not at hand. */
  oldTrack: AudioTrackPresence;
  newTrack: AudioTrackPresence;
};

/**
 * Puts a picked file on the animation source of a layer: the asset, the source, the layer's size
 * and the sound channel, as one undo step. The asset id is returned, so the caller can hold the
 * bytes for it. A first file with a sound track turns the sound on; see `decideSoundAfterFile`.
 */
export const applyAnimationFile = (
  store: AnimationFileStore,
  target: { sceneId: SceneId; layerId: ElementId; sourceId: SourceId },
  file: PickedAnimationFile,
): string | null => {
  const projectBefore = store.getProject();
  const source = projectBefore?.sources.find((item) => item.id === target.sourceId);
  const hadFile = source?.type === 'animation' && source.assetId !== undefined;
  const assetIdsBefore = new Set(projectBefore?.assets.map((asset) => asset.id) ?? []);
  let createdAssetId: string | null = null;
  const result = store.runTransaction(() => {
    const added = store.addAsset({
      name: file.name.slice(0, 256),
      type: file.mediaKind === 'video' ? 'video' : 'gif',
      location: { kind: 'storageKey', key: `local/${crypto.randomUUID()}` },
      availability: 'available',
      metadata: {
        mimeType: file.mimeType || undefined,
        byteSize: file.byteSize,
        width: file.width,
        height: file.height,
        sha256: file.sha256,
      },
    });
    if (!added.ok) {
      return added;
    }
    const asset = store.getProject()?.assets.find((item) => !assetIdsBefore.has(item.id));
    if (!asset) {
      return { ok: false as const, error: { kind: 'invalid-state' as const, reason: 'Asset was not created' } };
    }
    createdAssetId = asset.id;
    const updated = store.updateAnimationSource(target.sourceId, {
      assetId: asset.id,
      mediaKind: file.mediaKind,
      format: file.format,
    });
    if (!updated.ok) {
      return updated;
    }
    const renamed = store.renameSource(target.sourceId, file.sourceName);
    if (!renamed.ok) {
      return renamed;
    }
    const settled = store.settleVisualSoundAfterFile(target.sourceId, {
      hadFile,
      oldTrack: file.oldTrack,
      newTrack: file.mediaKind === 'video' ? file.newTrack : 'no',
    });
    if (!settled.ok || !file.width || !file.height) {
      return settled;
    }
    return store.updateLayer(target.sceneId, target.layerId, {
      transform: { width: file.width, height: file.height },
    });
  });
  return result.ok ? createdAssetId : null;
};
