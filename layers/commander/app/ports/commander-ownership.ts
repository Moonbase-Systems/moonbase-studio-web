/** One tab at a time holds the Commander, because one page at a time can open the port. */
export type CommanderOwnership = {
  /**
   * Resolves `true` once this tab holds the Commander, `false` when another one does.
   * With `take` the other tab loses it. `onTaken` tells that a later tab took it from this one.
   */
  claim(options: { take: boolean; onTaken: () => void }): Promise<boolean>;
  release(): void;
};
