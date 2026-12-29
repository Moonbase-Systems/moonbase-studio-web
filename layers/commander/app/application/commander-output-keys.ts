import type { CommanderModule } from '../models/commander-device.domain';
import type { CommanderProfile } from '../models/commander-profile.domain';

/** Keys of the connected set can start the stream and stop it. */
export const steersStream = (profile: CommanderProfile | null, modules: readonly CommanderModule[]): boolean => {
  const attached = new Set(modules.map(({ uid }) => uid));
  const kinds = new Set(
    (profile?.mappings ?? [])
      .filter(({ control }) => control.kind === 'key' && attached.has(control.moduleUid))
      .map(({ action }) => action.kind),
  );
  return kinds.has('stream-toggle') || (kinds.has('stream-start') && kinds.has('stream-stop'));
};
