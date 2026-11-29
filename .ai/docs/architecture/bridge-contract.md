# Bridge contract types

Studio does not hand-write the frames it exchanges with MoonBase Bridge. The source of truth is the Rust crate `bridge-contract` in `moonbase-bridge`. That crate generates JSON Schema into `moonbase-bridge/schema/`.

`pnpm bridge:types` copies that schema, and the JSON examples next to it, into `layers/studio/app/models/bridge/schema/`. It then writes `layers/studio/app/models/bridge/contract.generated.ts` and `examples.generated.ts`. The copy is committed because Studio CI does not have the Bridge repository. The examples file keeps each sample as a const object so TypeScript still sees the `type` discriminant. A JSON import would widen those strings.

Refresh after a contract change:

```bash
# in moonbase-bridge, after the Rust types change
just schema

# in moonbase-studio-web, with the two checkouts side by side
pnpm bridge:types
```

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

`isBridgeSessionUsable` decides whether the Bridge-only option sections show their fields. Today it is the finished handshake. Stage 5 narrows it to `session.state` `ready` or `running`.

The address is `runtimeConfig.public.bridgeUrl` (`PUBLIC_BRIDGE_URL`, default `http://127.0.0.1:9473`).

The conversation those types describe is `moonbase-bridge/docs/contract.md`.
