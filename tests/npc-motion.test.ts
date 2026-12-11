import { readFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { AnimationMixer, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { InputManager } from '@tyron/engine/input/Input';
import { GameScene } from '../apps/game/src/scenes/GameScene';

const idle = { isDown: () => false, consumePressed: () => false } as unknown as InputManager;
const speak = { ...idle, consumePressed: (action: string) => action === 'interact' } as unknown as InputManager;
const delta = 1 / 60;

describe('Capital resident animation', () => {
  beforeAll(async () => { await RAPIER.init(); });

  it('advances a civilian skeleton through the bundled in-place walk', async () => {
    const bytes = new Uint8Array(await readFile('public/assets/nexus-characters/worker.glb'));
    const asset = await new GLTFLoader().parseAsync(bytes.buffer, '');
    const walk = asset.animations.find(({ name }) => name === 'walk')!;
    expect(asset.animations.some(({ name }) => name === 'idle-alt')).toBe(true);
    expect(walk.tracks.some(({ name }) => name === 'root.position')).toBe(false);
    const foot = asset.scene.getObjectByName('foot_l')!;
    const mixer = new AnimationMixer(asset.scene);
    mixer.clipAction(walk).play();
    mixer.update(0);
    const before = foot.getWorldPosition(new Vector3());
    mixer.update(walk.duration * .31);
    expect(foot.getWorldPosition(new Vector3()).distanceTo(before)).toBeGreaterThan(.04);
  });

  it('moves the conversation prompt with a courier and pauses the route while you speak', () => {
    const game = new GameScene();
    const tick = (frames: number) => {
      for (let i = 0; i < frames; i += 1) game.simulate(delta, idle);
    };
    const courier = game.terrain.cities.interactions.find(({ id }) => id === 'capital-courier')!;
    const model = game.scene.getObjectByName('Courier Mira')!;
    try {
      const start = courier.position.clone();
      tick(100);
      const stopped = courier.position.clone();
      expect(stopped.distanceTo(start)).toBeGreaterThan(1);
      expect(model.position.x).toBeCloseTo(stopped.x);
      expect(model.position.z).toBeCloseTo(stopped.z);

      game.player.relocate(stopped.clone().add(new Vector3(0, 0, 1.4)));
      expect(game.simulate(delta, speak).interactionMessage).toBe(courier.message);
      const duringConversation = courier.position.clone();
      tick(80);
      expect(courier.position.distanceTo(duringConversation)).toBeLessThan(.001);

      game.player.relocate(new Vector3(20, 1, 54));
      tick(100);
      expect(courier.position.distanceTo(stopped)).toBeGreaterThan(1);

      game.travel('vareth');
      const patrol = game.terrain.cities.interactions.find(({ id }) => id === 'vareth:patrol')!;
      const patrolStart = patrol.position.clone();
      tick(70);
      expect(patrol.position.distanceTo(patrolStart)).toBeGreaterThan(.5);
    } finally { game.dispose(); }
  }, 15_000);
});
