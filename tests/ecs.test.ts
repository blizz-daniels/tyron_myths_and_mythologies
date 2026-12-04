import { describe, expect, it } from 'vitest';
import { EcsWorld } from '@tyron/engine/ecs/World';

describe('EcsWorld', () => {
  it('queries only live entities that own all requested components', () => {
    const world = new EcsWorld();
    const player = world.createEntity();
    const prop = world.createEntity();
    world.add(player, 'transform', { x: 1 });
    world.add(player, 'health', { current: 100 });
    world.add(prop, 'transform', { x: 2 });
    expect(world.query('transform', 'health')).toEqual([player]);
    world.destroyEntity(player);
    expect(world.query('transform', 'health')).toEqual([]);
    expect(world.count).toBe(1);
  });
});
