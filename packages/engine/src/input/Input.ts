export type GameAction =
  | 'forward' | 'back' | 'left' | 'right' | 'sprint' | 'jump' | 'dodge' | 'interact'
  | 'attack' | 'heavyAttack' | 'freezeTime' | 'compass' | 'block' | 'pause' | 'save' | 'map' | 'recallSkiff';

const KEY_ACTIONS: Readonly<Record<string, GameAction>> = {
  KeyW: 'forward', KeyS: 'back', KeyA: 'left', KeyD: 'right',
  ShiftLeft: 'sprint', ShiftRight: 'sprint', Space: 'jump', KeyQ: 'dodge',
  KeyF: 'interact', KeyJ: 'attack', KeyR: 'heavyAttack', KeyE: 'freezeTime', KeyC: 'compass', Escape: 'pause', KeyP: 'save', KeyM: 'map',
  KeyV: 'recallSkiff',
};

export class InputManager {
  private readonly down = new Set<GameAction>();
  private readonly pressed = new Set<GameAction>();
  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private wheelDelta = 0;

  public constructor(private readonly target: HTMLElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clear);
    target.addEventListener('mousedown', this.onMouseDown);
    target.addEventListener('mouseup', this.onMouseUp);
    target.addEventListener('mousemove', this.onMouseMove);
    target.addEventListener('wheel', this.onWheel, { passive: true });
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  public isDown(action: GameAction): boolean { return this.down.has(action); }
  public consumePressed(action: GameAction): boolean {
    const wasPressed = this.pressed.has(action);
    this.pressed.delete(action);
    return wasPressed;
  }

  public consumeMouseDelta(): { x: number; y: number } {
    const delta = { x: this.mouseDeltaX, y: this.mouseDeltaY };
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    return delta;
  }

  public consumeWheelDelta(): number {
    const delta = this.wheelDelta;
    this.wheelDelta = 0;
    return delta;
  }

  public reset(): void {
    this.clear();
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.wheelDelta = 0;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clear);
    this.target.removeEventListener('mousedown', this.onMouseDown);
    this.target.removeEventListener('mouseup', this.onMouseUp);
    this.target.removeEventListener('mousemove', this.onMouseMove);
    this.target.removeEventListener('wheel', this.onWheel);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const action = KEY_ACTIONS[event.code];
    if (!action || (event.target instanceof HTMLElement && event.target.closest('input, button, select, textarea, [contenteditable]'))) return;
    event.preventDefault();
    if (!this.down.has(action)) this.pressed.add(action);
    this.down.add(action);
  };
  private readonly onKeyUp = (event: KeyboardEvent): void => {
    const action = KEY_ACTIONS[event.code];
    if (!action) return;
    this.down.delete(action);
  };
  private readonly onMouseDown = (event: MouseEvent): void => {
    if (event.button === 0) {
      if (document.pointerLockElement !== this.target) {
        try { void this.target.requestPointerLock()?.catch(() => undefined); } catch { /* Keyboard actions remain available. */ }
      }
      else { this.down.add('attack'); this.pressed.add('attack'); }
    }
    if (event.button === 2) this.down.add('block');
  };
  private readonly onMouseMove = (event: MouseEvent): void => {
    if (document.pointerLockElement === this.target) {
      this.mouseDeltaX += event.movementX;
      this.mouseDeltaY += event.movementY;
    }
  };
  private readonly onMouseUp = (event: MouseEvent): void => { if (event.button === 2) this.down.delete('block'); };
  private readonly onWheel = (event: WheelEvent): void => { this.wheelDelta += event.deltaY; };
  private readonly onPointerLockChange = (): void => { if (document.pointerLockElement !== this.target) this.down.delete('attack'); };
  private readonly clear = (): void => { this.down.clear(); this.pressed.clear(); };
}
