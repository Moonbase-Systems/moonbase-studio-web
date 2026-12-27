# Bridge contract types

Studio does not hand-write the frames it exchanges with Moonbase Bridge. The source of truth is the Rust crate `bridge-contract` in `moonbase-bridge`. That crate generates JSON Schema into `moonbase-bridge/schema/`.

`pnpm bridge:types` copies that schema, and the JSON examples next to it, into `layers/studio/app/models/bridge/schema/`. It then writes `layers/studio/app/models/bridge/contract.generated.ts` and `examples.generated.ts`. The copy is committed because Studio CI does not have the Bridge repository. The examples file keeps each sample as a const object so TypeScript still sees the `type` discriminant. A JSON import would widen those strings.

Refresh after a contract change:

```bash
# in moonbase-bridge, after the Rust types change
just schema

# in moonbase-studio-web, with the two checkouts side by side
pnpm bridge:types
```

The Bridge checkout is `../moonbase-bridge`; `BRIDGE_REPO_PATH` names another one (a worktree with a branch of the contract).

`pnpm bridge:types --check` regenerates the TypeScript from the committed schema copy and fails if `contract.generated.ts` differs. CI runs that check before `pnpm typecheck`.

The generated file holds the types and one constant, `BRIDGE_CONTRACT`. The generator reads it from the `hello` and `health` examples, which Bridge writes from `CONTRACT_VERSION`, and fails when the two disagree. Studio sends that version in `hello`. The file stays under `models/` so the domain layer can import it without a Vue, Pinia, or DOM dependency. Do not edit the generated file or re-export it from `models/index.ts`.

## Project fixtures for Bridge

Bridge parses `ProjectFile` with its own Rust model (`bridge-project`). It tests that model on documents Studio writes. `layers/studio/app/serialization/bridge-fixtures.ts` builds sample projects with the editor commands, with fixed ids and times. Its spec checks that every sample opens in Studio and that two runs give the same bytes.

```bash
# with the two checkouts side by side
pnpm bridge:fixtures
```

That writes the samples into `moonbase-bridge/crates/bridge-project/tests/fixtures/studio/`. Run it after a change to the document format and commit the result in Bridge. A new element, source, or effect type belongs in one of the samples.

## Connection

| Layer          | File                                               | Job                                                                                                                                                          |
| -------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| application    | `application/bridge-connection.ts`                 | Pure reducer: `stopped`, `offline`, `connecting`, `handshaking`, `connected`, `incompatible`. Events in, state and effects out. No I/O.                      |
| port           | `ports/bridge-client.ts`                           | `BridgeClient`: `start`, `stop`, `getState`, `subscribe`, `send`.                                                                                            |
| infrastructure | `infrastructure/bridge/websocket-bridge-client.ts` | Probes `GET /health`, opens `/ws`, runs the handshake, correlates `ack` / `error` by id, reconnects. `fetch`, `WebSocket` and timers are injected for tests. |
| store          | `store/bridge-connection.store.ts`                 | Exposes the state to components. Not persisted, never written to `ProjectFile` (ADR-010).                                                                    |
| composable     | `composables/useBridgeConnection.ts`               | One client per page, started while `StudioWorkspace` is mounted.                                                                                             |

Studio probes `/health` first and opens the socket only when the contract major matches. Probes back off 1, 2, 5, 10 s (±20 %). While Bridge reports another major, Studio probes every 30 s and opens no socket. A dropped socket goes back to probing. Bridge sends the snapshot again on the new socket.

## Project sync

Bridge executes the document open in the tab. Studio sends it whole: `session.load` when Bridge has another document, then `project.update` after every committed change. Undo does not travel as an operation. The document after undo does.

| Layer          | File                                                  | Job                                                                                                                                     |
| -------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| application    | `application/bridge-project-sync.ts`                  | Pure reducer: revisions, one command in flight, conflict and refusal handling. Events in, state and one action out.                     |
| infrastructure | `infrastructure/bridge/bridge-project-sync-driver.ts` | Serializes the newest document when an action asks for it, checks the 16 MiB limit, sends it, and feeds the answer back.                |
| store          | `store/bridge-project-sync.store.ts`                  | Whether Bridge has this tab's document, and why it refused one. Not persisted.                                                          |
| composable     | `composables/useBridgeProjectSync.ts`                 | Watches the connection and the session store. A change of the persistable document counts. Selection, active scene, and history do not. |

- Revisions grow monotonically and start from the current time in microseconds, so a reloaded tab does not reuse the revision of an earlier document.
- After the handshake Studio compares the snapshot `revision` with its own. A later `session.state` from another tab does not trigger a reload.
- A running Bridge refuses `session.load`. A tab reloaded during a stream sends its document as `project.update` on top of the revision Bridge reports.
- Edits during a drag on the preview are not sent. The end of the gesture sends one update.
- `revision_conflict` falls back to `session.load`. `invalid_project` waits for the next change. A format outside `capabilities.projectFormatVersions` stops sending until Bridge changes.
- Editing one Bridge from two tabs is not supported. The tab that edits last wins.

`isBridgeSessionUsable` decides whether the Bridge-only option sections show their fields: the handshake is done and `session.state` is `ready` or `running`.

## Stream and Program

`application/stream-controls.ts` turns the reported session and RTMP states into the buttons of the shared transport control. Each button follows the commands `moonbase-bridge/docs/contract.md` allows in that state. A command waiting for its answer disables the buttons. The state shown still comes only from Bridge.

- Stream is enabled when Bridge runs this tab's document in `ready` and can publish: an encoder in `capabilities.encoders`, or `simulated_output` in `capabilities.features` (`--simulate-output`). A simulated stream says so in the status word.
- While the program runs, the transport control belongs to the stream. RTMP `connecting` and `live` show as live, `paused` and `error` as paused (Resume and Stop are valid there).
- `application/program-view.ts` names the Program scene from `session.state.programSceneId` and this tab's document. Two places show it: the preview header (whether the edited scene is on Program, and which one is otherwise), and the scene list (a red tally: a bar on the row and a PGM tag, filled and pulsing while on air). The preview frame takes red corners while the edited scene is on Program.
- The scene list marks the scene Bridge reports in `session.state.programSceneId`. The scene menu has "Send to Program" (`program.setScene`). The mark moves when Bridge reports it, not on the click.

## Recording (contract 1.9)

`recording` in `capabilities.features` means Bridge writes Program and its mix to a file in its own folder. `recording.start {}` and `recording.stop {}` answer `ack` when accepted. Problems arrive as `recording.state` with `error` (`recording_failed`, `details.reason`), so Studio reads the state, not the ack. The connection state keeps the last `recording.state` (`null` before the first, cleared by a new handshake). Bridge repeats the newest one after the snapshot.

- A recording does not change `session.state`. `streamControls` stays about the stream.
- While a file is open (`starting`, `recording`, `stopping`) Bridge refuses another `project.id`. `foreignProgram` treats it like a running program, and the tab waits. Bridge sends `session.state` again when the recording ends, which wakes the sync.
- Runtime samples are not dropped while only a recording runs.
- `application/recording-errors.ts` maps each `details.reason` to a text that says what to do. An unknown reason gets a general text. `profile_invalid` can also be the answer to `recording.start`.
- `runtime.stats.recording` (1.13) holds the recorder's own numbers: `bytes`, `fps`, `speed`, `skippedFrames`, `filledMs`, `droppedMs`, `freeBytes`. `application/recording-readout.ts` turns the last sample into rows for the recording section. It returns nothing unless a recording is `starting`, `recording` or `stopping`, because a late sample can arrive after `idle`. A missing field (Bridge older than 1.13) gives no rows, and `null` gives rows with "—".
- `recording_open_folder` in `capabilities.features` (with `recording`) means `recording.openFolder {}` opens Bridge's own folder on the machine Bridge runs on. It carries nothing and answers `ack`. A refusal is `recording_failed` with `folder_unavailable` (the folder is made by the first recording). `useBridgeRecording.openFolder` keeps its own pending flag and error, apart from `notice`: the notice has a Retry that starts a recording.

## Benchmark (contract 1.10)

`benchmark` in `capabilities.features` means Bridge can measure the renderer and each working encoder for the setup wizard. `benchmark.start {}` and `benchmark.cancel {}` answer `ack` when accepted (cancel after the encoder process is gone). Progress and the result arrive as `benchmark.state`, so Studio reads the state, not the ack. The two can come in either order.

- The connection state keeps the last `benchmark.state` (`null` until the first, cleared by a new handshake). Bridge repeats the newest one to every new socket, so a result from an earlier run, or a `cancelled` from an earlier day, can arrive first. `measurePhase` only believes a state that is not the one that was newest when the step opened, unless it saw the run go `running`.
- A refusal is `invalid_state` with `details.reason` `stream_active`, `recording_active` or `benchmark_active`. A stream or recording start from any tab ends a run (`cancelled`, `stream_started` or `recording_started`), and Bridge ends it when no Studio is left (`no_clients`). Studio reads `no_clients` as a lost connection.
- `result.render` and `result.encoders[].samples` are the `BenchmarkInput` of the recommendation without conversion (`benchmarkInputOf` drops the error text only).
- `useAutoSetup` cancels a run only when this tab started it and has not seen it end, so closing the dialog never stops another tab's run.

## Film control (contract 1.12)

`media_control` in `capabilities.features` means Bridge can pause, stop and restart the films on Program. `media.control { sourceId, action }` (`play`, `pause`, `stop`, `restart`) answers `ack`. The state comes back as `media.state { films: [{ sourceId, state }] }` (`paused`, `stopped`, `ended`): the whole list each time, a film that is not listed plays, and sources that share one file are listed together. Bridge sends it on change, after `session.load` and after every handshake.

- The connection state keeps the list (`media`, `null` until the first, cleared by a new handshake). `useFilmBridgeSync` applies it to the canvas films on arrival only, never on `ack`, and again when a film's element appears (after a reload the list comes before the picture). Bridge wins: after a reconnect the canvas follows the stream.
- A click acts on the canvas film and the small preview first, then sends `media.control` when Bridge has `media_control` and the project of this tab (`film-control.ts`). Play after the film ended is sent as `restart`. Studio never resends after a reconnect. A refusal or a timeout is kept in `mediaRefusal` and shown as a line under the buttons.
- Without the feature, with another project loaded, or with no Bridge, nothing is sent and the line says the stream does not follow. A film that Bridge delivers without `media_control` has Pause and Stop disabled.
- `audio.levels` channels carry `live` (1.12): the input delivered packets in the last 200 ms. When it is present it decides who plays a film's sound (`film-sound-proof.ts`); without it the level does.

## Director (contract 1.15)

`director` in `capabilities.features` means Bridge can run a director (it is advertised only with `audio_mix`). `director.setMode { mode: 'auto' | 'manual' }` answers `ack`, but the new mode arrives only as `director.state { mode, failed, decision, signals, scores, next, plugin }`: Studio never reads it from the `ack` and never changes it on its own. Bridge sends the state at once on a change of `mode`, `decision` or `failed`, otherwise up to 5 times a second, and repeats the newest one after each handshake.

- `director.state` goes beside the connection state like `audio.levels`: `subscribeDirectorState` on the port, delivered only while `connected`, and the store keeps the last one in its own `shallowRef` `director` (cleared when the connection leaves `connected`). Through the reducer it would wake every Bridge computed 5 times a second.
- `parseServerFrame` checks the parts of the payload the desk reads and drops the whole frame when they are malformed. `failed`, `decision`, `next` and `plugin` may be missing: read them as `false` and `null`.
- The logic of the desk is in the pure functions of `director-bar-view.ts` (availability, status, reason, people, scores). The components only draw. `/dev/studio-plan?director=demo` shows it without Bridge.
- A scene picked by hand (`program.setScene` accepted by an older Bridge, 1.16) switches Bridge to `manual`; Studio shows that from the next `director.state`. From 1.17 see "Director pause" below.

## Director plugins (contract 1.27)

`director_plugins` in `capabilities.features` means the director is a plugin from a folder of the computer. Without it the Director tab says that Bridge is too old, and nothing else of this section is used. The standard is `moonbase-bridge/docs/director-plugins.md`.

- `director.plugins.state { dir, canOpenFolder, plugins: [{ id, folder, state, name, version, description, fields, tools, signals, reasons, error }], selected }` goes through the reducer: `connected.plugins`, `null` until the first event and after each new handshake. A field type Studio does not know is skipped, a list of another shape drops the frame.
- Which plugin runs comes from the document (`settings.director.plugin`), so there is no command to choose one. Its values travel the same way.
- Commands: `director.plugins.rescan`, `director.plugins.restart` (a failed plugin), `director.plugins.openFolder` (only with `canOpenFolder`) and `director.cancelNext { id }` with the id of `director.state.next`.
- Texts of a manifest are a string or a map of language to string: the language of the operator, else English, else any (`pluginText`).

## Director pause (contract 1.17)

The scene list sends `program.setScene { sceneId, keepAuto: true }` always. With a Bridge 1.17 in `auto`, a scene the director evaluates becomes its new shot (reason `operator`, mode stays `auto`), and any other scene pauses the director: `director.state.paused` is `true` and the mode stays `auto`. The desk then says "Auto paused" with a "Back to auto" button, and the top bar shows the same button in both views. Resuming is `director.setMode { mode: "auto" }` (Bridge evaluates at once). "Manual takeover" ends the pause too. A Bridge 1.16 ignores `keepAuto` and turns to `manual`, as before; `pickKeepsAuto` (contract minor 17 or more) picks the hint under the mode buttons of the desk (`studio.director.mode.hint` or `hintKeepsAuto`) and the effect named on the rockets and satellites. `paused` may be missing: read it as `false`.

The desk of the Studio view (`StudioDirectorDeck`, collapsed `StudioDirectorDeckBar`) takes Next and the countdown from `director.state.next` and places the rockets from `scores` (`director-deck-view.ts`). Rockets and satellites send `program.setScene { keepAuto: true }` through `useDirector().pickScene`. "Pause auto" sends `director.pause` (contract 1.18, `bridgePausesDirector`); with an older Bridge the button is inactive.

## Global hotkeys (contract 1.19)

`global_hotkeys` in `capabilities.features` means Bridge switches Program on a key pressed in any program (Windows, and Linux desktops with the GlobalShortcuts portal). Bridge is the source of truth: it keeps the list in its data folder and Studio stores nothing of it, neither in the project nor in the browser.

- `hotkeys.state` goes through the reducer: `connected.hotkeys`, `null` until the first event and after each new handshake. It arrives after the snapshot and after every accepted `hotkeys.set`, to every tab.
- `parseServerFrame` checks `enabled` and each binding (`action`, `keys`, `registered`); a malformed frame is dropped.
- Opcje → Skróty (`StudioGlobalHotkeys`, logic in `global-hotkeys-view.ts`) sends the whole list with `hotkeys.set` on every change and waits for the next `hotkeys.state`. `enabled` with `registered: false` means on Windows that another program holds the keys. Without the feature Studio sends nothing.
- The keys are checked before sending with the rules of Bridge. The default list in Studio is compared with the example `hotkeys-state-default.json` in a test, and `studio-room` numbers the scenes the same way on both sides.

On Linux the system assigns the keys, not Bridge. A binding of `hotkeys.state` may then carry `systemKeys` (1.22), a text for display only, absent on Windows. Studio shows it as the keys of the action and, when Bridge runs on Linux (`hello.os`), says that they are changed in the keyboard settings of the system: new keys set in Studio do not reach an action the system already knows. An enabled binding with `registered: false` says there that the system has not assigned keys. The system may ask the user in a dialog, so Bridge can send `hotkeys.state` again after the answer; Studio keeps the newest one.

## Director packages (contract 1.16)

`director_modules` in `capabilities.features` means Bridge downloads packages (Windows x64 and Linux x64). `director.modules.install { id }` answers `ack` at once; the progress and the result arrive only as `director.modules.state { modules: [{ id, version, state, progress?, sizeBytes, error?, signals }] }`, never from the `ack`. Bridge repeats the newest state after each handshake.

- The state goes through the reducer like `media.state` (it is rare, at most twice a second while downloading): `connected.modules`, `null` until the first event and after each new handshake. The store has `hasDirectorModules`, `directorModules` and `installDirectorModule(id)`.
- `parseServerFrame` checks the shape of `director.modules.state` (a list of entries with `id`, `state` and `signals`); a malformed frame is dropped.
- The Packages tab of the Studio view (`StudioPlanPackagesTab`) shows the package `browser` only. The package `face` is gone with contract 1.27: a director plugin brings its own files.
- Bridge on Linux x64 also lists `browser` (contract 1.23), the engine of web pages (`browserPackageView`). It has no signals. `progress` stays at 1 while Bridge unpacks it, and the state then says so. See [browser-layer.md](./browser-layer.md#on-program).
- `browser` may carry `versions` (contract 1.24): `chosen` (`null`: automatic updates), `offered` (newest first), `next` (the version Bridge downloads or waits with, while the package stays usable) and `notice` (`withdrawn`, `did_not_start`). `director.modules.choose { id, version | null }` picks one, also before the engine is downloaded: then it decides what the download brings. There is no feature flag: without `versions` (`browserVersionsView` gives `null`) Studio shows no choice and never sends the command. The select shows `chosen` as Bridge reports it, never the click. A `next.state` or a `notice.code` Studio does not know shows nothing; `versions` of another shape drops the frame like any malformed package.

## Scene preview (contract 1.20)

`scene_preview` in `capabilities.features` means Bridge draws one more scene beside Program and serves it as `GET /preview.mjpeg?fps=1..10&width=160..640`. `preview.setScene { sceneId | null }` chooses the scene. It answers `ack`, also for a scene Bridge does not know, and no event follows: the picture is the only proof.

- Studio sends the desk's next scene (`useScenePreview.ts`, `scene-preview-schedule.ts`): after 300 ms without a change, at most once a second, `null` when the monitor is hidden or unmounted, and again after a reconnect.
- Every connection has its own wish. The stream shows the one chosen last, so two tabs share one picture. A closed connection withdraws its wish.
- Bridge sends nothing for the Program scene and nothing until the new scene is drawn. The browser then keeps the last picture, so `nextPreviewSource` replaces it with a placeholder.
- The preview has no transitions and no sound, and it gives way to Program when time is short.

## Live mixer values and source stills (contract 1.21)

Only the Commander layer (`layers/commander/`) uses these two, and only when `capabilities.features` names them:

- `mixer.set` (feature `mixer_control`): one fader value at once, without a document revision. `controlsMixer` in `bridge-connection.store.ts`, sent by `commander-mixer.ts`.
- `GET /sources/{sourceId}.jpg` (feature `source_still`): one small still of a source, for the pictures on the keys. `givesSourceStills` in the store, asked for by `useCommanderStills.ts`.

## Screens and windows on Linux (contract 1.22)

`screen_pick` in `capabilities.features` means Bridge picks a screen or a window in the system's own dialog (Linux, ScreenCast portal). Bridge lists no displays and no windows there.

- `screen.pick { target: 'display' | 'window' }` answers `ack`, then one `screen.picked { commandId, outcome, displayId?, captureTarget?, width?, height?, code?, message? }` with `outcome` `picked`, `cancelled`, `busy` or `failed`. The operator can take minutes, so `BridgeClient.pickScreen` has no time limit: a lost connection ends the wait.
- `screen.picked` goes to every connection. Command ids of Studio count from one in every tab, so a pick has its own id (`pick-…`) and only the tab that sent it acts.
- The screen inspector offers the button "Choose in the system" instead of the two lists (`useSystemScreenPick.ts`, `application/bridge-portal.ts`). `picked` is one step of undo: `displayId`, `captureTarget`, `width`, `height` (the output frame when the system gives no size) and no `windowTitle`. `cancelled` changes nothing. `busy`, `failed` and a lost connection show a message. The waiting state and the message live in the connection store (`systemPick`), because the inspector may be gone when the answer comes.
- `displayId` is `portal:` and 32 hex digits. The restore token of the portal stays in Bridge and is never in the document.
- `bridgeScreenPick` answers `elsewhere` for an id of another system (a `portal:` id on Windows, any other id on Linux): the inspector and the canvas say to pick again on this computer. A `portal:` source with `source.error` `permission_denied` says that sharing was stopped or has to be picked again.

## Studio desk: monitors, stream strip, change log

- The Program monitor of the Studio view is `ProgramMonitor` (`inset`, `/program.mjpeg` at 10 fps and 640 px) with `tally: false`; it plays only while visible (`useMonitorPlaying`). The "Next" monitor shows the scene preview, see below. The logic is in `studio-monitors-view.ts`.
- The stream strip reads `runtime.stats` and `rtmp.state` through `broadcast-strip-view.ts` (loss over the last 10 samples, link word).
- The change log is built in Studio from `director.state.decision` (Bridge keeps only the last decision): a new entry when the Program scene changes, three entries, in the memory of the tab (`director-log.ts`, `useDirectorLog.ts`).
- The reason in the log and on the desk is worded by the manifest of the running plugin.
- `/dev/studio-plan?director=demo&log=demo` fills the log without Bridge.

The address is `runtimeConfig.public.bridgeUrl` (`PUBLIC_BRIDGE_URL`, default `http://127.0.0.1:9473`).

The conversation those types describe is `moonbase-bridge/docs/contract.md`.
