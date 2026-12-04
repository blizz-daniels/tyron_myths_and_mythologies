# Architecture

`apps/game` is the browser product and owns presentation: bootstrapping, Three.js scene composition, UI, and temporary prototype content. `packages/engine` owns reusable browser engine services: the fixed-step loop, ECS, input, persistence, and terrain primitives. `packages/simulation` contains browser-independent gameplay logic. `packages/shared` contains stable cross-layer types and deterministic random utilities.

The simulation does not store Three.js objects in its ECS. `GameScene` translates simulation state to scene nodes. A future authoritative multiplayer server can consume `packages/simulation` and `packages/shared` without a DOM dependency.

Current terrain is a deterministic generated grayscale-height fallback. `heightFromSample` provides the authored 8-bit/16-bit conversion formula and the `TerrainSystem` builds visual meshes and Rapier heightfields from the same sampler. Image decoding, worker processing, and LOD seam stitching remain future terrain work.

The save repository serializes a versioned `PlayerSnapshot`, not a Three.js scene. IndexedDB is the initial local persistence provider; the interface is intentionally narrow so a later cloud provider can mirror it.
