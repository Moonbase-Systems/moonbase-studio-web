# Virtual studio and director desk

The **Studio view** is the second workspace, next to the editor. The operator describes the room in it (cameras, people, microphones) and watches the automatic director work. Why it exists: [ADR-013](./decisions.md). Fields: [data-models.md](./data-models.md#virtualstudio). Frames on the wire: [bridge-contract.md](./bridge-contract.md). The rules that pick a scene run in a director plugin, a program Bridge starts: `moonbase-bridge/docs/director-plugins.md`. Bridge has none of its own.

Paths below are relative to `layers/studio/app/`.

## Opening the view

`StudioViewSwitch.vue` changes `editor.workspaceView`. It is session state: not in the file, not in history.

- Entering needs a connected Bridge (`studio-view-availability.ts`). It does not need the `director` feature, because editing the plan needs no director and a Bridge without the audio mix does not advertise `director`. The switch for a stricter rule is `STUDIO_VIEW_REQUIRES_DIRECTOR`, off.
- Losing Bridge inside the view does not throw the operator out. The plan stays editable, the desk says why it is idle.
- The editor columns stay mounted (`v-show`), because the local recording draws the Pixi canvas. Their source previews pause: Bridge serves at most 8 previews at once. Layer shortcuts are off, so Delete cannot remove a layer nobody sees.
- The Studio view itself is `v-if`: leaving it frees its WebGL context.

There are two layouts, "Na żywo" (`live`: monitors, desk, small plan) and "Układ planu" (`plan`: large plan, desk collapsed to a bar). The plan canvas is one element in both, so a change of layout keeps its context. On a short, narrow window the plan is hidden in `live`. Layout, projection, grid, cones and the open side tab are kept in `localStorage` (`STUDIO_PLAN_STORAGE` in `studio-plan-layout.ts`), not in the project.

| Place             | Component                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Left              | `StudioPlanSidebar`: cameras, people, microphones, and scenes with the "available to the director" switch                |
| Top of the middle | `StudioBroadcastStrip`: frame rate, bitrate, loss, link word (`useBroadcastReadout`, also under the mixer of the editor) |
| Middle            | `StudioPlanCanvas` with `StudioPlanNavigator`, `StudioMonitors`, `StudioDirectorDeck` (or `StudioDirectorDeckBar`)       |
| Right             | `StudioPlanSidePanel`: tabs Element, Director, Packages                                                                  |

## The plan

`studio-plan-model.ts` turns the document into items to draw, `studio-geometry.ts` holds all floor maths, and `infrastructure/three/` draws. `studio-plan-renderer.ts` is the only owner of the WebGL context.

- **It draws on demand.** No animation loop and no damping, so there is nothing to slow down for `prefers-reduced-motion`.
- **Look.** Solids in the surface colour with thin edges, no lights, no shadows. Labels are HTML (`CSS2DRenderer`). Labels that would cover each other step up or hide (`application/studio-plan-labels.ts`); the hovered and the selected item keep theirs, then cameras, people, microphones.
- **Three.js is pinned** to an exact version (`0.187.0`). Only `infrastructure/three/` may import it (`three-import-boundary.spec.ts`).
- **Angles.** 0° looks toward +x, 90° toward +z. In Three.js the sign is opposite: `yawFromRotationDeg`.
- **A drag is one undo step.** Escape, a cancelled pointer or lost capture puts the old value back.
- **Reset** (button or Home) returns both cameras to the start view and keeps the projection.
- Microphones are drawn at a fixed height (`MIC_HEIGHT_M`, 0.8 m). The document has no height for them or for people.

**Who an automatic camera sees.** `refreshAutoTargets` writes the people inside the cone into `target.personIds`. It runs inside the command that moved something, so the cause and the result are one undo step. It never runs on load: opening a project must not change it.

```ts
// studio-geometry.ts
export const isInCone = (camera: Cone, point: FloorPoint): boolean => {
  const distance = Math.hypot(point.x - camera.position.x, point.z - camera.position.z);
  if (distance <= MIN_VIEW_DISTANCE_M) {
    return false;
  }
  return (
    angleBetweenDeg(headingDeg(camera.position, point), camera.rotationDeg) <= camera.fovDeg / 2 + ANGLE_EPSILON_DEG
  );
};
```

The inspector offers "automatic" or one person. The model allows a list of people for a manual target; the interface does not.

A studio camera points at a camera **source** (`sourceId`). There is no `deviceId` on it: the device belongs to the source.

## The director desk

The plugin decides, Bridge carries it out, Studio shows and asks. `director.state` brings the mode, the signals, the scores, the last decision and the announced next scene; `useDirector` sends the wishes. The mode on screen changes only when Bridge reports it.

The desk is computed in `director-deck-view.ts`, without Vue:

- **Rockets** are the scenes the director evaluates: marked as available and drawing at least one studio camera (`evaluatedSceneIds`), in document order. **Orbit** is every other scene. Numbers 1 to 9 follow that order.
- **Track position.** 1 is Program. Any other scene stands at its score between the floor (0.12) and the top (0.86). There is no threshold line: the rules belong to the plugin.
- **Next** and the countdown are `director.state.next`, never a guess of Studio. "Cancel the change" sends `director.cancelNext { id }`.
- **Words.** Contribution names come from the tools of the manifest, signal labels from `signals[kind]`, reason texts from `reasons[code]` (`director-reason.ts`). A code without a text is shown as written; `operator` is Studio's own.

What a click on a scene does:

| Director                 | Scene of the director         | Scene of the orbit            |
| ------------------------ | ----------------------------- | ----------------------------- |
| Auto                     | goes on Program, auto goes on | goes on Program, auto pauses  |
| Auto, paused             | goes on Program, auto resumes | goes on Program, stays paused |
| Manual                   | goes on Program               | goes on Program               |
| Auto, Bridge before 1.17 | Bridge turns to manual        | Bridge turns to manual        |

The scene on Program is not a button: picking it again would restart its shot lock. Three other ways lead to the same command (`program.setScene` with `keepAuto`): a double click on a scene name, the PGM button and `mod`+Enter in the scene list.

**The Director tab** (`StudioPlanDirectorTab`, `director-plugins-view.ts`) lists the plugins of `director.plugins.state` with their state, the folders with a bad manifest, the folder to unpack into (the button to open it only with `canOpenFolder`) and "none". The form is built from the manifest: general fields first, then one group per tool; a tool without fields is not drawn. The choice and the values are in `project.settings.director` with undo, one step per change, also for a drag of a slider. `director-plugin-values.ts` cleans a stored value as `bridge-director/src/values.rs` does, so the form shows what the plugin gets. The manifest comes only from Bridge: without one the tab can only take the director off the project.

**The change log** (`director-log.ts`) is built in Studio because Bridge keeps only its last decision. It has three entries, one per change of the Program scene, with names as they were at that moment. It lives as long as the tab.

What a director can judge depends on the plugin; the standard gives it the sound levels and pictures of the cameras.

## Monitors

Both pictures are an `<img>` on a stream that never ends. The browser keeps such a stream open after the element is gone and allows six connections to one host, so every MJPEG `<img>` must go through `useMjpegImage.ts`, which drops the address. With all six taken, the next request to Bridge gets no answer.

**Program** is `/program.mjpeg` from Bridge. **Next** is the scene preview (feature `scene_preview`, contract 1.20), for the scene the desk calls Next. `useScenePreview.ts` tells Bridge which one:

- A scene the director announced (`director.state.next`, with its change still coming) is sent at once: the plugin filtered quick changes of mind already, and the notice can be as short as 500 ms. Any other wish must hold for 300 ms. There is at most one command a second (`scene-preview-schedule.ts`), except that an announced scene does not wait after "no preview": Bridge still opens at most one scene a second.
- `null` is sent when the monitor is hidden and when it unmounts. After a reconnect the wish is sent again.
- The stream opens only when Bridge was told the scene, and its address has the number of that command. So each scene has one stream of its own, and the browser cannot show the last picture of the scene before.
- Bridge sends no picture for the Program scene and does not clear the old one, so Studio hides it itself (`nextPreviewSource`).

An older Bridge gets a text in place of the picture.

## Two kinds of scene shortcuts

|         | In the Studio view                                 | Global                                              |
| ------- | -------------------------------------------------- | --------------------------------------------------- |
| Works   | only in this view of this tab                      | in any program, also with Studio closed             |
| Default | 1–9 director's scenes, Shift+1–9 orbit             | Ctrl+Alt+1–9, Ctrl+Alt+Shift+1–9, switched off      |
| Kept    | `localStorage`, key `moonbase.studio.shortcuts.v1` | in Bridge's data folder                             |
| Needs   | a Bridge that runs this project                    | a Bridge with `global_hotkeys` (1.19)               |
| Code    | `useSceneShortcuts.ts`, `shortcut-bindings.ts`     | `global-hotkeys-view.ts`, `StudioGlobalHotkeys.vue` |

- Keys are matched by physical `code`, so Shift and the keyboard layout do not matter.
- Only these 18 actions can be changed (`EDITABLE_ACTIONS`). A combination another action has is not saved.
- A global key needs Ctrl, Alt or Win. F13 to F24 may stand alone, for controllers and macro keyboards.
- Global numbers follow the document **Bridge** has loaded. The last tab that saves the list wins. `studio-room.json` is the shared fixture that keeps the numbering equal on both sides.

## Known gaps

- **The director has not been tried in a real show with measured results.** Reaction time and wrong cuts are not measured, and the default values of the plugin come from the design.
- **The cost of the scene preview on Windows is not measured.** Bridge has a switch, `--no-scene-preview`, if it slows Program down.
- **Decimal comma** in the number fields of the plan: see the traps in the [project map](../README.md#traps).

`/dev/studio-plan?director=demo&log=demo` shows the view without Bridge. `director=failed`, `none`, `missing` and `empty` show those states, `&paused=1` the pause, `&decision=none` a director that has not decided yet. A failed plugin or a broken folder shows a sentence by the code of Bridge, with its log text under "Details" (`DirectorPluginProblem.vue`).
