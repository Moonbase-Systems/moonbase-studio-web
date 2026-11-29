export interface SceneViewProps {
  name: string;
  open?: boolean;
  selected?: boolean;
  renaming?: boolean;
  renameDraft?: string;
  renameError?: string | null;
  /** Bridge reports this scene on Program. */
  program?: boolean;
}

export { default as SceneView } from './SceneView.vue';
