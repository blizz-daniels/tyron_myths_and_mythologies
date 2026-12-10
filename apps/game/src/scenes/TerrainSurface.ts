import * as THREE from 'three';
import { hashCoordinates, SeededRandom } from '@tyron/shared/random';

export const TERRAIN_TILE_SIZE = 5;
const TEXTURE_SIZE = 128;

function noise(x: number, z: number, cells: number, seed: number): number {
  const u = x * cells / TEXTURE_SIZE;
  const v = z * cells / TEXTURE_SIZE;
  const i = Math.floor(u);
  const j = Math.floor(v);
  const blend = (t: number) => t * t * (3 - 2 * t);
  const a = blend(u - i);
  const b = blend(v - j);
  const sample = (column: number, row: number) => hashCoordinates(seed, column % cells, row % cells) / 0xffff_ffff;
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(sample(i, j), sample(i + 1, j), a),
    THREE.MathUtils.lerp(sample(i, j + 1), sample(i + 1, j + 1), a),
    b,
  );
}

function makeGroundPixels(): { grass: Uint8Array; soil: Uint8Array } {
  const channels = TEXTURE_SIZE * TEXTURE_SIZE * 4;
  const grass = new Uint8Array(channels);
  const soil = new Uint8Array(channels);
  const random = new SeededRandom(921_014);
  for (let z = 0; z < TEXTURE_SIZE; z += 1) {
    for (let x = 0; x < TEXTURE_SIZE; x += 1) {
      const i = (z * TEXTURE_SIZE + x) * 4;
      const mottling = 38 * noise(x, z, 4, 351) + 28 * noise(x, z, 19, 673);
      const grain = random.range(-15, 15);
      const moss = 18 * noise(x, z, 9, 913);
      grass.set([103 + mottling + grain, 127 + mottling * .92 + grain + moss, 68 + mottling * .52 + grain, 255], i);
      const grit = 36 * noise(x, z, 7, 647) + 24 * noise(x, z, 33, 407) + grain * .75;
      soil.set([149 + grit, 124 + grit, 92 + grit, 255], i);
    }
  }
  const blades = [[104, 133, 69], [135, 158, 78], [174, 185, 109], [110, 145, 86], [151, 173, 101]];
  for (let tuft = 0; tuft < 1_120; tuft += 1) {
    const x = random.integer(0, TEXTURE_SIZE - 1);
    const z = random.integer(0, TEXTURE_SIZE - 1);
    const length = random.integer(2, 6);
    const angle = random.range(0, Math.PI * 2);
    const color = blades[random.integer(0, blades.length - 1)];
    for (let pixel = 0; pixel < length; pixel += 1) {
      const column = (x + Math.round(Math.cos(angle) * pixel) + TEXTURE_SIZE) % TEXTURE_SIZE;
      const row = (z + Math.round(Math.sin(angle) * pixel) + TEXTURE_SIZE) % TEXTURE_SIZE;
      const i = (row * TEXTURE_SIZE + column) * 4;
      const strength = .35 + pixel / length * .55;
      for (let channel = 0; channel < 3; channel += 1) {
        grass[i + channel] = THREE.MathUtils.lerp(grass[i + channel], color[channel], strength);
      }
    }
  }
  return { grass, soil };
}

const pixels = makeGroundPixels();

function texture(data: Uint8Array, name: string): THREE.DataTexture {
  const map = new THREE.DataTexture(data, TEXTURE_SIZE, TEXTURE_SIZE);
  map.name = name;
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

export function createTerrainSurface(): { material: THREE.MeshStandardMaterial; dispose: () => void } {
  const grass = texture(pixels.grass, 'Tileable grass');
  const soil = texture(pixels.soil, 'Tileable path soil');
  const material = new THREE.MeshStandardMaterial({ map: grass, vertexColors: true, roughness: 1 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.soilMap = { value: soil };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float grassCoverage;\nvarying float vGrassCoverage;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrassCoverage = grassCoverage;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D soilMap;\nvarying float vGrassCoverage;')
      .replace('#include <map_fragment>', `
        vec3 grass = texture2D(map, vMapUv).rgb;
        vec3 soil = texture2D(soilMap, vMapUv).rgb;
        float coverage = smoothstep(0.0, 1.0, vGrassCoverage + (grass.g - 0.35) * 0.32);
        diffuseColor.rgb *= mix(soil, grass, coverage);
      `);
  };
  return {
    material,
    dispose: () => {
      material.dispose();
      grass.dispose();
      soil.dispose();
    },
  };
}
