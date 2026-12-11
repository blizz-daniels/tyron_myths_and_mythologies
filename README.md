# Tyron: Myths and Mythologies

Tyron is a browser-based third-person action-RPG vertical slice built on the early **Tyron Engine** foundation. The repository currently implements Milestones 1–3 and a deliberately small, non-canonical slice of Milestones 4–6.

## Run locally

```powershell
npm.cmd install
npm.cmd run dev
```

Open [the local game](http://localhost:5173/). Leave the Vite terminal running while you play. Press `Ctrl+C` in that terminal to stop it. Run `npm.cmd install` on first setup or after dependencies change.

Choose **Begin new journey** to start at the Central Nexus plaza and click the viewport to capture the camera. The minimap in the bottom left tracks your position and facing. Click it or press **M** to open the full capital map and travel directly to a city. A windskiff is parked at the plaza for driving the roads. Follow the shipment marker to Lantern Lane to start its quest. The game stores settings and the latest saved journey in the browser's IndexedDB for this address.

- `WASD` move
- `Shift` sprint
- `Space` jump
- `Q` dodge
- `F` talk to village residents or interact with a nearby landmark
- Mouse click or `J` for a quick Timeblade slash
- `R` for a heavier Timeblade cut
- `E` for Freeze Time, which briefly suspends the scrap-creature's attacks within the violet field
- `C` to use the Chrono Compass after earning it
- `M` open the capital map and travel
- `V` recall the windskiff outdoors, then approach it and press `F` to board
- `P` save to IndexedDB
- `Esc` pause

While riding, use `WASD` to steer, `Shift` for a rechargeable boost, and `Space` to brake. Press `F` to dismount at low speed. A full day takes eight minutes of play. Clouds drift as the light changes, and lanterns along the streets and avenues light up at dusk. Saves keep the time and your windskiff's position.

## Implemented slice

- Strict TypeScript Vite application with Three.js, Rapier, Vitest, and a local IndexedDB repository.
- Fixed 60 Hz simulation loop with capped catch-up after inactive frames.
- Lightweight ECS that keeps simulation identity separate from rendering objects.
- A 900 m × 900 m capital built from `world_ref/world.tryonmap`, with four cities, eight gates, a shared Central Nexus plaza, and 128 m terrain and collision chunks. Neighboring city centers are 320 m apart and share direct roads.
- Stylized 3D rendering with an adjustable render scale, drifting motes, a painterly title screen, and a responsive HUD.
- Physics-aware third-person movement, a 42° shoulder camera with obstruction handling, two Timeblade attacks, Freeze Time, health, stamina, death/respawn, and a saved position.
- Seven rigged models based on the concept sheets. Couriers, residents, and guards walk routes through the plaza, cities, and Lantern Lane. They stop and face you when spoken to. The soundscape includes grass and stone footsteps plus a positional hum at the Nexus prism.
- Lantern Lane, beside the Central Nexus plaza, contains the playable dwellings, arcane steam workshop, and shrine. Speak to the elder, then find the scrap-creature on the east road.

The **Capital Ledger** starts at Vareth’s Council Hall, continues through the Melsor Exchange and Eldran’s Astral Archive, and ends at the Tharun Foundry. Each city has two public buildings with usable doors, stewards, and a local landmark. Melsor’s Caravan Inn has a bed for resting upstairs. The capital map marks your location and shows how many city services you’ve completed.

Follow the paving to the Arcane Provisioner and Atelier along the north lane, the Merchant Guildhouse on South Square, and General Goods and the Nexus Trading Post by the east road. Press `F` at a door to open or close it, and use the stairs inside each shop to explore the upstairs rooms. The cottages and shop bedrooms contain beds where Martheous can rest.

Start **The Missing Shipment** at the Trading Post's ground-floor cargo manifest. Ask Tariq by the east road about the crate, then follow the road to the cargo lift. Use Freeze Time when the lamp turns green, recover the shipment, and return it to Amin at the Atelier. The Chrono Compass reveals time echoes within 34 metres. Quest and echo progress are included in local saves.

The newer public buildings use game-native interiors. The surrounding blueprint plots use procedural façades until their registry assets are supplied. Run `npm.cmd run world:check` to validate the map and see which GLBs the registries expect. The [world editor guide](WORLD_EDITOR.md) covers layout edits and SVG export.

The character GLBs in `public/assets/nexus-characters/` include their action clips. See the [asset credits and rebuild command](THIRD_PARTY_ASSETS.md).

See the [development roadmap](DEVELOPMENT_ROADMAP.md) for remaining engine and gameplay milestones.

## Verification

```powershell
npm.cmd run build
npm.cmd test
```

The dependency lockfile pins the resolved versions. Local builds currently emit a size warning because Three.js and Rapier remain in the initial single bundle; code splitting is planned before performance profiling is treated as complete.
