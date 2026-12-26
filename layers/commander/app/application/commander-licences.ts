import type { CommanderLicencePart } from '../models/commander-licences.domain';

type LicenceFile = {
  parts: CommanderLicencePart[];
  /** Full texts by the key in `text` of a part. Some parts share one. */
  texts: Record<string, string>;
};

/** The parts of others in the Commander, each with the full text of its licence. The file is big, so it loads on demand. */
export async function loadLicences(): Promise<CommanderLicencePart[]> {
  const { default: file } = await import('../assets/firmware-licences.json');
  const { parts, texts } = file as LicenceFile;
  return parts.map((part) => ({ ...part, text: texts[part.text] ?? '' }));
}
