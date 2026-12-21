import { describe, expect, it } from 'vitest';

import { BRIDGE_RELEASE_FALLBACK } from './bridge-release';
import { BRIDGE_RELEASES_URL } from './links';

describe('bridge release fallback', () => {
  const { assets, tag, version } = BRIDGE_RELEASE_FALLBACK;

  it('has a tag that matches the version', () => {
    expect(tag).toBe(`v${version}`);
  });

  it('offers exactly an installer and an archive', () => {
    expect(assets.map((asset) => asset.kind).sort()).toEqual(['archive', 'installer']);
  });

  it.each(assets)('points $kind at the file in the tagged release', ({ url, fileName }) => {
    expect(url.startsWith(`${BRIDGE_RELEASES_URL}/download/${tag}/`)).toBe(true);
    expect(url.endsWith(`/${fileName}`)).toBe(true);
  });
});
