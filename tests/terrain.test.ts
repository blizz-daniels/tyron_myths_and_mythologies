import { describe, expect, it } from 'vitest';
import { chunkCoordinate, heightFromSample } from '@tyron/engine/terrain/Heightmap';
import { SeededRandom } from '@tyron/shared/random';

describe('terrain primitives', () => {
  it('converts 8-bit and 16-bit heights with inclusive endpoints', () => {
    expect(heightFromSample(0, 255, -8, 40)).toBe(-8);
    expect(heightFromSample(255, 255, -8, 40)).toBe(40);
    expect(heightFromSample(32_768, 65_535, 0, 100)).toBeCloseTo(50, 2);
  });

  it('maps negative positions to stable chunk coordinates', () => {
    expect(chunkCoordinate(0, 96)).toBe(0);
    expect(chunkCoordinate(95.99, 96)).toBe(0);
    expect(chunkCoordinate(-.01, 96)).toBe(-1);
  });

  it('produces repeatable seeded procedural placement sequences', () => {
    const first = new SeededRandom(710).next();
    const second = new SeededRandom(710).next();
    expect(first).toBe(second);
  });
});
