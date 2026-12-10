import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { hashCoordinates, SeededRandom } from '@tyron/shared/random';
import { STARTING_WORLD } from '@tyron/shared/world';
import { createTerrainSurface, TERRAIN_TILE_SIZE } from './TerrainSurface';

interface TerrainChunk {
  mesh: THREE.Mesh;
  decorations: THREE.Group;
  body: RAPIER.RigidBody;
}

const TREE_TRUNK = new THREE.MeshStandardMaterial({ color: 0x5b4230, flatShading: true });
const TREE_LEAVES = new THREE.MeshStandardMaterial({ color: 0x31583d, flatShading: true });
const MEADOW_GRASS = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide });
const grassTints = [0x5b8b44, 0x719d55, 0x477d59, 0x9fbc61].map((color) => new THREE.Color(color));

function distanceToPath(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(x - (ax + t * dx), z - (az + t * dz));
}

export class TerrainSystem {
  private readonly chunks = new Map<string, TerrainChunk>();
  private readonly chunkSize = STARTING_WORLD.chunkSize;
  private readonly segments = 32;
  private readonly surface = createTerrainSurface();
  private streamRadius = 1;

  public constructor(
    private readonly scene: THREE.Scene,
    private readonly physics: RAPIER.World,
    private readonly rapier: typeof RAPIER,
  ) {}

  public setRenderDistance(distance: 1 | 2 | 3): void { this.streamRadius = distance; }

  public update(playerPosition: THREE.Vector3): void {
    const centerX = Math.floor(playerPosition.x / this.chunkSize);
    const centerZ = Math.floor(playerPosition.z / this.chunkSize);
    const required = new Set<string>();
    for (let z = -this.streamRadius; z <= this.streamRadius; z += 1) {
      for (let x = -this.streamRadius; x <= this.streamRadius; x += 1) {
        const chunkX = centerX + x;
        const chunkZ = centerZ + z;
        const key = `${chunkX}:${chunkZ}`;
        required.add(key);
        if (!this.chunks.has(key)) this.chunks.set(key, this.createChunk(chunkX, chunkZ));
      }
    }
    for (const [key, chunk] of this.chunks) {
      if (!required.has(key)) {
        this.scene.remove(chunk.mesh, chunk.decorations);
        chunk.mesh.geometry.dispose();
        this.disposeDecorations(chunk.decorations);
        this.physics.removeRigidBody(chunk.body);
        this.chunks.delete(key);
      }
    }
  }

  public getHeight(x: number, z: number): number {
    // Sample the same triangle as the render mesh and heightfield between grid vertices.
    const step = this.chunkSize / this.segments;
    const left = Math.floor(x / step) * step;
    const top = Math.floor(z / step) * step;
    const u = (x - left) / step;
    const v = (z - top) / step;
    const b = this.sampleHeight(left + step, top);
    const c = this.sampleHeight(left, top + step);
    if (u + v <= 1) return this.sampleHeight(left, top) * (1 - u - v) + b * u + c * v;
    return this.sampleHeight(left + step, top + step) * (u + v - 1) + b * (1 - v) + c * (1 - u);
  }

  private sampleHeight(x: number, z: number): number {
    const broad = Math.sin(x * 0.022) * 2.8 + Math.cos(z * 0.018) * 2.2;
    const detail = Math.sin((x + z) * 0.09) * 0.48 + Math.cos((x - z) * 0.071) * 0.35;
    const valley = Math.max(0, 5.2 - Math.hypot(x * 0.042, z * 0.042)) * -0.45;
    return broad + detail + valley - 1.6;
  }

  public get loadedChunkCount(): number { return this.chunks.size; }

  public dispose(): void {
    for (const chunk of this.chunks.values()) {
      this.scene.remove(chunk.mesh, chunk.decorations);
      chunk.mesh.geometry.dispose();
      this.disposeDecorations(chunk.decorations);
      this.physics.removeRigidBody(chunk.body);
    }
    this.chunks.clear();
    this.surface.dispose();
  }

  private createChunk(chunkX: number, chunkZ: number): TerrainChunk {
    const size = this.chunkSize;
    const half = size / 2;
    const vertexSide = this.segments + 1;
    const positions = new Float32Array(vertexSide * vertexSide * 3);
    const colors = new Float32Array(vertexSide * vertexSide * 3);
    const uvs = new Float32Array(vertexSide * vertexSide * 2);
    const cover = new Float32Array(vertexSide * vertexSide);
    // Three.js is filled row-major (z then x); Rapier's heightfield API expects
    // the same samples in column-major order (x then z).
    const physicsHeights = new Float32Array(vertexSide * vertexSide);
    const indices: number[] = [];
    const originX = chunkX * size;
    const originZ = chunkZ * size;
    for (let z = 0; z <= this.segments; z += 1) {
      for (let x = 0; x <= this.segments; x += 1) {
        const index = z * vertexSide + x;
        const worldX = originX + x / this.segments * size;
        const worldZ = originZ + z / this.segments * size;
        const height = this.sampleHeight(worldX, worldZ);
        physicsHeights[x * vertexSide + z] = height;
        positions[index * 3] = x / this.segments * size - half;
        positions[index * 3 + 1] = height;
        positions[index * 3 + 2] = z / this.segments * size - half;
        colors.set(this.terrainColor(worldX, worldZ, height), index * 3);
        uvs[index * 2] = worldX / TERRAIN_TILE_SIZE;
        uvs[index * 2 + 1] = worldZ / TERRAIN_TILE_SIZE;
        cover[index] = this.grassCoverage(worldX, worldZ, height);
      }
    }
    for (let z = 0; z < this.segments; z += 1) {
      for (let x = 0; x < this.segments; x += 1) {
        const a = z * vertexSide + x;
        indices.push(a, a + vertexSide, a + 1, a + 1, a + vertexSide, a + vertexSide + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setAttribute('grassCoverage', new THREE.BufferAttribute(cover, 1));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, this.surface.material);
    mesh.position.set(originX + half, 0, originZ + half);
    mesh.receiveShadow = true;
    mesh.name = `terrain:${chunkX}:${chunkZ}`;
    const body = this.physics.createRigidBody(this.rapier.RigidBodyDesc.fixed().setTranslation(originX + half, 0, originZ + half));
    const collider = this.rapier.ColliderDesc.heightfield(
      this.segments, this.segments, physicsHeights, { x: size, y: 1, z: size }, this.rapier.HeightFieldFlags.FIX_INTERNAL_EDGES,
    );
    collider.setFriction(1.2);
    this.physics.createCollider(collider, body);
    const decorations = this.createDecorations(chunkX, chunkZ, body);
    this.scene.add(mesh, decorations);
    return { mesh, decorations, body };
  }

  private createDecorations(chunkX: number, chunkZ: number, body: RAPIER.RigidBody): THREE.Group {
    const group = new THREE.Group();
    const random = new SeededRandom(hashCoordinates(STARTING_WORLD.seed, chunkX, chunkZ));
    const originX = chunkX * this.chunkSize;
    const originZ = chunkZ * this.chunkSize;
    for (let i = 0; i < 13; i += 1) {
      const x = originX + random.range(5, this.chunkSize - 5);
      const z = originZ + random.range(5, this.chunkSize - 5);
      // Preserve a clear village footprint and road to the east gate.
      if ((Math.abs(x) < 48 && Math.abs(z) < 42) || (x > 42 && x < 77 && Math.abs(z) < 4)) continue;
      const height = this.getHeight(x, z);
      const tree = new THREE.Group();
      const scale = random.range(0.65, 1.2);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * scale, 0.22 * scale, 2.2 * scale, 5), TREE_TRUNK);
      trunk.position.y = 1.1 * scale;
      const crown = new THREE.Mesh(new THREE.ConeGeometry(1.15 * scale, 3.4 * scale, 6), TREE_LEAVES);
      crown.position.y = 3.1 * scale;
      tree.add(trunk, crown);
      tree.position.set(x, height, z);
      tree.rotation.y = random.range(0, Math.PI * 2);
      trunk.castShadow = true;
      crown.castShadow = true;
      group.add(tree);
      const trunkCollider = this.rapier.ColliderDesc.cylinder(1.1 * scale, .2 * scale)
        .setTranslation(x - originX - this.chunkSize / 2, height + 1.1 * scale, z - originZ - this.chunkSize / 2);
      this.physics.createCollider(trunkCollider, body);
    }
    this.addGrassClumps(group, random, originX, originZ);
    return group;
  }

  private addGrassClumps(group: THREE.Group, random: SeededRandom, originX: number, originZ: number): void {
    const positions: number[] = [];
    const indices: number[] = [];
    for (let blade = 0; blade < 4; blade += 1) {
      const yaw = blade * 2.39996;
      const x = Math.cos(yaw);
      const z = Math.sin(yaw);
      const height = .19 + blade * .04;
      positions.push(
        x * .08 + z * .045, 0, z * .08 - x * .045, x * .08 - z * .045, 0, z * .08 + x * .045,
        x * .14, height * .45, z * .14, x * .24, height, z * .24,
      );
      const start = blade * 4;
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const capacity = 680;
    const grass = new THREE.InstancedMesh(geometry, MEADOW_GRASS, capacity);
    grass.name = 'Meadow grass clumps';
    const transform = new THREE.Object3D();
    let count = 0;
    for (let i = 0; i < capacity; i += 1) {
      const x = originX + random.range(0, this.chunkSize);
      const z = originZ + random.range(0, this.chunkSize);
      const height = this.getHeight(x, z);
      if (this.grassCoverage(x, z, height) < .7 || Math.hypot(x, z) < 7.5) continue;
      transform.position.set(x, height - .015, z);
      transform.rotation.y = random.range(0, Math.PI * 2);
      transform.scale.setScalar(random.range(.55, 1.45));
      transform.updateMatrix();
      grass.setMatrixAt(count, transform.matrix);
      grass.setColorAt(count, grassTints[random.integer(0, grassTints.length - 1)]);
      count += 1;
    }
    grass.count = count;
    grass.receiveShadow = true;
    group.add(grass);
  }

  private terrainColor(x: number, z: number, height: number): [number, number, number] {
    const patch = .13 * Math.sin(x * .22 + Math.cos(z * .29)) * Math.cos(z * .21);
    const moisture = THREE.MathUtils.smoothstep(height, -2.6, 2.5);
    return [.71 + patch + moisture * .18, .84 + patch, .67 + patch + (1 - moisture) * .11];
  }

  private grassCoverage(x: number, z: number, height: number): number {
    const mainRoad = Math.min(
      distanceToPath(x, z, -30, -6, 16, -6),
      distanceToPath(x, z, 16, -6, 41, 0),
      distanceToPath(x, z, 41, 0, 74, 4),
    );
    const lanes = Math.min(
      distanceToPath(x, z, -19, -20, -16, -6),
      distanceToPath(x, z, 0, -13, 0, 13),
      Math.abs(Math.hypot(x, z) - 5.9),
    );
    const edge = .25 * Math.sin(x * 1.13 + z * .37);
    const roadCover = THREE.MathUtils.smoothstep(mainRoad + edge, 1.6, 4.4);
    const laneCover = THREE.MathUtils.smoothstep(lanes + edge, .65, 2.5);
    return Math.min(roadCover, laneCover, 1 - .4 * THREE.MathUtils.smoothstep(height, 3.2, 5));
  }

  private disposeDecorations(group: THREE.Group): void {
    group.traverse((node) => {
      if (node instanceof THREE.Mesh) node.geometry.dispose();
      if (node instanceof THREE.InstancedMesh) node.dispose();
    });
  }
}
