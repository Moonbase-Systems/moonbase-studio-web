import { onScopeDispose, watch } from 'vue';

import {
  canSendFilmControl,
  type FilmControlFacts,
  filmPauseStopDisabled,
  filmStreamNotice,
  mediaActionFor,
} from '../application/film-control';
import { channelOwningSource } from '../models/audio.domain';
import { type FilmAction, filmTransport } from '../playback/film-transport';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { useStudioAudioEngine } from './useStudioAudioEngine';

/** Bridge's films reach the canvas only while Bridge has this tab's document and `media_control`. */
const bridgeFollowsFilms = (bridge: ReturnType<typeof useBridgeConnectionStore>, projectId: string | null): boolean =>
  bridge.controlsMedia && projectId !== null && bridge.loadedProjectId === projectId;

/**
 * Makes the canvas films follow `media.state`: when it arrives, and when a film's element appears
 * after it (a reload). Bridge wins; after a reconnect the canvas follows the stream. Mount once.
 */
export function useFilmBridgeSync() {
  const bridge = useBridgeConnectionStore();
  const session = useStudioSessionStore();

  filmTransport.followBridge((sourceId) => {
    const films = bridge.mediaFilms;
    if (films === null || !bridgeFollowsFilms(bridge, session.project?.id ?? null)) {
      return null;
    }
    return films.find((film) => film.sourceId === sourceId)?.state;
  });

  // On arrival only: an `ack` carries no state, and the list is the whole truth each time.
  const stop = watch(
    () => bridge.mediaFilms,
    (films) => {
      if (films !== null && bridgeFollowsFilms(bridge, session.project?.id ?? null)) {
        filmTransport.applyHeld(films);
      }
    },
  );

  onScopeDispose(() => {
    stop();
    filmTransport.followBridge(null);
  });
}

/** The buttons of a film: one click for the canvas, the small preview and, when it can, the stream. */
export function useFilmControl() {
  const bridge = useBridgeConnectionStore();
  const session = useStudioSessionStore();
  const audio = useStudioAudioEngine();

  const factsFor = (sourceId: string): FilmControlFacts => {
    const project = session.project;
    const channel = project ? channelOwningSource(project.audioMixer.channels, sourceId) : undefined;
    return {
      bridgeOnline: bridge.status === 'connected',
      hasMediaControl: bridge.controlsMedia,
      sameProject: project !== null && bridge.loadedProjectId === project.id,
      filmOnBridge: channel ? audio.filmChannelsOnBridge.value.has(channel.id) : false,
      refusal: bridge.mediaRefusal,
    };
  };

  const control = (sourceId: string, action: FilmAction) => {
    const before = filmTransport.stateOf(sourceId);
    filmTransport.control(sourceId, action);
    if (canSendFilmControl(factsFor(sourceId))) {
      void bridge.controlMedia(sourceId, mediaActionFor(action, before));
    }
  };

  return {
    control,
    notice: (sourceId: string) => filmStreamNotice(factsFor(sourceId)),
    pauseStopDisabled: (sourceId: string) => filmPauseStopDisabled(factsFor(sourceId)),
  };
}
