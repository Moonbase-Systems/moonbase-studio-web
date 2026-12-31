import type { DemoProject } from '../../../studio/app/application/demo-project';
import type { CommanderModule } from '../models/commander-device.domain';
import type { CommanderProfile, CommanderResult } from '../models/commander-profile.domain';
import type {
  CommanderProjectKind,
  CommanderProjectPhase,
  CommanderProjectRequest,
} from '../models/commander-project.domain';
import { demoProfile, hasFader } from './commander-demo-profile';

/** Opens a project of Studio when the device asks for one, and lends the device a profile for it. */
export const createCommanderProject = (deps: {
  open(input: { kind: CommanderProjectKind; hasFader: boolean }): Promise<DemoProject | null>;
  close(): void;
  /** A real stream or recording runs. */
  onAir(): boolean;
  modules(): readonly CommanderModule[];
  tell(kind: CommanderProjectKind, phase: CommanderProjectPhase): void;
  lend(profile: CommanderProfile): Promise<CommanderResult>;
  parameterName(parameter: string): string;
  /** The profile Studio steers by while the project is open. */
  onLent(profile: CommanderProfile | null): void;
}) => {
  let current: { kind: CommanderProjectKind; project: DemoProject | null } | null = null;
  let lends = 0;

  const drop = () => {
    current = null;
    deps.onLent(null);
    deps.close();
  };

  /** Ends it from this side. The device ends its demo then too. */
  const end = () => {
    if (current) {
      const { kind } = current;
      drop();
      deps.tell(kind, 'closed');
    }
  };

  const give = async (mine: NonNullable<typeof current>, project: DemoProject) => {
    deps.tell(mine.kind, 'ready');
    const profile = demoProfile(project, deps.modules(), mine.kind, deps.parameterName);
    const lent = await deps.lend(profile);
    if (current !== mine) {
      return;
    }
    if (!lent.ok) {
      end();
      return;
    }
    lends += 1;
    // Each time another revision, so the controls are told everything again.
    deps.onLent({ ...profile, revision: lends });
  };

  const begin = async (kind: CommanderProjectKind) => {
    if (deps.onAir()) {
      if (current) {
        drop();
      }
      deps.tell(kind, 'refused');
      return;
    }
    if (current?.kind === kind) {
      // The device repeats its request after every new handshake.
      if (current.project) {
        await give(current, current.project);
      } else {
        deps.tell(kind, 'opening');
      }
      return;
    }
    const mine: NonNullable<typeof current> = { kind, project: null };
    current = mine;
    deps.onLent(null);
    deps.tell(kind, 'opening');
    const project = await deps.open({ kind, hasFader: hasFader(deps.modules()) });
    if (current !== mine) {
      return;
    }
    if (!project) {
      drop();
      deps.tell(kind, 'refused');
      return;
    }
    mine.project = project;
    await give(mine, project);
  };

  return {
    handle: ({ kind, open }: CommanderProjectRequest): Promise<void> => {
      if (open) {
        return begin(kind);
      }
      if (current) {
        end();
      } else {
        deps.tell(kind, 'closed');
      }
      return Promise.resolve();
    },
    end,
    /** The cable is gone: nobody to tell. */
    lost: () => {
      if (current) {
        drop();
      }
    },
  };
};
