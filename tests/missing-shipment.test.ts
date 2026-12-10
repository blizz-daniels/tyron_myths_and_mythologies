import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import type { InputManager } from '@tyron/engine/input/Input';
import { CHRONO_COMPASS, SHIPMENT_CRATE } from '../apps/game/src/gameplay/MissingShipment';
import { PLAYER_FOOT_OFFSET } from '../apps/game/src/gameplay/PlayerController';
import { GameScene } from '../apps/game/src/scenes/GameScene';
import { cargoLiftSite } from '../apps/game/src/scenes/NexusLayout';

const dt = 1 / 60;
const input = (pressed?: string, held?: string) => ({
  isDown: (action: string) => action === held,
  consumePressed: (action: string) => action === pressed,
}) as unknown as InputManager;
const idle = input();

function tick(game: GameScene, frames: number, controls = idle): void {
  for (let i = 0; i < frames; i += 1) game.simulate(dt, controls);
}

function at(game: GameScene, id: string, offset = new Vector3()): void {
  const interaction = game.village.interactables.find((target) => target.id === id)!;
  game.player.respawn(interaction.position.clone().add(offset));
  tick(game, 8);
}

function advanceUntil(game: GameScene, condition: () => boolean, limit: number): void {
  let frames = 0;
  while (!condition() && frames < limit) {
    game.simulate(dt, idle);
    frames += 1;
  }
  expect(condition()).toBe(true);
}

describe('The Missing Shipment', () => {
  beforeAll(async () => { await RAPIER.init(); });

  it('starts at the manifest and keeps the courier lead across a reload', () => {
    const original = new GameScene();
    try {
      expect(original.simulate(dt, idle).objective.description).toContain('Trading Post');
      at(original, 'east-courier', new Vector3(-.86, 0, 0));
      expect(original.simulate(dt, input('interact')).shipmentStage).toBe('manifest');
      at(original, 'trading:stock');
      expect(original.simulate(dt, input('interact')).shipmentStage).toBe('courier');
      expect(original.snapshot().collectedItems).not.toContain(SHIPMENT_CRATE);
      const restored = new GameScene(original.snapshot());
      try {
        expect(restored.simulate(dt, idle).shipmentStage).toBe('courier');
        at(restored, 'east-courier', new Vector3(-.86, 0, 0));
        const report = restored.simulate(dt, input('interact'));
        expect(report.shipmentStage).toBe('recover');
        expect(report.interactionMessage).toContain('green');
      } finally {
        restored.dispose();
      }
    } finally {
      original.dispose();
    }
  });

  it('requires Freeze Time at the landing and restores a recovered shipment and recorded echoes', () => {
    const game = new GameScene({
      version: 1, position: { x: 68, y: 2, z: 8.2 }, health: 100, stamina: 100,
      collectedItems: [], questProgress: { shipment: 'recover' }, savedAt: '2026-12-10T00:00:00Z',
    });
    try {
      const lift = game.village.cargoLift;
      const approach = lift.group.localToWorld(new Vector3(0, 0, 4.05));
      approach.y = game.terrain.getHeight(approach.x, approach.z) + PLAYER_FOOT_OFFSET + .06;
      game.player.respawn(approach);
      game.camera.yaw = cargoLiftSite.yaw;
      tick(game, 12);
      tick(game, 51, input(undefined, 'forward'));
      expect(lift.canReach(game.player.position)).toBe(true);
      expect(game.simulate(dt, input('interact')).shipmentStage).toBe('recover');

      advanceUntil(game, () => !lift.atLanding, 420);
      tick(game, 1, input('freezeTime'));
      tick(game, 25);
      expect(lift.pickupStatus).toBe('out-of-line');
      expect(game.simulate(dt, input('interact')).interactionMessage).toMatch(/out of reach/i);

      advanceUntil(game, () => game.player.freezeCooldown === 0, 720);
      advanceUntil(game, () => !lift.atLanding, 420);
      advanceUntil(game, () => lift.atLanding, 420);
      tick(game, 1, input('freezeTime'));
      tick(game, 27);
      expect(lift.pickupStatus).toBe('ready');
      expect(game.simulate(dt, idle).liftCue).toMatch(/press F/i);
      const recovered = game.simulate(dt, input('interact'));
      expect(recovered.shipmentStage).toBe('deliver');
      expect(game.snapshot().collectedItems).toContain(SHIPMENT_CRATE);
      expect(lift.group.getObjectByName('Atelier shipment crate')?.visible).toBe(false);

      const restored = new GameScene(game.snapshot());
      try {
        expect(restored.village.cargoLift.group.getObjectByName('Atelier shipment crate')?.visible).toBe(false);
        at(restored, 'atelier-keeper', new Vector3(.86, 0, 0));
        const delivery = restored.simulate(dt, input('interact'));
        expect(delivery.shipmentStage).toBe('complete');
        expect(delivery.compass?.recorded).toBe(0);
        expect(restored.snapshot().collectedItems).toContain(CHRONO_COMPASS);
        expect(restored.snapshot().collectedItems).not.toContain(SHIPMENT_CRATE);

        expect(restored.simulate(dt, input('compass')).compassScanned).toBe(true);
        const echo = restored.village.interactables.find((entry) => entry.id === 'echo:north-lane')!;
        const distant = restored.village.interactables.find((entry) => entry.id === 'echo:east-road')!;
        expect(echo.available?.(echo.position)).toBe(true);
        expect(distant.available?.(distant.position)).toBe(false);
        at(restored, echo.id);
        expect(restored.simulate(dt, input('interact')).compass?.recorded).toBe(1);

        const completed = new GameScene(restored.snapshot());
        try {
          expect(completed.simulate(dt, idle).compass?.recorded).toBe(1);
          expect(completed.snapshot().collectedItems).toContain(CHRONO_COMPASS);
          at(completed, distant.id);
          expect(completed.simulate(dt, input('compass')).compassScanned).toBe(true);
          expect(completed.simulate(dt, input('interact')).compass?.recorded).toBe(2);
          at(completed, 'echo:shrine');
          const allEchoes = completed.simulate(dt, input('interact'));
          expect(allEchoes.compass?.recorded).toBe(3);
          expect(allEchoes.objective.description).toMatch(/all three time echoes/i);
        } finally {
          completed.dispose();
        }
      } finally {
        restored.dispose();
      }
    } finally {
      game.dispose();
    }
  }, 15_000);
});
