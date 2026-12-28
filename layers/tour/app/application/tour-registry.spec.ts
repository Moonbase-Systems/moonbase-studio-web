import { describe, expect, it } from 'vitest';
import { computed, ref } from 'vue';

import { createTourRegistry } from './tour-registry';

describe('tour registry', () => {
  it('tells a reader about an entry that came later, and about its state', () => {
    const registry = createTourRegistry<() => boolean>();
    const online = ref(false);
    const met = computed(() => registry.get('bridge')?.() ?? false);
    expect(met.value).toBe(false);
    const remove = registry.register('bridge', () => online.value);
    expect(met.value).toBe(false);
    online.value = true;
    expect(met.value).toBe(true);
    remove();
    expect(met.value).toBe(false);
  });

  it('keeps a newer entry when the older one is taken back', () => {
    const registry = createTourRegistry<() => string>();
    const removeOld = registry.register('camera', () => 'old');
    registry.register('camera', () => 'new');
    removeOld();
    expect(registry.get('camera')?.()).toBe('new');
  });
});
