import { MathUtils } from 'three';

export type LotKind = 'provisioner' | 'atelier' | 'guildhouse' | 'goods' | 'trading' | 'home';

export interface TownLot {
  id: string;
  name: string;
  kind: LotKind;
  x: number;
  z: number;
  yaw: number;
  width: number;
  depth: number;
}

export const townLots: readonly TownLot[] = [
  { id: 'west-home', name: 'Lantern Lane Cottage', kind: 'home', x: -29, z: -9, yaw: Math.PI / 2, width: 6.5, depth: 5.6 },
  { id: 'orchard-home', name: 'Orchard Cottage', kind: 'home', x: -25, z: 18, yaw: Math.PI / 2, width: 6.5, depth: 5.6 },
  { id: 'south-home', name: 'Threadneedle Cottage', kind: 'home', x: 16, z: 25, yaw: Math.PI, width: 6.5, depth: 5.6 },
  { id: 'provisioner', name: 'Arcane Provisioner', kind: 'provisioner', x: -10, z: -24, yaw: 0, width: 12, depth: 9.5 },
  { id: 'atelier', name: 'Arcane Atelier', kind: 'atelier', x: 9, z: -23, yaw: 0, width: 12.6, depth: 10 },
  { id: 'guildhouse', name: 'Merchant Guildhouse', kind: 'guildhouse', x: 1, z: 23, yaw: Math.PI, width: 14, depth: 10.5 },
  { id: 'goods', name: 'General Goods Shop', kind: 'goods', x: 25, z: -16, yaw: 0, width: 10.8, depth: 8.5 },
  { id: 'trading', name: 'Nexus Trading Post', kind: 'trading', x: 30, z: 14, yaw: Math.PI, width: 8.6, depth: 7.6 },
];

export const workshopSite = { x: -28, z: -24 };
export const eastGateSite = { x: 42, z: 0 };
export const cargoLiftSite = { x: 74.2, z: 8.2, yaw: -Math.PI / 2 };
type PlanPoint = readonly [x: number, z: number];
type Road = { halfWidth: number; points: readonly PlanPoint[] };

const streets: readonly Road[] = [
  { halfWidth: 2.05, points: [[-26, -8], [-17, -7.4], [-10, -5], [-5, -5.7], [0, -7.4], [8, -7.8], [18, -6.2], [25, -3.2], [34, 0], [45, 0], [57, 4], [74, 4]] },
  { halfWidth: 1.18, points: [[-22, -7.8], [-23, -13.4], [-28, -17.4], [-28, -20]] },
  { halfWidth: 1.2, points: [[-10, -5], [-11, -12], [-10, -19.5]] },
  { halfWidth: 1.25, points: [[8, -7.8], [9, -12.6], [9, -18.2]] },
  { halfWidth: 1.22, points: [[21, -5], [25, -8.4], [25, -12]] },
  { halfWidth: 1.55, points: [[6, -7.8], [9, -2.5], [9.6, 5], [7, 10.6], [1, 13], [1, 18]] },
  { halfWidth: 1.3, points: [[34, 0], [31.3, 5.5], [30, 10.45]] },
  { halfWidth: 1.23, points: [[10, 9], [16, 10.6], [22, 8.2], [30, 9.5]] },
  { halfWidth: 1.15, points: [[8, 13], [13, 17.5], [16, 22.4]] },
  { halfWidth: 1.35, points: [[-17, -7.4], [-17.2, .5], [-14, 8.1], [-6.6, 10.8], [1, 13]] },
  { halfWidth: 1.08, points: [[-15.8, 4], [-20.5, 10.4], [-21.4, 18], [-23, 18]] },
  { halfWidth: .95, points: [[0, -8], [0, -6.1]] },
  { halfWidth: .95, points: [[5, 10.5], [0, 9], [0, 6.3]] },
  { halfWidth: 1.35, points: [[65, 4], [68.3, 5.65], [71.1, 8.2]] },
];

const segments = streets.flatMap(({ points, halfWidth }) => points.slice(1).map(([x, z], index) => {
  const [ax, az] = points[index];
  const dx = x - ax;
  const dz = z - az;
  return { ax, az, dx, dz, lengthSq: dx * dx + dz * dz, halfWidth,
    minX: Math.min(x, ax) - halfWidth - 3, maxX: Math.max(x, ax) + halfWidth + 3,
    minZ: Math.min(z, az) - halfWidth - 3, maxZ: Math.max(z, az) + halfWidth + 3 };
}));

export function streetEdgeDistance(x: number, z: number): number {
  let distance = Math.min(
    Math.abs(Math.hypot(x, z) - 6.85) - .94,
    Math.hypot((x - 1) * .82, z - 13.4) - 3.2,
    Math.hypot(x + 18.15, z - 2.1) - 2.25,
    Math.hypot(x - 25, z - 8) - 2.7,
  );
  for (const road of segments) {
    if (x < road.minX || x > road.maxX || z < road.minZ || z > road.maxZ) continue;
    const px = x - road.ax;
    const pz = z - road.az;
    const t = MathUtils.clamp((px * road.dx + pz * road.dz) / road.lengthSq, 0, 1);
    distance = Math.min(distance, Math.hypot(px - t * road.dx, pz - t * road.dz) - road.halfWidth);
  }
  return distance;
}

function naturalElevation(x: number, z: number): number {
  const broad = Math.sin(x * .022) * 2.8 + Math.cos(z * .018) * 2.2;
  const detail = Math.sin((x + z) * .09) * .48 + Math.cos((x - z) * .071) * .35;
  const valley = Math.max(0, 5.2 - Math.hypot(x * .042, z * .042)) * -.45;
  return broad + detail + valley - 1.6;
}

const pads = townLots.map((lot) => {
  const swap = Math.abs(Math.sin(lot.yaw)) > .5;
  return {
    x: lot.x, z: lot.z, halfX: (swap ? lot.depth : lot.width) / 2, halfZ: (swap ? lot.width : lot.depth) / 2,
    elevation: naturalElevation(lot.x, lot.z),
  };
});
pads.push({
  x: cargoLiftSite.x, z: cargoLiftSite.z, halfX: 3.95, halfZ: 2.4,
  elevation: naturalElevation(cargoLiftSite.x, cargoLiftSite.z),
});

export function villageElevation(x: number, z: number): number {
  const natural = naturalElevation(x, z);
  let best = 0;
  let elevation = natural;
  for (const pad of pads) {
    const edge = Math.max(Math.abs(x - pad.x) - pad.halfX, Math.abs(z - pad.z) - pad.halfZ);
    const weight = 1 - MathUtils.smoothstep(edge, 2.1, 4.5);
    if (weight > best) {
      best = weight;
      elevation = MathUtils.lerp(natural, pad.elevation, weight);
    }
  }
  return elevation;
}
