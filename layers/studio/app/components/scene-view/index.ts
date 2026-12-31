import type { SceneProgramAction } from '../../application/program-view';

export interface SceneViewProps {
  name: string;
  open?: boolean;
  selected?: boolean;
  renaming?: boolean;
  renameDraft?: string;
  renameError?: string | null;
  /** Bridge reports this scene on Program (`program`), and RTMP is live (`on_air`). */
  program?: 'program' | 'on_air' | null;
  /** The "PGM" button of this row; `null` shows none. */
  programAction?: SceneProgramAction;
  /** The scene open in the editor. Its row and its "PGM" button are the ones a tour points at. */
  active?: boolean;
}

export { default as SceneView } from './SceneView.vue';
