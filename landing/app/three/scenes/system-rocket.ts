/* Still a stub: an empty scene that is never active. */
import { Scene } from 'three';

import type { LandingSceneFactory } from '../types';

export const createSystemRocketScene: LandingSceneFactory = () => ({
  id: 'system-rocket',
  root: new Scene(),
  isActive: () => false,
  update: () => {},
  dispose: () => {},
});
