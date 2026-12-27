import { type PageFramePolicy, pageFramePolicy } from '../application/bridge-browser-source';
import { visualSoundChannel } from '../models/audio.domain';
import type { SourceId } from '../models/ids.domain';
import { useBridgeConnectionStore } from '../store/bridge-connection.store';
import { useStudioSessionStore } from '../store/studio-session.store';
import { useStudioAudioEngine } from './useStudioAudioEngine';

/**
 * The `allow` value of the preview frame of a web page. A frame takes a new value only when it loads,
 * so the value also belongs in the `key` of the frame.
 */
export const usePageFramePolicy = (): ((sourceId: SourceId) => PageFramePolicy) => {
  const store = useStudioSessionStore();
  const bridge = useBridgeConnectionStore();
  const audioEngine = useStudioAudioEngine();
  return (sourceId) =>
    pageFramePolicy({
      hasChannel:
        visualSoundChannel(
          store.project?.audioMixer.channels ?? [],
          store.project?.sources.find((item) => item.id === sourceId),
        ) !== undefined,
      playsBrowserAudio: bridge.playsBrowserAudio,
      monitor: audioEngine.monitorSplit.value.player,
    });
};
