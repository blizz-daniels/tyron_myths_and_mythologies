import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import type { InputManager } from '@tyron/engine/input/Input';
import { DEFAULT_SETTINGS } from '@tyron/shared/types';
import { bladeMoves, freezeTime, SCRAP_CREATURE_HEALTH } from '../apps/game/src/gameplay/CombatMoves';
import { PLAYER_FOOT_OFFSET } from '../apps/game/src/gameplay/PlayerController';
import { GameScene } from '../apps/game/src/scenes/GameScene';
import { GROUND_FLOOR, UPPER_FLOOR } from '../apps/game/src/scenes/NexusBuildings';
import { townLots } from '../apps/game/src/scenes/NexusLayout';

const frame = 1 / 60;
const idle = {
  isDown: () => false,
  consumePressed: () => false,
  consumeMouseDelta: () => ({ x: 0, y: 0 }),
  consumeWheelDelta: () => 0,
} as unknown as InputManager;

function placePlayer(game: GameScene, x: number, z: number): void {
  game.player.respawn(new Vector3(x, game.terrain.getHeight(x, z) + PLAYER_FOOT_OFFSET + .06, z));
  for (let step = 0; step < 10; step += 1) game.simulate(frame, idle);
}

function move(game: GameScene, yaw: number, options: { sprint?: boolean; dodge?: boolean; frames?: number } = {}): Vector3[] {
  game.camera.yaw = yaw;
  let dodge = options.dodge ?? false;
  const input = {
    isDown: (action: string) => action === 'forward' || (action === 'sprint' && options.sprint),
    consumePressed: (action: string) => {
      if (action !== 'dodge' || !dodge) return false;
      dodge = false;
      return true;
    },
  } as unknown as InputManager;
  const path: Vector3[] = [];
  for (let step = 0; step < (options.frames ?? 85); step += 1) {
    game.simulate(frame, input);
    path.push(game.player.position);
  }
  return path;
}

describe('GameScene startup', () => {
  beforeAll(async () => { await RAPIER.init(); });

  it('constructs the playable scene and initial terrain physics', () => {
    const game = new GameScene();
    expect(game.terrain.loadedChunkCount).toBeGreaterThan(0);
    expect(game.world.count).toBeGreaterThan(1);
    expect(() => game.simulate(frame, idle)).not.toThrow();
    expect(() => game.render(frame, idle, DEFAULT_SETTINGS)).not.toThrow();
    game.dispose();
  });

  it('shows and activates each resident through the interaction input', () => {
    const game = new GameScene();
    const input = {
      isDown: () => false,
      consumePressed: (action: string) => action === 'interact',
    } as unknown as InputManager;

    try {
      for (const id of ['guide', 'worker', 'villager', 'mechanic', 'merchant', 'guard']) {
        const resident = game.village.interactables.find((target) => target.id === id);
        expect(resident).toBeDefined();
        game.player.respawn(resident!.position.clone().add({ x: -.8, y: 0, z: 0 }));
        const state = game.simulate(1 / 60, input);
        expect(state.interaction).toBe(resident!.label);
        expect(state.interactionMessage).toBe(resident!.message);
        expect(state.questStage).toBe(1);
      }
    } finally {
      game.dispose();
    }
  });

  it('activates the landmark interactions from their approaches', () => {
    const game = new GameScene();
    const input = {
      isDown: () => false,
      consumePressed: (action: string) => action === 'interact',
    } as unknown as InputManager;

    try {
      for (const id of ['lane-well', 'square-board', 'workshop', 'shrine']) {
        const landmark = game.village.interactables.find((target) => target.id === id);
        expect(landmark).toBeDefined();
        const approach = landmark!.position.clone();
        if (id === 'shrine') approach.z -= 5.8;
        game.player.respawn(approach);
        const state = game.simulate(1 / 60, input);
        expect(state.interaction).toBe(landmark!.label);
        expect(state.interactionMessage).toBe(landmark!.message);
        expect(state.questStage).toBe(0);
      }
    } finally {
      game.dispose();
    }
  });

  it('blocks sprinting and dodging into structures while keeping the gate and shrine stairs traversable', () => {
    const game = new GameScene();
    try {
      placePlayer(game, -34, -31);
      move(game, 0, { sprint: true });
      expect(game.player.position.z).toBeCloseTo(-34.25, 0);

      placePlayer(game, 38, 14);
      move(game, -Math.PI / 2, { sprint: true, dodge: true });
      expect(game.player.position.x).toBeLessThan(40.4);
      expect(game.player.stamina).toBeLessThan(78);

      const home = game.village.group.getObjectByName('Lantern Lane Cottage')!;
      const approach = new Vector3(0, 0, 5.4).applyQuaternion(home.quaternion).add(home.position);
      placePlayer(game, approach.x, approach.z);
      move(game, home.rotation.y, { dodge: true });
      expect(home.worldToLocal(game.player.position).z).toBeGreaterThan(2.98);

      placePlayer(game, 38, 0);
      move(game, -Math.PI / 2, { sprint: true });
      expect(game.player.position.x).toBeGreaterThan(47);

      placePlayer(game, 0, 7.25);
      move(game, 0);
      expect(game.player.position.z).toBeLessThan(4);
      expect(game.player.position.y).toBeGreaterThan(game.terrain.getHeight(0, 0) + PLAYER_FOOT_OFFSET + 1.55);
    } finally {
      game.dispose();
    }
  });

  it('opens every shop and cottage door on F, admits the player, and closes from inside', () => {
    const game = new GameScene();
    const interact = { ...idle, consumePressed: (action: string) => action === 'interact' } as unknown as InputManager;
    const forward = { ...idle, isDown: (action: string) => action === 'forward' } as unknown as InputManager;
    const run = (count: number, input: InputManager = idle) => {
      for (let step = 0; step < count; step += 1) game.simulate(frame, input);
    };
    try {
      for (const lot of townLots) {
        const building = game.village.group.getObjectByName(lot.name)!;
        const approach = building.localToWorld(new Vector3(0, 0, lot.depth / 2 + 1.39));
        placePlayer(game, approach.x, approach.z);
        game.camera.yaw = lot.yaw;
        run(37, forward);
        expect(game.village.roomAt(game.player.position), lot.name).toBeUndefined();
        expect(game.simulate(frame, interact).interaction).toBe(`Close ${lot.name}`);
        run(39);
        run(30, forward);
        expect(game.village.roomAt(game.player.position)?.name).toBe(lot.name);

        if (lot.id === 'provisioner') {
          const threshold = building.localToWorld(new Vector3(0, GROUND_FLOOR + PLAYER_FOOT_OFFSET + .05, lot.depth / 2 - .48));
          game.player.respawn(threshold);
          expect(game.simulate(frame, interact).interactionMessage).toMatch(/step clear of the doorway/i);
        }
        const inside = building.localToWorld(new Vector3(0, GROUND_FLOOR + PLAYER_FOOT_OFFSET + .05, lot.depth / 2 - 1.99));
        game.player.respawn(inside);
        run(10);
        expect(game.simulate(frame, interact).interaction).toBe(`Open ${lot.name}`);
        run(36);
        game.camera.yaw = lot.yaw + Math.PI;
        run(40, forward);
        expect(game.village.roomAt(game.player.position)?.name).toBe(lot.name);
      }
    } finally {
      game.dispose();
    }
  });

  it('walks upstairs, keeps upstairs points off the ground floor, and rests at a bed', () => {
    const game = new GameScene();
    const interact = { ...idle, consumePressed: (action: string) => action === 'interact' } as unknown as InputManager;
    const lot = townLots.find(({ id }) => id === 'trading')!;
    const shop = game.village.group.getObjectByName(lot.name)!;
    try {
      const foot = shop.localToWorld(new Vector3(lot.width / 2 - 1.36, GROUND_FLOOR + PLAYER_FOOT_OFFSET + .05, lot.depth / 2 - 1.08));
      game.player.respawn(foot);
      for (let step = 0; step < 10; step += 1) game.simulate(frame, idle);
      move(game, lot.yaw, { frames: 124 });
      const upstairs = game.village.roomAt(game.player.position);
      expect(upstairs?.name).toBe('Nexus Trading Post · Upstairs');
      expect(upstairs?.floor).toBeCloseTo(shop.position.y + UPPER_FLOOR);
      move(game, lot.yaw + Math.PI / 2, { frames: 18 });
      expect(game.village.roomAt(game.player.position)?.name).toBe(upstairs?.name);
      expect(shop.worldToLocal(game.player.position).x).toBeLessThan(2.1);

      const note = game.village.interactables.find((target) => target.id === 'trading:upstairs-note')!;
      const below = note.position.clone().add(new Vector3(0, GROUND_FLOOR - UPPER_FLOOR, 0));
      expect(game.village.nearest(below)?.id).not.toBe(note.id);
      game.player.respawn(note.position);
      expect(game.simulate(frame, interact).interactionMessage).toBe(note.message);

      const bed = game.village.interactables.find((target) => target.id === 'trading:bed')!;
      game.player.respawn(bed.position);
      game.player.health = 40;
      game.player.stamina = 35;
      const rest = game.simulate(frame, interact);
      expect(rest.interaction).toBe('Rest on the bed');
      expect(rest.health).toBe(100);
      expect(rest.stamina).toBe(100);
    } finally {
      game.dispose();
    }
  });

  it('blocks the player at a resident and holds the camera on the player side of the wall', () => {
    const game = new GameScene();
    try {
      placePlayer(game, -13, -5);
      const path = move(game, -Math.PI / 2);
      const closestDistance = Math.min(...path.map(({ x, z }) => Math.hypot(x + 10, z + 5)));
      expect(closestDistance).toBeGreaterThan(.71);
      expect(closestDistance).toBeLessThan(.85);

      placePlayer(game, -39.75, 4);
      game.camera.yaw = -Math.PI / 2;
      game.render(frame, idle, DEFAULT_SETTINGS);
      expect(game.camera.camera.position.x).toBeGreaterThan(-40.4);
      expect(game.camera.camera.position.x).toBeLessThan(-39.85);
    } finally {
      game.dispose();
    }
  });

  it('matches physical ground to the sampled terrain at both sides of a chunk seam', () => {
    const game = new GameScene();
    try {
      game.simulate(frame, idle);
      for (const [x, z] of [[-.03, 18.7], [.03, 18.7], [-17.6, -9.14], [28.6, -20.2]]) {
        const ray = new RAPIER.Ray({ x, y: 4, z }, { x: 0, y: -1, z: 0 });
        const hit = game.physics.castRay(ray, 20, true, undefined, undefined, undefined, undefined,
          (collider) => collider.shapeType() === RAPIER.ShapeType.HeightField);
        expect(hit).not.toBeNull();
        expect(4 - hit!.timeOfImpact).toBeCloseTo(game.terrain.getHeight(x, z), 4);
      }
    } finally {
      game.dispose();
    }
  });

  it('moves a save inside a wall to clear ground and restores its vitals', () => {
    const game = new GameScene({
      version: 1, position: { x: -34, y: 0, z: -36 },
      health: 65, stamina: 43, collectedItems: [], savedAt: '2026-12-09T00:00:00Z',
    });
    try {
      expect(Math.abs(game.player.position.z + 36)).toBeGreaterThan(1.75);
      expect(game.player.health).toBe(65);
      expect(game.player.stamina).toBe(43);
    } finally {
      game.dispose();
    }
  });

  it('emits grass footfalls while travelling and falls silent when idle or blocked', () => {
    const game = new GameScene();
    const forward = { ...idle, isDown: (action: string) => action === 'forward' } as unknown as InputManager;
    try {
      placePlayer(game, 24, 8);
      game.camera.yaw = 0;
      const planting = Array.from({ length: 65 }, () => game.simulate(frame, forward).footstep).filter(Boolean);
      expect(planting.map((step) => step?.foot)).toEqual(['left', 'right', 'left']);
      expect(planting.every((step) => step?.surface === 'grass')).toBe(true);
      for (let step = 0; step < 40; step += 1) expect(game.simulate(frame, idle).footstep).toBeUndefined();

      placePlayer(game, 38, 14);
      game.camera.yaw = -Math.PI / 2;
      for (let step = 0; step < 65; step += 1) game.simulate(frame, forward);
      expect(game.player.position.x).toBeLessThan(40.4);
      for (let step = 0; step < 40; step += 1) expect(game.simulate(frame, forward).footstep).toBeUndefined();
    } finally {
      game.dispose();
    }
  });

  it('releases directional Timeblade attacks once and freezes enemy retaliation during the special', () => {
    const game = new GameScene();
    const use = (action: string, frames: number) => {
      let pressed = true;
      const input = {
        ...idle,
        consumePressed: (key: string) => {
          if (!pressed || key !== action) return false;
          pressed = false;
          return true;
        },
      } as unknown as InputManager;
      return Array.from({ length: frames }, () => game.simulate(frame, input)).flatMap((state) => state.releasedMove ?? []);
    };
    try {
      placePlayer(game, 54.5, 7);
      expect(use('freezeTime', 53)).toEqual(['freeze']);
      expect(game.scene.getObjectByName('Freeze Time field')).toBeDefined();
      expect(game.village.isEnemyFrozen).toBe(true);
      expect(game.player.freezeCooldown).toBeGreaterThan(freezeTime.cooldown - 1);
      expect(use('freezeTime', 12)).toEqual([]);

      placePlayer(game, 55.12, 7);
      expect(game.player.health).toBe(100);
      game.camera.yaw = Math.PI / 2;
      expect(use('attack', 26)).toEqual(['attack']);
      expect(game.village.enemyHealth).toBe(SCRAP_CREATURE_HEALTH);
      game.camera.yaw = -Math.PI / 2;
      expect(use('attack', 26)).toEqual(['attack']);
      expect(game.village.enemyHealth).toBe(SCRAP_CREATURE_HEALTH - bladeMoves.attack.damage);
      expect(use('heavyAttack', 55)).toEqual(['heavy']);
      expect(game.village.enemyHealth).toBe(0);
      expect(game.player.health).toBe(100);
      expect(game.snapshot().collectedItems).toContain('developer_test:scrap-core');
    } finally {
      game.dispose();
    }
  });
});
