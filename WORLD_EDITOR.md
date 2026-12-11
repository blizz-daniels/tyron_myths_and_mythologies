# Tyron world editor

`world_ref/world.tryonmap` supplies the layout in reference metres, with X east, Z south, and Y up. The game converts it to the 900 m capital. The conversion shortens streets, trims background plots near the wall and Lantern Lane, and keeps the playable buildings and their entrances. The editor accepts reference coordinates and exports the playable layout.

```powershell
npm.cmd run world:check
npm.cmd run world:edit -- svg
npm.cmd run world:edit -- apply .\edits.json
```

`world:check` validates the schema and references, detects footprints that overlap roads, and checks that the plaza connects to cities, gates, and building approaches. Pass `-- .\edits.json` to check a proposed edit before saving. `svg` rebuilds `world_ref/world_blueprint.svg` from the current map. Pass a path after `svg` to export a copy elsewhere.

`apply` accepts a JSON file containing edits by ID. It validates the edited map before writing `world.tryonmap` and the SVG. Plot coordinates are `[x, y, z]`. Road and vegetation polygon points are `[x, z]`. Rotations are degrees about +Y, with the building front along +Z at zero degrees. Moving a plot also moves its bounds unless the edit provides new bounds.

```json
[
  {
    "collection": "plots",
    "id": "vareth_0_1_0",
    "changes": { "position": [-1265, 0, -1196], "rotationY": 180, "scale": 1 }
  },
  {
    "collection": "roads",
    "id": "vareth_street_0",
    "changes": { "width": 6, "points": [[-1390, -1310], [-510, -1310]] }
  },
  {
    "collection": "vegetationZones",
    "id": "green_0",
    "changes": { "density": "dense", "polygon": [[-2000, -1000], [-2000, -900], [-2100, -900], [-2100, -1000]] }
  }
]
```

The supplied registries resolve GLBs relative to `public/`. The game fits building meshes to the specified footprint and height with a ground-center pivot. The blueprint pack includes art and layout references. Missing GLBs get procedural placeholders and a browser console warning.
