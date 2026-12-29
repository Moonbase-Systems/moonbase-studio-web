import { editedTextIds } from '../application/element-frame';
import { programFonts } from '../infrastructure/fonts/program-fonts';
import type { Project } from '../models/project.domain';
import { useStudioSessionStore } from '../store/studio-session.store';

/**
 * A font file that arrives after the editor opened: text edited since then was measured with a stand-in
 * typeface, so its frame is measured again. Text as it came with the project keeps its saved frame.
 */
export function useLateProgramFonts(): void {
  const store = useStudioSessionStore();
  let opened: Project | null = null;

  watch(
    () => store.project?.id,
    () => {
      opened = store.project ?? null;
    },
    { immediate: true, flush: 'sync' },
  );

  watch(programFonts.revision, () => {
    if (!store.project || !opened) {
      return;
    }
    const edited = editedTextIds(opened, store.project);
    if (edited.length > 0) {
      store.remeasureText(edited);
    }
  });
}
