import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { GameScene } from '../apps/game/src/scenes/GameScene';
import { cargoLiftSite, nexusPoint } from '../apps/game/src/scenes/NexusLayout';
import { corners } from '../apps/game/src/world/BlueprintLayout';
import { cityAt } from '../apps/game/src/world/CityPlans';
import { TYRON_WORLD_ID, tyronBlueprint } from '../apps/game/src/world/TyronBlueprint';

describe('Tyron capital blueprint', () => {
  beforeAll(async () => { await RAPIER.init(); });

  it('connects the plaza, every city, each gate, and the building entrances', () => {
    expect(tyronBlueprint.issues).toEqual([]);
    expect(tyronBlueprint.map.perimeter.internalWalls).toBe(false);
    expect(tyronBlueprint.walls.filter(({ kind }) => kind === 'gate')).toHaveLength(8);
    expect(tyronBlueprint.plots.length).toBeLessThan(449);
    expect(tyronBlueprint.plots.some(({ city, asset }) => city === 'shared' && asset === 'shrine')).toBe(true);
    expect(tyronBlueprint.navigation.indices.length).toBeGreaterThan(tyronBlueprint.plots.length * 3);
  });

  it('keeps neighboring city centers and perimeter gates within walking distance', () => {
    const { cities, centralPlaza, perimeter, world } = tyronBlueprint.map;
    expect(world.width).toBe(900);
    expect(world.length).toBe(900);
    expect(cityAt(cargoLiftSite.x, cargoLiftSite.z)).toBeUndefined();
    for (const { id, center: [x, z] } of cities) {
      const neighbors = cities.filter((city) => city.id !== id).map(({ center: [cx, cz] }) => Math.hypot(x - cx, z - cz));
      expect(Math.min(...neighbors)).toBeLessThan(330);
      expect(Math.hypot(x - centralPlaza.center[0], z - centralPlaza.center[1])).toBeLessThan(230);
      expect(Math.min(...perimeter.gates.map(({ center: [gx, gz] }) => Math.hypot(x - gx, z - gz)))).toBeLessThan(170);
      expect(tyronBlueprint.isPaved(44, z)).toBe(true);
      expect(tyronBlueprint.isPaved(x, 44)).toBe(true);
    }
    for (const { box } of tyronBlueprint.plots) {
      for (const [x, z] of corners(box)) {
        expect(perimeter.vertices.every(([ax, az], i, vertices) => {
          const [bx, bz] = vertices[(i + 1) % vertices.length];
          return ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / Math.hypot(bx - ax, bz - az) > perimeter.thickness / 2;
        })).toBe(true);
      }
    }
  });

  it('streams a city, respawns its inhabitants and foliage deterministically, and unloads old chunks', () => {
    const game = new GameScene();
    const city = tyronBlueprint.map.cities[0];
    const [x, z] = city.center;
    const size = tyronBlueprint.size;
    const cx = Math.floor(x / size), cz = Math.floor(z / size);
    const name = `Tyron world ${cx}:${cz}`;
    const plots = tyronBlueprint.plots.filter(({ box }) => (
      Math.floor(box.center[0] / size) === cx && Math.floor(box.center[1] / size) === cz
    ));
    try {
      const location = new Vector3(x, 1, z);
      game.terrain.update(location);
      expect(game.terrain.loadedChunkCount).toBe(9);
      const chunk = game.scene.getObjectByName(name)!;
      expect(chunk.getObjectByName(`${city.id}_spawn`)).toBeDefined();
      expect(plots.length).toBeGreaterThan(0);
      for (const { id, asset } of plots) {
        expect(chunk.children.filter((child) => child.name === id)).toHaveLength(1);
        expect(chunk.getObjectByName(id)?.userData.placeholder).toBe(tyronBlueprint.buildings[asset].model);
      }
      const nearby = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((z) => [cx + x, cz + z] as const));
      const plantChunk = nearby.find(([x, z]) => tyronBlueprint.plantsInChunk(x, z).length > 0);
      expect(plantChunk).toBeDefined();
      const plants = tyronBlueprint.plantsInChunk(...plantChunk!);
      expect(plants.length).toBeGreaterThan(0);
      expect(tyronBlueprint.plantsInChunk(...plantChunk!)).toEqual(plants);
      expect(plants.every(({ point }) => !tyronBlueprint.isPaved(...point, 1.5))).toBe(true);
      game.terrain.update(new Vector3(0, 1, 20));
      expect(game.scene.getObjectByName(name)).toBeUndefined();
      game.terrain.update(location);
      expect(game.scene.getObjectByName(name)).toBeDefined();
    } finally {
      game.dispose();
    }
  });

  it('translates prototype saves once and reopens new saves at the same coordinates', () => {
    const legacy = { x: -16, y: 1, z: -7 };
    const migrated = new GameScene({
      version: 1, position: legacy, health: 65, stamina: 43, collectedItems: [], savedAt: '2026-12-09T00:00:00Z',
    });
    const saved = migrated.snapshot();
    migrated.dispose();
    expect(saved.world).toBe(TYRON_WORLD_ID);
    expect(saved.position).toMatchObject(nexusPoint(legacy.x, legacy.z));
    const restored = new GameScene(saved);
    try {
      expect(restored.snapshot().position).toEqual(saved.position);
      expect(restored.player.health).toBe(65);
    } finally {
      restored.dispose();
    }
  });

  it('moves original capital saves with their city, Lantern Lane, or a gate', () => {
    const positions = [{ x: 973, z: -972 }, { x: 78, z: 188 }, { x: 1540, z: 1540 }, { x: 1590, z: 1590 }];
    const expected = [{ x: 183, z: -182 }, nexusPoint(-16, -7), { x: 269.5, z: 269.5 }, { x: 278.25, z: 278.25 }];
    for (const [index, point] of positions.entries()) {
      const game = new GameScene({
        version: 1, world: 'tyron-blueprint-v1', position: { ...point, y: 1 }, health: 87, stamina: 75,
        collectedItems: ['capital:vareth-charter'], savedAt: '2026-12-10T00:00:00Z',
      });
      try {
        expect(game.snapshot().position).toMatchObject(expected[index]);
        expect(game.snapshot().world).toBe(TYRON_WORLD_ID);
        expect(game.mapState().completed).toEqual(['vareth']);
      } finally { game.dispose(); }
    }
  });

  it('moves a previous city save and its parked windskiff into the 900 m capital', () => {
    const game = new GameScene({
      version: 1, world: 'tyron-capital-v2', position: { x: 308, y: 1, z: -307 },
      skiff: { x: 285, z: -291, yaw: 0, mounted: false }, worldTime: .82,
      health: 87, stamina: 75, collectedItems: [], savedAt: '2026-12-10T00:00:00Z',
    });
    try {
      const snapshot = game.snapshot();
      expect(snapshot.position).toMatchObject({ x: 183, z: -182 });
      expect(snapshot.skiff).toMatchObject({ x: 160, z: -166, mounted: false });
      expect(snapshot.worldTime).toBeCloseTo(.82);
    } finally { game.dispose(); }
  });
});
