import { describe, expect, it } from 'vitest';
import { createRenderer, h, nextTick, ref } from 'vue';

import { useMjpegImage } from './useMjpegImage';

/** Just enough of an element to see which `<img>` still has its address. */
class FakeNode {
  parent: FakeNode | null = null;
  children: FakeNode[] = [];
  attributes = new Map<string, unknown>();
  constructor(readonly tag: string) {}
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
}

const setup = (initial: string | null) => {
  const images: FakeNode[] = [];
  const detach = (node: FakeNode) => {
    if (node.parent) {
      node.parent.children = node.parent.children.filter((child) => child !== node);
      node.parent = null;
    }
  };
  const { createApp } = createRenderer<FakeNode, FakeNode>({
    createElement: (tag) => {
      const node = new FakeNode(tag);
      if (tag === 'img') {
        images.push(node);
      }
      return node;
    },
    createText: () => new FakeNode('#text'),
    createComment: () => new FakeNode('#comment'),
    setText: () => undefined,
    setElementText: () => undefined,
    insert: (node, parent, anchor) => {
      detach(node);
      node.parent = parent;
      const at = anchor ? parent.children.indexOf(anchor) : parent.children.length;
      parent.children.splice(at, 0, node);
    },
    remove: detach,
    parentNode: (node) => node.parent,
    nextSibling: (node) => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    patchProp: (node, key, _, value) => void node.attributes.set(key, value),
  });

  const key = ref<string | null>(initial);
  const app = createApp({
    setup() {
      const { image } = useMjpegImage(key);
      return () => h('figure', key.value ? [h('img', { ref: image, key: key.value, src: key.value })] : []);
    },
  });
  app.mount(new FakeNode('root'));
  const open = () => images.map((node) => node.attributes.get('src')).filter(Boolean);
  return { app, key, open };
};

describe('useMjpegImage', () => {
  it('closes the old stream when the address changes', async () => {
    const { key, open } = setup('/a');
    key.value = '/b';
    await nextTick();
    expect(open()).toEqual(['/b']);
  });

  it('closes the stream when the picture goes away and opens it again', async () => {
    const { key, open } = setup('/a');
    key.value = null;
    await nextTick();
    expect(open()).toEqual([]);
    key.value = '/a';
    await nextTick();
    expect(open()).toEqual(['/a']);
  });

  it('closes the stream when the component is gone', () => {
    const { app, open } = setup('/a');
    expect(open()).toEqual(['/a']);
    app.unmount();
    expect(open()).toEqual([]);
  });
});
