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

The generated file is types only. It stays under `models/` so the domain layer can import it without a Vue, Pinia, or DOM dependency. The WebSocket port and its adapter, added in a later stage, import the frames from here. Do not edit the generated file or re-export it from `models/index.ts`.

The conversation those types describe is `moonbase-bridge/docs/contract.md`.
