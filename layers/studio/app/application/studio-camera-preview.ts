export type StudioCameraPreviewState = 'no-source' | 'offline' | 'unsupported' | 'other-project' | 'live';

/**
 * What the camera thumbnail in the plan inspector can show. The first state that applies wins:
 * a camera with no source says so even when Bridge is away.
 */
export const studioCameraPreviewState = (input: {
  sourceId: string | null;
  sourceExists: boolean;
  connected: boolean;
  canPreviewSources: boolean;
  loadedProjectId: string | null;
  projectId: string;
}): StudioCameraPreviewState => {
  if (!input.sourceId || !input.sourceExists) {
    return 'no-source';
  }
  if (!input.connected) {
    return 'offline';
  }
  if (!input.canPreviewSources) {
    return 'unsupported';
  }
  // Bridge answers 404 for a source that is not in the project it has loaded.
  if (input.loadedProjectId !== input.projectId) {
    return 'other-project';
  }
  return 'live';
};
