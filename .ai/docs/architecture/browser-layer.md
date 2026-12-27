# Browser layer

A browser layer is a page inside the scene preview. The source owns the address and the page viewport. The element owns the transform: position, size, rotation, and crop. Pixi does not draw the page. `SceneBrowserFrames` paints one clipped iframe per visible browser element, with `pointer-events: none` and `allow="autoplay"`. A transparent part of that page shows the layers underneath. The output copy draws a plate in the layer box instead, because a foreign page's pixels are not read. That plate is only in the local recording: on Program, Bridge draws the real page (see [On Program](#on-program)).

Field lists are in [data-models.md](./data-models.md). Tab audio joins the graph in [audio-engine.md](./audio-engine.md).

## Address

`url` is empty or an `http` or `https` address. A path on this Studio origin is refused by the commands. A new layer starts with an empty address. The inspector asks for an address in a text field. There is no built-in catalog of pages.

A project saved before browser layers took only web addresses may hold such a path, such as the removed `/overlay/lab`. On load it becomes an empty address (`storedBrowserPageUrlSchema`), so the layer keeps its place and size and shows the no-address state. A `//host` address stays refused.

## Viewport

A new source stores `width` and `height` at 500. That size is a placeholder, not the layout of a typical overlay widget page. Such widgets are positioned in page pixels on the project frame, usually 1920×1080.

When the address is external, the stored size is still exactly 500×500, and the project video size is positive, the preview uses the project frame as the iframe's layout viewport. Saving the source from the inspector in that situation writes the video size back onto the source and expands elements that are still 500×500. Position is left alone. An element the operator has already resized stays at that size.

There is no zoom. The page is laid out at the viewport size, so widget coordinates are never scaled twice. A `zoom` stored by an older version is dropped on load.

The iframe is sized in CSS pixels to that layout viewport, then placed in the layer box with the same contain math as an image crop. A negative zero from that math is stored as zero.

New browser elements set `keepAspectRatio` when the caller omitted the flag. Alt near an edge crops. Alt near a corner rotates. Shift snaps rotation to 15°. Resize keeps aspect when Shift is held or the element already locks aspect.

## Sound switch

`audio` on the browser source is a registration flag, default false. Turning it on does not by itself open a device.

The command `setBrowserPageAudio` ensures one audio source whose `deviceId` is `moonbase:browser-tab`, and one global channel that owns that source. Every browser source with `audio: true` shares that channel, because the browser hands over one tab mix. The channel is named from the browser source only when the channel is created. An existing channel keeps its name and is marked `global`.

Turning the flag off clears it on that source. While another browser source still wants tab audio, the channel stays. If none do, and a scene `audioVisual` still references the channel, the channel remains and `global` becomes false. If nothing references it, the channel and the audio source are removed, which releases the capture. Removing the tab-audio source clears `audio` on every browser source. Removing a browser source that was the last one with `audio: true` follows the same release.

The capture is a separate gesture. The inspector turns the flag on only after `getDisplayMedia` returns a live audio track. Cancelling the share, or sharing without audio, leaves the flag false, so the project does not gain a silent channel. After a reload the flag can stay true while the stream is gone. The connect button starts a new share and arms the existing source on the one audio context. Video tracks from that share are stopped immediately. The request asks the browser to prefer the current tab, to include this page's own surface, to leave the studio graph out of the capture (`restrictOwnAudio`), to not play the captured page through the speakers as well (`suppressLocalAudioPlayback`), and to turn off echo cancellation, noise suppression, automatic gain, and voice isolation. Those hints are browser features, not a guarantee. Focus is asked not to jump when `CaptureController` exists.

Monitoring on the new channel stays `off`. The meter can move while the speakers stay quiet until the operator enables monitor on that strip.

`getDisplayMedia` is missing outside a secure context. `http://` on a LAN address cannot prompt. `localhost` can.

A parent cannot read audio or events out of a cross-origin iframe with `captureStream` or `createMediaElementSource`. Tab share is the browser path for a page such as StreamElements. See the foreign-page section in [audio-engine.md](./audio-engine.md).

## On Program

Bridge draws the page itself when it advertises `browser_source` (contract 1.14): in WebView2 on Windows, and in the Chromium Embedded Framework on Linux x64 (contract 1.23). The iframe in the editor is a **second copy** of the same page: another session with its own login and state. A widget can therefore look different in the two places, and an alert page connects twice.

- **Sound.** With `browser_audio` (contract 1.25, Linux only) the page is a source of a mixer channel of its own, like a film: `hasOwnSoundChannel`, `turnOnVisualSound`. The inspector turns it on and has volume, mute and monitor (`LayerSoundControls`). A channel appears only when the operator turns the sound on. Without the feature the page is silent on Program, and the tab audio below is the only way to hear it in the mix of the browser.
- **One copy is heard.** While Bridge plays the monitor and the page has a channel, both preview frames get `allow="autoplay 'none'"` (`pageFramePolicy`), so the browser keeps the sound of that copy off. A frame takes the value only when it loads, so it is part of the frame's `key` and the preview loads again when it changes. A film with sound that starts by itself may then stand still in the preview; Program is not affected.
- The monitor of Bridge follows the Program scene. A page of a scene that is only edited is not heard then.
- The local recording of the browser does not have this sound.
- On Linux the engine is the package `browser` of `director.modules.state` (340 MB). The inspector and the Packages tab download it with `director.modules.install`. Bridge names `browser_source` only in the hello of the next connection, so a `ready` package counts as the feature. The Packages tab also chooses the version of the engine (contract 1.24), see [bridge-contract.md](./bridge-contract.md#director-packages-contract-116).
- On Linux a page plays no H.264 or AAC and has no WebGL, so most MP4 files have neither picture nor sound.
- `application/bridge-browser-source.ts` picks one note for the inspector: the engine is missing, on its way or failed, Bridge cannot draw pages, the page failed (`page_failed`), the browser process crashed (`browser_crashed`), or what a page lacks on Program. The note never names the address, because such an address often carries a secret token.
- A page with `refreshOnActivate` reloads each time it comes back on Program and is empty until it is drawn. An automatic director that cuts often makes that happen often. When the "Next" monitor draws the scene first, the page reloads there, and not again on entering Program.

On Windows an earlier plan used CEF. It was dropped for WebView2, which Windows already has. The reasons, limits and measurements are in `moonbase-bridge/docs/stage-10-browser.md`.

## What stays on the element

The scene element is `{ type: 'browser', sourceId, settings: {} }` plus the shared element fields. URL, size, refresh, and `audio` are not copied onto the element. Two scenes can point at one browser source and then share one address and one tab-audio registration.
