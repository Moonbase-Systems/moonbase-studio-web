import { describe, expect, it } from 'vitest';

import pl from '../../../../i18n/locales/pl/commander.json';
import { loadLicences } from './commander-licences';

describe('commander licences', () => {
  it('has the full text and a known place for every part', async () => {
    const parts = await loadLicences();
    expect(parts.length).toBeGreaterThan(0);
    for (const { name, licence, modules, text } of parts) {
      expect(licence, name).not.toBe('');
      expect(text.length, name).toBeGreaterThan(200);
      expect(modules.length, name).toBeGreaterThan(0);
      expect(Object.keys(pl.commander.licences.place), name).toEqual(expect.arrayContaining(modules));
    }
  });

  it('names the author of the printed part, as its licence asks', async () => {
    const printed = (await loadLicences()).filter(({ modules }) => modules.includes('print'));
    expect(printed.map(({ licence }) => licence)).toEqual(['CC-BY-4.0']);
    expect(printed[0]?.text).toContain('omriharel');
  });
});
