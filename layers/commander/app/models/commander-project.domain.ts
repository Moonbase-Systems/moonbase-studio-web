/** What the device wants a project of Studio for: its demo session, or the live steps of its tutorial. */
export type CommanderProjectKind = 'demo' | 'tour';

export type CommanderProjectRequest = { kind: CommanderProjectKind; open: boolean };

export type CommanderProjectPhase = 'opening' | 'ready' | 'closed' | 'refused';
