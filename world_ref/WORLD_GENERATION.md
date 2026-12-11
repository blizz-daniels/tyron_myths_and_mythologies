# Codex implementation brief
Implement a loader for world.tryonmap (JSON), using the existing engine and conventions; adapt axes if needed. Do not replace the existing game stack. Validate against schema.tryonmap.json and check unique IDs and registry references. X east, Z south, Y up; metres; yaw degrees about +Y, model front +Z.

1. Generate flat terrain first, then optional terrain detail without changing road/plot elevations.
2. Build one closed octagonal perimeter from vertices in order; cut gate openings at edge midpoints using gate widths, add gate models and towers at <=140 m intervals avoiding gates. No internal walls. Wall height 28.8 m.
3. Build roads from polylines, merge intersections and connect to the central plaza; plaza is walkable except shrine footprint.
4. Instantiate every explicit plot exactly once; use registry footprint and ground-center pivot, yaw and scale. Verify actual GLB bounds; normalize or report mismatch. Missing assets use labeled footprint-sized placeholders, never silently omit.
5. Populate vegetation polygons deterministically using seed and stable zone IDs; avoid roads, plots, gates and wall clearance; use instancing. Zone coverage is not literal canopy coverage.
6. Build collision, navmesh, NPC spawn points, and 128 m streaming chunks. Verify each city connects to the plaza and gates; test walking routes and building entrance access.
7. Add an editor for plot transforms, roads and vegetation; save valid JSON and regenerate SVG from data. Keep artistic preview non-authoritative.

Acceptance: one perimeter, four cities, no internal walls, no duplicate IDs, no building-road overlaps, no missing asset references without explicit placeholder warnings, deterministic reload. Report any failed checks. The supplied map is a flat blockout, not a finished playable level.
