import type { Blueprint, Bounds, Buildings, Point, Road } from './BlueprintData';
import { nexusOrigin } from '../scenes/NexusLayout';

const CENTRE = 90;
const CORE = 42;
const SUBURB_SCALE = .28;
const PERIMETER_SCALE = .108;
const SIZE = 500;
const PLAZA_RADIUS = 60;
const lanternBounds: Bounds = [nexusOrigin.x - 40, nexusOrigin.z - 36, nexusOrigin.x + 80, nexusOrigin.z + 34];
const REFERENCE_CENTER = 950;
const INNER_EDGE = REFERENCE_CENTER - 90;
const OUTER_EDGE = REFERENCE_CENTER + 180;
const OLD_WALL = 2217.311;
const OLD_DIAGONAL = 3135.751;
const CORE_START = REFERENCE_CENTER - CORE;
const CORE_END = REFERENCE_CENTER + CORE;
const inner = CENTRE - CORE - (CORE_START - INNER_EDGE) * SUBURB_SCALE;
const outer = CENTRE + CORE + (OUTER_EDGE - CORE_END) * SUBURB_SCALE;
const stations: Point[] = [
  [0, 0], [INNER_EDGE, inner], [CORE_START, CENTRE - CORE], [CORE_END, CENTRE + CORE],
  [OUTER_EDGE, outer], [OLD_WALL, OLD_WALL * PERIMETER_SCALE], [3000, SIZE / 2],
];
const previousLayouts = {
  'tyron-capital-v2': { scale: .3, stations: [
    [0, 0], [56, 56], [85.64, 510], [221, 886], [349, 1014], [484.36, 1390], [OLD_WALL * .3, OLD_WALL], [750, 3000],
  ] as Point[] },
  'tyron-capital-v3': { scale: .175, stations: [
    [0, 0], [56.56, 770], [96, 886], [224, 1014], [294.04, 1220], [OLD_WALL * .175, OLD_WALL], [450, 3000],
  ] as Point[] },
};

export const TYRON_WORLD_ID = 'tyron-capital-v4';

function projectCoordinate(coordinate: number, knots: Point[]): number {
  const distance = Math.abs(coordinate);
  const i = knots.findIndex(([old]) => old >= distance);
  if (i === 0) return 0;
  if (i < 0) return Math.sign(coordinate) * knots.at(-1)![1];
  const [oldA, a] = knots[i - 1];
  const [oldB, b] = knots[i];
  return Math.sign(coordinate) * Math.round((a + (b - a) * (distance - oldA) / (oldB - oldA)) * 1000) / 1000;
}

const compactCoordinate = (coordinate: number) => projectCoordinate(coordinate, stations);

export function compactSavedPoint(x: number, z: number, world?: keyof typeof previousLayouts): { x: number; z: number } {
  const previous = world ? previousLayouts[world] : undefined;
  const fromScale = previous?.scale ?? 1;
  const wallFraction = Math.max(Math.abs(x) / OLD_WALL, Math.abs(z) / OLD_WALL,
    (Math.abs(x) + Math.abs(z)) / OLD_DIAGONAL) / fromScale;
  // Near the wall, match the perimeter's scale so a gate-side save stays on its original side.
  const wallWeight = Math.max(0, Math.min(1, (wallFraction - .84) / .13));
  const project = (value: number) => compactCoordinate(previous ? projectCoordinate(value, previous.stations) : value) * (1 - wallWeight)
    + value * PERIMETER_SCALE / fromScale * wallWeight;
  return { x: project(x), z: project(z) };
}

function signedDistance([x, z]: Point, [ax, az]: Point, [bx, bz]: Point): number {
  return ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / Math.hypot(bx - ax, bz - az);
}

function cityBounds([cx, cz]: Point): Bounds {
  const [x0, x1] = cx < 0 ? [-OUTER_EDGE, -INNER_EDGE] : [INNER_EDGE, OUTER_EDGE];
  const [z0, z1] = cz < 0 ? [-OUTER_EDGE, -INNER_EDGE] : [INNER_EDGE, OUTER_EDGE];
  return [x0, z0, x1, z1];
}

function insideBounds([x, z]: Point, [x0, z0, x1, z1]: Bounds): boolean {
  return x >= x0 && x <= x1 && z >= z0 && z <= z1;
}

function overlaps([left, top, right, bottom]: Bounds, [x0, z0, x1, z1]: Bounds): boolean {
  return left < x1 && right > x0 && top < z1 && bottom > z0;
}

function rectangle([x0, z0, x1, z1]: Bounds): Point[] {
  return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
}

function clipSegment(a: Point, b: Point, boundary: Point[], inset: number): [Point, Point] | undefined {
  let from = 0, to = 1;
  for (const [i, vertex] of boundary.entries()) {
    const next = boundary[(i + 1) % boundary.length];
    const d0 = signedDistance(a, vertex, next) - inset;
    const d1 = signedDistance(b, vertex, next) - inset;
    if (d0 < 0 && d1 < 0) return undefined;
    if (d0 < 0) from = Math.max(from, d0 / (d0 - d1));
    if (d1 < 0) to = Math.min(to, d0 / (d0 - d1));
  }
  if (to - from < .00001) return undefined;
  const at = (t: number): Point => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  return [at(from), at(to)];
}

function clipRoad(road: Road, boundary: Point[], inset: number, outside = false): Road[] {
  const sections: Point[][] = [];
  for (const [i, point] of road.points.slice(1).entries()) {
    const start = road.points[i];
    const clipped = clipSegment(start, point, boundary, inset);
    const segments = outside ? clipped ? [[start, clipped[0]], [clipped[1], point]] : [[start, point]]
      : clipped ? [clipped] : [];
    for (const [a, b] of segments) {
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < .00001) continue;
      const section = sections.at(-1);
      const previous = section?.at(-1);
      if (section && previous && Math.hypot(previous[0] - a[0], previous[1] - a[1]) < .00001) section.push(b);
      else sections.push([a, b]);
    }
  }
  return sections.map((points, i) => ({ ...road, id: i ? `${road.id}_${outside ? 'lane' : 'section'}_${i}` : road.id, points }));
}

export function compactCapital(source: Blueprint, buildings: Buildings): Blueprint {
  const point = ([x, z]: Point): Point => [compactCoordinate(x), compactCoordinate(z)];
  const bounds = ([x0, z0, x1, z1]: Bounds): Bounds => [...point([x0, z0]), ...point([x1, z1])];
  const vertices = source.perimeter.vertices.map(([x, z]): Point => [x * PERIMETER_SCALE, z * PERIMETER_SCALE]);
  const gates = source.perimeter.gates.map((gate) => {
    const [x, z] = vertices[gate.edge];
    const [nx, nz] = vertices[(gate.edge + 1) % vertices.length];
    return { ...gate, center: [(x + nx) / 2, (z + nz) / 2] as Point };
  });
  const sourceCities = new Map(source.cities.map((city) => [city.id, city]));
  const cities = source.cities.map((city) => ({ ...city, center: point(city.center), bounds: bounds(cityBounds(city.center)) }));
  const cityCores = cities.map(({ center: [x, z] }): Bounds => [x - CORE, z - CORE, x + CORE, z + CORE]);
  const plaza = { center: point(source.centralPlaza.center), radius: PLAZA_RADIUS };
  const plots = source.plots.flatMap((plot) => {
    const city = sourceCities.get(plot.city);
    if (!city) return [plot];
    const [sx, y, sz] = plot.position;
    if (!insideBounds([sx, sz], cityBounds(city.center))) return [];
    const [x, projectedZ] = point([sx, sz]);
    const building = buildings[plot.asset];
    const yaw = plot.rotationY * Math.PI / 180;
    const halfWidth = plot.scale * (building.footprint[0] * Math.abs(Math.cos(yaw))
      + building.footprint[1] * Math.abs(Math.sin(yaw))) / 2;
    const halfDepth = plot.scale * (building.footprint[0] * Math.abs(Math.sin(yaw))
      + building.footprint[1] * Math.abs(Math.cos(yaw))) / 2;
    const street = city.center[1] + Math.round((sz - city.center[1]) / 90) * 90;
    const newStreet = compactCoordinate(street);
    const sign = Math.sign(sz - street);
    // Preserve a doorway setback when adjacent streets move closer together.
    const z = newStreet + sign * Math.max(Math.abs(projectedZ - newStreet), halfDepth + 3.75);
    const footprint: Bounds = [x - halfWidth, z - halfDepth, x + halfWidth, z + halfDepth];
    if (rectangle(footprint).some((corner) => vertices.some((vertex, i) =>
      signedDistance(corner, vertex, vertices[(i + 1) % vertices.length]) < source.perimeter.thickness / 2 + 2.5))) return [];
    if (Math.hypot(Math.max(0, Math.abs(x - plaza.center[0]) - halfWidth),
      Math.max(0, Math.abs(z - plaza.center[1]) - halfDepth)) < plaza.radius + 4) return [];
    if (overlaps(footprint, lanternBounds) || cityCores.some((core) => overlaps(footprint, core))) return [];
    const [left, top, right, bottom] = bounds(plot.plot);
    return [{
      ...plot, position: [x, y, z] as typeof plot.position,
      plot: [Math.min(left, x - halfWidth), Math.min(top, z - halfDepth),
        Math.max(right, x + halfWidth), Math.max(bottom, z + halfDepth)] as Bounds,
    }];
  });
  const roads = source.roads.flatMap((road) => {
    const gate = gates.find(({ edge }) => road.id === `arterial_${edge}`);
    if (gate) {
      const [x, z] = gate.center;
      const distance = Math.hypot(x - plaza.center[0], z - plaza.center[1]);
      const start: Point = [plaza.center[0] + (x - plaza.center[0]) * plaza.radius / distance,
        plaza.center[1] + (z - plaza.center[1]) * plaza.radius / distance];
      return [{ ...road, points: [start, ...road.points.slice(1, -1).map(point), gate.center] }];
    }
    const city = source.cities.find(({ id }) => road.id.startsWith(`${id}_`));
    const sections = city ? clipRoad(road, rectangle(cityBounds(city.center)), 0) : [road];
    return sections.flatMap((section) => clipRoad({ ...section, points: section.points.map(point) },
      vertices, (source.perimeter.thickness + section.width) / 2 + 1))
      .flatMap((section) => city ? clipRoad(section, rectangle(lanternBounds), -section.width / 2, true) : [section]);
  });
  const connections: Road[] = [];
  for (const city of cities) {
    const east = cities.find(({ center: [x, z] }) => x > city.center[0] && z === city.center[1]);
    const south = cities.find(({ center: [x, z] }) => z > city.center[1] && x === city.center[0]);
    if (east) connections.push({ id: `${city.id}_to_${east.id}`, width: 8,
      points: [[city.bounds[2], city.center[1]], [east.bounds[0], east.center[1]]] });
    if (south) connections.push({ id: `${city.id}_to_${south.id}`, width: 8,
      points: [[city.center[0], city.bounds[3]], [south.center[0], south.bounds[1]]] });
  }
  return {
    ...source,
    world: { ...source.world, width: SIZE, length: SIZE },
    perimeter: { ...source.perimeter, towerSpacing: 52, vertices, gates },
    centralPlaza: plaza,
    cities,
    plots, roads: [...roads, ...connections],
    vegetationZones: source.vegetationZones.map((zone) => ({ ...zone, polygon: zone.polygon.map(point) })),
    spawns: source.spawns.map((spawn) => {
      const [x, y, z] = spawn.position;
      return { ...spawn, position: [compactCoordinate(x), y, compactCoordinate(z)] };
    }),
  };
}
