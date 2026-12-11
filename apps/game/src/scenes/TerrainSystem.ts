import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { hashCoordinates, SeededRandom } from '@tyron/shared/random';
import { BlueprintWorld, loadBlueprintAssets } from '../world/BlueprintWorld';
import { CityDistricts } from '../world/CityDistricts';
import { cityCoreContains } from '../world/CityPlans';
import { tyronBlueprint } from '../world/TyronBlueprint';
import { nexusDistrictContains, streetEdgeDistance } from './NexusLayout';
import { createTerrainSurface, TERRAIN_TILE_SIZE } from './TerrainSurface';

interface TerrainChunk {
  mesh: THREE.Mesh;
  decorations: THREE.Group;
  body: RAPIER.RigidBody;
}

const MEADOW_GRASS = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide });
const grassTints = [0x5b8b44, 0x719d55, 0x477d59, 0x9fbc61].map((color) => new THREE.Color(color));

export class TerrainSystem {
  public readonly cities: CityDistricts;
  private readonly chunks = new Map<string, TerrainChunk>();
  private readonly chunkSize = tyronBlueprint.size;
  private readonly segments = 16;
  private readonly surface = createTerrainSurface();
  private readonly blueprint: BlueprintWorld;
  private streamRadius = 1;

  public constructor(
    private readonly scene: THREE.Scene,
    private readonly physics: RAPIER.World,
    private readonly rapier: typeof RAPIER,
    assets?: Awaited<ReturnType<typeof loadBlueprintAssets>>, items: string[] = [],
  ) {
    this.blueprint = new BlueprintWorld(physics, rapier, assets);
    this.cities = new CityDistricts(scene, physics, rapier, items);
  }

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
        this.cities.unmount(chunk.decorations);
        this.blueprint.disposeChunk(chunk.decorations);
        this.physics.removeRigidBody(chunk.body);
        this.chunks.delete(key);
      }
    }
  }

  public getHeight(_x: number, _z: number): number { return tyronBlueprint.floor; }
  public updateResidents(delta: number): void { this.blueprint.update(delta); }

  public get loadedChunkCount(): number { return this.chunks.size; }

  public dispose(): void {
    this.cities.dispose();
    for (const chunk of this.chunks.values()) {
      this.scene.remove(chunk.mesh, chunk.decorations);
      chunk.mesh.geometry.dispose();
      this.blueprint.disposeChunk(chunk.decorations);
      this.physics.removeRigidBody(chunk.body);
    }
    this.chunks.clear();
    this.surface.dispose();
    this.blueprint.dispose();
  }

  private createChunk(chunkX: number, chunkZ: number): TerrainChunk {
    const size = this.chunkSize;
    const half = size / 2;
    const vertexSide = this.segments + 1;
    const positions = new Float32Array(vertexSide * vertexSide * 3);
    const colors = new Float32Array(vertexSide * vertexSide * 3);
    const uvs = new Float32Array(vertexSide * vertexSide * 2);
    const cover = new Float32Array(vertexSide * vertexSide);
    const height = tyronBlueprint.floor;
    const physicsHeights = new Float32Array(vertexSide * vertexSide).fill(height);
    const indices: number[] = [];
    const originX = chunkX * size;
    const originZ = chunkZ * size;
    for (let z = 0; z <= this.segments; z += 1) {
      for (let x = 0; x <= this.segments; x += 1) {
        const index = z * vertexSide + x;
        const worldX = originX + x / this.segments * size;
        const worldZ = originZ + z / this.segments * size;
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
    const decorations = this.blueprint.buildChunk(chunkX, chunkZ, body);
    this.cities.mount(chunkX, chunkZ, decorations);
    const random = new SeededRandom(hashCoordinates(tyronBlueprint.map.world.seed, chunkX, chunkZ));
    this.addGrassClumps(decorations, random, originX, originZ);
    this.scene.add(mesh, decorations);
    return { mesh, decorations, body };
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
      if (tyronBlueprint.isPaved(x, z, .6) || cityCoreContains(x, z) || this.grassCoverage(x, z, height) < .7) continue;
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
    const edge = .25 * Math.sin(x * 1.13 + z * .37);
    const roadCover = nexusDistrictContains(x, z) ? THREE.MathUtils.smoothstep(streetEdgeDistance(x, z) + edge, -.4, 1.75) : 1;
    return Math.min(roadCover, 1 - .4 * THREE.MathUtils.smoothstep(height, 3.2, 5));
  }

}
