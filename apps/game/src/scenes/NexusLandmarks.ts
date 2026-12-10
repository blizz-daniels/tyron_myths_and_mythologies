import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const material = (color: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness: .87, metalness, flatShading: true });
const stone = material(0x77716b);
const darkStone = material(0x4f4d55);
const paleStone = material(0x9c8c7c);
const masonry = [stone, paleStone, material(0x686466), material(0x82796d)];
const plaster = material(0xc1a37e);
const timber = material(0x583a2a);
const dark = material(0x342a2b);
const tiles = [material(0x9c5e36), material(0xa76a3f), material(0xb27845)];
const slate = [material(0x404750), material(0x515a61), material(0x676b6a)];
const iron = material(0x494a51, .5);
const brass = material(0xb68543, .52);
const cloth = material(0x793737);
const glass = new THREE.MeshStandardMaterial({ color: 0xffac4a, emissive: 0xa53310, emissiveIntensity: .65 });
const amethyst = new THREE.MeshStandardMaterial({ color: 0xb56af9, emissive: 0x7225f2, emissiveIntensity: 1.55, roughness: .25, flatShading: true });

export type StructureCollider =
  | { type: 'box'; position: [number, number, number]; size: [number, number, number] }
  | { type: 'hull'; points: Float32Array };

interface Landmark {
  group: THREE.Group;
  colliders: StructureCollider[];
}

class Structure {
  private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  public readonly colliders: StructureCollider[] = [];

  public box(x: number, y: number, z: number, width: number, height: number, depth: number, finish: THREE.Material, roll = 0): void {
    this.add(new THREE.BoxGeometry(width, height, depth).rotateZ(roll).translate(x, y, z), finish);
  }

  public solidBox(x: number, y: number, z: number, width: number, height: number, depth: number, finish: THREE.Material): void {
    this.box(x, y, z, width, height, depth, finish);
    this.colliders.push({ type: 'box', position: [x, y, z], size: [width, height, depth] });
  }

  public column(x: number, y: number, z: number, top: number, bottom: number, height: number, finish: THREE.Material, sides = 8, solid = false): void {
    const shape = new THREE.CylinderGeometry(top, bottom, height, sides).translate(x, y, z);
    if (solid) this.colliders.push({ type: 'hull', points: new Float32Array(shape.attributes.position.array) });
    this.add(shape, finish);
  }

  public gableFill(width: number, depth: number, eaves: number, ridge: number, finish: THREE.Material): void {
    const profile = new THREE.Shape();
    profile.moveTo(-width / 2, eaves);
    profile.lineTo(width / 2, eaves);
    profile.lineTo(0, ridge);
    profile.closePath();
    this.add(new THREE.ShapeGeometry(profile).translate(0, 0, depth / 2), finish);
    this.add(new THREE.ShapeGeometry(profile).rotateY(Math.PI).translate(0, 0, -depth / 2), finish);
    this.colliders.push({
      type: 'hull',
      points: new Float32Array([
        -width / 2, eaves, -depth / 2, width / 2, eaves, -depth / 2, 0, ridge, -depth / 2,
        -width / 2, eaves, depth / 2, width / 2, eaves, depth / 2, 0, ridge, depth / 2,
      ]),
    });
  }

  public stairFlight(front: number, base: number, count: number, rise: number, tread: number, width: number, side = 1): void {
    const bottom = base - .55;
    const top = base + count * rise;
    for (let step = 1; step <= count; step += 1) {
      const height = base + step * rise;
      this.box(0, (height + bottom) / 2, side * (front - (step - .5) * tread),
        width, height - bottom, tread + .025, paleStone);
    }
    // A continuous collision surface prevents the capsule snagging on individual risers.
    const low = side * (front + tread * .62);
    const high = side * (front - (count - 1) * tread);
    const halfWidth = width / 2;
    this.colliders.push({
      type: 'hull',
      points: new Float32Array([
        -halfWidth, bottom, low, halfWidth, bottom, low, -halfWidth, base, low, halfWidth, base, low,
        -halfWidth, bottom, high, halfWidth, bottom, high, -halfWidth, top, high, halfWidth, top, high,
      ]),
    });
    this.colliders.push({
      type: 'box',
      position: [0, (top + bottom) / 2, high - side * tread / 2],
      size: [width, top - bottom, tread + .04],
    });
  }

  public brace(ax: number, ay: number, az: number, bx: number, by: number, bz: number, size: number, finish: THREE.Material): void {
    const start = new THREE.Vector3(ax, ay, az);
    const end = new THREE.Vector3(bx, by, bz);
    const direction = end.clone().sub(start);
    const rotation = new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, direction.clone().normalize());
    const transform = new THREE.Matrix4().compose(start.lerp(end, .5), rotation, new THREE.Vector3(1, 1, 1));
    this.add(new THREE.BoxGeometry(size, direction.length(), size).applyMatrix4(transform), finish);
  }

  public arch(x: number, y: number, z: number, radius: number, finish: THREE.Material): void {
    this.add(new THREE.TorusGeometry(radius, .125, 5, 12, Math.PI).translate(x, y, z), finish);
  }

  public finish(group: THREE.Group): void {
    for (const [finish, shapes] of this.parts) {
      const geometry = mergeGeometries(shapes);
      for (const shape of shapes) shape.dispose();
      const mesh = new THREE.Mesh(geometry, finish);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  private add(geometry: THREE.BufferGeometry, finish: THREE.Material): void {
    const shapes = this.parts.get(finish);
    if (shapes) shapes.push(geometry);
    else this.parts.set(finish, [geometry]);
  }
}

function gable(building: Structure, width: number, depth: number, eaves: number, ridge: number, finishes: THREE.Material[]): void {
  const overhang = width / 2 + .31;
  const pitch = Math.atan2(ridge - eaves, overhang);
  const rowWidth = overhang / 7;
  const tileLength = (depth + .72) / 9;
  for (const sign of [-1, 1]) {
    for (let row = 0; row < 7; row += 1) {
      const x = (row + .5) * rowWidth;
      for (let col = 0; col < 9; col += 1) {
        const z = (col - 4) * tileLength + (row % 2) * .07;
        building.box(x * sign, ridge - x * Math.tan(pitch), z, rowWidth / Math.cos(pitch) + .046, .16,
          tileLength + .056, finishes[(row * 7 + col * 11) % finishes.length], -sign * pitch);
      }
    }
    for (const z of [-depth / 2 - .33, depth / 2 + .33]) {
      building.brace(0, ridge, z, sign * overhang, eaves, z, .2, timber);
    }
  }
  building.box(0, ridge + .06, 0, .2, .21, depth + .84, timber);
}

function windowFrame(building: Structure, x: number, y: number, z: number, width: number, height: number): void {
  building.box(x, y, z, width + .22, height + .24, .14, timber);
  building.box(x, y, z + .08, width, height, .065, glass);
  building.box(x, y, z + .124, .075, height, .069, dark);
  building.box(x, y, z + .124, width, .075, .069, dark);
  building.box(x, y - height / 2 - .1, z + .092, width + .33, .13, .28, paleStone);
}

export function dwelling(): Landmark {
  const group = new THREE.Group();
  group.name = 'Village dwelling';
  const building = new Structure();
  building.solidBox(0, .065, 0, 6.45, 1.83, 5.42, stone);
  building.solidBox(0, 2.07, 0, 6.2, 3, 5.2, plaster);
  for (const z of [-2.64, 2.64]) {
    for (const y of [.9, 2.67, 3.47]) building.box(0, y, z, 6.43, .17, .18, timber);
    for (const x of [-3, -1.35, 1.35, 3]) building.box(x, 2.05, z, .2, 2.92, .18, timber);
    for (const sign of [-1, 1]) building.brace(sign * 1.42, .97, z, sign * 2.91, 2.61, z, .137, timber);
  }
  for (const x of [-3.13, 3.13]) {
    for (const z of [-1.72, 0, 1.72]) building.box(x, 2.02, z, .17, 3.02, .19, timber);
    building.box(x, 2.67, 0, .18, .16, 5.22, timber);
  }
  building.gableFill(6.2, 5.2, 3.43, 5.26, plaster);
  building.box(0, 1.5, 2.67, 1.25, 2.16, .22, dark);
  for (let i = -2; i <= 2; i += 1) building.box(i * .208, 1.51, 2.79, .19, 1.96, .062, timber);
  building.box(.31, 1.52, 2.843, .1, .1, .07, brass);
  building.solidBox(0, .086, 3.14, 1.84, .18, .58, stone);
  building.solidBox(0, .171, 2.91, 1.67, .35, .54, paleStone);
  windowFrame(building, -2.1, 2.02, 2.68, .74, .77);
  windowFrame(building, 2.1, 2.02, 2.68, .74, .77);
  windowFrame(building, 0, 4.19, 2.62, .67, .61);
  building.solidBox(1.61, 4.95, -1.34, .65, 2.71, .72, stone);
  building.box(1.61, 6.34, -1.34, .83, .18, .9, darkStone);
  gable(building, 6.2, 5.2, 3.43, 5.26, tiles);
  building.finish(group);
  return { group, colliders: building.colliders };
}

export function steamWorkshop(): Landmark & { gear: THREE.Group; steam: THREE.Mesh[] } {
  const group = new THREE.Group();
  group.name = 'Arcane steam workshop';
  const building = new Structure();
  building.solidBox(0, .06, 0, 9.2, 1.82, 7.1, darkStone);
  building.solidBox(0, 2.38, -.15, 7.4, 3.8, 6.6, stone);
  building.gableFill(7.4, 6.6, 3.96, 5.99, darkStone);
  building.stairFlight(4.86, 0, 5, .194, .29, 2.2);
  for (const x of [-3.69, -2.36, 2.36, 3.69]) {
    building.box(x, 2.05, 3.21, .31, 4.1, .37, timber);
    building.box(x, 2.05, 3.42, .11, 3.36, .1, brass);
  }
  building.box(0, 2.19, 3.18, 1.65, 2.44, .25, dark);
  building.box(0, 2.88, 3.33, 1.55, .7, .11, glass);
  building.arch(0, 2.86, 3.41, .85, brass);
  building.box(0, 1.84, 3.35, 1.52, 1.72, .17, timber);
  windowFrame(building, -2.88, 1.98, 3.3, .64, 1);
  windowFrame(building, 2.88, 1.98, 3.3, .64, 1);
  building.box(0, 4.05, 3.24, 7.48, .25, .36, iron);
  building.column(2.16, 4.88, -1.82, .34, .56, 4.4, iron, 12, true);
  for (const y of [3.9, 5.42, 6.22, 7.07]) building.column(2.16, y, -1.82, .48, .48, .14, brass, 12);
  building.column(-3.91, 2.14, .72, .62, .72, 3.63, brass, 10, true);
  building.column(-3.91, 4.03, .72, .42, .62, .33, iron, 10);
  building.column(-3.91, 2.35, .72, .75, .75, .19, iron, 10);
  building.column(-3.91, 1.15, 2.54, .21, .21, 2.04, brass, 8, true);
  building.brace(-3.91, 2.16, .72, -3.91, 2.16, 2.54, .35, brass);
  building.box(3.99, 2.65, 2.97, .59, 1.37, .08, cloth);
  building.box(3.99, 2.66, 3.024, .08, .8, .04, brass);
  gable(building, 7.5, 6.6, 3.96, 5.99, slate);
  building.finish(group);

  const wheel = new Structure();
  const gear = new THREE.Group();
  gear.position.set(0, 4.34, 3.67);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.11, .12, 7, 18), brass);
  rim.castShadow = true;
  gear.add(rim);
  for (let i = 0; i < 12; i += 1) {
    const angle = i * Math.PI / 6;
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    wheel.box(x * 1.18, y * 1.18, 0, .32, .19, .23, brass, angle);
    if (i % 2 === 0) wheel.brace(0, 0, 0, x * 1.13, y * 1.13, 0, .13, iron);
  }
  wheel.finish(gear);
  group.add(gear);
  const steam = Array.from({ length: 5 }, () => {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshStandardMaterial({ color: 0xa7a6a1, transparent: true, opacity: .25, depthWrite: false, flatShading: true }));
    group.add(puff);
    return puff;
  });
  return { group, gear, steam, colliders: building.colliders };
}

export function shrine(): Landmark & { crystal: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; rings: THREE.Group } {
  const group = new THREE.Group();
  group.name = 'Central Shrine of Nexus';
  const building = new Structure();
  building.column(0, .015, 0, 5.18, 5.42, 1.43, darkStone, 12, true);
  building.column(0, .78, 0, 5.13, 5.26, .24, paleStone, 12, true);
  building.column(0, 1.18, 0, 3.98, 4.12, .7, stone, 12, true);
  building.column(0, 1.52, 0, 3.97, 4.06, .21, paleStone, 12, true);
  building.column(0, 1.79, 0, 1.37, 1.69, .44, darkStone, 10, true);
  building.column(0, 2.04, 0, 1.13, 1.42, .16, brass, 10, true);
  for (const sign of [-1, 1]) {
    building.stairFlight(6.745, 0, 5, .18, .35, 2.33, sign);
    building.stairFlight(5.14, .9, 4, .18, .3, 1.84, sign);
  }
  for (let i = 0; i < 10; i += 1) {
    const a = (i + .5) * Math.PI / 5;
    const x = Math.sin(a);
    const z = Math.cos(a);
    const height = i % 2 === 0 ? 5.5 : 4.5;
    building.column(x * 3.14, 1.91, z * 3.14, .41, .56, .66, darkStone, 5, true);
    building.column(x * 3.14, (height + 1.9) / 2, z * 3.14, .2, .29, height - 1.9, stone, 5, true);
    building.column(x * 3.14, height + .33, z * 3.14, .032, .24, .72, brass, 5);
    building.column(x * 4.67, 1.57, z * 4.67, .19, .27, 1.35, darkStone, 5, true);
    building.column(x * 4.67, 2.39, z * 4.67, .03, .21, .49, brass, 5);
    const nextAngle = a + Math.PI / 5;
    building.brace(x * 3.14, height - .84, z * 3.14,
      Math.sin(nextAngle) * 3.14, (i % 2 === 0 ? 4.5 : 5.5) - .84, Math.cos(nextAngle) * 3.14, .13, brass);
  }
  building.finish(group);
  const crystal = new THREE.Mesh(
    new THREE.CylinderGeometry(.02, .61, 1.67, 6).translate(0, .73, 0), amethyst.clone());
  const base = new THREE.Mesh(new THREE.CylinderGeometry(.61, .17, .77, 6).translate(0, -.48, 0), crystal.material);
  crystal.add(base);
  crystal.position.y = 3.22;
  crystal.castShadow = true;
  const rings = new THREE.Group();
  rings.position.y = 3.09;
  for (const angle of [-.42, .42]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.91, .05, 6, 36), brass);
    ring.rotation.set(Math.PI / 2.2, angle, -angle);
    rings.add(ring);
  }
  group.add(crystal, rings);
  return { group, crystal, rings, colliders: building.colliders };
}

export function fortifications(heightAt: (x: number, z: number) => number): Landmark {
  const group = new THREE.Group();
  group.name = 'Nexus perimeter walls and east gate';
  const building = new Structure();

  function wallRun(alongX: boolean, across: number, from: number, to: number): void {
    const segments = Math.ceil((to - from) / 7);
    const length = (to - from) / segments;
    const at = (along: number, side: number): [number, number] => alongX ? [along, across + side] : [across + side, along];
    const courseBox = (along: number, y: number, side: number, width: number, height: number, depth: number, finish: THREE.Material): void => {
      const [x, z] = at(along, side);
      building.box(x, y, z, alongX ? width : depth, height, alongX ? depth : width, finish);
    };
    for (let section = 0; section < segments; section += 1) {
      const left = from + section * length;
      const right = left + length;
      const center = (left + right) / 2;
      const ground = [left, center, right].flatMap((along) => [-1.45, 0, 1.45].map((side) => heightAt(...at(along, side))));
      const bottom = Math.min(...ground) - .6;
      const top = Math.max(...ground) + 5.25;
      const height = top - bottom;
      const [x, z] = at(center, 0);
      building.solidBox(x, (top + bottom) / 2, z, alongX ? length + .04 : 2.65, height, alongX ? 2.65 : length + .04, darkStone);
      for (let row = 0; row < 8; row += 1) {
        const pitch = length / 5;
        const heightPerRow = height / 8;
        for (let column = -1; column <= 5; column += 1) {
          const edge = left + (column + (row % 2) * .5) * pitch;
          const start = Math.max(left, edge);
          const end = Math.min(right, edge + pitch);
          if (end - start < .09) continue;
          for (const face of [-1, 1]) {
            courseBox((start + end) / 2, bottom + (row + .5) * heightPerRow, face * 1.325,
              end - start - .035, heightPerRow - .045, .13, masonry[(row * 3 + column + section + 8) % masonry.length]);
          }
        }
      }
      courseBox(center, top + .1, 0, length, .2, 2.86, paleStone);
      for (const side of [-1, 1]) {
        const [merlonX, merlonZ] = at(center + side * length / 4, 0);
        building.solidBox(merlonX, top + .49, merlonZ, alongX ? 1.45 : 2.65, .61, alongX ? 2.65 : 1.45, stone);
      }
    }
  }

  wallRun(true, -36, -42, 42);
  wallRun(true, 36, -42, 42);
  wallRun(false, -42, -36, 36);
  wallRun(false, 42, -36, -7.2);
  wallRun(false, 42, 7.2, 36);
  const gateTop = heightAt(42, 0) + 6.7;
  for (const [x, z] of [[-41, -35], [-41, 35], [41, -35], [41, 35], [42, -7.2], [42, 7.2]] as const) {
    const foot = Math.min(...[-2.65, 2.65].flatMap((dx) => [-2.65, 2.65].map((dz) => heightAt(x + dx, z + dz)))) - .65;
    const top = Math.max(heightAt(x, z) + 7.9, gateTop + .8);
    building.solidBox(x, (foot + top) / 2, z, 5.35, top - foot, 5.35, stone);
    building.box(x, top - 2.4, z, 5.45, .27, 5.45, darkStone);
    building.box(x, top - .2, z, 5.72, .4, 5.72, paleStone);
    for (const sign of [-1, 1]) {
      for (const offset of [-1.85, 0, 1.85]) {
        building.box(x + sign * 2.44, top + .35, z + offset, .7, .74, 1.16, stone);
        building.box(x + offset, top + .35, z + sign * 2.44, 1.16, .74, .7, stone);
      }
    }
  }
  building.solidBox(42, gateTop - .54, 0, 3.2, 1.7, 13.1, darkStone);
  for (const z of [-3.93, 3.93]) {
    const bottom = heightAt(42, z) - .32;
    const top = gateTop - 1.29;
    building.solidBox(42, (bottom + top) / 2, z, 2.78, top - bottom, 1.1, paleStone);
  }
  for (const x of [40.36, 43.64]) {
    building.box(x, gateTop - 1.31, 0, .31, .39, 9, timber);
    building.box(x, gateTop + .48, 0, .32, .24, 13.2, paleStone);
    for (const z of [-2.95, 2.95]) {
      building.box(x, gateTop - 2.48, z, .12, 1.95, .82, cloth);
      building.box(x, gateTop - 2.39, z, .15, .64, .085, brass);
      building.box(x, gateTop - 2.39, z, .15, .08, .46, brass);
    }
  }
  building.finish(group);
  return { group, colliders: building.colliders };
}
