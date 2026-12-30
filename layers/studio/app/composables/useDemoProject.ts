import {
  buildDemoProject,
  DEMO_FILES,
  type DemoProject,
  type DemoProjectKind,
  type DemoProjectTexts,
} from '../application/demo-project';
import { withAssetDigests } from '../infrastructure/assets/asset-digest';
import { holdAssetBlob, releaseAssets } from '../infrastructure/assets/asset-session';
import { useStudioSessionStore } from '../store/studio-session.store';

/** The files of the open demo project. The files of the user stay held beside them. */
let heldAssets: string[] = [];
/** Grows with every opening and closing, so a slow opening that nobody wants any more gives up. */
let turn = 0;

/**
 * Opens the demo project over the project of the user, and brings that one back. The project of the user waits with
 * its undo and its unsaved changes, and nothing of the demo is saved.
 */
export function useDemoProject() {
  const { t } = useI18n();
  const session = useStudioSessionStore();

  const texts = (kind: DemoProjectKind): DemoProjectTexts => ({
    name: t(`studio.demoProject.name.${kind}`),
    scenes: {
      talk: t('studio.demoProject.scenes.talk'),
      presentation: t('studio.demoProject.scenes.presentation'),
      guest: t('studio.demoProject.scenes.guest'),
      pause: t('studio.demoProject.scenes.pause'),
    },
    tracks: {
      microphone: t('studio.demoProject.tracks.microphone'),
      music: t('studio.demoProject.tracks.music'),
      guest: t('studio.demoProject.tracks.guest'),
    },
    jingle: t('studio.demoProject.jingle'),
    effect: t('studio.demoProject.effect'),
    slide: { title: t('studio.demoProject.slide.title'), points: t('studio.demoProject.slide.points') },
    backSoon: t('studio.demoProject.backSoon'),
  });

  function closeDemoProject(): void {
    turn += 1;
    session.returnProject();
    releaseAssets(heldAssets);
    heldAssets = [];
  }

  /** `null`: a file did not load, the document of the user is being saved, or it was closed in the meantime. */
  async function openDemoProject(input: { kind: DemoProjectKind; hasFader: boolean }): Promise<DemoProject | null> {
    const mine = (turn += 1);
    const built = buildDemoProject({
      ...input,
      texts: texts(input.kind),
      ctx: { generateId: () => crypto.randomUUID(), now: () => new Date().toISOString() },
    });
    try {
      const files = await Promise.all(
        built.assets.map(async ({ id, file }) => {
          const answer = await fetch(DEMO_FILES[file].path);
          if (!answer.ok) {
            throw new Error(`${DEMO_FILES[file].path}: ${answer.status}`);
          }
          return { id, blob: await answer.blob(), mimeType: DEMO_FILES[file].mimeType };
        }),
      );
      const blobs = new Map(files.map(({ id, blob }) => [id, blob]));
      const project = await withAssetDigests(built.project, (id) => blobs.get(id));
      if (mine !== turn) {
        return null;
      }
      files.forEach(({ id, blob, mimeType }) => holdAssetBlob(id, blob, mimeType));
      const ids = files.map(({ id }) => id);
      if (!session.lendProject(project)) {
        releaseAssets(ids);
        return null;
      }
      releaseAssets(heldAssets);
      heldAssets = ids;
      return { ...built, project };
    } catch (error) {
      console.warn('[studio] demo project not opened', error);
      return null;
    }
  }

  return { openDemoProject, closeDemoProject };
}
