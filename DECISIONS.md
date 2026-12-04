# Decisions

| Decision | Rationale |
| --- | --- |
| TypeScript + Vite with no UI framework | Keeps DOM HUD lightweight and preserves a clear game loop boundary. |
| Rapier WASM | Supplies reusable collision/query primitives while the visual terrain stays Three.js-owned. |
| IndexedDB snapshots | Saves authoritative gameplay values rather than renderer state. |
| Procedural fallback terrain | Keeps the first playable build self-contained while retaining an image-height conversion API. |
| Developer-test content labels | Keeps all unresolved Tyron canon explicitly non-canonical. |
