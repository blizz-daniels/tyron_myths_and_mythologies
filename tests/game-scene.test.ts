import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import type { InputManager } from '@tyron/engine/input/Input';
import { GameScene } from '../apps/game/src/scenes/GameScene';

describe('GameScene startup', () => {
  beforeAll(async () => { await RAPIER.init(); });

  it('constructs the playable scene and initial terrain physics', () => {
    const game = new GameScene();
    expect(game.terrain.loadedChunkCount).toBeGreaterThan(0);
    expect(game.world.count).toBeGreaterThan(1);
    const idleInput = {
      isDown: () => false,
      consumePressed: () => false,
      consumeMouseDelta: () => ({ x: 0, y: 0 }),
      consumeWheelDelta: () => 0,
    } as unknown as InputManager;
    expect(() => game.simulate(1 / 60, idleInput)).not.toThrow();
    expect(() => game.render(1 / 60, idleInput, { pixelScale: 2, renderDistance: 1, masterVolume: .7, cameraSensitivity: 1 })).not.toThrow();
    game.dispose();
  });
});
