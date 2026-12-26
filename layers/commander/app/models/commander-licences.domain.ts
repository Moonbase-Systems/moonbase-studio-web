/** Where a part of others works. `strip`: both kinds of strips. `print`: a printed piece of the enclosure. */
export type CommanderLicencePlace = 'core' | 'deck' | 'strip' | 'encoder-deck' | 'bay' | 'print';

/** Something made by others that is in the Commander. */
export type CommanderLicencePart = {
  name: string;
  /** Empty: the authors do not give one. */
  version: string;
  /** SPDX identifier. */
  licence: string;
  modules: CommanderLicencePlace[];
  text: string;
};
