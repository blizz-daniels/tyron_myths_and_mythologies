export interface FixedStepLoopOptions {
  fixedDelta: number;
  maximumFrameDelta: number;
  onSimulate: (deltaSeconds: number) => void;
  onRender: (alpha: number, deltaSeconds: number) => void;
}

export class FixedStepLoop {
  private animationFrame = 0;
  private previousTime = 0;
  private accumulator = 0;
  private running = false;

  public constructor(private readonly options: FixedStepLoopOptions) {}

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.previousTime = performance.now();
    this.animationFrame = requestAnimationFrame(this.frame);
  }

  public stop(): void {
    this.running = false;
    cancelAnimationFrame(this.animationFrame);
  }

  public resetClock(): void {
    this.previousTime = performance.now();
    this.accumulator = 0;
  }

  private readonly frame = (now: number): void => {
    if (!this.running) return;
    const delta = Math.min((now - this.previousTime) / 1000, this.options.maximumFrameDelta);
    this.previousTime = now;
    this.accumulator += delta;

    while (this.accumulator >= this.options.fixedDelta) {
      this.options.onSimulate(this.options.fixedDelta);
      this.accumulator -= this.options.fixedDelta;
    }
    this.options.onRender(this.accumulator / this.options.fixedDelta, delta);
    this.animationFrame = requestAnimationFrame(this.frame);
  };
}
