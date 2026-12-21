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
- **Connected.** A downloaded process for Windows and Linux, Moonbase Bridge (Rust, no operator window, x64 and arm64, same features on both systems), loads the whole project and renders one Program Output. FFmpeg publishes that same picture and the program mix over RTMP. The transport is not WebRTC.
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

**Decision:** Studio has no alerts, no triggers, no cues and no overlay lab. Alert layouts come as web pages in a browser layer, and the page keeps its own audio. Global sounds are played by hand and keep their bus, effects and monitoring. The settings that only served alerts are gone: cooldown, the limits (now fixed at 4 voices per sound and 16 on the bus), the "enabled" switch, the policies `ignore` and `queue`, and the scene change `stop-scene-sounds`. The project format stays at 4. Old fields are dropped on load: `triggers` and the limits simply disappear, `ignore` and a limit of one voice become `restart`, `queue` becomes `allow`, and `stop-scene-sounds` becomes `continue`. The mapping is safe to run twice. The objects in the schema are not strict, so a file with the removed fields still opens. Do not make them strict.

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

## ADR-014: The public site is a second Nuxt root

**Decision:** The public site lives in `landing/`, in the root of the repository, as a second Nuxt root. It is built with `nuxt generate landing` (preset `static`) and extends only `moonbase-core`. It does not extend `layers/core`, `layers/auth` or `layers/studio`. Its texts are in `landing/i18n/locales/{pl,en}/`, not in the main `i18n/locales`. Studio is built as before, from the repository root. The two sides do not import from each other: `landing/app/landing-isolation.spec.ts` checks it. The only shared files are `config/` (build helpers and header settings), the lint, the tests and the CI.

**Why:** Nuxt adds every `layers/*` directory to every build from that root, and `nuxt.config.ts` cannot turn this off. A site in `layers/landing` would land in Studio, and `layers/studio` would land in the site, whatever an environment variable says. `layers/core` also needs `layers/auth` (`plugins/api.ts` imports its store), and the site has no use for the API client. A separate root keeps the routes, layouts, middleware, typed routes and the Studio bundle exactly as they were.

---

## ADR-015: One canvas on the public site, flat particles, lazy motion

**Decision:** The 3D scenes of the site share one WebGL canvas (`landing/app/three/`). On a desktop (1024 px and up) it is fixed over the page and takes no pointer events. On a phone it sits inside the hero and draws that scene only. Reduced motion, data saving, missing hardware WebGL or an error leave the SVG drawings in place; a scene hides its drawing only after its first frame.

The scenes follow Orbit by these rules. The HTML stays as it is: at rest there are no gradients, blur, shadows or partial transparency, and elements enter by `clip-path` and movement, not by fading. Every pixel of a line or a particle has the full color of an Orbit token: no additive blending, fog, bloom, post-processing, soft textures or alpha below 1. A particle goes out by shrinking and by stepping through full colors. Lines at the back of a model use `accent-dim`. The canvas itself is transparent, and MSAA is allowed. Green squares are 6 px at most.

GSAP and Three.js load on demand: `motion/gsap.ts` is the only static import of GSAP, `three` is imported only under `app/three/`, the rest of the site reaches that folder by `import type` or `import()` (`three-boundary.spec.ts`), and the build writes no prefetch links.

**Why:** Browsers limit the number of WebGL contexts, and each one costs memory and start time. A fixed canvas lets the rocket travel between sections. On iOS the address bar and the late scroll events would make it drift, so the phone keeps the canvas in the flow. Visitors who get no motion should not download it.
