import type { GameSettings } from '@tyron/shared/types';
import { freezeTime, SCRAP_CREATURE_HEALTH } from '../gameplay/CombatMoves';
import { SHIPMENT_TITLE } from '../gameplay/MissingShipment';
import type { SceneUpdate } from '../scenes/GameScene';
import type { Destination } from '../world/CityPlans';
import { CapitalMap, type CapitalMapState } from './CapitalMap';
import { Minimap } from './Minimap';

interface MenuActions {
  newGame: () => void;
  continueGame: () => void;
  resume: () => void;
  pause: () => void;
  save: () => void;
  map: () => void;
  travel: (destination: Destination) => void;
  previewAudio: () => void;
  settingsChanged: (settings: Partial<GameSettings>) => void;
}

const controls = [
  ['W A S D', 'Move or steer the windskiff'], ['Mouse', 'Look after clicking the viewport'], ['Scroll', 'Camera distance'],
  ['Shift', 'Sprint or boost'], ['Space', 'Jump or brake'], ['Q', 'Dodge'],
  ['Click / J', 'Timeblade slash'], ['R', 'Heavy Timeblade cut'], ['E', 'Freeze Time'],
  ['F', 'Interact, board or dismount'], ['V', 'Recall the windskiff'], ['M', 'Open the capital map'],
  ['C', 'Scan with the Chrono Compass after earning it'], ['P', 'Save journey'], ['Esc', 'Pause'],
];

export class Hud {
  private readonly root: HTMLElement;
  private readonly menu: HTMLElement;
  private readonly menuContent: HTMLElement;
  private readonly status: HTMLElement;
  private readonly message: HTMLElement;
  private readonly capitalMap: CapitalMap;
  private readonly minimap: Minimap;
  private actions?: MenuActions;
  private returnFocus?: HTMLElement;
  private messageTimer = 0;
  private busy = false;
  private hasSave = false;
  private panel: 'settings' | 'controls' | undefined;

  public constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hud hidden';
    this.root.innerHTML = `
      <section class="vitals" aria-label="Martheous's status">
        <div><span>Vitality</span><div class="bar health"><b></b></div></div>
        <div><span>Stamina</span><div class="bar stamina"><b></b></div></div>
        <time class="world-clock" aria-label="Time of day"></time>
      </section>
      <section class="quest" aria-label="Tracked quest">
        <strong>${SHIPMENT_TITLE}</strong><p class="quest-description"></p>
        <div class="quest-navigation hidden"><span aria-hidden="true">↑</span><output></output></div>
        <p class="quest-lift hidden"></p>
        <p class="quest-side hidden"></p>
      </section>
      <section class="enemy hidden"><div><strong>Scrap-creature</strong><span></span></div><div class="bar enemy-health"><b></b></div></section>
      <div class="crosshair" aria-hidden="true"></div>
      <div class="building-location hidden"></div>
      <div class="interaction hidden"></div>
      <div class="toast" role="status"></div>
      <button class="minimap" type="button" aria-label="Open city map" title="City map (M)">
        <span aria-hidden="true">N</span><kbd aria-hidden="true">M</kbd>
      </button>
      <div class="combat-hints">
        <span><kbd>J</kbd> Slash</span>
        <span><kbd>R</kbd> Heavy cut</span>
        <span class="freeze-hint"><kbd>E</kbd> <span>Freeze Time</span><i aria-hidden="true"></i></span>
        <span class="compass-hint hidden"><kbd>C</kbd> <span>Chrono Compass</span></span>
      </div>
      <section class="skiff-hud hidden" aria-label="Windskiff">
        <div><strong>Windskiff</strong><output class="skiff-speed"></output></div>
        <div class="bar skiff-charge"><b></b></div>
        <div class="skiff-controls"><span><kbd>Shift</kbd> Boost</span><span><kbd>Space</kbd> Brake</span></div>
      </section>
      <div class="hud-actions">
        <button class="pause-button" type="button" aria-label="Pause game">Pause <kbd>Esc</kbd></button>
      </div>`;
    this.menu = document.createElement('section');
    this.menu.className = 'menu-overlay';
    this.menu.dataset.mode = 'title';
    this.menu.setAttribute('aria-label', 'Tyron menu');
    this.menu.innerHTML = `
      <main class="menu-content">
        <header class="title-brand">
          <div class="title-emblem" aria-hidden="true"><i></i></div>
          <h1>Tyron <span>Myths &amp; Mythologies</span></h1>
        </header>
        <div class="menu-home">
          <h2 class="pause-title">Journey paused</h2>
          <nav class="menu-actions" aria-label="Journey options">
            <button type="button" data-action="new" class="primary"><span>Begin new journey</span><span aria-hidden="true">→</span></button>
            <button type="button" data-action="resume" class="primary paused-only"><span>Resume journey</span><span aria-hidden="true">→</span></button>
            <button type="button" data-action="continue" class="title-only">Continue journey</button>
            <button type="button" data-action="save" class="paused-only">Save journey</button>
            <button type="button" data-action="map" class="paused-only">City map</button>
            <button type="button" data-action="settings">Settings</button>
            <button type="button" data-action="controls">Controls</button>
          </nav>
          <p class="menu-status" role="status"></p>
        </div>
        <section class="menu-detail hidden" data-view="settings" aria-labelledby="settings-heading">
          <h2 id="settings-heading">Settings</h2>
          <label><span>Master volume <output></output></span><input data-setting="masterVolume" type="range" min="0" max="100" step="5"></label>
          <label><span>Camera sensitivity <output></output></span><input data-setting="cameraSensitivity" type="range" min=".3" max="2.5" step=".1"></label>
          <label><span>Render scale <output></output></span><input data-setting="pixelScale" type="range" min="1" max="4" step="1"></label>
          <label><span>View distance <output></output></span><input data-setting="renderDistance" type="range" min="1" max="3" step="1"></label>
          <div class="detail-actions"><button type="button" data-action="back">← Back</button><button type="button" data-action="preview">Test sound</button></div>
        </section>
        <section class="menu-detail hidden" data-view="controls" aria-labelledby="controls-heading">
          <h2 id="controls-heading">Controls</h2>
          <dl class="controls-list">${controls.map(([key, action]) => `<div><dt><kbd>${key}</kbd></dt><dd>${action}</dd></div>`).join('')}</dl>
          <div class="detail-actions"><button type="button" data-action="back">← Back</button></div>
        </section>
      </main>`;
    host.append(this.root, this.menu);
    this.capitalMap = new CapitalMap(host, (destination) => this.actions?.travel(destination), () => this.actions?.resume());
    this.menuContent = this.menu.querySelector('.menu-content')!;
    this.status = this.menu.querySelector('.menu-status')!;
    this.message = this.root.querySelector('.toast')!;
    this.root.querySelector('.pause-button')!.addEventListener('click', () => this.actions?.pause());
    const mapButton = this.root.querySelector<HTMLButtonElement>('.minimap')!;
    this.minimap = new Minimap(mapButton);
    mapButton.addEventListener('click', () => this.actions?.map());
    this.menu.addEventListener('click', this.onMenuClick);
    for (const input of this.menu.querySelectorAll<HTMLInputElement>('[data-setting]')) {
      input.addEventListener('input', () => {
        const setting = input.dataset.setting as keyof GameSettings;
        const value = input.valueAsNumber;
        this.writeSetting(input);
        this.actions?.settingsChanged({ [setting]: setting === 'masterVolume' ? value / 100 : value });
      });
    }
    this.refreshMenu();
  }

  public bind(actions: MenuActions): void { this.actions = actions; }

  public applySettings(settings: GameSettings): void {
    for (const input of this.menu.querySelectorAll<HTMLInputElement>('[data-setting]')) {
      const setting = input.dataset.setting as keyof GameSettings;
      input.valueAsNumber = settings[setting] * (setting === 'masterVolume' ? 100 : 1);
      this.writeSetting(input);
    }
  }

  public setSaveAvailable(available: boolean): void {
    this.hasSave = available;
    this.refreshMenu();
  }

  public setBusy(busy: boolean): void {
    this.busy = busy;
    this.refreshMenu();
  }

  public setMenuStatus(message: string): void { this.status.textContent = message; }

  public start(): void {
    this.capitalMap.close();
    this.menu.classList.add('hidden');
    this.root.classList.remove('hidden');
  }

  public get mapOpen(): boolean { return this.capitalMap.isOpen; }

  public showMap(state: CapitalMapState): void {
    this.menu.classList.add('hidden');
    this.capitalMap.show(state);
  }

  public showPause(): void {
    this.menu.dataset.mode = 'pause';
    this.closePanel();
    this.root.classList.add('hidden');
    this.menu.classList.remove('hidden');
    if (document.pointerLockElement) document.exitPointerLock();
    this.menu.querySelector<HTMLButtonElement>('[data-action="resume"]')?.focus();
  }

  public closePanel(): boolean {
    if (!this.panel) return false;
    this.panel = undefined;
    for (const page of this.menu.querySelectorAll('[data-view]')) page.classList.add('hidden');
    this.menu.querySelector('.menu-home')!.classList.remove('hidden');
    this.menuContent.classList.remove('showing-detail');
    this.returnFocus?.focus();
    return true;
  }

  public update(state: SceneUpdate): void {
    this.minimap.update(state.position, state.heading);
    this.setBar('.health b', state.health);
    this.setBar('.stamina b', state.stamina);
    const hour = Math.floor(state.minutes / 60);
    const clock = this.root.querySelector<HTMLTimeElement>('.world-clock')!;
    const time = `${String(hour).padStart(2, '0')}:${String(state.minutes % 60).padStart(2, '0')}`;
    if (time !== clock.dateTime) {
      clock.dateTime = time;
      clock.textContent = time;
    }
    const skiff = this.root.querySelector('.skiff-hud')!;
    skiff.classList.toggle('hidden', !state.vehicle);
    this.root.querySelector('.combat-hints')!.classList.toggle('hidden', Boolean(state.vehicle));
    if (state.vehicle) {
      this.setBar('.skiff-charge b', state.vehicle.charge);
      skiff.querySelector('.skiff-speed')!.textContent = `${Math.round(state.vehicle.speed * 3.6)} km/h`;
      skiff.classList.toggle('boosting', state.vehicle.boosting);
    }
    this.root.querySelector('.quest strong')!.textContent = state.objective.title ?? SHIPMENT_TITLE;
    this.root.querySelector('.quest-description')!.textContent = state.objective.description;
    const navigation = this.root.querySelector('.quest-navigation')!;
    navigation.classList.toggle('hidden', state.objective.distance === undefined);
    navigation.querySelector<HTMLElement>('span')!.style.transform = `rotate(${state.objective.bearing ?? 0}deg)`;
    navigation.querySelector('output')!.textContent = `${state.objective.distance ?? 0} m`;
    const lift = this.root.querySelector('.quest-lift')!;
    lift.textContent = state.liftCue ?? '';
    lift.classList.toggle('hidden', !state.liftCue);
    const sideQuest = this.root.querySelector('.quest-side')!;
    sideQuest.classList.toggle('hidden', Boolean(state.objective.title) || state.questStage === 0 || (state.questStage === 2 && !state.compass));
    sideQuest.textContent = state.questStage === 1
      ? 'First Steps Beyond · Defeat the scrap-creature on the east road.'
      : 'First Steps Beyond · Scrap-core recovered.';
    const compass = this.root.querySelector('.compass-hint')!;
    compass.classList.toggle('hidden', !state.compass);
    if (state.compass) {
      compass.querySelector('span')!.textContent = `Compass · ${state.compass.recorded}/${state.compass.total} echoes`;
    }
    const prompt = this.root.querySelector('.interaction')!;
    prompt.textContent = state.interaction ? `[F] ${state.interaction}` : '';
    prompt.classList.toggle('hidden', !state.interaction);
    const location = this.root.querySelector('.building-location')!;
    location.textContent = state.location ?? '';
    location.classList.toggle('hidden', !state.location);
    const enemy = this.root.querySelector('.enemy')!;
    enemy.classList.toggle('hidden', state.enemyHealth === undefined);
    enemy.querySelector('span')!.textContent = state.enemyFrozen ? 'Frozen' : '';
    this.setBar('.enemy-health b', (state.enemyHealth ?? 0) / SCRAP_CREATURE_HEALTH * 100);
    const special = this.root.querySelector<HTMLElement>('.freeze-hint')!;
    special.querySelector('span')!.textContent = state.freezeCooldown > 0 ? `Freeze Time · ${Math.ceil(state.freezeCooldown)}s` : 'Freeze Time';
    special.style.setProperty('--charge', `${(1 - state.freezeCooldown / freezeTime.cooldown) * 100}%`);
  }

  public toast(text: string, duration = 3_300): void {
    window.clearTimeout(this.messageTimer);
    this.message.textContent = text;
    this.message.classList.add('visible');
    this.messageTimer = window.setTimeout(() => this.message.classList.remove('visible'), duration);
  }

  public dispose(): void {
    window.clearTimeout(this.messageTimer);
    this.root.remove();
    this.menu.remove();
    this.capitalMap.dispose();
  }

  private readonly onMenuClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('button[data-action]');
    if (!button || button.disabled) return;
    switch (button.dataset.action) {
      case 'new': this.actions?.newGame(); break;
      case 'continue': this.actions?.continueGame(); break;
      case 'resume': this.actions?.resume(); break;
      case 'save': this.actions?.save(); break;
      case 'map': this.actions?.map(); break;
      case 'preview': this.actions?.previewAudio(); break;
      case 'settings': this.openPanel('settings', button); break;
      case 'controls': this.openPanel('controls', button); break;
      case 'back': this.closePanel(); break;
    }
  };

  private openPanel(view: 'settings' | 'controls', button: HTMLElement): void {
    this.panel = view;
    this.returnFocus = button;
    this.menu.querySelector('.menu-home')!.classList.add('hidden');
    this.menuContent.classList.add('showing-detail');
    const panel = this.menu.querySelector(`[data-view="${view}"]`)!;
    panel.classList.remove('hidden');
    panel.querySelector<HTMLElement>('input, button')?.focus();
  }

  private refreshMenu(): void {
    for (const button of this.menu.querySelectorAll<HTMLButtonElement>('.menu-actions button')) {
      button.disabled = this.busy || (button.dataset.action === 'continue' && !this.hasSave);
    }
    if (this.menu.dataset.mode === 'title') this.status.textContent = this.busy ? 'Preparing Tyron…' : this.hasSave ? 'Local save available' : 'No local save yet';
  }

  private writeSetting(input: HTMLInputElement): void {
    const output = input.closest('label')!.querySelector('output')!;
    const value = input.valueAsNumber;
    output.textContent = input.dataset.setting === 'masterVolume' ? `${value}%`
      : input.dataset.setting === 'cameraSensitivity' ? `${value.toFixed(1)}×`
        : input.dataset.setting === 'pixelScale' ? (value === 1 ? 'Native' : `1/${value}`)
          : (['Near', 'Medium', 'Far'][value - 1] ?? 'Near');
  }

  private setBar(selector: string, amount: number): void {
    this.root.querySelector<HTMLElement>(selector)!.style.width = `${Math.max(0, Math.min(100, amount))}%`;
  }
}
