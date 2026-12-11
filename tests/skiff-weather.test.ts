import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { Object3D, PointLight, Scene, Vector3 } from 'three';
import type { GameAction, InputManager } from '@tyron/engine/input/Input';
import { DAY_LENGTH, DayNight } from '../apps/game/src/scenes/DayNight';
import { GameScene } from '../apps/game/src/scenes/GameScene';
import { tyronBlueprint } from '../apps/game/src/world/TyronBlueprint';

const frame = 1 / 60;
const input = (held: GameAction[] = [], pressed?: GameAction) => ({
  isDown: (action: GameAction) => held.includes(action),
  consumePressed: (action: GameAction) => action === pressed,
}) as InputManager;

describe('Tyron sky and windskiff', () => {
  beforeAll(async () => { await RAPIER.init(); });

  it('fades gradually through dusk, lights actual lanterns, and wraps into a new day', () => {
    const scene = new Scene();
    const lantern = new Object3D();
    lantern.userData.nightLantern = true;
    lantern.position.set(3, 2.2, -1);
    scene.add(lantern);
    const weather = new DayNight(scene, 17 / 24);
    const view = new Vector3();
    try {
      expect(weather.lanterns).toBeLessThan(.08);
      for (let i = 0; i < 65; i += 1) {
        const previous = weather.daylight;
        weather.advance(1);
        expect(Math.abs(weather.daylight - previous)).toBeLessThan(.05);
      }
      weather.positionLights(view);
      expect(weather.daylight).toBeLessThan(.03);
      expect(weather.lanterns).toBeGreaterThan(.95);
      const light = scene.children.find((node) => node instanceof PointLight && node.visible) as PointLight;
      expect(light.intensity).toBeGreaterThan(10);
      expect(light.position.equals(lantern.position)).toBe(true);
      const time = weather.time;
      weather.advance(DAY_LENGTH);
      expect(weather.time).toBeCloseTo(time, 8);
    } finally { weather.dispose(); }
  });

  it('boards, boosts, brakes, dismounts, and restores a mounted save with its time', () => {
    const game = new GameScene();
    try {
      const dock = game.skiff.boardPoint.clone();
      game.player.relocate(dock.clone().add(new Vector3(0, 0, 2.4)));
      expect(game.simulate(frame, input([], 'interact')).vehicle).toBeDefined();
      expect(game.skiff.mounted).toBe(true);
      for (let step = 0; step < 83; step += 1) game.simulate(frame, input(['forward', 'sprint']));
      expect(game.skiff.position.distanceTo(dock)).toBeGreaterThan(10);
      expect(game.skiff.status?.speed).toBeGreaterThan(14);
      expect(game.skiff.status?.charge).toBeLessThan(72);
      expect(game.simulate(frame, input([], 'interact')).interactionMessage).toContain('Slow down');

      const save = game.snapshot();
      const restored = new GameScene(save);
      try {
        expect(restored.skiff.mounted).toBe(true);
        expect(restored.skiff.position.distanceTo(game.skiff.position)).toBeLessThan(.01);
        expect(restored.daylight.time).toBeCloseTo(game.daylight.time, 7);
      } finally { restored.dispose(); }

      for (let step = 0; step < 87; step += 1) game.simulate(frame, input(['jump']));
      expect(game.skiff.status?.speed).toBeLessThan(2);
      game.simulate(frame, input([], 'interact'));
      expect(game.skiff.mounted).toBe(false);
      expect(game.player.position.distanceTo(game.skiff.boardPoint)).toBeGreaterThan(1.65);
    } finally { game.dispose(); }
  }, 20_000);

  it('recalls the windskiff outdoors and stops it short of a solid wall', () => {
    const game = new GameScene();
    const [wallX] = tyronBlueprint.map.perimeter.gates.find(({ id }) => id === 'gate_7')!.center;
    try {
      game.player.relocate(new Vector3(wallX - 23, 1, 31));
      game.camera.yaw = -Math.PI / 2;
      expect(game.simulate(frame, input([], 'recallSkiff')).interactionMessage).toContain('recalled');
      game.player.relocate(game.skiff.boardPoint.clone().add(new Vector3(0, 0, 2.6)));
      game.simulate(frame, input([], 'interact'));
      expect(game.skiff.mounted).toBe(true);
      for (let step = 0; step < 240; step += 1) game.simulate(frame, input(['forward', 'sprint']));
      expect(game.skiff.position.x).toBeGreaterThan(wallX - 11);
      expect(game.skiff.position.x).toBeLessThan(wallX - tyronBlueprint.map.perimeter.thickness / 2 - 1.5);
    } finally { game.dispose(); }
  }, 20_000);
});
