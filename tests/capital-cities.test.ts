import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import type { InputManager } from '@tyron/engine/input/Input';
import { PLAYER_FOOT_OFFSET } from '../apps/game/src/gameplay/PlayerController';
import { GameScene } from '../apps/game/src/scenes/GameScene';
import { arrival, cityAt, cityLots, cityOrder, cityPlans, type CityId } from '../apps/game/src/world/CityPlans';
import { tyronBlueprint } from '../apps/game/src/world/TyronBlueprint';

const delta = 1 / 60;
const idle = { isDown: () => false, consumePressed: () => false } as unknown as InputManager;

function approach(game: GameScene, position: Vector3): void {
  game.player.relocate(position);
  for (let i = 0; i < 5; i += 1) game.simulate(delta, idle);
}

function interact(game: GameScene) {
  const input = { ...idle, consumePressed: (action: string) => action === 'interact' } as unknown as InputManager;
  return game.simulate(delta, input);
}

function enterHall(game: GameScene, id: CityId): void {
  const [lot] = cityLots(id);
  const entrance = game.terrain.cities.interactions.find(({ id }) => id === `door:${lot.id}`)!;
  expect(entrance).toBeDefined();
  const forward = new Vector3(Math.sin(lot.yaw), 0, Math.cos(lot.yaw));
  const outside = entrance.position.clone().addScaledVector(forward, 1.5);
  outside.y = tyronBlueprint.floor + PLAYER_FOOT_OFFSET + .06;
  approach(game, outside);
  expect(interact(game).interaction).toBe(`Open ${lot.name}`);
  for (let i = 0; i < 32; i += 1) game.simulate(delta, idle);
  game.camera.yaw = lot.yaw;
  const walk = { ...idle, isDown: (action: string) => action === 'forward' } as unknown as InputManager;
  for (let i = 0; i < 54; i += 1) game.simulate(delta, walk);
  expect(game.terrain.cities.roomAt(game.player.position)?.id).toBe(lot.id);
}

describe('Capital city journeys', () => {
  beforeAll(async () => { await RAPIER.init(); });

  it('streams a working district on arrival and lets the player open and walk into all four halls', () => {
    const game = new GameScene();
    try {
      for (const city of cityOrder) {
        game.travel(city);
        const { x, z } = game.player.position;
        expect(cityAt(x, z)).toBe(city);
        expect(tyronBlueprint.isPaved(x, z)).toBe(true);
        expect(game.scene.getObjectByName(cityPlans[city].district)).toBeDefined();
        expect(game.scene.getObjectByName(cityPlans[city].second.name)).toBeDefined();
        expect(game.terrain.cities.interactions.find(({ id }) => id === `${city}:resident`)).toBeDefined();
        expect(game.simulate(delta, idle).objective.title).toBe('Capital Ledger');
        enterHall(game, city);
      }
      game.travel('nexus');
      expect(game.scene.getObjectByName(cityPlans.tharun.district)).toBeDefined();
      expect(game.scene.getObjectByName(cityPlans.vareth.district)?.name).toBeUndefined();
      const [x, z] = arrival('nexus').position;
      expect(game.player.position.x).toBeCloseTo(x);
      expect(game.player.position.z).toBeCloseTo(z);
    } finally { game.dispose(); }
  }, 30_000);

  it('keeps travel from healing the player and persists each city service through a save', () => {
    const game = new GameScene();
    const useService = (city: CityId) => {
      game.travel(city);
      const service = game.terrain.cities.interactions.find(({ id }) => id === `${city}:service`)!;
      approach(game, service.position.clone());
      return interact(game).interactionMessage;
    };
    try {
      game.player.takeDamage(23);
      game.player.stamina = 73;
      game.travel('eldran');
      expect(game.player.health).toBe(77);
      expect(game.player.stamina).toBe(73);
      expect(useService('melsor')).toContain('Council Hall');
      for (const city of cityOrder) {
        expect(useService(city)).toBe(cityPlans[city].success);
        expect(useService(city)).toBe(cityPlans[city].reminder);
      }
      const snapshot = game.snapshot();
      for (const city of cityOrder) expect(snapshot.collectedItems.filter((item) => item === cityPlans[city].reward)).toHaveLength(1);
      const restored = new GameScene(snapshot);
      try {
        expect(restored.mapState().completed).toEqual([...cityOrder]);
        expect(restored.simulate(delta, idle).objective.description).toContain('All four cities');
      } finally { restored.dispose(); }
    } finally { game.dispose(); }
  }, 30_000);
});
