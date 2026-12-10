export const bladeMoves = {
  attack: { duration: .39, windup: .15, cost: 9, speed: 1.12, damage: 32, reach: 3.1, facing: .38 },
  heavy: { duration: .86, windup: .35, cost: 20, speed: 1.8, damage: 64, reach: 3.8, facing: .2 },
} as const;

export const freezeTime = {
  duration: .84, windup: .34, cost: 24, speed: .82, radius: 7, hold: 3.2, cooldown: 11,
} as const;

export const SCRAP_CREATURE_HEALTH = 96;

export type BladeMove = keyof typeof bladeMoves;
export type CombatMove = BladeMove | 'freeze';
