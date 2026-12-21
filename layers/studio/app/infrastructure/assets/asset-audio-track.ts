import type { AudioTrackPresence } from '../../models/audio.domain';
import { detectAudioTrack } from '../../playback/detect-audio-track';
import { peekAssetBlob } from './asset-session';

const known = new Map<string, AudioTrackPresence>();

/**
 * Whether the file of an asset has a sound track. Worked out from the bytes this session holds and
 * kept by asset id, never in the document. `unknown` while the bytes are not here.
 */
export async function assetAudioTrack(assetId: string): Promise<AudioTrackPresence> {
  const cached = known.get(assetId);
  if (cached) {
    return cached;
  }
  const blob = peekAssetBlob(assetId);
  if (!blob) {
    return 'unknown';
  }
  const found = await detectAudioTrack(blob);
  known.set(assetId, found);
  return found;
}

/** Remembers the answer for a file that was just picked, so it is read once. */
export function rememberAssetAudioTrack(assetId: string, track: AudioTrackPresence): void {
  known.set(assetId, track);
}
