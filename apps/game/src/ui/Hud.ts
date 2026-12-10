import type { GameSettings } from '@tyron/shared/types';

export interface HudState {
  health: number;
  stamina: number;
  position: { x: number; z: number };
  nearestInteraction?: string;
  entityCount: number;
  loadedChunks: number;
  fps: number;
  questStage: number;
}

export class Hud {
  private readonly root: HTMLElement;
  private readonly menu: HTMLElement;
  private readonly status: HTMLElement;
  private readonly message: HTMLElement;
  private onNewGame?: () => void;
  private onContinue?: () => void;
  private onSettings?: (settings: Partial<GameSettings>) => void;
  private messageTimer = 0;

  public constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hud hidden';
    this.root.innerHTML = `
      <section class="vitals" aria-label="Player status">
        <div><span>VITALITY</span><i class="bar health"><b></b></i></div>
        <div><span>STAMINA</span><i class="bar stamina"><b></b></i></div>
      </section>
      <section class="quest"><small>DEVELOPER TEST QUEST</small><strong>First Steps Beyond</strong><p></p></section>
      <section class="minimap"><div class="compass">N</div><small>VILLAGE OF NEXUS</small></section>
      <section class="diagnostics"></section>
      <div class="interaction hidden"></div>
      <div class="crosshair">+</div>
      <div class="toast" role="status"></div>`;
    this.menu = document.createElement('section');
    this.menu.className = 'menu-overlay';
    this.menu.innerHTML = `
      <div class="menu-panel">
        <p class="eyebrow">TYRON ENGINE // VERTICAL SLICE</p>
        <h1>TYRON<span>:</span><br>MYTHS &amp; MYTHOLOGIES</h1>
        <p class="menu-copy">A non-canonical playable prototype of the isolated village and the dangerous world beyond its wall.</p>
        <div class="menu-actions">
          <button data-action="new">Begin new journey</button>
          <button data-action="continue" class="secondary">Continue local save</button>
        </div>
        <p class="controls">Click to capture camera · WASD move · Shift sprint · Space jump · Q dodge · F interact · click attack · P save · Esc pause</p>
      </div>`;
    host.append(this.root, this.menu);
    this.status = this.root.querySelector('.diagnostics')!;
    this.message = this.root.querySelector('.toast')!;
    this.menu.querySelector('[data-action="new"]')!.addEventListener('click', () => this.onNewGame?.());
    this.menu.querySelector('[data-action="continue"]')!.addEventListener('click', () => this.onContinue?.());
  }

  public bind(actions: {
    newGame: () => void;
    continueGame: () => void;
    settingsChanged: (settings: Partial<GameSettings>) => void;
  }): void {
    this.onNewGame = actions.newGame;
    this.onContinue = actions.continueGame;
    this.onSettings = actions.settingsChanged;
  }

  public start(): void { this.menu.classList.add('hidden'); this.root.classList.remove('hidden'); }
  public showMenu(): void { this.menu.classList.remove('hidden'); document.exitPointerLock(); }
  public hideMenu(): void { this.menu.classList.add('hidden'); }

  public update(state: HudState): void {
    this.setBar('.health b', state.health);
    this.setBar('.stamina b', state.stamina);
    this.root.querySelector('.quest p')!.textContent = state.questStage === 0
      ? 'Find and speak to the village elder.'
      : state.questStage === 1
        ? 'Defeat a scrap-creature beyond the eastern gate.'
        : 'Test quest complete. Keep exploring the developer region.';
    const prompt = this.root.querySelector('.interaction')!;
    prompt.textContent = state.nearestInteraction ? `[F] ${state.nearestInteraction}` : '';
    prompt.classList.toggle('hidden', !state.nearestInteraction);
    this.status.textContent = `FPS ${state.fps.toFixed(0)} · ENTITIES ${state.entityCount} · CHUNKS ${state.loadedChunks} · ${state.position.x.toFixed(0)}, ${state.position.z.toFixed(0)}`;
  }

  public toast(text: string, duration = 3_300): void {
    window.clearTimeout(this.messageTimer);
    this.message.textContent = text;
    this.message.classList.add('visible');
    this.messageTimer = window.setTimeout(() => this.message.classList.remove('visible'), duration);
  }

  public createSettings(settings: GameSettings): void {
    const opener = document.createElement('button');
    opener.className = 'settings-toggle';
    opener.textContent = 'SETTINGS';
    opener.addEventListener('click', () => this.showSettings(settings));
    this.root.append(opener);
  }

  private showSettings(settings: GameSettings): void {
    const panel = document.createElement('section');
    panel.className = 'settings-panel';
    panel.innerHTML = `<strong>GRAPHICS SETTINGS</strong><label>Pixel scale <input type="range" min="1" max="4" value="${settings.pixelScale}"></label><label>Render distance <input type="range" min="1" max="3" value="${settings.renderDistance}"></label><button>Close</button>`;
    const sliders = panel.querySelectorAll<HTMLInputElement>('input');
    sliders[0].addEventListener('input', () => this.onSettings?.({ pixelScale: Number(sliders[0].value) as GameSettings['pixelScale'] }));
    sliders[1].addEventListener('input', () => this.onSettings?.({ renderDistance: Number(sliders[1].value) as GameSettings['renderDistance'] }));
    panel.querySelector('button')!.addEventListener('click', () => panel.remove());
    this.root.append(panel);
  }

  private setBar(selector: string, amount: number): void {
    (this.root.querySelector(selector) as HTMLElement).style.width = `${Math.max(0, Math.min(100, amount))}%`;
  }
}
