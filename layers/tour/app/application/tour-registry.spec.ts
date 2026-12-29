import { describe, expect, it } from 'vitest';
import { computed, ref } from 'vue';

import { createTourRegistry } from './tour-registry';

describe('tour registry', () => {
  it('tells a reader about an entry that came later, and about its state', () => {
    const registry = createTourRegistry<() => boolean>();
    const online = ref(false);
    const met = computed(() => registry.get('online')?.() ?? false);
    expect(met.value).toBe(false);
    const remove = registry.register('online', () => online.value);
    expect(met.value).toBe(false);
    online.value = true;
    expect(met.value).toBe(true);
    remove();
    expect(met.value).toBe(false);
  });

  it('keeps a newer entry when the older one is taken back', () => {
    const registry = createTourRegistry<() => string>();
    const removeOld = registry.register('device', () => 'old');
    registry.register('device', () => 'new');
    removeOld();
    expect(registry.get('device')?.()).toBe('new');
  });

  it('lists the entries in the order they came', () => {
    const registry = createTourRegistry<{ id: string }>();
    registry.register('one', { id: 'one' });
    const removeTwo = registry.register('two', { id: 'two' });
    registry.register('three', { id: 'three' });
    removeTwo();
    expect(registry.all().map((entry) => entry.id)).toEqual(['one', 'three']);
  });
});
