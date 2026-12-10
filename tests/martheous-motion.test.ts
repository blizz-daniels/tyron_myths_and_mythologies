import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CapeCloth } from '../apps/game/src/gameplay/CapeCloth';
import { FootfallClock, type Gait } from '../apps/game/src/gameplay/FootfallClock';

describe('Martheous locomotion', () => {
  it('alternates planted feet, quickens at a sprint, and keeps the support foot on a gait change', () => {
    const collect = (gait: Gait, speedRatio: number) => {
      const clock = new FootfallClock();
      return Array.from({ length: 120 }, (_, frame) => ({ frame, step: clock.advance(gait, 1 / 60, speedRatio) }))
        .filter(({ step }) => step !== undefined);
    };
    const jog = collect('jog', 1);
    const sprint = collect('sprint', 1);
    expect(jog.map(({ step }) => step?.foot)).toEqual(['left', 'right', 'left', 'right', 'left']);
    expect(sprint.length).toBeGreaterThan(jog.length);
    expect(collect('jog', .5).length).toBeLessThan(jog.length);
    expect(jog[1].frame - jog[0].frame).toBeGreaterThan(25);

    const clock = new FootfallClock();
    const first = Array.from({ length: 14 }, () => clock.advance('jog', 1 / 60, 1)).filter(Boolean);
    const afterSwitch = Array.from({ length: 24 }, () => clock.advance('sprint', 1 / 60, 1)).filter(Boolean);
    expect(first.map((step) => step?.foot)).toEqual(['left']);
    expect(afterSwitch[0]?.foot).toBe('right');
  });

  it('keeps simulated cape vertices clear of the animated back during movement and turns', async () => {
    const bytes = new Uint8Array(await readFile('public/assets/nexus-characters/martheous.glb'));
    const asset = await new GLTFLoader().parseAsync(bytes.buffer, '');
    const preview: THREE.Object3D[] = [];
    asset.scene.traverse((object) => { if (object.userData.capePreview) preview.push(object); });
    expect(preview).toHaveLength(2);
    const rig = new THREE.Group();
    rig.scale.setScalar(.94);
    rig.add(asset.scene);
    rig.updateMatrixWorld(true);
    const chest = asset.scene.getObjectByName('spine_03')!;
    const restToChest = chest.matrixWorld.clone().invert().multiply(rig.matrixWorld);
    const cape = CapeCloth.attach(rig, asset.scene)!;
    const mixer = new THREE.AnimationMixer(asset.scene);
    const vertex = new THREE.Vector3();
    const positions = cape.mesh.geometry.getAttribute('position');
    const uv = cape.mesh.geometry.getAttribute('uv');
    let inspected = 0;
    try {
      for (const name of ['idle', 'sprint', 'heavy', 'roll']) {
        const clip = asset.animations.find((item) => item.name === name)!;
        const action = mixer.clipAction(clip).reset().play();
        for (let frame = 0; frame < 42; frame += 1) {
          mixer.update(1 / 60);
          rig.position.x += Math.sin(rig.rotation.y) * .09;
          rig.position.z += Math.cos(rig.rotation.y) * .09;
          if (frame === 17) rig.rotation.y += Math.PI / 2;
          if (frame === 31) rig.rotation.y += Math.PI;
          cape.update(1 / 60);
          const toRest = rig.matrixWorld.clone().invert().multiply(chest.matrixWorld).multiply(restToChest).invert();
          let closest = -Infinity;
          for (let i = 0; i < positions.count; i += 1) {
            if (uv.getY(i) === 1) continue;
            vertex.fromBufferAttribute(positions, i).applyMatrix4(toRest);
            const radius = (vertex.x / .244) ** 2 + ((vertex.y - 1.355) / .218) ** 2;
            if (radius >= .8) continue;
            const back = -.026 - .147 * Math.sqrt(1 - radius);
            closest = Math.max(closest, vertex.z - back);
            inspected += 1;
          }
          expect(closest, `${name} frame ${frame}`).toBeLessThan(.01);
        }
        action.stop();
      }
      expect(inspected).toBeGreaterThan(300);
    } finally {
      cape.dispose();
    }
  });
});
