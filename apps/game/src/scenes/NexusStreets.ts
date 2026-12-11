import * as THREE from 'three';
import { SeededRandom } from '@tyron/shared/random';
import { Structure, architecture, type Landmark } from './NexusLandmarks';
import { nexusOrigin, streetEdgeDistance } from './NexusLayout';
import { shopLantern } from './NexusBuildings';

const { stone, darkStone, paleStone, timber, brass, cloth } = architecture;
const brick = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
const stones = [0x969084, 0xaaa092, 0x817b71, 0x9b8a78, 0xb0a48c, 0x95887b].map((color) => new THREE.Color(color));
const blue = new THREE.MeshStandardMaterial({ color: 0x565781, roughness: .88 });
const water = new THREE.MeshStandardMaterial({ color: 0x529caa, metalness: .29, roughness: .31 });
const linen = new THREE.MeshStandardMaterial({ color: 0xd3b88a, roughness: .9 });

export function pavedStreets(heightAt: (x: number, z: number) => number): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const random = new SeededRandom(18_804);
  for (let row = 0; row < 109; row += 1) {
    for (let col = 0; col < 135; col += 1) {
      const x = nexusOrigin.x - 40.2 + (col + (row % 2) * .5) * .704;
      const z = nexusOrigin.z - 33.2 + row * .615;
      if (streetEdgeDistance(x, z) > -.18 || Math.hypot(x - nexusOrigin.x, z - nexusOrigin.z) < 5.15) continue;
      const dx = random.range(.27, .331);
      const dz = random.range(.238, .288);
      const color = stones[random.integer(0, stones.length - 1)];
      const index = positions.length / 3;
      for (const [px, pz] of [[x - dx, z - dz], [x + dx, z - dz], [x - dx, z + dz], [x + dx, z + dz]]) {
        positions.push(px, heightAt(px, pz) + .021, pz);
        colors.push(color.r, color.g, color.b);
      }
      indices.push(index, index + 2, index + 1, index + 1, index + 2, index + 3);
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, brick);
  mesh.name = 'Nexus paved streets and plazas';
  mesh.receiveShadow = true;
  return mesh;
}

export function villageWell(): Landmark {
  const group = new THREE.Group();
  group.name = 'Lantern Lane well';
  const pieces = new Structure();
  for (let i = 0; i < 12; i += 1) {
    const angle = i * Math.PI / 6;
    const block = new THREE.BoxGeometry(.53, .63, .3).rotateY(-angle).translate(Math.sin(angle) * .79, .305, Math.cos(angle) * .79);
    pieces.add(block, i % 2 ? stone : paleStone);
  }
  pieces.column(0, .17, 0, .75, .93, .39, darkStone, 12, true);
  pieces.column(0, .42, 0, .658, .658, .03, water, 14);
  pieces.column(0, .66, 0, .9, .91, .13, paleStone, 12, true);
  pieces.column(0, .738, 0, .633, .633, .027, water, 15);
  for (const sign of [-1, 1]) {
    pieces.solidBox(sign * .89, 1.42, 0, .15, 2.77, .17, timber);
    pieces.brace(sign * .88, 2.15, 0, sign * .37, 2.69, 0, .11, timber);
  }
  pieces.box(0, 2.7, 0, 2.15, .18, 1.16, blue);
  pieces.box(0, 2.51, 0, 1.93, .13, .13, timber);
  pieces.column(0, 1.82, 0, .022, .022, 1.33, timber, 6);
  pieces.column(0, 1.01, 0, .19, .13, .31, timber, 8);
  pieces.finish(group);
  return { group, colliders: pieces.colliders };
}

export function noticeBoard(): Landmark {
  const group = new THREE.Group();
  group.name = 'South Square notice board';
  const pieces = new Structure();
  pieces.solidBox(0, 1.3, 0, 2.03, 1.31, .26, timber);
  pieces.box(0, 2.04, 0, 2.3, .17, .56, cloth);
  for (const x of [-.84, .84]) pieces.solidBox(x, 1.02, 0, .15, 2.05, .15, darkStone);
  for (const [x, y, turn] of [[-.56, 1.42, .12], [-.11, 1.23, -.07], [.38, 1.41, .07], [.68, 1.07, -.21]]) {
    pieces.box(x, y, .155, .39, .45, .032, linen, turn);
    for (const line of [-.12, -.035, .05, .135]) pieces.box(x, y + line, .176, .26, .022, .012, timber, turn);
  }
  shopLantern(pieces, .94, 1.94, .34);
  pieces.finish(group);
  return { group, colliders: pieces.colliders };
}

export function marketStall(variant: number): Landmark {
  const group = new THREE.Group();
  group.name = variant ? 'Spice stall' : 'Orchard produce stall';
  const pieces = new Structure();
  const roof = variant ? blue : cloth;
  pieces.solidBox(0, .49, 0, 2.53, .98, 1.07, timber);
  pieces.box(0, 1.012, 0, 2.72, .12, 1.18, paleStone);
  for (const x of [-1.25, 1.25]) pieces.solidBox(x, 1.26, -.36, .13, 2.52, .14, timber);
  for (let stripe = 0; stripe < 9; stripe += 1) {
    const x = (stripe - 4) * .32;
    const fabric = stripe % 2 ? linen : roof;
    pieces.add(new THREE.BoxGeometry(.326, .074, 1.65).rotateX(.19).translate(x, 2.47, .12), fabric);
    pieces.box(x, 2.29, .93, .321, .26, .065, fabric);
  }
  for (let index = 0; index < 13; index += 1) {
    const x = (index % 6 - 2.5) * .34;
    const z = (Math.floor(index / 6) - 1) * .24;
    pieces.column(x, 1.13 + (index % 3) * .027, z, .102, .071, .134, [brass, linen, cloth][(index + variant) % 3], 7);
  }
  pieces.finish(group);
  return { group, colliders: pieces.colliders };
}

export function streetLamp(): Landmark {
  const group = new THREE.Group();
  group.name = 'Street lantern';
  const pieces = new Structure();
  pieces.solidBox(0, .19, 0, .36, .38, .36, darkStone);
  pieces.solidBox(0, 1.34, 0, .13, 2.5, .13, timber);
  pieces.box(0, 2.58, .29, .108, .135, .68, timber);
  pieces.column(0, 2.76, 0, .03, .13, .25, brass, 6);
  shopLantern(pieces, 0, 2.13, .53);
  pieces.finish(group);
  return { group, colliders: pieces.colliders };
}

export function addShopPlaque(group: THREE.Group, title: string, x: number, y: number, z: number, width = 2.82): void {
  if (typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.fillStyle = '#2b1d26';
  context.fillRect(0, 0, 512, 112);
  context.strokeStyle = '#d6ac66';
  context.lineWidth = 6;
  context.strokeRect(7, 7, 498, 98);
  context.font = 'bold 38px Georgia, serif';
  context.fillStyle = '#ffe7ac';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(title, 256, 57, 459);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture });
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(width, width * .216), material);
  plaque.name = title + ' plaque';
  plaque.position.set(x, y, z);
  plaque.userData.disposeMaterial = true;
  group.add(plaque);
}
