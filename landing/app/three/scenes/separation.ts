/* Still a stub: an empty scene that is never active. */
import { Scene } from 'three';

import type { LandingSceneFactory } from '../types';

export const createSeparationScene: LandingSceneFactory = () => ({
  id: 'separation',
  root: new Scene(),
  isActive: () => false,
  update: () => {},
  dispose: () => {},
});
