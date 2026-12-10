# Tyron: Myths and Mythologies

Tyron is a browser-based third-person action-RPG vertical slice built on the early **Tyron Engine** foundation. The repository currently implements Milestones 1–3 and a deliberately small, non-canonical slice of Milestones 4–6.

## Run locally

```powershell
npm.cmd install
npm.cmd run dev
```

Open `http://localhost:5173`. Choose **Begin new journey**, then click the viewport to capture the camera.

- `WASD` move
- `Shift` sprint
- `Space` jump
- `Q` dodge
- `F` talk to village residents or interact with a nearby landmark
- Mouse click attack (after camera capture)
- `P` save to IndexedDB
- `Esc` pause

## Implemented slice

- Strict TypeScript Vite application with Three.js, Rapier, Vitest, and a local IndexedDB repository.
- Fixed 60 Hz simulation loop with capped catch-up after inactive frames.
- Lightweight ECS that keeps simulation identity separate from rendering objects.
- Deterministic streamed terrain chunks and matching Rapier heightfield colliders.
- Reduced-resolution, nearest-upscaled 3D presentation with a sharp DOM HUD.
- Physics-aware third-person movement, sprint, jump, dodge, camera zoom, NPC interaction, basic melee combat, health, stamina, death/respawn, and a saved position/state.
- Seven rigged models based on the concept sheet. Martheous can jog, sprint, jump, roll, swing her blade, and interact. The six residents turn toward the player and respond with dialogue and gestures.
- Nexus dwellings, the arcane steam workshop, and the central shrine. Speak to the elder to start the prototype quest, then head to the scrap-creature through the east gate.

The character GLBs in `public/assets/nexus-characters/` include their action clips. See the [asset credits and rebuild command](THIRD_PARTY_ASSETS.md).

The following are intentionally not claimed as complete: authored heightmap import, a complete animation set, robust camera raycast obstruction, inventory UI, crafting, full enemy AI, dialogue data, temporal abilities, backend/API, and multiplayer. See [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).

## Verification

```powershell
npm.cmd run build
npm.cmd test
```

The dependency lockfile pins the resolved versions. Local builds currently emit a size warning because Three.js and Rapier remain in the initial single bundle; code splitting is planned before performance profiling is treated as complete.
