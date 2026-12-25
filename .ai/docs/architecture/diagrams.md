# Architecture Diagrams — Moonbase Studio

## 1. Model relationships

Ownership (solid) vs ID references (dashed conceptually via labels).

```mermaid
erDiagram
  Project ||--|| ProjectSettings : settings
  Project ||--o{ Scene : scenes
  Project ||--o{ Source : sources
  Project ||--o{ Asset : assets
  Project ||--|| AudioMixer : audioMixer
  Project ||--o{ Transition : transitions
  Project ||--|| ProjectHistory : history
  Project ||--o| VirtualStudio : studio

  VirtualStudio ||--o{ StudioCamera : cameras
  VirtualStudio ||--o{ StudioPerson : people
  VirtualStudio ||--o{ StudioMicrophone : microphones
  StudioCamera }o--|| Source : sourceId
  StudioCamera }o--o{ StudioPerson : targetPersonIds
  StudioMicrophone }o--|| AudioChannel : channelId
  StudioMicrophone }o--o| StudioPerson : personId

  Scene ||--o{ SceneElement : elements
  Scene ||--o{ SceneGroup : groups
  Scene ||--o| SceneAnimation : onEnter
  Scene ||--o| SceneAnimation : onExit

  SceneElement }o--o| Source : sourceId
  SceneElement }o--o| SceneGroup : parentGroupId
  SceneGroup ||--o{ SceneElement : elementIds

  SceneAnimation }o--|| Asset : assetId
  Source }o--o| Asset : assetId
  Scene }o--o| Transition : defaultTransitionId

  AudioMixer ||--|| AudioMaster : master
  AudioMixer ||--o{ AudioChannel : channels
  AudioChannel }o--o{ Source : sourceIds
  SceneElement }o--o| AudioChannel : channelId
  AudioChannel ||--o{ AudioFilter : filters
  AudioChannel ||--o{ AudioEffect : effects
```

## 2. Project structure (ownership hierarchy)

```mermaid
flowchart TB
  Project --> ProjectSettings
  Project --> Scenes["scenes[]"]
  Project --> Sources["sources[]"]
  Project --> Assets["assets[]"]
  Project --> AudioMixer
  Project --> Transitions["transitions[]"]
  Project --> History["history session"]
  Project --> Studio["studio room cameras people microphones"]

  Scenes --> Scene
  Scene --> Elements["elements[]"]
  Scene --> Groups["groups[]"]
  Scene --> SceneAnims["animations onEnter/onExit"]

  Elements --> SceneElement
  SceneElement --> OverlayVariant["type overlay"]
  SceneElement --> BrowserEl["type browser + sourceId"]
  SceneElement --> OtherEl["camera screen image …"]

  Sources --> BrowserSrc["type browser url/width/height"]
  Sources --> OtherSrc["camera screen image …"]

  Assets --> FileAsset["image video audio gif"]
  SceneAnims --> FileAsset
```

Sources and assets are siblings of scenes under Project — not nested under Scene. Elements only reference them by ID.

## 3. Store responsibilities and dependencies

```mermaid
flowchart LR
  UI["UI components"] --> Session["studioSession store"]
  Session -->|"actions"| Service["createStudioService"]
  Service -->|"commands"| Project["Project + EditorState"]
  Service -->|"toProjectFile"| ProjectFile["ProjectFile formatVersion 5"]
  ProjectFile -->|"parseProjectFile"| Service
  ProjectFile --> Repository["SceneRepository"]
```

```mermaid
flowchart TB
  subgraph studioSession [studioSession]
    project[project]
    editor[editor]
    dirty[isDirty]
    project --> hist[history past/future]
    project --> doc[scenes sources assets mixer transitions settings]
    editor --> sel[selection]
    editor --> view[viewport tool panels]
  end
```

## 4. Scene transition flow

```mermaid
sequenceDiagram
  participant User
  participant Editor as studioSession
  participant Project as Project
  participant Pixi as Pixi preview
  participant Bridge as Bridge

  User->>Editor: edit Scene B
  Editor->>Project: Scene B settings.defaultTransitionId
  Editor->>Editor: activeSceneId = Scene B
  Editor->>Pixi: cut or fade in the preview
  User->>Bridge: Scene B on Program (program.setScene)
  Bridge->>Project: the same defaultTransitionId, from its copy
  Bridge->>Bridge: cut or fade on Program
  Bridge-->>Editor: session.state.programSceneId
```

Notes:

- The edited scene and the scene on Program are two different things. Editing Scene B does not change Program.
- The transition belongs to the scene that comes in. Only cut and fade have a player, in the preview and in Bridge. `dissolve`, `slide` and `zoom` exist in the model and play as a cut.
- `Transition` = inter-scene effect from `Project.transitions[]`.
- `SceneAnimation` = GIF/video asset on enter/exit, not the same model as `Transition`. Nothing plays it yet: `animations.onEnter` and `onExit` are only stored.

## 5. Undo / Redo flow

```mermaid
flowchart LR
  UI["Editor action"] --> Cmd["History command"]
  Cmd --> Apply["Commit the new Project"]
  Apply --> Push["Push both snapshots to history.past"]
  Push --> Clear["Clear history.future"]

  Undo["undo"] --> Past["Pop history.past"]
  Past --> Inv["Restore the inverse snapshot"]
  Inv --> Future["Push to history.future"]

  Redo["redo"] --> Fut["Pop history.future"]
  Fut --> Fwd["Restore the forward snapshot"]
  Fwd --> Past2["Push to history.past"]
```

History is session-scoped on `Project.history` and omitted from `ProjectFile`. An entry holds two whole snapshots (document, active scene, selection), named `patch.forward` and `patch.inverse`. It is not a list of changed fields.

## 6. Hand play to the one graph

```mermaid
sequenceDiagram
  participant Op as Operator
  participant Insp as Sound inspector
  participant Play as Overlay playback
  participant Bridge as Bridge (when it plays overlay sounds)
  participant Graph as AudioContext

  Op->>Insp: Play
  Insp->>Play: play(sound)
  Play->>Graph: buffer source into the overlay sum
  Play->>Bridge: overlay.voice.start, when Bridge plays this sound
  Bridge-->>Play: ended
  Play->>Play: drop the voice
```

The browser voice keeps playing for the local recording. Stop and Stop all end the voices in both places. A cross-origin iframe has no part in this path. Registration of a global channel is separate from `getDisplayMedia`: the document can name the tab source while the stream is still closed.

## 7. Browser page on the canvas

```mermaid
flowchart TD
  source[BrowserSource url width height audio]
  source --> external{Address set and still 500 by 500?}
  external -->|yes| frame[Project video size]
  external -->|no| stored[Stored width and height]
  frame --> iframe[Iframe clipped to the layer]
  stored --> iframe
  source --> flag{audio true?}
  flag -->|yes| channel[One global channel deviceId moonbase:browser-tab]
  flag -->|no| silent[Page stays in the frame]
  channel --> gesture[getDisplayMedia from the switch or Connect]
  gesture --> graph[Same AudioContext as the mixer]
```
