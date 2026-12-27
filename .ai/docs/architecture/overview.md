# Moonbase Studio — Domain Architecture Overview

## Purpose

Moonbase Studio is a video scene composition application. Users manage multiple projects, build scenes from elements and groups, reuse image/audio sources, configure an audio mixer, and define enter/exit media plus transitions between scenes.

`moonbase-studio-web` edits that document. Moonbase Bridge renders Program Output and publishes RTMP. The director, a plugin Bridge runs, picks scenes and does not write the project. See [ADR-010](./decisions.md) and ADR-013.

This document describes the domain data architecture implemented in `layers/studio`. It does not describe the Bridge render or audio runtime. For a map of the whole repository start with the [README](../README.md).

## Layer placement

Studio domain code belongs in the Nuxt feature layer:

```
moonbase-core          → shared UI / tokens
layers/core            → app infrastructure ($api, STORE_KEYS)
layers/auth            → authentication
layers/studio          → studio domain models, schemas, commands, session store
layers/commander       → link with the Commander hardware and its view
app/                   → global shell
```

Domain models live under `layers/studio/app/models/`. Zod validation under `layers/studio/app/schemas/`. The open document and editor state live in `useStudioSessionStore`. Bridge frame types are generated into `layers/studio/app/models/bridge/` (`pnpm bridge:types`). The Bridge connection lives in its own store, `useBridgeConnectionStore`, outside the document (see [bridge-contract.md](./bridge-contract.md)). Documentation under `.ai/docs/architecture/` and `.ai/docs/requirements/`.

## Canonical ownership tree

```
studioSession
│
├── project → Project | null
│   ├── settings            → ProjectSettings
│   ├── scenes[]            → Scene
│   │   ├── elements[]      → SceneElement (incl. overlay, browser, …)
│   │   ├── groups[]        → SceneGroup
│   │   └── animations      → onEnter / onExit SceneAnimation
│   ├── sources[]           → Source (incl. browser)
│   ├── assets[]            → Asset (files only)
│   ├── audioMixer          → AudioMixer
│   ├── transitions[]       → Transition
│   ├── studio              → VirtualStudio (optional: room, cameras, people, microphones)
│   ├── history             → session only (stripped on save)
│   └── metadata
└── editor → EditorState    # selection, viewport, tool, workspace view; not in ProjectFile
```

**Ownership vs references**

| Owned by Project                             | Referenced by ID                                              |
| -------------------------------------------- | ------------------------------------------------------------- |
| Scene, Source, Asset, Transition, AudioMixer | `sourceId`, `assetId`, `parentGroupId`, `defaultTransitionId` |

Sources and assets are **not** children of a scene. Elements and animations only hold IDs.

## Core principles

1. Domain models do not depend on Vue, Pinia, PixiJS, Three.js, or GSAP.
2. The render engine is not the source of truth.
3. UI mutates models through store actions / history commands.
4. One source can be used by many scene elements.
5. Each project has isolated document state and undo/redo stacks.
6. Persistable data contains no DOM, Web Audio, or tween runtime instances.
7. New source/element/effect kinds extend via discriminated unions.
8. Relations are explicit IDs, validated on import.
9. Save/load uses `ProjectFile.formatVersion`.
10. The document stores authored data only. RTMP settings, a floor plan, and a camera `deviceId` may live here. Connection state, device sessions, AI scores, and multi-user sync do not.

## Related docs

- [../README.md](../README.md) — map of the project
- [bridge-contract.md](./bridge-contract.md) — generated Studio ↔ Bridge frame types
- [virtual-studio.md](./virtual-studio.md) — Studio view: plan of the room, director desk, monitors, scene shortcuts
- [data-models.md](./data-models.md) — field-level model spec
- [output-frame.md](./output-frame.md) — output profile, editor viewport, and output canvas
- [output-capture.md](./output-capture.md) — profile-sized canvas and program-mix audio
- [recording-engine.md](./recording-engine.md) — local MediaRecorder, file writer, and recording library
- [audio-engine.md](./audio-engine.md) — browser mixer graph, overlay bus, monitor, and program stream
- [browser-layer.md](./browser-layer.md) — iframe preview, project-frame adoption, crop, and tab audio
- [stores.md](./stores.md) — `studioSession`
- [diagrams.md](./diagrams.md) — Mermaid diagrams
- [decisions.md](./decisions.md) — ADRs
- [../requirements/user-stories.md](../requirements/user-stories.md) — user stories
