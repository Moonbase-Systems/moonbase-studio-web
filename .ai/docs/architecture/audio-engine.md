# Browser audio engine

The project document owns the mix. The browser engine in `layers/studio/app/infrastructure/audio/` only plays that document. It is not Moonbase Bridge and it does not publish RTMP. Bridge still renders Program Output. With Bridge connected, Bridge mixes what goes to the stream and to its own recording. This graph then serves the local recording, and the headphones only for what Bridge does not play (see [Who plays the headphones](#who-plays-the-headphones)). It has one program `MediaStream` after the master, plus a separate headphone bus.

Domain types stay free of Web Audio nodes ([ADR-009](./decisions.md)). Field lists are in [data-models.md](./data-models.md).

## What a channel is

`AudioChannel` lives on `project.audioMixer` and is the same strip in every scene. A channel owns `sourceIds`. Those sources are summed, then the strip runs once. A source belongs to at most one channel.

`audioVisual` does not have a fader. It stores `channelId`. A visible layer in the active scene enables that channel. A channel with `global` stays enabled on every scene, so a microphone or a system-audio capture added from the sound list is heard whether or not a scene also has a layer for it. Adding that source to a scene reuses the same channel and the same capture.

`trimDb` (−24…+24) and `faderDb` (−60…+12, unity at 0) are separate. `pan`, `muted`, `solo`, and `monitoring` (`off` | `monitor` | `monitor-and-output`) are on the channel. `syncOffsetMs` (−1000…1000) is stored and this engine does not apply it. Bridge delays the channel on the program by 0 to 1000 ms and plays a negative value as 0. `filters` stay in the file and the engine ignores them. `effects` is the typed insert: `eq-band`, `high-pass`, `compressor`, `noise-gate`, `limiter`. One EQ band is one effect, so the array order is the chain order. A disabled effect is a bypass.

`AudioMaster` has `effects` as well, defaulting to an empty list when an older file omits it. User presets live on `audioMixer.presets` and do not move to another project by themselves. System presets stay in code until someone applies one.

## Graph

```mermaid
flowchart LR
  sources[SourceNodes] --> sum[ChannelSum]
  sum --> trim[Trim]
  trim --> chain[EffectsChain]
  chain --> fader[Fader]
  fader --> pan[Pan]
  pan --> mute[Mute]
  mute --> post[PostStrip]
  post --> channelMeter[Channel RMS and peak]
  post --> program[Program sum]
  post --> monitor[Monitor sum]
  players[BufferSourceNodes] --> overlaySum[OverlaySum]
  overlaySum --> overlayFx[OverlayEffects]
  overlayFx --> overlayFader[OverlayFader]
  overlayFader --> overlayMute[OverlayMute]
  overlayMute --> overlayMeter[OverlayMeter]
  overlayMeter --> overlayProgram[OverlayProgramSend]
  overlayMeter --> overlayPhones[OverlayMonitorSend]
  program --> masterIn[MasterInput]
  overlayProgram --> masterIn
  masterIn --> masterFx[MasterEffects]
  masterFx --> master[Master volume then mute]
  master --> masterMeter[Master RMS and peak]
  masterMeter --> stream[MediaStreamDestination]
  monitor --> speakers[AudioContext destination]
  overlayPhones --> speakers
```

The channel meter and both sends read `PostStrip`, so mute silences the meter, the program, and the headphones. Solo does not bypass mute.

The master meter reads the same node that feeds the single `MediaStreamAudioDestinationNode`. That stream is not played through the speakers.

## The sound of a video layer

An MP4 or WebM layer (`animation` source with `mediaKind: 'video'`, or a `video` source) with a sound track gets an ordinary channel whose `sourceIds` is that one source (`isVisualSoundSource`). No new document field: no channel means no sound. A GIF, WebP or APNG never has one. A channel holds either one visual source or audio sources, never both.

- **Audible.** `enabledChannelIdsInScene` is the one rule: `global`, a visible `audioVisual` of the channel, or a visible layer whose `sourceId` is in the channel and is visual. Bridge uses the same rule on Program. Two layers of one source are one channel and one sound.
- **Created.** Picking a first file with a sound track creates the channel in the same undo step as the file (`applyAnimationFile`), at 0 dB with `monitor-and-output`. A saved project opens with no channel, so it stays silent until "Turn on sound" on the layer. `detectAudioTrack` reads the MP4 boxes or WebM tracks and says `yes`, `no` or `unknown`; `unknown` counts as having sound. The answer is cached by asset id and never stored.
- **Replaced file.** Sound to sound keeps the channel and its settings. A file without sound removes the channel. A file with sound over one that had sound but no channel stays off (`decideSoundAfterFile`).
- **Removed.** Deleting the last layer of the source, deleting a scene or removing the source removes the channel with its settings. Undo brings both back. Renaming the layer renames the channel.
- **Old fields.** `video.settings.volume` / `muted` and `AnimationSource.volume` are not read by Bridge or by Studio.
- **Browser.** The `<video>` that draws the layer (one per source: key `file:${sourceId}:${url}`) goes through `createMediaElementSource` once, under the source id (`AudioEngine.armVideo`). It starts muted and is unmuted only when the context runs and the page has had a click or key. Without a channel it is muted again and the node is kept. The inspector preview stays muted. Studio keeps all scenes, so a hidden scene's video goes on playing silently; pausing it is not done yet.
- **Monitor.** With `visual_audio` (contract 1.11) a file Bridge has, and proof that Bridge delivers the film, Bridge monitors the source and the browser's strip does not (`MonitorSplit.visualAudio`, `sourceMonitorsOnBridge`). Otherwise the browser keeps it, so a film is never silent.
- **Transport (`playback/film-transport.ts`).** A registry by source id of the canvas `<video>` (attached from `onVideoSound`). Play, Pause, Stop and Restart in the inspector act on that element, so the Pixi picture and the browser's sound move together, and on the small preview. Nothing is written to the document. A hold ends on Play, Restart or a new element; the engine does not call `play()` on a held or ended Once film (a second layer would restart it), follows Once/Loop through `video.loop`, and uploads the frame on `seeked` because a paused seek does not wake `requestVideoFrameCallback`.
- **Picture in step (`film-sync.ts`).** When Bridge plays the film's sound, the canvas film follows it by `positionMs` of `audio.levels` (contract 1.12). Small errors are corrected with the playback rate (dead band 20 ms, released under 8 ms, at most ±10 %). A seek is a visible jump, so it needs an error over 200 ms on two readings, and then rests for 1.5 s. A film that has just started may use ±50 % to catch up. Without `positionMs` nothing is corrected. The delay of Bluetooth headphones is not known to Bridge, so the picture is in step only on wired outputs. A local recording contains these small changes of speed. Playing the film's sound in the browser instead was rejected: the operator would not hear what the stream sends.
- **Proof (`film-sound-proof.ts`).** Bridge's renderer may sleep, a Once film may have ended, the decoder may fail: metadata alone does not prove sound. A film channel is Bridge's only after Bridge's level for it rose above the floor (contract 1.11), or while `live` is true (contract 1.12, which replaces the level when present). Without the flag a proven film stays Bridge's through a quiet passage, and goes back to the browser when the browser's own reading (taken before the monitor send) hears sound 1.5 s after Bridge's level was last above the floor. Losing Bridge (not connected, other project, no readings for 500 ms) clears the proof at once. The monitor send is ramped over 20 ms, so a hand-over has no click; for about one level interval both play. While the browser plays a film channel, `AudioLevels.preview` lists it, its meter is the browser's reading, and the mixer says it is a preview, not on Program. A connected Bridge without the feature gets a note on the layer and under the meters: the stream will not have this sound.

## Monitor and solo

Program send, for a channel enabled in the active scene:

- `monitoring: 'off'` and `'monitor-and-output'` go to the program
- `monitoring: 'monitor'` stays off the program
- solo never changes this send

Headphone send, from `PostStrip`, not through the master:

- no solo in the active scene: channels whose monitoring is not `off`
- any solo in the active scene: only the soloed channels

Solo outside the active scene does not steal the headphones. `sceneHasSolo` counts channels only.

The overlay bus uses the same monitoring values. Its program send also enters the master input, before master effects, volume, mute, and the program meter. Its headphone send enters the monitor sum and skips the master. Mute on the bus is in front of that split, so it silences both. Solo on the bus does not remove channels from the headphones. A soloed channel removes the bus from the headphones unless the bus is solo too. Neither solo changes a program send.

## Who plays the headphones

Two programs can play the same sound, so `application/bridge-monitor.ts` decides who does. Bridge plays the monitor when it has `audio_monitor` **and** has this tab's project loaded. Otherwise the browser plays everything.

| Sound, while Bridge plays the monitor    | Headphones                                                                       | Program                          |
| ---------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------- |
| Microphone                               | Bridge                                                                           | Bridge                           |
| System audio                             | Bridge with `system_audio`, else the browser                                     | Bridge, only with `system_audio` |
| Overlay sound or audio file kept locally | Bridge with `overlay_sounds`, else the browser                                   | Bridge, only with the feature    |
| Sound that is only a web address         | browser                                                                          | none                             |
| Film layer (MP4, WebM)                   | Bridge with `visual_audio` and proof that it delivers the film, else the browser | Bridge, only with the feature    |
| Browser tab (`getDisplayMedia`)          | browser                                                                          | none                             |
| Web page with a channel of its own       | Bridge with `browser_audio`, else the preview frame itself, outside the mix      | Bridge, only with the feature    |

- The browser's channel is only cut from **its own** headphone send (`channelMonitorsInBrowser`). Its program send stays, because the local recording uses it.
- A channel that mixes both kinds goes to Bridge whole. The file or tab part is then missing in the headphones. That was preferred over hearing a microphone twice.
- **10 seconds.** Bridge closes its monitor that long after the last Studio leaves (`MONITOR_HOLD_MS`). During a short break neither side takes over; after a failed probe the browser does.
- A chosen output that disappears stays **silent**. Bridge never falls back to the default output, which could be speakers next to an open microphone.
- Bridge's monitor follows the scene on Program. The browser's follows the edited scene.
- An echo is possible when Bridge has to capture system audio from the same output it plays on. Bridge reports `echoRisk` and Options shows it.

**Overlay sounds** start in both places: Bridge for Program and the headphones, the browser for the local recording. The voice ends when Bridge says so. When Bridge refuses, fails or disappears, the browser voice takes over (`bridge-overlay-port.ts`).

## Overlay sounds

Overlay sounds are project data on `audioMixer.overlay`. The operator plays them by hand from the inspector: Play, Stop, Stop all. Playback is session state: one `AudioBuffer` per asset signature and many `AudioBufferSourceNode` voices. A second start of the same asset does not decode again. The buffer stays while a sound still points at that asset or a voice is still playing. A local file is a session object URL. `storageKey` is not a disk path. A missing file is a playback error. The preview mixer only shows the overlay meter. The sound list sits under the scene list, and the selected sound opens in the inspector together with the shared bus output. That selection is editor state and is not written into the project file.

`allow` adds a voice. `restart` stops that sound's own voices and starts one. A sound plays at most 4 voices at once and the bus at most 16. Both limits are fixed constants (`OVERLAY_SOUND_VOICE_LIMIT`, `OVERLAY_BUS_VOICE_LIMIT`), not settings. A call over a limit does nothing. There are no queues, no cooldown and no per-sound switch. Stop all also stops a sound that was still loading, so nothing starts after it.

Changing the active scene follows `sceneChangePolicy`. `continue` leaves voices running. `stop-all-overlay-sounds` stops every voice. A sound played by hand has no scene, so there is no policy that stops only the voices of one scene.

Files saved before the alert system was removed may hold the old values. On load `ignore` and a limit of one voice become `restart`, `queue` becomes `allow`, and `stop-scene-sounds` becomes `continue`. The limits, the cooldown, `enabled` and `triggers` are dropped and are not written again (ADR-012).

A browser layer has a sound switch. Turning it on asks the browser to share this tab and adds one global channel for that tab audio. A cross-origin page such as StreamElements plays inside the frame; the share is what puts that audio on the strip, the meter, and the program mix. The capture asks the browser to leave the studio's own mix out and to keep the page from also playing through the speakers. Monitor on the strip is what plays it back. The share starts from the switch or the connect button. Loading a project does not open it. Every browser layer that wants sound uses that same channel, because the browser hands over one tab mix.

## Where the controls live

The preview mixer meters channels, the overlay bus, and the master. It does not edit the overlay library, and it does not pick the headphone device. That is Options → Audio, "monitor output", from the outputs Bridge lists. `useMonitorOutput` finds the browser output with the same name.

Global microphones, system or app audio, and overlay sounds are listed under the scene list. Selecting one opens the inspector. A layer selection hides that inspector. Selecting any layer clears the overlay-sound selection and the global-channel selection. Those two ids are editor state and are not written into the project file.

Channel effects, presets, and the stored filter list are on the second inspector rail. That rail does not configure the master. The audio inspector does not show the add-effect card that other element types still use. A preset reads as applied when the channel strip and its chain match the preset. Monitoring stays `off` until the operator turns it on. Choosing a microphone does not turn monitoring on.

A file added from the global list becomes an audio asset plus an overlay sound. Playback uses a session object URL for a local file and `remoteUrl` when the asset already has one. The overlay meter moves when the bus is unmuted, including when monitoring is `off`. Speakers follow the bus monitoring control.

## Foreign overlay pages

A page inside the browser frame keeps its own audio. The browser-layer sound switch is how that tab mix reaches a strip. Studio does not open a vendor realtime socket, and it does not react to what such a page shows.

## Capture is not registration

A source in the project does not open a device. `getUserMedia`, `getDisplayMedia`, and file playback start only from a user gesture. Screen or tab audio is never opened while loading a project or changing scenes.

After a successful start the stream stays for the session. Scene changes only retarget program and monitor sends. The source node is not reconnected when a fader moves. The device closes when the source leaves the project or the engine session ends.

Microphone, system, and tab capture ask the browser to turn off echo cancellation, noise suppression, automatic gain, and voice isolation, and to keep the device's own channel count. The same flags are applied again on the live track, which is marked as music. Those defaults chop speech and dull the tone. A capture that is already open keeps its old processing until that device is chosen again.

Device inventory is session state. It is not stored in the project. An unnamed list before permission is a hidden-label state, not a device error. Losing a microphone leaves the source, the channel, and the effects in place. A new `getUserMedia` replaces the stream on that same channel input. `getDisplayMedia` starts only from the button and is never resumed by itself.

Headphone output uses `AudioContext.setSinkId` when the browser has it. That changes `destination` only. The program `MediaStreamDestination` stays where it is. Without the API, playback stays on the default output and the UI says so.

## Effects

The insert between trim and fader, and the insert between the program sum and master volume, build only the enabled effects. Reordering crossfades to a new chain and then drops the old nodes. The source node and the program stream stay connected.

EQ and high-pass are `BiquadFilterNode`. The curve is `getFrequencyResponse`. The compressor is `DynamicsCompressorNode` plus a separate makeup gain. Its reduction readout is the node's `reduction`. The gate and the limiter are audio worklets. The limiter is not a compressor with a high ratio. Its lookahead is a `DelayNode` of about 5 ms inside that insert, and the UI says so.

## Meters

Each analyser reports RMS and peak in dB, floored at −60. Channel meters and the overlay meter sit after mute. The master meter sits after master volume and master mute. UI ballistics smooth the RMS and hold the peak. They do not change the audio.

## Migration

This is the step from format 2 to 3; the file is at format 6 today. A v2 file is upgraded in memory. Scene strips for the same source become one channel when they agree. When they differ, the channel is written neutral (`monitoring: 'off'` included) and the session keeps a conflict report. Save stays blocked until that report is dismissed. The migration does not write the file.

## Not in this graph

Twitch, YouTube, webhooks, and the Bridge mix. Studio does not authenticate to a StreamElements or Streamlabs socket. `syncOffsetMs` is not applied here, only by Bridge on the program. `filters` are kept so older files still open. Per-application audio is the browser or system share picker, not a list of processes. Tab capture is one mix, so every browser layer that wants sound shares one channel. `getDisplayMedia` exists only in a secure context, so a plain `http` address on a LAN host cannot start that share.
