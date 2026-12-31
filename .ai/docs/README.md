# Moonbase Studio: map of the project

Start here. This page says what lives where, how data moves, how to run and ship the app, and which document has the details. The code is the truth: when a document and the code differ, fix the document.

## The parts of Moonbase

| Part                         | Repository            | Job                                                                                                                                                                             |
| ---------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Studio** (this repository) | `moonbase-studio-web` | Web editor of the project document: scenes, layers, sound, room plan. Works without Bridge.                                                                                     |
| **Bridge**                   | `moonbase-bridge`     | Rust program on the operator's computer. Draws Program, mixes sound, streams over RTMP, records, runs the director plugin (the automatic director). Studio talks to it on `ws`. |
| **Core**                     | `moonbase-core`       | Shared Nuxt layer: Orbit components (`Base*`), tokens, two themes. Not a media engine.                                                                                          |
| **Commander**                | `moonbase-commander`  | Hardware controller. Studio talks to it over a USB cable (Web Serial), in `layers/commander/`.                                                                                  |

Rule of the split (ADR-010): **Studio edits, Bridge executes.** The document holds what was authored. Connection state, device sessions, the director's mode and scores never enter it.

## Folders

```
app/                 shell: pages/index.vue (the workspace), layouts, app.vue
config/              constants.ts (core layer path, IS_DEV), security.ts (CSP and headers)
i18n/locales/{pl,en} all texts; almost everything is in studio.json
layers/core/         $api, store keys, the /api proxy (server/api/[...path].ts)
layers/auth/         login logic, no pages yet
layers/tour/         the engine of the step by step tours, see below
layers/studio/       the product, see below
layers/commander/    the link with the Commander and its view, see below
scripts/             Bridge types, audio golden files
.github/workflows/   ci.yaml: checks, images, deploy
docs/                overview, requirements (FR-02 to FR-20), plan: in Polish
.ai/docs/            technical documents: this folder
```

Inside `layers/studio/app/`, from the pure core outwards:

| Folder            | What lives there                                                                                                                         | Must not contain                      |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `models/`         | Domain types and defaults (`*.domain.ts`). `models/bridge/` is generated, do not edit                                                    | Vue, Pinia, Pixi, Three, DOM          |
| `schemas/`        | Zod schema of the project file                                                                                                           | UI                                    |
| `serialization/`  | `ProjectFile` read and write, migrations v1 to v5, the `.moonbase` package, fixtures for Bridge                                          | UI                                    |
| `application/`    | Pure logic. `commands/` change the document; `*-view.ts` turn state into what a component shows; reducers of the connection and sync     | Vue, I/O                              |
| `ports/`          | Interfaces: `BridgeClient`, `BridgeAssetUploader`, `CompositionEngine`, `SceneRepository`, `SourceProvider` (type only, not implemented) | implementations                       |
| `infrastructure/` | Implementations: `bridge/`, `pixi/`, `three/`, `audio/`, `recording/`, `output/`, `assets/`, `camera/`, `working-copy/`, IndexedDB       | document decisions                    |
| `playback/`       | Players of films and animations in the editor                                                                                            |                                       |
| `store/`          | Pinia: `studio-session` (document and editor), `bridge-connection`, `bridge-project-sync`, `shortcut`                                    | a second copy of the project          |
| `composables/`    | Wiring: watches, timers, lifecycle, provide and inject                                                                                   | logic that a pure function could hold |
| `components/`     | Drawing and events only                                                                                                                  | domain rules                          |
| `config/`         | `keyboard-shortcuts.ts`                                                                                                                  |                                       |
| `pages/dev/`      | Preview pages, for example `/dev/studio-plan?director=demo&log=demo` (director without Bridge)                                           |                                       |

Element effects are Pixi filters in `infrastructure/pixi/effect-filters/` (`effect-plan.ts` decides what to draw, `effect-chain.ts` runs it in pipeline order; `backdrop.ts` draws `backdrop-blur`, which is not a filter: the engine first renders what is under each such element into a texture); the formulas are in `moonbase-bridge/docs/element-effects.md`. Vitest cannot run them: `pnpm effects:check` does, in headless Chromium.

Two tests guard the borders: `pixi-import-boundary.spec.ts` and `three-import-boundary.spec.ts`. `domain-isolation.spec.ts` guards the models.

**The Commander layer.** `layers/commander/app/` has the same folders and may import from `layers/studio/`; Studio does not import from it. `app/pages/index.vue` joins the two through the slots of `StudioWorkspace`. Its view is the third one of the workspace (`workspaceView: 'controller'`).

- The protocol is the package `@moonbase/commander-protocol`, pinned to a tag in `package.json`.
- `application/commander-session.ts` is the handshake and the watch over the link, `commander-live.ts` turns moves of the hand into commands of Studio, and `composables/useCommanderStudio.ts` is the only place that knows the stores of Studio.
- Two transports: `web-serial-transport.ts` for the device and `virtual-transport.ts` for a Commander without hardware. A Web Lock lets one tab own the device.
- The security headers allow `serial` only for Studio itself (`config/security.ts`).
- `assets/firmware-licences.json` lists the parts of others in the Commander with the full texts of their licences. The build of the firmware makes it: replace the whole file with each release, do not edit it.
- `assets/modules/` has the renders of the modules from above, all in one scale.

**The tour layer.** `layers/tour/app/` runs the tours through the interface. It imports neither `layers/studio/` nor `layers/commander/`; they import it and register what its steps need.

- A tour is data (`models/tour.domain.ts`) and belongs to the layer that registers it. Those of Studio are in `layers/studio/app/tours/`, the one about the Commander in `layers/commander/app/tours/`. The tour layer knows no tour and no anchor by name. A step names its element by an anchor, the value of the attribute `data-tour`, and its texts by keys of `i18n/locales/*/tour.json`. `fallbackAnchor` stands in while the element of `anchor` cannot be seen: the button of a list that is closed. `omitIfDone` leaves out a step the project does not need.
- `application/tour-engine.ts` holds the rules of the steps, `store/tour.store.ts` the running tour, `store/tour-progress.store.ts` how far the user got.
- `prepare`, `waitFor`, `requires` and `widget` are names. `layers/studio/app/composables/useStudioTours.ts` registers the conditions and requirements of Studio, and what is on air: no tour starts during a stream or a recording, and the start of either ends the tour that runs. The rehearsal of the output is not on air: it only tells the conditions `output-rehearsal-live`, `output-rehearsal-recording` and `output-rehearsal-stream-ended`. `bodyWhen` gives a step another text while a requirement is met, for example when a key of the Commander does the same.
- A preparation (`prepare`) brings the anchor on screen when a step opens. The component that holds that part of the view registers it with `useTourPreparation`, which shows the Editor first, or the view "Controller" for the preparation `controller`. It changes only the view (a selection belongs to it), never the document or anything in Bridge, and may run many times. It may return the way back, which runs when the step closes: an open menu must not stay after its step. Tabs of Properties are asked for with `revealInspectorPart` and answered by `useInspectorReveal`.
- A widget (`widget`) is controls in the card, under the text, for what the user cannot reach outside it while the tour runs. The layer that has them registers them with `registerWidget(name, { component, isShown })`; the component gets no props. While `isShown` is false, or the card has no text of the step, they are not there. Only plain controls: buttons, a slider, a checkbox. Nothing that opens outside the card, such as a list or a dialog. The component is unmounted when the step closes and while the list of steps is open, so it must let go of what it holds.
- Two modes: a tour of Studio (`start`, `next`, `back`), and a step another device shows (`show`, `stop`). The second one wins, and the first comes back after it. An external step dims and blocks the page like an information step. Without its element on screen the card has only the label, at the bottom of the window. During a stream or a recording `show` refuses with `on-air`. When Studio itself ends the external step, the layer of the device hears why through `registerExternalEnd` and tells the device: `on-air`, or `skipped` for "Skip the tour".
- A tour with `project: 'demo'` runs on the demo project. The tour store opens it through `registerDemoProject` before the first step, and closes it at every end of the tour: finished, skipped, a real stream or recording, another tour, a step of the device, or the workspace closed. It is not put aside under a step of the device, it ends. When the project does not open, the tour does not start and the Help menu says so. `layers/studio/app/composables/useTourDemoProject.ts` registers it. The Commander opens projects through the same `useDemoProject`, so each caller names itself (`holder`): the first one keeps the project, the other one gets `null` and cannot close it.
- The tour "Output" (`layers/studio/app/tours/output.tour.ts`) teaches the stream and the recording as a rehearsal on the demo project. Its steps after the start of the stream have `resumeAt`: the rehearsal ends with the tour, so a tour left there is resumed from the start of the stream.
- The tour "Working with the Commander" (`layers/commander/app/tours/commander.tour.ts`) runs on the demo project and on a profile of its own on the device, which goes away with the tour. `layers/commander/app/composables/useCommanderStudioTour.ts` registers the tour, its conditions and requirements, and the widget `commander-hand`: the control of the step, for the virtual set, which nobody can touch. Its live steps take their place from the tutorial of the device (`application/commander-tour.ts`) and have texts of their own.
- `outputHeld` and `rehearsal` of the tour store say what the controls of the output do during a tour. `outputHeld`: a tour runs, here or on the other device (`registerDevice`), so no real stream or recording starts from this tab. `rehearsal`: start and stop are a rehearsal, because the tour on screen has `rehearsal: true` or the step of the other device teaches the output; when the output is held without it, the controls do nothing. Both are false while a real output runs, so nothing holds back its stop. A rehearsal must never reach `registerBroadcast`: a real output ends every tour, also the one that teaches it.
- `layers/studio/app/store/output-rehearsal.store.ts` runs the rehearsal. `useBridgeStream` and `useBridgeRecording` ask it first, so the buttons of Studio and the keys of the Commander share it and nothing goes to Bridge. The top bar looks as during a real output, without a mark of its own (owner's decision): the text of the step says that it is a rehearsal. Start every output through these two, never with `bridge.send`. `layers/commander/app/composables/useCommanderTour.ts` registers the Commander and the requirement `commander-stream-key`.
- `proposal` says what stands above the preview: the tour to propose, or the information after "Turn off hints". The strip that draws it calls `registerOffer`. While `proposalPending`, the offer of the automatic setup waits, also during the proposed tour.
- "Skip the tour" on the card is `leave`: it ends the whole tour, which can be resumed. On an external step it ends the tour of the device. No step that waits for an action can be passed over.
- `composables/useTourAnchor.ts` follows the element of an anchor. In lists of scenes only the scene open in the editor has anchors.
- `components/TourHost.vue` draws the running step with `BaseSpotlight` and `BaseTourCard` of `moonbase-core`. `application/tour-card-view.ts` says what state the card shows and whether the page around it is blocked. A key pressed on the card stays on the card: no shortcut of Studio hears it.
- `components/TourHelpMenu.vue` is the Help button of the top bar with the list of the tours, in the order they were registered, by their `nameKey`. `layers/studio/app/components/studio-tours/TourProposalStrip.vue` shows `proposal`.

**Names of the modules.** Every screen and text uses these names, from `commander.module` in `i18n/`:

| Type            | Polish       | English       |
| --------------- | ------------ | ------------- |
| `core`          | Moduł główny | Core          |
| `strip-master`  | Suma         | Master strip  |
| `strip-channel` | Kanał        | Channel strip |
| `deck`          | Deck         | Deck          |
| `encoder-deck`  | Enkodery     | Encoder deck  |
| `bay`           | Bay          | Bay           |

Outside `app/`: `layers/studio/server/` answers `GET /bridge-release.json` (ADR-014).

## Where to look for a feature

Paths are relative to `layers/studio/app/`.

| Feature                          | Component                                                                       | Composable or store                                           | Logic (`application/`) and model                                                                         | Document                                                                                                                          |
| -------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Workspace, everything mounted    | `studio-workspace/StudioWorkspace.vue`                                          | all `provide*` calls are there                                |                                                                                                          | [stores](./architecture/stores.md)                                                                                                |
| Scenes and layers                | `scenes-sidebar/`, `scene-element-list/`, `add-element-panel/`                  | `studio-session.store`, `useSceneElementActions`              | `commands/scene-commands`, `layer-commands`, `group-commands`                                            | [data-models](./architecture/data-models.md)                                                                                      |
| Editor canvas                    | `studio-workspace/ScenePreviewFrame.vue`, `SceneTransformOverlay.vue`           | `useCompositionEngine`                                        | `infrastructure/pixi/pixi-composition-engine.ts`                                                         | [output-frame](./architecture/output-frame.md)                                                                                    |
| Inspector                        | `properties-inspector/` (`inspectors/` per type, `cards/` shared)               | `useElementInspectorUpdate`                                   | `inspector-sections`, `effect-list`, `effect-form`, `effect-presets-menu`                                | [ui-design-rules](./ui-design-rules.md)                                                                                           |
| Undo and redo                    |                                                                                 | `useHistoryShortcuts`                                         | `history-snapshot`, `history-apply`                                                                      | [decisions](./architecture/decisions.md) ADR-002                                                                                  |
| Save, open, export, import       | `studio-top-bar/ProjectDocumentActions.vue`                                     | `useProjectDocument`, `useWorkingCopy`                        | `scene-repository`, `working-copy`; `serialization/`                                                     | [data-models](./architecture/data-models.md)                                                                                      |
| Bridge connection                | `studio-top-bar/StudioTopBar.vue`                                               | `useBridgeConnection`, `bridge-connection.store`              | `bridge-connection`; `infrastructure/bridge/websocket-bridge-client.ts`                                  | [bridge-contract](./architecture/bridge-contract.md)                                                                              |
| Sending the project and files    |                                                                                 | `useBridgeProjectSync`, `useBridgeAssetUpload`                | `bridge-project-sync`, `bridge-asset-upload`                                                             | [bridge-contract](./architecture/bridge-contract.md)                                                                              |
| Camera and screen previews       | `studio-workspace/ScenePreviewFrame.vue`                                        | `useBridgeSourcePreviews`                                     | `bridge-source-preview`, `bridge-preview-demand`, `bridge-preview-retry`                                 | [bridge-contract](./architecture/bridge-contract.md)                                                                              |
| Stream: settings, start, numbers | `StudioTransmissionSection.vue`, `StudioReadoutSection.vue`                     | `bridge-connection.store`                                     | `stream-settings`, `stream-controls`, `stream-errors`, `runtime-monitor`                                 | [settings](./ustawienia-dostepnosc.md)                                                                                            |
| Setup wizard                     | `studio-auto-setup/`                                                            | `useAutoSetup`                                                | `auto-setup`, `auto-setup-measure`, `stream-recommendation`, `commands/scale-layout`                     | [settings](./ustawienia-dostepnosc.md) section 1                                                                                  |
| Recording, local and Bridge      | `StudioRecordingSection.vue`, `StudioBridgeRecording.vue`                       | `useStudioRecording`, `useBridgeRecording`                    | `recording-controls`, `recording-errors`, `recording-readout`                                            | [recording-engine](./architecture/recording-engine.md)                                                                            |
| Mixer, effects, headphones       | `PreviewMixerMeters.vue`, `GlobalChannelInspector.vue`                          | `useStudioAudioEngine`, `useBridgeMonitor`                    | `audio-routing`, `bridge-monitor`; `infrastructure/audio/`                                               | [audio-engine](./architecture/audio-engine.md)                                                                                    |
| Overlay sounds                   | `OverlaySoundList.vue`, `OverlaySoundInspector.vue`                             | `useStudioOverlayPlayback`                                    | `overlay-playback-session`, `bridge-overlay-port`                                                        | [audio-engine](./architecture/audio-engine.md)                                                                                    |
| Films: sound, buttons, sync      | `cards/InspectorCardAnimation.vue`                                              | `useFilmControl`                                              | `visual-sound`, `film-sound-proof`, `film-control`, `film-sync`; `playback/film-transport.ts`            | [audio-engine](./architecture/audio-engine.md)                                                                                    |
| Web page layers                  | `SceneBrowserFrames.vue`, `cards/InspectorCardBrowser.vue`                      |                                                               | `bridge-browser-source`                                                                                  | [browser-layer](./architecture/browser-layer.md)                                                                                  |
| Scene transitions                | `scenes-sidebar/SceneContextMenu.vue`                                           |                                                               | `scene-transition-choices`, `commands/transition-commands`; `infrastructure/pixi/transition-playback.ts` | [settings](./ustawienia-dostepnosc.md) section 8                                                                                  |
| Studio view: 3D plan             | `studio-plan/`                                                                  | `useStoredChoice`                                             | `models/studio.domain`, `studio-geometry`, `studio-plan-*`; `infrastructure/three/`                      | [virtual-studio](./architecture/virtual-studio.md)                                                                                |
| Director desk, options, packages | `StudioDirector*.vue`, `StudioPlanDirectorTab.vue`, `StudioPlanPackagesTab.vue` | `useDirector`, `useDirectorDeck`, `useDirectorLog`            | `director-bar-view`, `director-deck-view`, `director-plugins-view`, `director-plugin-values`             | [virtual-studio](./architecture/virtual-studio.md)                                                                                |
| Program and Next monitors        | `StudioMonitors.vue`, `ProgramMonitor.vue`                                      | `useScenePreview`, `useMonitorPlaying`                        | `studio-monitors-view`, `scene-preview-schedule`                                                         | [virtual-studio](./architecture/virtual-studio.md)                                                                                |
| Shortcuts                        | `StudioSceneShortcuts.vue`, `StudioGlobalHotkeys.vue`                           | `shortcut.store`, `useDocumentShortcuts`, `useSceneShortcuts` | `shortcut-bindings`, `shortcut-match`, `global-hotkeys-view`                                             | [virtual-studio](./architecture/virtual-studio.md#two-kinds-of-scene-shortcuts), [settings](./ustawienia-dostepnosc.md) section 9 |
| Bridge download and update       | `StudioBridgeDownloadLink.vue`                                                  | `useBridgeRelease`                                            | `bridge-download`, `bridge-version`; `layers/studio/server/`                                             | [decisions](./architecture/decisions.md) ADR-014                                                                                  |

## How data moves

**An edit.** Component → action of `studio-session.store.ts` → `application/studio.service.ts` → a command in `application/commands/` → a new frozen `Project` and a history entry with whole snapshots (`history-snapshot.ts`). Nothing patches the document in place.

**Saving.** `useWorkingCopyAutosave` writes the open document to IndexedDB 300 ms after a change, so a reload brings it back. "Save" goes through `useProjectDocument` → `scene-repository.ts` → `indexed-db-project-backend.ts`. Export writes a `.moonbase` package (a ZIP with the project JSON without the stream key, and the files). There is no server storage of projects.

**To Bridge.** Every committed change → `bridge-project-sync.ts` → the **whole** document as `session.load` or `project.update` with a revision. There are no small operations. Local files go separately over HTTP by SHA-256 (`bridge-asset-upload.ts`).

**From Bridge.** `websocket-bridge-client.ts` → `parseServerFrame` (`server-frame.ts`, drops malformed frames) → the reducer in `bridge-connection.ts` → `bridge-connection.store.ts`. Three frequent events skip the reducer: `audio.levels`, `overlay.voice.ended`, `director.state`. A button never predicts its effect: the state changes when Bridge says so.

**Feature flags.** Studio asks `capabilities.features`, not the version. Only two places compare the contract number: `pickKeepsAuto` (1.17) and `bridgePausesDirector` (1.18), because those additions came without a flag.

**Picture.** The Pixi canvas in the editor is a preview of the edited scene. Program is drawn by Bridge and comes back as `/program.mjpeg`. Two renderers draw one document; `bridge-layout.spec.ts` compares their placement on shared fixtures.

## Run, test, build

Node 22 and pnpm. `moonbase-core` must stand next to this repository (`../moonbase-core`), or set `CORE_LAYER_PATH`. Copy `.env.example` to `.env`.

| Command                          | What it does                                                                                                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm dev`                       | Studio on `http://localhost:3000`                                                                                                                                        |
| `pnpm test`                      | Vitest, no browser. WebGL, devices and real playback are not covered: check them by hand                                                                                 |
| `pnpm typecheck`                 | Also runs before each push (Husky)                                                                                                                                       |
| `pnpm lint`                      | ESLint, Stylelint, Prettier                                                                                                                                              |
| `pnpm build`, `pnpm start`       | Production build and server                                                                                                                                              |
| `pnpm bridge:types`              | Generates `models/bridge/` from `../moonbase-bridge`. With `--check` it only checks the committed files (CI). `BRIDGE_REPO_PATH` points it at another checkout of Bridge |
| `pnpm bridge:fixtures`           | Writes sample projects into the Bridge repository. Only after a change of the document format                                                                            |
| `pnpm bridge:audio-goldens`      | Golden files of the browser's audio effects for the Bridge tests                                                                                                         |
| `pnpm effects:check`             | Draws the element effects with the real filters and compares pixels with the spec (`--verbose` per case)                                                                 |
| `pnpm simulation:project <pack>` | Writes `projekt-studio.moonbase` for a simulation pack (`symulacja.json`), to import in Studio and play with Bridge `--simulate-studio`                                  |

`docker-helper.sh dev|prod --up` runs the same in Docker.

To try Bridge features, start Bridge on the same computer (default `http://127.0.0.1:9473`, `PUBLIC_BRIDGE_URL`). Bridge accepts a page only from the origins it knows; its README describes `--origin`.

**Contract version.** The types here are contract **1.27** (`BRIDGE_CONTRACT`). 1.27 adds director plugins (flag `director_plugins`), 1.26 the element effects (`capabilities.effects`). 1.24 adds the versions of the web page engine and `director.modules.choose`, used only when the package carries `versions`. 1.22 adds `screen.pick` for Linux, used only when Bridge advertises `screen_pick`. From 1.21 the Commander layer uses `mixer.set` and `GET /sources/{id}.jpg`, each only when Bridge advertises its feature. A higher minor version is compatible.

## Deployment

A push to `main` deploys **https://app.moonbasestudio.pl**. `ci.yaml` runs lint, typecheck (with `bridge:types --check`) and tests, builds images for amd64 and arm64 to `ghcr.io`, then restarts the stack on the server over SSH. CI does not run on `dev`, so run the checks locally before merging there.

`main` takes rebase merges only. Release Bridge **before** a Studio that needs something new from it. The project format matters most: a Bridge that does not know the format refuses the document, and with it streaming and recording.

`PUBLIC_*` values are read at build time (the security headers name the Bridge address).

## Traps

- **Format 6 does not open in an older Studio.** Everything on `localhost:3000` shares one IndexedDB, so a Studio from an old branch meets projects it cannot read. Export first or use another browser profile.
- **The stream key is in the saved project, not in an export.** Export goes through `serializeExportedProjectFile`, which empties the key, and Studio asks for it after an import. Use that function for every file that leaves the browser. Packages exported before this change still hold the key.
- **The editor columns stay mounted in the Studio view** (`v-show`): the local recording draws the Pixi canvas. Do not turn that into `v-if`. The Studio view is `v-if`, so leaving it frees its WebGL context.
- **An MJPEG `<img>` keeps its connection** until `src` is removed. Remove it before unmount, as `StudioMonitors.vue` does.
- **Decimal comma.** `BaseScrubField` in `moonbase-core` drops the comma: "4,9" becomes 49. The number fields of the studio plan (`StudioPlanNumberField.vue`) and the mixer meters use it. The Director tab has its own fields with `parseDecimal`, which takes a comma. Not fixed in Core yet.
- **Tailwind does not read `infrastructure/three/`.** Label classes come from a `.vue` file.
- **COEP stays off** in `config/security.ts`: with it, foreign pages in browser layers would not load.

## Which document covers what

| Document                                                                                                                                                                | Content                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| [project-context](./project-context.md)                                                                                                                                 | Stack, Core layer, environment, login, translations                   |
| [architecture/overview](./architecture/overview.md)                                                                                                                     | Ownership tree and principles of the document                         |
| [architecture/data-models](./architecture/data-models.md)                                                                                                               | Every field of the project                                            |
| [architecture/stores](./architecture/stores.md), [diagrams](./architecture/diagrams.md)                                                                                 | State and flows                                                       |
| [architecture/bridge-contract](./architecture/bridge-contract.md)                                                                                                       | How Studio uses each part of the contract                             |
| [architecture/virtual-studio](./architecture/virtual-studio.md)                                                                                                         | Studio view, plan, director desk, next-scene monitor, scene shortcuts |
| [architecture/audio-engine](./architecture/audio-engine.md)                                                                                                             | Browser mix, who plays the headphones, films                          |
| [architecture/browser-layer](./architecture/browser-layer.md)                                                                                                           | Web pages in a scene                                                  |
| [architecture/output-frame](./architecture/output-frame.md), [output-capture](./architecture/output-capture.md), [recording-engine](./architecture/recording-engine.md) | Frame size, local recording, Bridge recording                         |
| [architecture/decisions](./architecture/decisions.md)                                                                                                                   | ADRs: what was decided, why, what was rejected                        |
| [ustawienia-dostepnosc](./ustawienia-dostepnosc.md)                                                                                                                     | Catalogue of the options and whether each works (Polish)              |
| [ui-design-rules](./ui-design-rules.md), [design-tokens](./design-tokens.md)                                                                                            | Look and tokens                                                       |
| [coding-rules](./coding-rules.md), [architectire-patterns](./architectire-patterns.md), [ai-behavior](./ai-behavior.md)                                                 | How to write code here                                                |
| [requirements/user-stories](./requirements/user-stories.md), [docs/requirements](../../docs/requirements.md)                                                            | Requirements                                                          |
| [docs/plan](../../docs/plan.md)                                                                                                                                         | What is done and what is open (Polish)                                |

Bridge has its own documents in `moonbase-bridge/docs/`: `contract.md` is the wire protocol, `stage-11-director.md` the rules of the director, `stage-10-browser.md` the pages on Program.
