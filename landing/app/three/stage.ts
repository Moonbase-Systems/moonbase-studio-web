/* The one WebGL canvas of the site. Still a stub: it creates no renderer and draws nothing. */
import type { LandingStageHandle, LandingStageOptions } from './types';

export const createLandingStage = async (_options: LandingStageOptions): Promise<LandingStageHandle> => ({
  dispose: () => {},
});
