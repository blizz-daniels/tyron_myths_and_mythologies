import Ajv2020 from 'ajv/dist/2020.js';
import schema from '../../../../world_ref/schema.tryonmap.json';

export type Point = [x: number, z: number];
type Position = [x: number, y: number, z: number];
export type Bounds = [minX: number, minZ: number, maxX: number, maxZ: number];
export type Road = { id: string; points: Point[]; width: number };
export type Plot = { id: string; city: string; asset: string; position: Position; rotationY: number; scale: number; plot: Bounds };
export type Zone = { id: string; polygon: Point[]; density: string };
export type Gate = { id: string; edge: number; center: Point; width: number };
export type Building = { model: string; footprint: [number, number]; height: number; front: '+Z'; pivot: 'ground_center' };
export type Buildings = Record<string, Building>;
export type Vegetation = {
  seed: number; spacingMeters: number; assets: { id: string; model: string; weight: number }[];
  avoidRoads: boolean; avoidPlots: boolean;
};
export interface Blueprint {
  format: 'TRYON_MAP';
  version: '1.0.0';
  world: { width: number; length: number; units: 'meters'; seed: number; upAxis: 'Y'; north: '-Z'; chunkSize: number };
  perimeter: { vertices: Point[]; height: number; thickness: number; internalWalls: false; towerSpacing: number; gates: Gate[] };
  cities: { id: string; center: Point; theme: string; bounds: Bounds }[];
  roads: Road[];
  plots: Plot[];
  vegetationZones: Zone[];
  spawns: { id: string; position: Position; role: string }[];
  centralPlaza: { center: Point; radius: number };
  terrain: { baseHeight: number; mode: string };
  registries: { buildings: string; vegetation: string };
}

const validator = new Ajv2020({ allErrors: true });
const validateSchema = validator.compile<Blueprint>(schema);
const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
const modelPath = (value: unknown): boolean => typeof value === 'string' && /^assets\/(?:[\w-]+\/)+[\w-]+\.glb$/i.test(value);
export const orderedBounds = ([x0, z0, x1, z1]: Bounds): boolean => x1 > x0 && z1 > z0;

export function validateBlueprint(input: unknown, buildings: Buildings, vegetation: Vegetation): Blueprint {
  if (!validateSchema(input)) throw new Error(validator.errorsText(validateSchema.errors, { dataVar: 'world.tryonmap' }));
  const { world, perimeter, centralPlaza, terrain, cities, roads, plots, vegetationZones, spawns } = input;
  if (input.registries.buildings !== 'buildings.json' || input.registries.vegetation !== 'vegetation.json') {
    throw new Error('The blueprint must reference the bundled buildings.json and vegetation.json registries.');
  }
  if (![world.width, world.length, world.chunkSize, perimeter.thickness, perimeter.towerSpacing, centralPlaza.radius].every(positive)
    || terrain.mode !== 'flat_blockout') throw new Error('Invalid world dimensions or terrain mode.');
  if (perimeter.vertices.length !== 8 || perimeter.gates.length !== 8) throw new Error('The octagon requires eight vertices and eight gates.');
  const ids = new Set<string>();
  for (const { id } of [...cities, ...roads, ...plots, ...vegetationZones, ...spawns, ...perimeter.gates]) {
    if (!id.trim() || ids.has(id)) throw new Error(`Empty or duplicate blueprint ID: "${id}".`);
    ids.add(id);
  }
  const edges = new Set<number>();
  for (const gate of perimeter.gates) {
    const a = perimeter.vertices[gate.edge];
    const b = perimeter.vertices[(gate.edge + 1) % 8];
    if (!a || edges.has(gate.edge) || !positive(gate.width) || gate.width >= Math.hypot(b[0] - a[0], b[1] - a[1])
      || Math.hypot(gate.center[0] - (a[0] + b[0]) / 2, gate.center[1] - (a[1] + b[1]) / 2) > .001) {
      throw new Error(`Gate ${gate.id} must fit at the midpoint of its own perimeter edge.`);
    }
    edges.add(gate.edge);
  }
  if (perimeter.vertices.some((a, index, vertices) => {
    const b = vertices[(index + 1) % 8];
    return Math.abs(a[0]) > world.width / 2 || Math.abs(a[1]) > world.length / 2
      || vertices.some((c, i) => i !== index && i !== (index + 1) % 8
        && (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 0);
  })) throw new Error('Perimeter vertices must form a convex octagon ordered clockwise on the map.');
  for (const [id, building] of Object.entries(buildings)) {
    if (!modelPath(building?.model) || building?.pivot !== 'ground_center' || building?.front !== '+Z'
      || building.footprint?.length !== 2 || !building.footprint.every(positive) || !positive(building.height)) {
      throw new Error(`Invalid building registry entry: ${id}.`);
    }
  }
  if (!positive(vegetation.spacingMeters) || !Number.isInteger(vegetation.seed) || !vegetation.assets?.length
    || new Set(vegetation.assets.map(({ id }) => id)).size !== vegetation.assets.length
    || vegetation.assets.some(({ id, model, weight }) => !id || !modelPath(model) || !positive(weight))) {
    throw new Error('Invalid vegetation registry.');
  }
  const cityIds = new Set(cities.map(({ id }) => id));
  if (cities.some(({ bounds }) => !orderedBounds(bounds))) throw new Error('Invalid city bounds.');
  for (const road of roads) {
    if (!positive(road.width) || road.points.length < 2
      || road.points.some(([x, z], i, points) => i > 0 && x === points[i - 1][0] && z === points[i - 1][1])) {
      throw new Error(`Road ${road.id} needs positive width and distinct consecutive points.`);
    }
  }
  for (const plot of plots) {
    if (!Object.hasOwn(buildings, plot.asset)) throw new Error(`Plot ${plot.id} references unknown asset ${plot.asset}.`);
    if ((!cityIds.has(plot.city) && plot.city !== 'shared') || !positive(plot.scale) || !orderedBounds(plot.plot)) {
      throw new Error(`Invalid city, scale or bounds for plot ${plot.id}.`);
    }
  }
  if (vegetationZones.some(({ polygon }) => polygon.length < 3 || !polygonArea(polygon))) throw new Error('Invalid vegetation polygon.');
  return input;
}

export function polygonArea(points: Point[]): number {
  return points.reduce((sum, [x, z], i) => {
    const next = points[(i + 1) % points.length];
    return sum + x * next[1] - z * next[0];
  }, 0) / 2;
}
