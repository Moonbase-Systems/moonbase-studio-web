/* Still a stub: an empty scene that is never active. */
import { Scene } from 'three';

import type { LandingSceneFactory } from '../types';

export const createLaunchScene: LandingSceneFactory = () => ({
  id: 'launch',
  root: new Scene(),
  isActive: () => false,
  update: () => {},
  dispose: () => {},
});
