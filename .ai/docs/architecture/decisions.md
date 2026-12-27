# Architectural Decisions — Moonbase Studio Domain

## ADR-001: Single studio session

**Decision:** Persistable project state and ephemeral editor state live in one Pinia store, `useStudioSessionStore` (`studioSession`). The document is `session.project`. Selection, tool, viewport, and panels are `session.editor`. There are no separate stores for scenes, sources, the mixer, or history. `STORE_KEYS.PROJECT` and `STORE_KEYS.EDITOR` stay unused.

**Why:** One session avoids a second copy of the project graph. Replacing `project` on open or create also resets history. Editor state stays out of `ProjectFile`.

---

## ADR-002: History is session-only

**Decision:** `Project.history` (`past[]`, `future[]`, `limit`) is part of the in-memory project aggregate but is **stripped on save** and empty after load.

**Why:** Undo stacks grow quickly, are device/session specific, and are not part of the authored document. Switching projects always starts with an empty history.

---

## ADR-003: Flat groups with membership invariant

**Decision:** Scene keeps separate `elements[]` and `groups[]`. Canonical membership is `SceneElement.parentGroupId`. `SceneGroup.elementIds[]` is the ordered member list and must stay consistent with `parentGroupId` (validated by Zod).

**Why:** Matches the product tree (elements + groups), supports ordered children, and avoids a second independent ownership graph.

**v1 constraint:** Groups are single-level (a group does not contain another group). Nested groups can be added later without changing the element/group split.

---

## ADR-004: Overlay is a SceneElement variant

**Decision:** Overlay is `SceneElement` with `type: 'overlay'`, stored in `scene.elements[]`. There is no `scene.overlays[]`.

**Why:** Overlays must be groupable, transformable, and ordered like any other element. A separate collection would duplicate membership and z-order.

---

## ADR-005: Browser is a Source, not an Asset

**Decision:** Browser configuration (`url`, `width`, `height`, `refreshSettings`, `audio`) lives on `Source` with `type: 'browser'`. Placement on a scene is `SceneElement` with `type: 'browser'` and `sourceId`. `audio` adds the tab mix to one global channel.

**Why:** Assets are stored files. A browser source is a live URL. Source reuse across scenes follows the same pattern as camera/screen.

**Sizing rule:** Source `width`/`height` define the browser viewport. On-canvas scale/position come from the element `transform`. The preview paints the page as an iframe, not as a Pixi texture. An external page still stored at the default 500×500 viewport is shown at the project frame. Details are in [browser-layer.md](./browser-layer.md).

---

## ADR-006: SceneAnimation is a media asset (v1)

**Decision:** `SceneAnimation` references an `Asset` (`gif` or `video`). No keyframes, easing, or GSAP instances in the data model.

**Why:** v1 only needs enter/exit media clips. Procedural tweens can be added later via a discriminated union and `formatVersion` migration.

---

## ADR-007: Transitions are project-owned definitions

**Decision:** `Project.transitions[]` holds reusable transition definitions. A scene may reference a default via settings; optional from→to edges can be added without a second library.

**Why:** Separates inter-scene transitions from in-scene media animations (`SceneAnimation`).

---

## ADR-008: Versioned ProjectFile

**Decision:** Persistable payload is:

```ts
type ProjectFile = {
  formatVersion: 5;
  project: Omit<Project, 'history'>;
};
```

Validated with Zod on import and on every committed document change. `migrateProjectFile` upgrades v1 to v2, v2 to v3, then v3 to v4, then v4 to v5, before validation. Unknown versions fail validation. The v3 step folds per-scene audio strips into project channels; conflicts stay in the session until the operator dismisses them, and the file is not written by the migration itself. The v4 step moves the frame size into `settings.outputProfile` and stores the profile id. Reloading that v4 file does not mint another id. The v5 step only raises the number: `project.studio`, `scene.settings.director` and `project.settings.director` are optional.

**Why:** Cookie Pinia is unsuitable for large scene graphs. Explicit versioning enables safe schema changes. The browser `SceneRepository` stores this file in IndexedDB. Bridge loads the same document without editor state or history.

---

## ADR-009: Domain independence

**Decision:** Domain types in `layers/studio` must not import Vue, Pinia, PixiJS, Three.js, GSAP, DOM, or Web Audio runtime objects.

**Why:** The renderer and audio engine consume the model; they are not the source of truth.

---

## ADR-010: Studio edits, Bridge executes, AI recommends

**Decision:** `moonbase-studio-web` is the editor of the project document.

- **Standalone.** Edit, undo, and save work with Bridge stopped. The editor preview draws the active scene in the browser. It is not Program Output. The browser does run a project audio graph for monitoring and a program `MediaStream`; that graph is specified in [audio-engine.md](./audio-engine.md) and is not the Bridge mix.
- **Connected.** A downloaded process for Windows and Linux, Moonbase Bridge (Rust, no operator window), loads the whole project and renders one Program Output. FFmpeg publishes that same picture and the program mix over RTMP. The transport is not WebRTC. The features differ by system. On Linux Bridge has no cameras, screens, sound mix, director, web pages or global hotkeys yet, and the installer is Windows x64. Studio reads `capabilities.features` and never guesses from the system.
- **Director.** The automatic director runs inside Moonbase Bridge on its own thread. It chooses a scene, not a camera, from signals of its analyzers (speech on microphone channels, a covered lens, later faces). It does not write the project. Studio sends the mode (`auto` or `manual`) and shows Bridge's state. A failure of the director turns automatic switching off; it does not stop Program Output or RTMP. See ADR-013.

Serializable RTMP settings (target, address, key, resolution, frame rate, bitrate) belong in the document. Connection state, FFmpeg progress, device sessions, and director state (mode, decision, signals, scores) do not. Losing Studio does not stop a running program. Losing Bridge does not block edit or save. Losing one source does not stop the program.

The virtual studio (room, cameras, people, microphones) is document data in `project.studio`. Studio draws it as a 3D mock-up with Three.js (ADR-013). The mock-up is only an editor: it is never Program Output and never goes to the stream. A `deviceId` stays on the camera source, not on the studio camera. A `deviceId` is platform-specific, so a project moved between Windows and Linux needs its cameras assigned again. A second render path for the stream and multi-user sync stay out of this repository.

**Why:** The December 2026 scope splits the product across `moonbase-studio-web` and `moonbase-bridge`. Stage 11 (December 2026) moved the director from a separate `moonbase-ai` process into Bridge, because Bridge already has the frames, the levels and the Program switch. Putting the runtime in the Nuxt layer would make the document depend on a process the editor must survive without.

---

## ADR-011: Overlay playback is session state

**Decision:** `audioMixer.overlay` stores the bus and the sound library. Voices, decoded buffers, timers, and object URLs are not in `ProjectFile`. The operator starts and stops the sounds by hand. A browser source flag `audio` registers one global channel; the `getDisplayMedia` stream for that channel is session state and starts only from a gesture.

**Why:** The document has to open without a device prompt and without a second audio context. Foreign overlay pages stay inside their iframe and do not become a second mixer.

---

## ADR-012: No alert system in Studio

**Decision:** Studio has no alerts, no triggers, no cues and no overlay lab. Alert layouts come as web pages in a browser layer, and the page keeps its own audio. Global sounds are played by hand and keep their bus, effects and monitoring. The settings that only served alerts are gone: cooldown, the limits (now fixed at 4 voices per sound and 16 on the bus), the "enabled" switch, the policies `ignore` and `queue`, and the scene change `stop-scene-sounds`. The project format did not change for this (it was 4 then). Old fields are dropped on load: `triggers` and the limits simply disappear, `ignore` and a limit of one voice become `restart`, `queue` becomes `allow`, and `stop-scene-sounds` becomes `continue`. The mapping is safe to run twice. The objects in the schema are not strict, so a file with the removed fields still opens. Do not make them strict.

**Why:** Triggers never fired outside the lab, so nothing used them in a real session. A trigger that named a scene or an element also blocked deleting it. Bridge ignores the removed fields, so an old Studio with a new Bridge and the other way round both work. A new format version would break Bridge and gain nothing. The old code is in git history. The overlay bus arrived in commit 62e8058.

---

## ADR-013: Virtual studio in Three.js, director in Bridge

**Decision:** Studio has a "Studio" view next to the editor. It shows a mock-up of the room in Three.js: fixed cameras with their field of view, people and microphones, as simple shapes, in metres, one room per project. The layout is document data (`project.studio`, format 5). The director runs in Bridge. It picks one of the scenes the operator marked as available (`scene.settings.director.enabled`). Who a scene shows is the union of `target.personIds` of the studio cameras whose `sourceId` is drawn by a visible element of the scene; Studio and Bridge compute it the same way and test it on one shared fixture.

- Studio resolves an automatic camera target: a pure function in `application/` writes the people inside the camera's cone into `target.personIds`. Bridge never computes geometry.
- Automatic or manual mode is session state, like the scene on Program. It is not in the document.
- Three.js is loaded only when the Studio view opens, so the editor bundle does not grow. Domain types do not import Three.js (ADR-009).
- A reference from the studio to a missing source, channel or person is not a validation error. Removing a source, a channel or a person never fails because the studio uses it.

**Why:** The operator has to describe who sits where and which microphone is whose before a program can switch by itself. A plan in 3D is quicker to check than a form. Bridge already owns the frames, the levels and the Program switch, so a director there needs no second process and no second copy of the project. This reverses the part of ADR-010 that kept Three.js out of this repository.

---

## ADR-014: Bridge download from GitHub Releases

**Decision:** "Download Bridge" links to the installer of the newest Bridge release on GitHub. The browser asks only Studio's own server: `GET /bridge-release.json` (a Nitro route in `layers/studio/server/routes`). The server asks `https://api.github.com/repos/Moonbase-Systems/moonbase-bridge/releases/latest` and answers `{ "release": { version, pageUrl, installerUrl } }` or `{ "release": null }`. It always answers `200`.

- The server keeps a good answer for 1 hour. After the hour it hands out the old answer at once and refreshes it in the background. After a failure it waits 5 minutes before asking again. One request is in flight at a time. The request has a 3 s timeout, no token, no cookies, no forwarded headers and a generic `User-Agent`. A failure logs one warning and no data from the answer.
- The answer is untrusted. The version comes only from a tag `vX.Y.Z` (no prerelease, no draft). `pageUrl`, `installerUrl`, `linuxX64Url` and `linuxArm64Url` are built from the version. A file counts only when GitHub names an asset `moonbase-bridge-<version>-windows-x64-setup.exe`, `-linux-x64.tar.gz` or `-linux-arm64.tar.gz` with exactly the address Studio builds for it. Nothing else from GitHub reaches a link. The browser checks the server's answer again before it uses it.
- Without an answer the button links to `https://github.com/Moonbase-Systems/moonbase-bridge/releases/latest`. The button never waits for GitHub (only the first request after a server start can take up to 3 s) and nothing shows an error. `PUBLIC_BRIDGE_DOWNLOAD_URL` (https only) overrides the link in every state; empty means GitHub.
- Windows x64 gets the installer, Linux x64 and arm64 their package with the line to unpack it and run `./install.sh`. Any other system, and a Linux without a package in the release, gets the release page and a sentence about what Bridge is for. The platform comes from Bridge's `hello` when connected, from the browser otherwise: the user agent, and for Linux `navigator.userAgentData`, because Chrome writes `x86_64` on every Linux. Windows ARM gets the x64 installer when only the user agent is known (it cannot tell ARM; a connected x64 Bridge reports `x86_64`). That it runs under emulation is assumed, not checked.
- A Bridge older than the newest release (or on an older contract, or too old for the project format) gets an "Update to X" link next to the Bridge badge. Versions are compared as `major.minor.patch`; a suffix is ignored.
- The release must keep the asset names above and the tag `vX.Y.Z`: Studio depends on them.
- Studio never starts a download. The link is a plain `<a>` in a new tab with `rel="noopener noreferrer"`.

**Rejected:** (a) a fixed `/releases/latest` link only: it knows no version and no installer. (b) `/releases/latest/download/<fixed name>`: needs a second, unversioned copy of the installer on every release. (c) the browser asking `api.github.com`: every visitor's IP goes to GitHub on page load, and a shared network shares the 60 requests per hour.

**Why:** The server asks GitHub about 24 times a day from one address, far below the limit of 60 per hour without a token. The visitor's browser talks to GitHub only after a click. The CSP stays as it is. The composable uses plain `$fetch`, not `useApi`: this is not the backend API, and the `$api` plugin would send it through the `/api` proxy and turn a 5xx into an error page.

---

## ADR-015: Studio computes the director desk from Bridge's state

**Decision:** Bridge sends facts (`scores`, `decision`, `signals`, `paused`). Studio computes the next scene, the gap to the threshold, the rocket positions and the countdown in `application/director-deck-view.ts`, with the tie rule and tolerance of Bridge's `decide.rs`. The mode on screen changes only on `director.state`, never on a click or an `ack`.

**Why:** No new message was needed, and the pure function is easy to test. The cost is known: after a resume from a scene outside the director the countdown can run long, because Bridge does not say when its shot lock really started. A field with Bridge's own forecast would remove that. It is not built.

**Changed by format 6 and contract 1.27:** the director is a plugin, and `director.state.next` carries the announced scene and its time. Studio no longer computes the next scene, the threshold or the countdown from the rules; it still computes the rocket positions. See ADR-025 in `moonbase-bridge/docs/decisions.md`.

---

## ADR-016: Scene shortcuts have two layers

**Decision:** Shortcuts in the Studio view belong to the browser (`localStorage`) and work only in that view. Global hotkeys belong to Bridge, are off by default, and are edited in Studio through `hotkeys.set`. Neither is in the project. Only the 18 scene actions can be changed.

**Why:** A browser cannot see a key pressed in a game or in slides, and Bridge can work with Studio closed. The keys belong to a person and a keyboard, not to a show, so a project opened on another computer must not bring them. A global key without a modifier would take a digit away from every program, so Ctrl, Alt or Win is required, except F13 to F24, which exist for controllers.

---

## ADR-017: The sound of a film is an ordinary channel

**Decision:** A video layer with a sound track gets an `AudioChannel` whose `sourceIds` is that one source. There is no volume field on the layer. New files start at 0 dB and are heard. Projects saved before this stay silent until the operator turns the sound on.

**Why:** The strip, the effects, the meters, solo and the monitor work without a second set of controls, and Bridge mixes it like any other channel. A default that made old projects louder on air was not acceptable. Details: [audio-engine.md](./audio-engine.md#the-sound-of-a-video-layer).

---

## ADR-018: The setup wizard proposes, from measurements when it can

**Decision:** `application/stream-recommendation.ts` picks size, frame rate, bitrate and encoder. Bridge only measures. The wizard never changes the address or the key and applies everything as one undo step.

- It uses 70 % of the typed upload speed. Without a speed the cap is 6000 kb/s.
- A hardware encoder must be 1.5 times faster than needed, a software one 2 times.
- 1440p is proposed only after a measurement and with a display that large.
- It writes `auto` when its pick is Bridge's first encoder, so a project moves to another computer.

These numbers are our own choice, not a standard. The YouTube limits are from its help page. The Twitch "good" values come from third-party summaries; the source comment says so.

**Rejected:** `navigator.connection` (not upload speed), a third-party speed test (sends data to someone else), a test broadcast to YouTube. **Not built:** a test of the real link (`provenVideoKbps` is in the input for it, always `null` today) and a choice of the graphics card.

---

## ADR-019: The portal restore token belongs to Bridge

**Decision:** On Linux the document stores `displayId: "portal:<32 hex>"`. Bridge maps it to the restore token of the ScreenCast portal and keeps the newest token in its own folder. The disabled `restoreToken` option of Studio is removed.

**Why:** A token works once and every start of a session returns a new one. In the document it would be stale after Bridge opened a source on its own, two sessions of one screen would fight for it, and Studio would have to write a value that only Bridge changes. A project opened on another computer asks for the screen to be picked again.
