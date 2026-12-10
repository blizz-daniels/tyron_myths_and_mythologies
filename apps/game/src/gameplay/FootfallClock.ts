export type Foot = 'left' | 'right' | 'both';
export type Gait = 'jog' | 'sprint';

export interface Footfall {
  foot: Foot;
  strength: number;
}

// Plant frames in the in-place Quaternius clips used by Martheous.
const clips = {
  jog: { duration: 28 / 30, left: .045, right: .543 },
  sprint: { duration: 20 / 30, left: .06, right: .604 },
} as const;

const wrap = (phase: number): number => ((phase % 1) + 1) % 1;

export class FootfallClock {
  public phase = 0;
  private gait?: Gait;

  public advance(gait: Gait, delta: number, speedRatio: number): Footfall | undefined {
    const next = clips[gait];
    if (!this.gait) {
      this.phase = wrap(next.left - .11);
    } else if (this.gait !== gait) {
      const old = clips[this.gait];
      const fromLeft = wrap(this.phase - old.left);
      const oldLeftInterval = old.right - old.left;
      const newLeftInterval = next.right - next.left;
      // Keep the same support foot and stride progress when switching speed.
      this.phase = fromLeft < oldLeftInterval
        ? next.left + fromLeft / oldLeftInterval * newLeftInterval
        : wrap(next.right + (fromLeft - oldLeftInterval) / (1 - oldLeftInterval) * (1 - newLeftInterval));
    }
    this.gait = gait;

    const increment = delta * speedRatio / next.duration;
    const hitLeft = this.crosses(next.left, increment);
    const hitRight = this.crosses(next.right, increment);
    this.phase = wrap(this.phase + increment);
    if (!hitLeft && !hitRight) return undefined;
    return { foot: hitLeft ? 'left' : 'right', strength: Math.min(1.1, .56 + speedRatio * (gait === 'sprint' ? .48 : .32)) };
  }

  public stop(): void { this.gait = undefined; }

  private crosses(marker: number, increment: number): boolean {
    const distance = wrap(marker - this.phase);
    return distance > 1e-8 && distance <= increment;
  }
}
