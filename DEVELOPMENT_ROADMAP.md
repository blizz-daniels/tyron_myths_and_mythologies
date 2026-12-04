# Development roadmap

## Completed in this revision

Milestone 1: Vite/TypeScript environment, fixed-step engine loop, ECS, Three.js renderer, input manager, Rapier initialization, diagnostics and disposable game-scene lifecycle.

Milestone 2 (prototype subset): streamed deterministic terrain chunks, visual terrain, Rapier heightfields, lighting/fog, low-resolution pixelated presentation, and deterministic tree placement.

Milestone 3 (prototype subset): third-person player representation, movement, sprinting, jump, dodge, camera, terrain/wall collision, and camera terrain clearance.

Early Milestones 4–6: walled village, one NPC interaction, a temporary objective, one enemy, melee hit, health/stamina, respawn, and IndexedDB local save.

## Next: finish the current vertical slice

1. Replace generated fallback terrain with author-imported 8/16-bit heightmaps, worker chunk builds, real LOD, and terrain material masks.
2. Add glTF character/creature assets, animation state machines, attack windows, hitboxes, and camera obstruction raycasts.
3. Move prototype quest/NPC/enemy definitions to validated runtime JSON and add dialogue, pickups, inventory, equipment, and a real save-slot UI.
4. Add settings for all requested graphics/accessibility/audio options and profile before declaring performance targets met.

## Later milestones

Temporal abilities, full RPG/economy/crafting, audio, PHP/MySQL account and cloud-save API, world editor, and multiplayer preparation remain unimplemented. Their canonical content and security requirements must be implemented from their own acceptance-tested milestones.
