import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SeededRandom } from '@tyron/shared/random';
import { NexusCharacter } from '../gameplay/NexusCharacter';
import { architecture, Structure } from '../scenes/NexusLandmarks';
import { addShopPlaque, streetLamp } from '../scenes/NexusStreets';
import { nexusDistrictContains } from '../scenes/NexusLayout';
import { triangulate } from './BlueprintLayout';
import { tyronBlueprint as layout } from './TyronBlueprint';
import { cityCoreContains } from './CityPlans';

type Assets = Map<string, THREE.Group>;
const material = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: .92, flatShading: true });
export const capitalPaving = material(0xd5bc9a);
capitalPaving.map = pavingTexture();
const plaster = material(0xc1ad91);
const roofs: Record<string, THREE.Material> = {
  vareth: material(0x983b2b), melsor: material(0x355984), eldran: material(0x358077),
  tharun: material(0x6f4245), shared: material(0x535ba1),
};
const plantGeometry = {
  trunk: new THREE.CylinderGeometry(.14, .21, 2.45, 5).translate(0, 1.225, 0),
  canopy: new THREE.IcosahedronGeometry(1, 1).scale(1.35, 1.75, 1.25).translate(0, 3, 0),
  bush: new THREE.IcosahedronGeometry(1, 0).scale(1.03, .85, .95).translate(0, .74, 0),
};
const plantMaterial = { trunk: material(0x6b4c32), canopy: material(0x3f653c), bush: material(0x537b3b) };

const avenueLamps = layout.map.roads.filter(({ width }) => width >= 8).flatMap(({ points, width }) => {
  return points.slice(1).flatMap(([x, z], i) => {
    const [ax, az] = points[i];
    const length = Math.hypot(x - ax, z - az);
    const dx = (x - ax) / length, dz = (z - az) / length;
    const lamps = [];
    for (let distance = 37, side = 1; distance < length - 18; distance += 58, side *= -1) {
      const verge = (width / 2 + 1.45) * side;
      const px = ax + dx * distance + dz * verge;
      const pz = az + dz * distance - dx * verge;
      if (nexusDistrictContains(px, pz) || cityCoreContains(px, pz) || layout.isPaved(px, pz, .45)) continue;
      if (layout.plots.some(({ box }) => Math.hypot(px - box.center[0], pz - box.center[1]) < Math.hypot(box.width, box.depth) / 2 + 1)) continue;
      lamps.push({ x: px, z: pz, yaw: Math.atan2(-dz * side, dx * side) });
    }
    return lamps;
  });
});

function pavingTexture(): THREE.DataTexture {
  const size = 128, tile = 32;
  const random = new SeededRandom(42081);
  const shades = Array.from({ length: 16 }, () => random.range(179, 222));
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const row = Math.floor(y / tile);
    for (let x = 0; x < size; x += 1) {
      const offset = (x + (row % 2) * tile / 2) % size;
      const seam = y % tile === 0 || offset % tile === 0;
      const value = (seam ? 133 : shades[row * 4 + Math.floor(offset / tile)]) + random.range(-11, 11);
      pixels.set([value, value, value, 255], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export async function loadBlueprintAssets(): Promise<Assets> {
  const loader = new GLTFLoader();
  const paths = [...Object.values(layout.buildings), ...layout.vegetation.assets].map(({ model }) => model);
  const assets: Assets = new Map();
  await Promise.all([...new Set(paths)].map(async (path) => {
    try {
      const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}${path}`);
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model, true);
      const size = box.getSize(new THREE.Vector3());
      if (size.toArray().some((dimension) => dimension <= .001 || !Number.isFinite(dimension))) {
        disposeMeshes(model);
        throw new Error('The model has no usable three-dimensional bounds.');
      }
      const center = box.getCenter(new THREE.Vector3());
      const definition = Object.values(layout.buildings).find(({ model }) => model === path);
      const desired = definition ? [definition.footprint[0], definition.height, definition.footprint[1]]
        : path === layout.vegetation.assets.find(({ id }) => id === 'tree')?.model ? [2.7, 4.75, 2.5] : [2, 1.6, 1.9];
      const normalized = new THREE.Group();
      normalized.scale.set(desired[0] / size.x, desired[1] / size.y, desired[2] / size.z);
      model.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
      normalized.add(model);
      model.traverse((node) => {
        if (node instanceof THREE.Mesh) { node.castShadow = true; node.receiveShadow = true; }
      });
      assets.set(path, normalized);
    } catch (error) {
      console.warn(`Tyron blueprint: ${path} unavailable. Using a procedural placeholder.`, error instanceof Error ? error.message : error);
    }
  }));
  return assets;
}

function disposeMeshes(group: THREE.Object3D): void {
  const textures = new Set<THREE.Texture>(), materials = new Set<THREE.Material>(), geometries = new Set<THREE.BufferGeometry>();
  group.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    geometries.add(node.geometry);
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  for (const texture of textures) texture.dispose();
  for (const material of materials) material.dispose();
  for (const geometry of geometries) geometry.dispose();
}

export class BlueprintWorld {
  private readonly residents = new WeakMap<THREE.Group, NexusCharacter[]>();
  private readonly activeResidents = new Set<NexusCharacter>();
  private readonly assets: Assets;
  private readonly facades = new Map<string, THREE.Group>();

  public constructor(
    private readonly physics: RAPIER.World, private readonly rapier: typeof RAPIER, assets?: Assets,
  ) {
    this.assets = assets ?? new Map();
  }

  public buildChunk(cx: number, cz: number, body: RAPIER.RigidBody): THREE.Group {
    const group = new THREE.Group();
    group.name = `Tyron world ${cx}:${cz}`;
    const { size, floor } = layout;
    const x0 = cx * size, z0 = cz * size;
    const centerX = x0 + size / 2, centerZ = z0 + size / 2;
    const owns = (x: number, z: number) => x >= x0 && x < x0 + size && z >= z0 && z < z0 + size;
    const fixedBox = (x: number, y: number, z: number, width: number, height: number, depth: number, yaw: number) => {
      this.physics.createCollider(this.rapier.ColliderDesc.cuboid(width / 2, height / 2, depth / 2)
        .setTranslation(x - centerX, y, z - centerZ).setRotation(new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw)), body);
    };
    const { points, indices } = triangulate(layout.surfaceInChunk(cx, cz));
    if (indices.length) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap(([x, z]) => [x, floor + .018, z]), 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(points.flatMap(([x, z]) => [x / 4, z / 4]), 2));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      const roads = new THREE.Mesh(geometry, capitalPaving);
      roads.name = 'Paved roads and plaza';
      roads.receiveShadow = true;
      group.add(roads);
    }
    for (const { id, kind, center: [x, z], width, depth, height, bottom, yaw } of layout.walls) {
      if (!owns(x, z)) continue;
      const piece = new THREE.Group();
      piece.name = id;
      piece.position.set(x, floor + bottom, z);
      piece.rotation.y = yaw;
      const stone = new Structure();
      stone.box(0, height / 2, 0, width, height, depth, architecture.stone);
      stone.box(0, height - .8, 0, width, .85, depth + .28, architecture.paleStone);
      const crenels = Math.max(2, Math.round(width / 3.6));
      for (let i = 0; i < crenels; i += 1) {
        const along = ((i + .5) / crenels - .5) * width;
        for (const side of [-1, 1]) {
          stone.box(along, height - .36, side * (depth / 2 - .42), width / crenels * .58, 1.25, .84, architecture.darkStone);
        }
      }
      if (kind === 'gate') {
        for (const side of [-1, 1]) {
          stone.box(0, -1.6, side * depth / 2, width * .38, 3.6, .17, architecture.cloth);
          stone.box(0, -.78, side * (depth / 2 + .1), .55, 1, .1, architecture.brass);
        }
      }
      stone.finish(piece);
      group.add(piece);
      fixedBox(x, floor + bottom + height / 2, z, width, height, depth, yaw);
    }
    for (const plot of layout.plots) {
      const { box: { center: [x, z], width, depth, yaw }, height } = plot;
      if (!owns(x, z)) continue;
      const building = new THREE.Group();
      building.name = plot.id;
      building.position.set(x, floor + plot.position[1], z);
      building.rotation.y = yaw;
      const path = layout.buildings[plot.asset].model;
      const asset = this.assets.get(path);
      if (asset) {
        const model = asset.clone(true);
        model.scale.multiplyScalar(plot.scale);
        model.userData.sharedAsset = true;
        building.add(model);
      } else {
        building.userData.placeholder = path;
        this.placeholder(building, plot.city, plot.asset, width, depth, height);
      }
      group.add(building);
      fixedBox(x, building.position.y + height / 2, z, width, height, depth, yaw);
    }
    for (const { x, z, yaw } of avenueLamps) {
      if (!owns(x, z)) continue;
      const lamp = streetLamp();
      lamp.group.position.set(x, floor, z);
      lamp.group.rotation.y = yaw;
      group.add(lamp.group);
      fixedBox(x, floor + 1.3, z, .35, 1.3, .35, yaw);
    }
    this.addPlants(group, cx, cz, body, centerX, centerZ);
    const residents: NexusCharacter[] = [];
    for (const { id, position: [x, y, z], role } of layout.map.spawns) {
      if (!owns(x, z)) continue;
      const person = new NexusCharacter(role === 'civilian' ? 'villager' : 'guard', 1);
      person.visual.name = id;
      person.visual.position.set(x, floor + y, z);
      group.add(person.visual);
      this.activeResidents.add(person);
      residents.push(person);
    }
    this.residents.set(group, residents);
    return group;
  }

  public update(delta: number): void {
    for (const person of this.activeResidents) person.update(delta);
  }

  public disposeChunk(group: THREE.Group): void {
    for (const person of this.residents.get(group) ?? []) {
      this.activeResidents.delete(person);
      person.visual.removeFromParent();
      person.dispose();
    }
    for (const parent of group.children) {
      for (const child of [...parent.children]) if (child.userData.sharedAsset) child.removeFromParent();
    }
    group.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      if (!node.userData.sharedGeometry) node.geometry.dispose();
      if (node instanceof THREE.InstancedMesh) node.dispose();
      if (node.userData.disposeMaterial && node.material instanceof THREE.MeshBasicMaterial) {
        node.material.map?.dispose();
        node.material.dispose();
      }
    });
  }

  public dispose(): void {
    for (const model of this.assets.values()) disposeMeshes(model);
    this.assets.clear();
    for (const facade of this.facades.values()) facade.traverse((node) => {
      if (node instanceof THREE.Mesh) node.geometry.dispose();
    });
    this.facades.clear();
  }

  private placeholder(group: THREE.Group, city: string, id: string, width: number, depth: number, height: number): void {
    if (id === 'shrine') {
      this.shrinePlaceholder(group, new Structure(), width, depth, height);
      return;
    }
    const key = `${city}:${id}:${width}:${depth}:${height}`;
    let template = this.facades.get(key);
    if (!template) {
      template = this.buildFacade(city, id, width, depth, height);
      template.traverse((node) => {
        if (node instanceof THREE.Mesh) node.userData.sharedGeometry = true;
      });
      this.facades.set(key, template);
    }
    group.add(template.clone(true));
    const label = id.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
    addShopPlaque(group, label, 0, 2.77, depth / 2 + .075);
  }

  private buildFacade(city: string, id: string, width: number, depth: number, height: number): THREE.Group {
    const group = new THREE.Group();
    const building = new Structure();
    const wallHeight = height * (id === 'dwelling' ? .69 : .76);
    const roof = roofs[city] ?? roofs.shared;
    building.box(0, wallHeight / 2, 0, width, wallHeight, depth, plaster);
    building.gableFill(width, depth, wallHeight, height, plaster);
    const half = width / 2;
    const rise = height - wallHeight;
    for (const side of [-1, 1]) {
      building.box(side * half / 2, wallHeight + rise / 2, 0, Math.hypot(half, rise), .12, depth, roof,
        -side * Math.atan2(rise, half));
      building.box(side * (width / 2 - .23), wallHeight / 2, depth / 2 + .018, .22, wallHeight, .18, architecture.timber);
      for (const y of [height * .3, height * .56]) {
        const span = Math.min(1.3, width * .15);
        building.box(side * width * .28, y, depth / 2, span, height * .145, .12, architecture.darkStone);
        building.box(side * width * .28, y, depth / 2 + .071, span * .79, height * .103, .065, architecture.glass);
        building.box(side * width * .28, y - height * .071, depth / 2 + .085, span + .18, .11, .21, architecture.paleStone);
        for (const z of [-depth * .24, depth * .24]) {
          building.box(side * width / 2, y, z, .145, height * .15, span, architecture.darkStone);
          building.box(side * (width / 2 + .078), y, z, .04, height * .101, span * .75, architecture.glass);
        }
      }
    }
    building.box(0, 1.2, depth / 2 + .015, Math.min(1.65, width * .29), 2.4, .1, architecture.timber);
    building.box(0, .24, 0, width, .48, depth, architecture.darkStone);
    building.box(0, wallHeight * .45, depth / 2 + .04, width, .13, .18, architecture.timber);
    if (id === 'workshop') {
      for (const x of [-width * .26, width * .26]) {
        building.column(x, height * .8, -depth * .28, .42, .59, height * .4, architecture.darkStone);
        building.column(x, height - .18, -depth * .28, .56, .56, .36, architecture.iron);
      }
    } else if (id === 'trading_post' || id === 'provisioner') {
      building.box(0, height * .39, depth / 2 + .29, width * .52, .16, .66, roof);
    } else if (id === 'guildhouse' || id === 'atelier') {
      building.box(0, wallHeight * .86, depth / 2 + .075, width * .47, .31, .205, architecture.paleStone);
      building.box(0, wallHeight * .86 + .33, depth / 2 + .11, .58, .55, .18, architecture.brass);
    }
    building.finish(group);
    return group;
  }

  private shrinePlaceholder(group: THREE.Group, building: Structure, width: number, depth: number, height: number): void {
    const { stone, paleStone, darkStone, brass, amethyst } = architecture;
    building.box(0, .15, 0, width, .3, depth, darkStone);
    for (let step = 0; step < 4; step += 1) {
      const span = 1 - step * .072;
      building.add(new THREE.CylinderGeometry(1, 1, .75, 8)
        .scale(width * span / 2, 1, depth * span / 2).translate(0, .675 + step * .75, 0), step % 2 ? paleStone : stone);
    }
    building.column(0, height * .265, 0, 4.2, 5, height * .3, darkStone, 8);
    building.column(0, height * .413, 0, 4.6, 4.4, .68, paleStone, 8);
    for (const x of [-width * .266, width * .266]) {
      for (const z of [-depth * .226, depth * .226]) {
        building.column(x, height * .389, z, .75, 1.12, height * .53, stone);
        building.column(x, height * .657, z, 1.16, .81, height * .052, paleStone);
        building.column(x, height * .746, z, .055, .82, height * .133, brass);
      }
    }
    building.add(new THREE.TorusGeometry(width * .207, .16, 6, 32).rotateX(Math.PI / 2).translate(0, height * .646, 0), brass);
    building.add(new THREE.OctahedronGeometry(1).scale(width * .09, height * .282, depth * .09)
      .translate(0, height * .718, 0), amethyst);
    building.finish(group);
    addShopPlaque(group, 'Central Nexus Shrine', 0, .85, depth / 2 + .075);
  }

  private addPlants(group: THREE.Group, cx: number, cz: number, body: RAPIER.RigidBody, centerX: number, centerZ: number): void {
    const plants = layout.plantsInChunk(cx, cz).filter(({ point: [x, z] }) => !nexusDistrictContains(x, z) && !cityCoreContains(x, z));
    const transform = new THREE.Object3D();
    const matrix = new THREE.Matrix4();
    for (const asset of layout.vegetation.assets) {
      const selection = plants.filter((plant) => plant.asset === asset);
      if (!selection.length) continue;
      const source = this.assets.get(asset.model);
      const components: { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[]; matrix: THREE.Matrix4 }[] = [];
      if (source) {
        source.updateMatrixWorld(true);
        source.traverse((node) => {
          if (node instanceof THREE.Mesh) components.push({ geometry: node.geometry, material: node.material, matrix: node.matrixWorld });
        });
      } else {
        const parts: (keyof typeof plantGeometry)[] = asset.id === 'tree' ? ['trunk', 'canopy'] : ['bush'];
        for (const key of parts) components.push({ geometry: plantGeometry[key], material: plantMaterial[key], matrix: new THREE.Matrix4() });
      }
      for (const part of components) {
        const instances = new THREE.InstancedMesh(part.geometry, part.material, selection.length);
        instances.name = source ? asset.id : `${asset.id} placeholder`;
        instances.userData.sharedGeometry = true;
        instances.receiveShadow = true;
        selection.forEach(({ point: [x, z], scale, yaw, tint }, index) => {
          transform.position.set(x, layout.floor, z);
          transform.rotation.y = yaw;
          transform.scale.setScalar(scale);
          transform.updateMatrix();
          instances.setMatrixAt(index, matrix.multiplyMatrices(transform.matrix, part.matrix));
          if (!source) instances.setColorAt(index, new THREE.Color(tint, tint, tint));
        });
        group.add(instances);
      }
      if (asset.id !== 'tree') continue;
      for (const { point: [x, z], scale } of selection) {
        this.physics.createCollider(this.rapier.ColliderDesc.cylinder(1.12 * scale, .2 * scale)
          .setTranslation(x - centerX, layout.floor + 1.12 * scale, z - centerZ), body);
      }
    }
  }
}
