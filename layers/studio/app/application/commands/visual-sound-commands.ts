import type { AudioTrackPresence } from '../../models/audio.domain';
import { channelOwningSource } from '../../models/audio.domain';
import type { SourceId } from '../../models/ids.domain';
import { hasOwnSoundChannel, isVisualSoundSource } from '../../models/source.domain';
import { portErr } from '../../ports/result';
import { assertInitialized, withClonedProject } from '../command-utils';
import type { CommandContext } from '../context';
import type { StudioResult } from '../errors';
import type { StudioSession } from '../session';
import { addVisualSoundChannel, decideSoundAfterFile, removeVisualSoundChannel } from '../visual-sound';

const findVisualSource = (session: StudioSession, sourceId: SourceId): StudioResult<void> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }
  const source = session.project.sources.find((item) => item.id === sourceId);
  if (!source) {
    return portErr({ kind: 'source-not-found', sourceId });
  }
  if (!hasOwnSoundChannel(source)) {
    return portErr({ kind: 'invalid-argument', message: 'Only video layers and web pages have a sound of their own' });
  }
  return { ok: true, value: undefined };
};

/** "Turn on sound" on a layer: its source gets a channel at 0 dB. */
export const turnOnVisualSound = (
  session: StudioSession,
  sourceId: SourceId,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const found = findVisualSource(session, sourceId);
  if (!found.ok) {
    return found;
  }
  if (channelOwningSource(session.project!.audioMixer.channels, sourceId)) {
    return { ok: true, value: session };
  }
  return withClonedProject(
    session,
    (project) => {
      addVisualSoundChannel(project, sourceId, () => ctx.generateId());
    },
    ctx,
  );
};

/** "Turn off" on a layer: the channel and its settings go. */
export const turnOffVisualSound = (
  session: StudioSession,
  sourceId: SourceId,
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const found = findVisualSource(session, sourceId);
  if (!found.ok) {
    return found;
  }
  if (!channelOwningSource(session.project!.audioMixer.channels, sourceId)) {
    return { ok: true, value: session };
  }
  return withClonedProject(
    session,
    (project) => {
      removeVisualSoundChannel(project, sourceId);
    },
    ctx,
  );
};

/**
 * Settles the channel of a source after its file was set, in the same step as the file (call it
 * inside the transaction). `oldTrack` is for the file that was there, `newTrack` for the new one.
 */
export const settleVisualSoundAfterFile = (
  session: StudioSession,
  sourceId: SourceId,
  input: { hadFile: boolean; oldTrack: AudioTrackPresence; newTrack: AudioTrackPresence },
  ctx: CommandContext,
): StudioResult<StudioSession> => {
  const ready = assertInitialized(session);
  if (!ready.ok) {
    return ready;
  }
  if (!session.project) {
    return portErr({ kind: 'no-project' });
  }
  const source = session.project.sources.find((item) => item.id === sourceId);
  if (!source) {
    return portErr({ kind: 'source-not-found', sourceId });
  }
  const hadChannel = channelOwningSource(session.project.audioMixer.channels, sourceId) !== undefined;
  const visual = isVisualSoundSource(source);
  const decision = decideSoundAfterFile({
    hadChannel,
    hadFile: input.hadFile,
    oldTrack: input.oldTrack,
    newTrack: visual ? input.newTrack : 'no',
  });
  if (decision === 'keep' || (decision === 'off' && !hadChannel) || (decision === 'on' && hadChannel)) {
    return { ok: true, value: session };
  }
  return withClonedProject(
    session,
    (project) => {
      if (decision === 'on') {
        addVisualSoundChannel(project, sourceId, () => ctx.generateId());
      } else {
        removeVisualSoundChannel(project, sourceId);
      }
    },
    ctx,
  );
};
