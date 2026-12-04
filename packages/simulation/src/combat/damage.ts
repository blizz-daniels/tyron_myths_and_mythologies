export interface DamageRequest {
  baseDamage: number;
  attackMultiplier: number;
  defence: number;
}

/** Simulation-only combat math: no rendering or browser dependencies. */
export function calculateDamage(request: DamageRequest): number {
  const raw = request.baseDamage * request.attackMultiplier - request.defence * .35;
  return Math.max(1, Math.round(raw));
}
