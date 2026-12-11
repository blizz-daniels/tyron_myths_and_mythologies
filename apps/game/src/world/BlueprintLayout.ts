import * as THREE from 'three';
import clipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import { hashCoordinates, SeededRandom } from '@tyron/shared/random';
import type { Blueprint, Bounds, Buildings, Point, Road, Vegetation, Zone } from './BlueprintData';

type Segment = { a: Point; b: Point; width: number };
type Box = { center: Point; width: number; depth: number; yaw: number };
type WallPiece = Box & { id: string; kind: 'wall' | 'tower' | 'gate'; height: number; bottom: number };
type Plant = { point: Point; asset: Vegetation['assets'][number]; scale: number; yaw: number; tint: number };
const CLEARANCE = 1.5;

function bounds(points: Point[]): Bounds {
  return [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1])),
    Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))];
}

export function corners({ center: [x, z], width, depth, yaw }: Box, pad = 0): Point[] {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const w = width / 2 + pad, d = depth / 2 + pad;
  return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, v]) => [x + u * c + v * s, z - u * s + v * c]);
}

function containsBox(box: Box, x: number, z: number, pad = 0): boolean {
  const dx = x - box.center[0], dz = z - box.center[1];
  const c = Math.cos(box.yaw), s = Math.sin(box.yaw);
  return Math.abs(c * dx - s * dz) < box.width / 2 + pad && Math.abs(s * dx + c * dz) < box.depth / 2 + pad;
}

function rect([x0, z0, x1, z1]: Bounds): Polygon { return [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]]; }

export function pointInRing(x: number, z: number, ring: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if ((b > z) !== (d > z) && x < a + (c - a) * (z - b) / (d - b)) inside = !inside;
  }
  return inside;
}

function containsPoint([x, z]: Point, [outline, ...holes]: Polygon): boolean {
  return pointInRing(x, z, outline) && !holes.some((hole) => pointInRing(x, z, hole));
}

function nearestPoint({ a, b }: Segment, [x, z]: Point): Point {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return [a[0] + dx * t, a[1] + dz * t];
}

function circle([x, z]: Point, radius: number, steps: number): Point[] {
  return Array.from({ length: steps }, (_, i) => {
    const angle = i * Math.PI * 2 / steps;
    return [x + Math.cos(angle) * radius, z + Math.sin(angle) * radius];
  });
}

function boxAlong({ a, b, width }: Segment): Box {
  return {
    center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    width: Math.hypot(b[0] - a[0], b[1] - a[1]), depth: width, yaw: -Math.atan2(b[1] - a[1], b[0] - a[0]),
  };
}

function roadSegments(roads: Road[]): Segment[] {
  return roads.flatMap(({ points, width }) => points.slice(1).map((b, i) => ({ a: points[i], b, width })));
}

function roadOutline({ a, b, width }: Segment): Point[] {
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const radius = width / 2;
  // A single outline avoids overlapping cap and strip edges at the end of a road.
  return [b, a].flatMap(([x, z], end) => Array.from({ length: 7 }, (_, step): Point => {
    const theta = angle - Math.PI / 2 + end * Math.PI + step * Math.PI / 6;
    return [Math.round((x + Math.cos(theta) * radius) * 100_000) / 100_000,
      Math.round((z + Math.sin(theta) * radius) * 100_000) / 100_000];
  }));
}

function roadSurface(segments: Segment[], plaza: Blueprint['centralPlaza']): MultiPolygon {
  return clipping.union([circle(plaza.center, plaza.radius, 128)], ...segments.map((segment): Polygon => [roadOutline(segment)]));
}

function perimeterPieces({ perimeter, world }: Blueprint): WallPiece[] {
  const { vertices, gates, height, thickness, towerSpacing } = perimeter;
  return vertices.flatMap((a, edge) => {
    const b = vertices[(edge + 1) % vertices.length];
    const gate = gates.find((item) => item.edge === edge)!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const cut = length / 2 - gate.width / 2;
    const towerWidth = thickness * 1.6;
    const side = cut - towerWidth / 2;
    const steps = Math.max(1, Math.ceil(side / towerSpacing));
    const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    const at = (distance: number): Point => [a[0] + (b[0] - a[0]) * distance / length, a[1] + (b[1] - a[1]) * distance / length];
    const pieces: WallPiece[] = [];
    const add = (id: string, kind: WallPiece['kind'], distance: number, width: number, depth: number, h: number, bottom = 0) => {
      pieces.push({ id, kind, center: at(distance), width, depth, height: h, bottom, yaw });
    };
    const panels = Math.ceil(cut / Math.min(world.chunkSize / 2, 48));
    for (let i = 0; i < panels; i += 1) {
      const length = cut / panels;
      add(`wall_${edge}_a_${i}`, 'wall', (i + .5) * length, length + .01, thickness, height);
      add(`wall_${edge}_b_${i}`, 'wall', cut + gate.width + (i + .5) * length, length + .01, thickness, height);
    }
    for (let i = 0; i <= steps; i += 1) {
      const distance = side * i / steps;
      add(`tower_${edge}_a_${i}`, 'tower', distance, towerWidth, towerWidth, height * 1.17);
      if (i) add(`tower_${edge}_b_${i}`, 'tower', length - distance, towerWidth, towerWidth, height * 1.17);
    }
    const openingHeight = Math.min(gate.width, height * .65);
    add(gate.id, 'gate', length / 2, gate.width, thickness, height - openingHeight, openingHeight);
    return pieces;
  });
}

class ChunkIndex<T> {
  private readonly entries = new Map<string, T[]>();
  public constructor(private readonly size: number) {}

  public add(value: T, [x0, z0, x1, z1]: Bounds): void {
    for (let z = Math.floor(z0 / this.size); z <= Math.floor(z1 / this.size); z += 1) {
      for (let x = Math.floor(x0 / this.size); x <= Math.floor(x1 / this.size); x += 1) {
        const key = `${x}:${z}`;
        const existing = this.entries.get(key);
        if (existing) existing.push(value);
        else this.entries.set(key, [value]);
      }
    }
  }

  public get(x: number, z: number): readonly T[] { return this.entries.get(`${x}:${z}`) ?? []; }
}

export function triangulate(surface: MultiPolygon): { points: Point[]; indices: number[] } {
  const points: Point[] = [], indices: number[] = [];
  for (const polygon of surface) {
    const [outline, ...holes] = polygon.map((ring) => ring.slice(0, -1).map(([x, z]) => new THREE.Vector2(x, z)));
    const first = points.length;
    const triangles = THREE.ShapeUtils.triangulateShape(outline, holes);
    for (const point of [outline, ...holes].flat()) points.push([point.x, point.y]);
    for (const [a, b, c] of triangles) indices.push(first + a, first + c, first + b);
  }
  return { points, indices };
}

export class BlueprintLayout {
  public readonly walls: WallPiece[];
  public readonly plots;
  public readonly paths: Road[];
  public readonly roadOverlaps: string[] = [];
  public readonly inaccessiblePlots: string[] = [];
  public readonly disconnected: string[] = [];
  public readonly floor: number;
  public readonly size: number;
  public readonly navigation;
  private readonly roadMesh: MultiPolygon;
  private readonly chunkSurfaces = new Map<string, MultiPolygon>();
  private readonly roadChunks: ChunkIndex<Segment>;
  private readonly zoneChunks: ChunkIndex<Zone>;
  private readonly plotClearance: ChunkIndex<Box>;
  private readonly wallClearance: ChunkIndex<WallPiece>;

  public constructor(
    public readonly map: Blueprint, public readonly buildings: Buildings, public readonly vegetation: Vegetation,
    extraRoads: Road[] = [],
  ) {
    this.floor = map.terrain.baseHeight;
    this.size = map.world.chunkSize;
    this.walls = perimeterPieces(map);
    this.roadChunks = new ChunkIndex(this.size);
    this.zoneChunks = new ChunkIndex(this.size);
    this.plotClearance = new ChunkIndex(this.size);
    this.wallClearance = new ChunkIndex(this.size);
    this.plots = map.plots.map((plot) => {
      const building = buildings[plot.asset];
      const box = {
        center: [plot.position[0], plot.position[2]] as Point, width: building.footprint[0] * plot.scale,
        depth: building.footprint[1] * plot.scale, yaw: THREE.MathUtils.degToRad(plot.rotationY),
      };
      this.plotClearance.add(box, bounds(corners(box, CLEARANCE)));
      return { ...plot, box, height: building.height * plot.scale };
    });
    const approaches: Road[] = map.perimeter.gates.map(({ id, edge, center, width }) => {
      const a = map.perimeter.vertices[edge], b = map.perimeter.vertices[(edge + 1) % 8];
      const n = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dx = (b[1] - a[1]) / n, dz = (a[0] - b[0]) / n;
      return { id: `${id}_approach`, width, points: [center, [center[0] + dx * 13, center[1] + dz * 13]] };
    });
    const segments = roadSegments(map.roads);
    const roadBounds = segments.map((segment) => bounds(corners(boxAlong(segment), segment.width / 2)));
    const base = roadSurface([...segments, ...roadSegments([...approaches, ...extraRoads])], map.centralPlaza);
    const shrine = this.plots.filter(({ city, box }) => city === 'shared'
      && Math.hypot(box.center[0] - map.centralPlaza.center[0], box.center[1] - map.centralPlaza.center[1]) < map.centralPlaza.radius);
    const obstacles: Polygon[] = this.plots.map(({ box }) => [corners(box)]);
    this.paths = [];
    for (const [index, { id, box }] of this.plots.entries()) {
      const [x0, z0, x1, z1] = bounds(obstacles[index][0]);
      for (const [i, segment] of segments.entries()) {
        const [a, b, c, d] = roadBounds[i];
        if (x0 > c || x1 < a || z0 > d || z1 < b) continue;
        if (clipping.intersection(obstacles[index], [roadOutline(segment)]).length) { this.roadOverlaps.push(id); break; }
      }
      if (shrine.includes(this.plots[index])) continue;
      const depth = box.depth / 2 + .78;
      const front: Point = [box.center[0] + Math.sin(box.yaw) * depth, box.center[1] + Math.cos(box.yaw) * depth];
      const candidates = segments.map((segment) => nearestPoint(segment, front))
        .sort((a, b) => Math.hypot(a[0] - front[0], a[1] - front[1]) - Math.hypot(b[0] - front[0], b[1] - front[1]));
      const connection = candidates.find((point) => {
        if (Math.hypot(point[0] - front[0], point[1] - front[1]) < .01) return true;
        const path = corners(boxAlong({ a: front, b: point, width: 2.2 }));
        const [x0, z0, x1, z1] = bounds(path);
        return !this.plots.some(({ box: other }, i) => {
          if (index === i) return false;
          const span = Math.hypot(other.width, other.depth) / 2;
          const [x, z] = other.center;
          return x + span > x0 && x - span < x1 && z + span > z0 && z - span < z1
            && clipping.intersection([path], obstacles[i]).length;
        });
      });
      if (!connection) this.inaccessiblePlots.push(id);
      else if (Math.hypot(connection[0] - front[0], connection[1] - front[1]) >= .01
        && !base.some((polygon) => containsPoint(front, polygon))) {
        this.paths.push({ id, width: 2.2, points: [front, connection] });
      }
    }
    const paths = roadSegments(this.paths);
    const paved = clipping.union(base, ...paths.flatMap((segment): Polygon[] => [
      [corners(boxAlong(segment))], [circle(segment.a, .28, 8)],
    ]));
    this.roadMesh = clipping.difference(paved, ...shrine.map(({ box }) => [corners(box)] as Polygon));
    const navigable = clipping.difference(paved, ...this.plots.map(({ box }) => [corners(box, .42)] as Polygon));
    const plazaPoint: Point = [map.centralPlaza.center[0] + map.centralPlaza.radius * .5, map.centralPlaza.center[1]];
    const connected = navigable.find((polygon) => containsPoint(plazaPoint, polygon));
    if (!connected) this.disconnected.push('central plaza');
    else {
      for (const { id, center } of [...map.cities, ...map.perimeter.gates]) {
        if (!containsPoint(center, connected)) this.disconnected.push(id);
      }
      for (const path of this.paths) {
        if (!containsPoint(path.points[0], connected)) this.inaccessiblePlots.push(path.id);
      }
    }
    this.navigation = triangulate(navigable);
    for (const segment of [...segments, ...paths, ...roadSegments([...approaches, ...extraRoads])]) {
      this.roadChunks.add(segment, bounds(corners(boxAlong(segment), segment.width / 2 + CLEARANCE)));
    }
    for (const zone of map.vegetationZones) this.zoneChunks.add(zone, bounds(zone.polygon));
    for (const wall of this.walls) this.wallClearance.add(wall, bounds(corners(wall, 6)));
  }

  public get issues(): string[] {
    return [
      ...this.roadOverlaps.map((id) => `Building footprint overlaps a road: ${id}`),
      ...this.inaccessiblePlots.map((id) => `Building entrance is disconnected: ${id}`),
      ...this.disconnected.map((id) => `Location is disconnected from the plaza: ${id}`),
    ];
  }

  public surfaceInChunk(x: number, z: number): MultiPolygon {
    const key = `${x}:${z}`;
    const cached = this.chunkSurfaces.get(key);
    if (cached) return cached;
    const size = this.size;
    const surface = clipping.intersection(this.roadMesh, rect([x * size, z * size, (x + 1) * size, (z + 1) * size]));
    this.chunkSurfaces.set(key, surface);
    return surface;
  }

  public isPaved(x: number, z: number, pad = 0): boolean {
    const { center, radius } = this.map.centralPlaza;
    if (Math.hypot(x - center[0], z - center[1]) < radius + pad) return true;
    return this.roadChunks.get(Math.floor(x / this.size), Math.floor(z / this.size)).some((segment) => {
      const [px, pz] = nearestPoint(segment, [x, z]);
      return Math.hypot(x - px, z - pz) < segment.width / 2 + pad;
    });
  }

  public plantsInChunk(cx: number, cz: number): Plant[] {
    const zones = this.zoneChunks.get(cx, cz);
    if (!zones.length) return [];
    const x0 = cx * this.size, z0 = cz * this.size;
    const plants: Plant[] = [];
    const step = this.vegetation.spacingMeters;
    const totalWeight = this.vegetation.assets.reduce((total, { weight }) => total + weight, 0);
    const zoneSeeds = zones.map((zone) => {
      const seed = Array.from(zone.id).reduce((hash, character) => Math.imul(hash ^ character.codePointAt(0)!, 16777619),
        this.map.world.seed ^ this.vegetation.seed ^ 2166136261);
      return { zone, seed };
    });
    for (let iz = Math.floor(z0 / step); iz < (z0 + this.size) / step; iz += 1) {
      for (let ix = Math.floor(x0 / step); ix < (x0 + this.size) / step; ix += 1) {
        // Jitter is shared across zones so a cell never places two plants at a boundary.
        const jitter = new SeededRandom(hashCoordinates(this.map.world.seed, ix, iz));
        const x = (ix + jitter.range(.16, .84)) * step, z = (iz + jitter.range(.16, .84)) * step;
        if (x < x0 || x >= x0 + this.size || z < z0 || z >= z0 + this.size) continue;
        const entry = zoneSeeds.find(({ zone }) => pointInRing(x, z, zone.polygon));
        if (!entry || (this.vegetation.avoidRoads && this.isPaved(x, z, CLEARANCE))
          || (this.vegetation.avoidPlots && this.plotClearance.get(cx, cz).some((box) => containsBox(box, x, z, CLEARANCE)))
          || this.wallClearance.get(cx, cz).some((wall) => containsBox(wall, x, z, 6))) continue;
        const random = new SeededRandom(hashCoordinates(entry.seed, ix, iz));
        if (random.next() > (entry.zone.density === 'dense' ? .94 : .48)) continue;
        let weight = random.next() * totalWeight;
        const asset = this.vegetation.assets.find((item) => (weight -= item.weight) < 0) ?? this.vegetation.assets.at(-1)!;
        plants.push({ point: [x, z], asset, scale: random.range(.76, 1.26), yaw: random.range(0, Math.PI * 2), tint: random.range(.76, 1) });
      }
    }
    return plants;
  }
}
