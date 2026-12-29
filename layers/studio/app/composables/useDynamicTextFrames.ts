import { watch } from 'vue';

import { programFonts } from '../infrastructure/fonts/program-fonts';
import { useStudioSessionStore } from '../store/studio-session.store';

/**
 * Keeps the frames of dynamic text around the whole text. They are measured again when a project opens,
 * because an older Studio could save a frame measured with a stand-in typeface, and when a font file
 * arrives after the editor opened. A corrected frame is a change of the document like any other: it goes
 * to Bridge and to the working copy, and the project asks to be saved.
 *
 * Runs after the other watchers of the project (`post`). The sync with Bridge has then seen the document
 * as it was opened, so the revision restored with a working copy is not taken for the corrected one.
 */
export function useDynamicTextFrames(): void {
  const store = useStudioSessionStore();

  watch(
    [() => store.project?.id, programFonts.settled, programFonts.revision],
    ([projectId, settled]) => {
      if (projectId && settled) {
        store.remeasureText(programFonts.isReady);
      }
    },
    { immediate: true, flush: 'post' },
  );
}
