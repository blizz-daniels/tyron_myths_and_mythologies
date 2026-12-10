import * as THREE from 'three';
import { FixedStepLoop } from '@tyron/engine/core/FixedStepLoop';
import { InputManager } from '@tyron/engine/input/Input';
import { SaveRepository } from '@tyron/engine/persistence/SaveRepository';
import { DEFAULT_SETTINGS, type GameSettings, type PlayerSnapshot } from '@tyron/shared/types';
import { GameScene } from './scenes/GameScene';
import { Hud } from './ui/Hud';

export class GameApp {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly input: InputManager;
  private readonly saves = new SaveRepository();
  private readonly hud: Hud;
  private readonly loop: FixedStepLoop;
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private game?: GameScene;
  private running = false;
  private fps = 60;

  public constructor(private readonly host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.setAttribute('aria-label', 'Tyron 3D game viewport');
    this.host.append(this.renderer.domElement);
    this.input = new InputManager(this.renderer.domElement);
    this.hud = new Hud(this.host);
    this.hud.bind({
      newGame: () => { void this.startNewGame(); },
      continueGame: () => { void this.continueGame(); },
      settingsChanged: (changes) => { void this.updateSettings(changes); },
    });
    this.loop = new FixedStepLoop({
      fixedDelta: 1 / 60,
      maximumFrameDelta: .15,
      onSimulate: (delta) => this.simulate(delta),
      onRender: (_alpha, delta) => this.render(delta),
    });
    window.addEventListener('resize', this.resize);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.resize();
  }

  public async initialise(): Promise<void> {
    await this.saves.initialise();
    const stored = await this.saves.readSettings();
    if (stored) this.settings = { ...DEFAULT_SETTINGS, ...stored };
    this.hud.createSettings(this.settings);
    this.resize();
  }

  public dispose(): void {
    this.loop.stop();
    this.game?.dispose();
    this.input.dispose();
    this.renderer.dispose();
    window.removeEventListener('resize', this.resize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private async startNewGame(): Promise<void> {
    await this.begin();
    this.hud.toast('Developer-test journey started. This is not canonical story content.');
  }

  private async continueGame(): Promise<void> {
    const snapshot = await this.saves.readSave();
    await this.begin(snapshot);
    this.hud.toast(snapshot ? `Local save restored · ${new Date(snapshot.savedAt).toLocaleString()}` : 'No local save found. A new test journey has begun.');
  }

  private async begin(snapshot?: PlayerSnapshot): Promise<void> {
    this.game?.dispose();
    this.game = new GameScene(snapshot);
    this.game.configure(this.settings);
    this.game.camera.resize(window.innerWidth, window.innerHeight);
    this.running = true;
    this.hud.start();
    this.loop.resetClock();
    this.loop.start();
  }

  private simulate(delta: number): void {
    if (!this.game) return;
    if (this.input.consumePressed('pause')) { this.pause(); return; }
    if (this.input.consumePressed('save')) void this.save();
    const state = this.game.simulate(delta, this.input);
    this.hud.update({ ...state, nearestInteraction: state.interaction, loadedChunks: state.chunks, fps: this.fps });
    if (state.interactionMessage) this.hud.toast(state.interactionMessage, 5_500);
  }

  private render(delta: number): void {
    if (!this.game) return;
    this.fps = THREE.MathUtils.lerp(this.fps, 1 / Math.max(.0001, delta), .1);
    this.game.render(delta, this.input, this.settings);
    this.renderer.render(this.game.scene, this.game.camera.camera);
  }

  private async save(): Promise<void> {
    if (!this.game) return;
    await this.saves.writeSave(this.game.snapshot());
    this.hud.toast('Local save recorded in IndexedDB.');
  }

  private async updateSettings(changes: Partial<GameSettings>): Promise<void> {
    this.settings = { ...this.settings, ...changes };
    this.game?.configure(this.settings);
    this.resize();
    await this.saves.writeSettings(this.settings);
  }

  private pause(): void {
    if (!this.running) return;
    this.running = false;
    this.loop.stop();
    this.hud.showMenu();
  }

  private readonly resize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const scale = this.settings.pixelScale;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(Math.max(1, Math.floor(width / scale)), Math.max(1, Math.floor(height / scale)), false);
    this.renderer.domElement.style.width = `${width}px`;
    this.renderer.domElement.style.height = `${height}px`;
    this.game?.camera.resize(width, height);
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) this.pause();
    else this.loop.resetClock();
  };
}
