# Tyron: Myths and Mythologies

Tyron is a browser-based third-person action-RPG vertical slice built on the early **Tyron Engine** foundation. The repository currently implements Milestones 1–3 and a deliberately small, non-canonical slice of Milestones 4–6.

## Run locally

```powershell
npm.cmd install
npm.cmd run dev
```

Open [the local game](http://localhost:5173/). Leave the Vite terminal running while you play. Press `Ctrl+C` in that terminal to stop it. Run `npm.cmd install` on first setup or after dependencies change.

Choose **Begin new journey** and click the viewport to capture the camera. **Settings** and **Controls** are available on the title and pause menus. The game stores settings and the latest saved journey in the browser's IndexedDB for this address.

- `WASD` move
- `Shift` sprint
- `Space` jump
- `Q` dodge
- `F` talk to village residents or interact with a nearby landmark
- Mouse click or `J` for a quick Timeblade slash
- `R` for a heavier Timeblade cut
- `E` for Freeze Time, which briefly suspends the scrap-creature's attacks within the violet field
- `C` to use the Chrono Compass after earning it
- `P` save to IndexedDB
- `Esc` pause

## Implemented slice

- Strict TypeScript Vite application with Three.js, Rapier, Vitest, and a local IndexedDB repository.
- Fixed 60 Hz simulation loop with capped catch-up after inactive frames.
- Lightweight ECS that keeps simulation identity separate from rendering objects.
- Deterministic streamed terrain chunks and matching Rapier heightfield colliders.
- Stylized 3D rendering with an adjustable render scale, drifting motes, a painterly title screen, and a responsive HUD.
- Physics-aware third-person movement, camera obstruction, two Timeblade attacks, Freeze Time, health, stamina, death/respawn, and a saved position.
- Seven rigged models based on the concept sheets. The village residents respond with animated gestures, short synthesized greetings, and written dialogue. The soundscape includes grass and stone footsteps plus a positional hum at the Nexus prism.
- Nexus dwellings, the arcane steam workshop, and the central shrine. Speak to the elder to start the prototype quest, then head to the scrap-creature through the east gate.

Follow the paving to the Arcane Provisioner and Atelier along the north lane, the Merchant Guildhouse on South Square, and General Goods and the Nexus Trading Post near the east gate. Press `F` at a door to open or close it, and use the stairs inside each shop to explore the upstairs rooms. The cottages and shop bedrooms contain beds where Martheous can rest.

Start **The Missing Shipment** at the Trading Post's ground-floor cargo manifest. Ask Tariq by the east gate about the crate, then follow the road to the cargo lift. Use Freeze Time when the lamp turns green, recover the shipment, and return it to Amin at the Atelier. The Chrono Compass reveals time echoes within 34 metres. Quest and echo progress are included in local saves.

The character GLBs in `public/assets/nexus-characters/` include their action clips. See the [asset credits and rebuild command](THIRD_PARTY_ASSETS.md).

See the [development roadmap](DEVELOPMENT_ROADMAP.md) for remaining engine and gameplay milestones.

## Verification

```powershell
npm.cmd run build
npm.cmd test
```

The dependency lockfile pins the resolved versions. Local builds currently emit a size warning because Three.js and Rapier remain in the initial single bundle; code splitting is planned before performance profiling is treated as complete.
