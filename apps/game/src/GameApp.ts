import * as THREE from 'three';
import { FixedStepLoop } from '@tyron/engine/core/FixedStepLoop';
import { InputManager } from '@tyron/engine/input/Input';
import { SaveRepository } from '@tyron/engine/persistence/SaveRepository';
import { DEFAULT_SETTINGS, type GameSettings } from '@tyron/shared/types';
import { GameAudio } from './audio/GameAudio';
import { GameScene } from './scenes/GameScene';
import { Hud } from './ui/Hud';
import { loadBlueprintAssets } from './world/BlueprintWorld';
import type { Destination } from './world/CityPlans';

export class GameApp {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly input: InputManager;
  private readonly saves = new SaveRepository();
  private readonly audio = new GameAudio();
  private readonly hud: Hud;
  private readonly loop: FixedStepLoop;
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private game?: GameScene;
  private running = false;
  private starting = false;
  private saving = false;
  private hadPointerLock = false;

  public constructor(host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.setAttribute('aria-label', 'Tyron 3D game viewport');
    this.renderer.domElement.tabIndex = 0;
    host.append(this.renderer.domElement);
    this.input = new InputManager(this.renderer.domElement);
    this.hud = new Hud(host);
    this.hud.bind({
      newGame: () => { void this.begin(false); },
      continueGame: () => { void this.begin(true); },
      resume: () => this.resume(),
      pause: () => this.pause(),
      save: () => { void this.save(); },
      map: () => this.openMap(),
      travel: (destination) => this.travel(destination),
      previewAudio: () => this.audio.preview(),
      settingsChanged: (changes) => { void this.updateSettings(changes); },
    });
    this.loop = new FixedStepLoop({
      fixedDelta: 1 / 60,
      maximumFrameDelta: .15,
      onSimulate: (delta) => this.simulate(delta),
      onRender: (_alpha, delta) => this.render(delta),
    });
    window.addEventListener('resize', this.resize);
    window.addEventListener('keydown', this.onMenuKeyDown);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.resize();
  }

  public async initialise(): Promise<void> {
    let saveUnavailable = false;
    this.hud.setBusy(true);
    try {
      await this.saves.initialise();
      const [stored, save] = await Promise.all([this.saves.readSettings(), this.saves.readSave()]);
      if (stored) this.settings = { ...DEFAULT_SETTINGS, ...stored };
      this.hud.setSaveAvailable(Boolean(save));
    } catch {
      saveUnavailable = true;
    }
    this.hud.setBusy(false);
    if (saveUnavailable) this.hud.setMenuStatus('Local storage is unavailable.');
    this.hud.applySettings(this.settings);
    this.audio.setVolume(this.settings.masterVolume);
    this.resize();
  }

  public dispose(): void {
    this.loop.stop();
    this.game?.dispose();
    this.audio.dispose();
    this.hud.dispose();
    this.input.dispose();
    this.renderer.dispose();
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('keydown', this.onMenuKeyDown);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
  }

  private async begin(restore: boolean): Promise<void> {
    if (this.starting) return;
    this.starting = true;
    this.hud.setBusy(true);
    let loadFailed = false;
    try {
      this.audio.unlock();
      const snapshot = restore ? await this.saves.readSave() : undefined;
      if (restore && !snapshot) {
        this.hud.setSaveAvailable(false);
        return;
      }
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      const game = new GameScene(snapshot, await loadBlueprintAssets());
      this.game?.dispose();
      this.game = game;
      game.configure(this.settings);
      game.camera.resize(window.innerWidth, window.innerHeight);
      this.resume();
      if (snapshot) this.hud.toast('Local save restored.');
    } catch (error) {
      loadFailed = true;
      console.error(error);
    } finally {
      this.starting = false;
      this.hud.setBusy(false);
      if (loadFailed) this.hud.setMenuStatus('Could not open the journey. Try again.');
    }
  }

  private resume(): void {
    if (!this.game || this.running) return;
    this.audio.unlock();
    this.audio.setInGame(true);
    this.input.reset();
    this.running = true;
    this.hud.start();
    this.renderer.domElement.focus({ preventScroll: true });
    this.loop.resetClock();
    this.loop.start();
  }

  private simulate(delta: number): void {
    if (!this.game) return;
    if (this.input.consumePressed('pause')) { this.pause(); return; }
    if (this.input.consumePressed('map')) { this.openMap(); return; }
    if (this.input.consumePressed('save')) void this.save();
    const state = this.game.simulate(delta, this.input);
    this.hud.update(state);
    if (state.interactionMessage) this.hud.toast(state.interactionMessage, 5_500);
    if (state.footstep) this.audio.footstep(state.footstep);
    if (state.voice) this.audio.voice(state.voice);
    if (state.releasedMove) this.audio.move(state.releasedMove);
    if (state.compassScanned) this.audio.compassScan();
    this.audio.updateMotor(state.vehicle);
    this.audio.updatePrism(this.game.player.position, this.game.village.prismPosition, this.game.camera.yaw);
  }

  private render(delta: number): void {
    if (!this.game) return;
    this.game.render(delta, this.input, this.settings);
    this.renderer.render(this.game.scene, this.game.camera.camera);
  }

  private async save(): Promise<void> {
    if (!this.game || this.saving) return;
    this.saving = true;
    try {
      await this.saves.writeSave(this.game.snapshot());
      this.hud.setSaveAvailable(true);
      if (this.running) this.hud.toast('Journey saved.');
      else this.hud.setMenuStatus('Journey saved.');
    } catch {
      if (this.running) this.hud.toast('Could not save this journey.');
      else this.hud.setMenuStatus('Could not save this journey.');
    } finally {
      this.saving = false;
    }
  }

  private async updateSettings(changes: Partial<GameSettings>): Promise<void> {
    this.settings = { ...this.settings, ...changes };
    if (changes.renderDistance !== undefined) this.game?.configure(this.settings);
    if (changes.pixelScale !== undefined) this.resize();
    if (changes.masterVolume !== undefined) this.audio.setVolume(this.settings.masterVolume);
    try { await this.saves.writeSettings(this.settings); }
    catch { this.hud.setMenuStatus('Settings changed for this session. Local storage is unavailable.'); }
  }

  private pause(): void {
    if (!this.running) return;
    this.running = false;
    this.loop.stop();
    this.input.reset();
    this.audio.setInGame(false);
    this.hud.setMenuStatus('');
    this.hud.showPause();
  }

  private openMap(): void {
    if (!this.game) return;
    this.pause();
    this.hud.showMap(this.game.mapState());
  }

  private travel(destination: Destination): void {
    if (!this.game || !this.hud.mapOpen) return;
    const location = this.game.travel(destination);
    this.resume();
    this.hud.toast(location);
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

  private readonly onMenuKeyDown = (event: KeyboardEvent): void => {
    if (event.code !== 'Escape' || event.repeat || this.running || this.hud.mapOpen) return;
    if (!this.hud.closePanel()) this.resume();
  };

  private readonly onPointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    if (this.hadPointerLock && !locked) this.pause();
    this.hadPointerLock = locked;
  };
}
