# Architectural Decisions — MoonBase Studio Domain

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
  formatVersion: 4;
  project: Omit<Project, 'history'>;
};
```

Validated with Zod on import and on every committed document change. `migrateProjectFile` upgrades v1 to v2, v2 to v3, then v3 to v4, before validation. Unknown versions fail validation. The v3 step folds per-scene audio strips into project channels; conflicts stay in the session until the operator dismisses them, and the file is not written by the migration itself. The v4 step moves the frame size into `settings.outputProfile` and stores the profile id. Reloading that v4 file does not mint another id.

**Why:** Cookie Pinia is unsuitable for large scene graphs. Explicit versioning enables safe schema changes. The browser `SceneRepository` stores this file in IndexedDB. Bridge loads the same document without editor state or history.

---

## ADR-009: Domain independence

**Decision:** Domain types in `layers/studio` must not import Vue, Pinia, PixiJS, Three.js, GSAP, DOM, or Web Audio runtime objects.

**Why:** The renderer and audio engine consume the model; they are not the source of truth.

---

## ADR-010: Studio edits, Bridge executes, AI recommends

**Decision:** `moonbase-studio-web` is the editor of the project document.

- **Standalone.** Edit, undo, and save work with Bridge stopped. The editor preview draws the active scene in the browser. It is not Program Output. The browser does run a project audio graph for monitoring and a program `MediaStream`; that graph is specified in [audio-engine.md](./audio-engine.md) and is not the Bridge mix.
- **Connected.** A downloaded process for Windows and Linux, MoonBase Bridge (Rust, no operator window, x64 and arm64, same features on both systems), loads the whole project and renders one Program Output. FFmpeg publishes that same picture and the program mix over RTMP. The transport is not WebRTC.
- **AI.** A separate module, MoonBase AI, reads camera frames, including cameras that are not on Program, and returns a score with a camera id and a reason. It does not write the project and does not open devices. A recommendation reaches Bridge as a command. Failure of the module does not stop RTMP.

Serializable RTMP settings (target, address, key, resolution, frame rate, bitrate) belong in the document. Connection state, FFmpeg progress, device sessions, and AI scores do not. Losing Studio does not stop a running program. Losing Bridge does not block edit or save. Losing one source does not stop the program.

A studio floor plan and a `deviceId` on a camera position are document data. A `deviceId` is platform-specific, so a project moved between Windows and Linux needs its cameras assigned again. Three.js, a second render path for the stream, and multi-user sync stay out of this repository.

**Why:** The December 2026 scope splits the product across `moonbase-studio-web`, `moonbase-bridge`, and `moonbase-ai`. Putting the runtime in the Nuxt layer would make the document depend on a process the editor must survive without.

---

## ADR-011: Overlay playback is session state

**Decision:** `audioMixer.overlay` stores the bus and the sound library. Voices, decoded buffers, timers, and object URLs are not in `ProjectFile`. The operator starts and stops the sounds by hand. A browser source flag `audio` registers one global channel; the `getDisplayMedia` stream for that channel is session state and starts only from a gesture.

**Why:** The document has to open without a device prompt and without a second audio context. Foreign overlay pages stay inside their iframe and do not become a second mixer.

---

## ADR-012: No alert system in Studio

**Decision:** Studio has no alerts, no triggers, no cues and no overlay lab. Alert layouts come as web pages in a browser layer, and the page keeps its own audio. Global sounds are played by hand and keep their bus, effects and monitoring. The settings that only served alerts are gone: cooldown, the limits (now fixed at 4 voices per sound and 16 on the bus), the "enabled" switch, the policies `ignore` and `queue`, and the scene change `stop-scene-sounds`. The project format stays at 4. Old fields are dropped on load: `triggers` and the limits simply disappear, `ignore` and a limit of one voice become `restart`, `queue` becomes `allow`, and `stop-scene-sounds` becomes `continue`. The mapping is safe to run twice. The objects in the schema are not strict, so a file with the removed fields still opens. Do not make them strict.

**Why:** Triggers never fired outside the lab, so nothing used them in a real session. A trigger that named a scene or an element also blocked deleting it. Bridge ignores the removed fields, so an old Studio with a new Bridge and the other way round both work. A new format version would break Bridge and gain nothing. The old code is in git history. The overlay bus arrived in commit 62e8058.
