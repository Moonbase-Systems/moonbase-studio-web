# Virtual studio and director desk

The **Studio view** is the second workspace, next to the editor. The operator describes the room in it (cameras, people, microphones) and watches the automatic director work. Why it exists: [ADR-013](./decisions.md). Fields: [data-models.md](./data-models.md#virtualstudio). Frames on the wire: [bridge-contract.md](./bridge-contract.md). The rules that pick a scene run in Bridge: `moonbase-bridge/docs/stage-11-director.md`.

Paths below are relative to `layers/studio/app/`.

## Opening the view

`StudioViewSwitch.vue` changes `editor.workspaceView`. It is session state: not in the file, not in history.

- Entering needs a connected Bridge (`studio-view-availability.ts`). It does not need the `director` feature, because editing the plan needs no director and a Bridge without the audio mix does not advertise `director`. The switch for a stricter rule is `STUDIO_VIEW_REQUIRES_DIRECTOR`, off.
- Losing Bridge inside the view does not throw the operator out. The plan stays editable, the desk says why it is idle.
- The editor columns stay mounted (`v-show`), because the local recording draws the Pixi canvas. Their source previews pause: Bridge serves at most 8 previews at once. Layer shortcuts are off, so Delete cannot remove a layer nobody sees.
- The Studio view itself is `v-if`: leaving it frees its WebGL context.

There are two layouts, "Na żywo" (`live`: monitors, desk, small plan) and "Układ planu" (`plan`: large plan, desk collapsed to a bar). The plan canvas is one element in both, so a change of layout keeps its context. On a short, narrow window the plan is hidden in `live`. Layout, projection, grid, cones and the open side tab are kept in `localStorage` (`STUDIO_PLAN_STORAGE` in `studio-plan-layout.ts`), not in the project.

| Place             | Component                                                                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| Left              | `StudioPlanSidebar`: cameras, people, microphones, and scenes with the "available to the director" switch          |
| Top of the middle | `StudioBroadcastStrip`: frame rate, bitrate, loss, link word                                                       |
| Middle            | `StudioPlanCanvas` with `StudioPlanNavigator`, `StudioMonitors`, `StudioDirectorDeck` (or `StudioDirectorDeckBar`) |
| Right             | `StudioPlanSidePanel`: tabs Element, Director, Packages                                                            |

## The plan

`studio-plan-model.ts` turns the document into items to draw, `studio-geometry.ts` holds all floor maths, and `infrastructure/three/` draws. `studio-plan-renderer.ts` is the only owner of the WebGL context.

- **It draws on demand.** No animation loop and no damping, so there is nothing to slow down for `prefers-reduced-motion`.
- **Look.** Solids in the surface colour with thin edges, no lights, no shadows. Labels are HTML (`CSS2DRenderer`).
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

Bridge decides. Studio shows and asks. `director.state` brings the mode, the signals, the scores and the last decision; `useDirector` sends the wishes. The mode on screen changes only when Bridge reports it.

The desk is computed in `director-deck-view.ts`, without Vue:

- **Rockets** are the scenes the director evaluates: marked as available and drawing at least one studio camera (`evaluatedSceneIds`), in document order. **Orbit** is every other scene. Numbers 1 to 9 follow that order.
- **Track position.** 1 is Program. The threshold line is at 0.86, the floor at 0.12. What a scene lacks is `gap = programScore + switchMargin - score`. The tolerance (1e-9) and the tie rule (the earlier scene wins) are the same as in Bridge's `decide.rs`.
- **Next** is the best scored scene that is not on Program. There is none in manual mode.
- **Countdown** is what is left of `minShotMs` since `decision.at`.

What a click on a scene does:

| Director                 | Scene of the director         | Scene of the orbit            |
| ------------------------ | ----------------------------- | ----------------------------- |
| Auto                     | goes on Program, auto goes on | goes on Program, auto pauses  |
| Auto, paused             | goes on Program, auto resumes | goes on Program, stays paused |
| Manual                   | goes on Program               | goes on Program               |
| Auto, Bridge before 1.17 | Bridge turns to manual        | Bridge turns to manual        |

The scene on Program is not a button: picking it again would restart its shot lock. Three other ways lead to the same command (`program.setScene` with `keepAuto`): a double click on a scene name, the PGM button and `mod`+Enter in the scene list.

**Tuning** is in the Director tab, saved in `project.settings.director` with undo, and works without Bridge. A weight is 1 to 5; switching a rule off is a separate flag, so the weight is not lost. A rule missing in `analyses` uses the default from `DEFAULT_RULE_SETTINGS`, which must match Bridge.

**The change log** (`director-log.ts`) is built in Studio because Bridge keeps only its last decision. It has three entries, one per change of the Program scene, with names as they were at that moment. It lives as long as the tab.

Not built: gaze, gestures and picture quality. The analyses are speech, shot type, camera priority, covered lens and, with a package, face in frame. There is no longest shot time.

## Monitors

**Program** is `/program.mjpeg` from Bridge. **Next** is the scene preview (feature `scene_preview`, contract 1.20), for the scene the desk calls Next. `useScenePreview.ts` tells Bridge which one:

- The wish must hold for 300 ms and there is at most one command a second (`scene-preview-schedule.ts`). Scores change several times a second, and every change would make Bridge open another scene.
- `null` is sent when the monitor is hidden and when it unmounts. After a reconnect the wish is sent again.
- The address has no scene in it. A new address would close and open the stream on every change.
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

- **The countdown can run long** after a resume from a scene outside the director, or after a project load: `decision.at` is then later than the real start of the lock. A forecast sent by Bridge would fix it; it does not exist.
- **The director has not been tried in a real show with measured results.** Reaction time and wrong cuts are not measured, and the default thresholds come from the design.
- **The cost of the scene preview on Windows is not measured.** Bridge has a switch, `--no-scene-preview`, if it slows Program down.
- **Decimal comma** in the number fields of the plan: see the traps in the [project map](../README.md#traps).

`/dev/studio-plan?director=demo&log=demo` shows the view without Bridge.
