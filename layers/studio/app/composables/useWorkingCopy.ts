import { onBeforeUnmount, onMounted, watch } from 'vue';

import { WORKING_COPY_BYTES_ID, WORKING_COPY_DELAY_MS, type WorkingCopyStore } from '../application/working-copy';
import { withAssetDigests } from '../infrastructure/assets/asset-digest';
import { peekAssetBlob } from '../infrastructure/assets/asset-session';
import { createIndexedDbAssetByteStore } from '../infrastructure/assets/indexed-db-asset-byte-store';
import { createIndexedDbWorkingCopyStore } from '../infrastructure/working-copy/indexed-db-working-copy';
import { hydrateWorkingCopyAssets, syncWorkingCopyBytes } from '../infrastructure/working-copy/working-copy-bytes';
import type { Project } from '../models/project.domain';
import { parseProjectFile, serializeProjectFile } from '../serialization/project-file';
import { useBridgeProjectSyncStore } from '../store/bridge-project-sync.store';
import { useStudioSessionStore } from '../store/studio-session.store';

let workingCopyStore: WorkingCopyStore | null = null;
const copyStore = (): WorkingCopyStore => (workingCopyStore ??= createIndexedDbWorkingCopyStore());

/** Blob written under each asset key in this tab, so an edit does not rewrite unchanged bytes. */
const writtenBytes = new Map<string, Blob>();

const rememberBytes = (project: Project) => {
  writtenBytes.clear();
  for (const asset of project.assets) {
    const blob = asset.location.kind === 'storageKey' ? peekAssetBlob(asset.id) : undefined;
    if (blob && asset.location.kind === 'storageKey') {
      writtenBytes.set(asset.location.key, blob);
    }
  }
};

/**
 * Opens the working copy left by the last session, if there is one.
 *
 * Returns `false` when there is nothing to restore or the copy no longer parses; boot then
 * creates a new project. Client only.
 */
export async function restoreWorkingCopy(): Promise<boolean> {
  if (!import.meta.client) {
    return false;
  }
  const store = useStudioSessionStore();
  const sync = useBridgeProjectSyncStore();
  let copy;
  try {
    copy = await copyStore().load();
  } catch (error) {
    console.warn('[studio] working copy not readable', error);
    return false;
  }
  if (!copy) {
    return false;
  }
  const parsed = parseProjectFile(copy.file);
  if (!parsed.ok) {
    console.warn('[studio] working copy does not parse, starting a new project', parsed.error);
    return false;
  }
  try {
    await hydrateWorkingCopyAssets(createIndexedDbAssetByteStore(), parsed.project);
  } catch (error) {
    console.warn('[studio] working copy assets not readable', error);
  }
  // A copy saved before asset digests existed gets them now. It is then another document than the
  // one Bridge may hold under the saved revision, so that revision is not offered.
  const project = await withAssetDigests(parsed.project).catch(() => parsed.project);
  const unchanged = project === parsed.project;
  rememberBytes(project);
  if (copy.revision !== null && unchanged) {
    sync.offerRestoredRevision(project.id, copy.revision);
  }
  store.setAudioMigrationConflicts(parsed.conflicts);
  return store.restoreProject(project, copy.dirty || !unchanged).ok;
}

/**
 * Writes the open document to the working copy shortly after each committed change, and when
 * another project opens. Not during a drag, and never a lent project. Mount once in the studio workspace.
 */
export function useWorkingCopyAutosave() {
  const store = useStudioSessionStore();
  const sync = useBridgeProjectSyncStore();
  const byteStore = createIndexedDbAssetByteStore();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let openId: string | null = null;
  let stop: (() => void) | null = null;
  let writing: Promise<void> = Promise.resolve();

  const write = () => {
    timer = null;
    const project = store.ownProject;
    if (!project) {
      return;
    }
    const revision = sync.state.localProjectId === project.id ? sync.state.local : null;
    const copy = {
      file: serializeProjectFile(project),
      dirty: store.ownDirty,
      revision,
      savedAt: new Date().toISOString(),
    };
    writing = writing
      .then(async () => {
        await copyStore().save(copy);
        await syncWorkingCopyBytes(byteStore, project, writtenBytes);
      })
      .catch((error: unknown) => console.warn('[studio] working copy not saved', error));
  };

  const schedule = (immediately: boolean) => {
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(write, immediately ? 0 : WORKING_COPY_DELAY_MS);
  };

  onMounted(() => {
    stop = watch(
      () => [store.ownProject, store.ownDirty, store.gestureActive, sync.state.local] as const,
      ([project, , gesture]) => {
        if (!project) {
          if (openId !== null) {
            openId = null;
            writtenBytes.clear();
            writing = writing
              .then(async () => {
                await copyStore().clear();
                await byteStore.removeProject(WORKING_COPY_BYTES_ID);
              })
              .catch((error: unknown) => console.warn('[studio] working copy not cleared', error));
          }
          return;
        }
        if (gesture) {
          return;
        }
        const opened = project.id !== openId;
        openId = project.id;
        schedule(opened);
      },
      { immediate: true },
    );
    window.addEventListener('pagehide', flush);
  });

  /** Writes a pending change now: the tab is going away. */
  function flush() {
    if (timer) {
      clearTimeout(timer);
      write();
    }
  }

  onBeforeUnmount(() => {
    flush();
    stop?.();
    window.removeEventListener('pagehide', flush);
  });
}
