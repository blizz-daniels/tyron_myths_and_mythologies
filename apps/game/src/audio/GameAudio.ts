/// <reference types="vite/client" />

import type { Vector3 } from 'three';
import type { CombatMove } from '../gameplay/CombatMoves';
import type { Footfall } from '../gameplay/FootfallClock';
import type { NexusRole } from '../gameplay/NexusCharacter';
import type { SkiffStatus } from '../gameplay/WindSkiff';

const steps = ['grass-1', 'grass-2', 'grass-3', 'stone-1', 'stone-2', 'stone-3'];
const voices = ['elder', 'worker', 'villager', 'mechanic', 'merchant', 'guard'].map((role) => `voice-${role}`);
const assets = [...steps, ...voices, 'attack', 'heavy', 'freeze', 'nexus-prism'];

interface SoundOptions {
  rate?: number;
  pan?: number;
  preview?: boolean;
  dialogueRequest?: number;
  maxDelayMs?: number;
}

export class GameAudio {
  private context?: AudioContext;
  private master?: GainNode;
  private hum?: { source: AudioBufferSourceNode; level: GainNode; pan: StereoPannerNode };
  private motor?: { source: OscillatorNode; level: GainNode };
  private readonly clips = new Map<string, Promise<AudioBuffer | undefined>>();
  private readonly playing = new Set<AudioBufferSourceNode>();
  private dialogue?: AudioBufferSourceNode;
  private dialogueRequest = 0;
  private volume = .7;
  private inGame = false;
  private mode = 0;
  private step = 0;

  public unlock(): void {
    if (typeof AudioContext === 'undefined') return;
    if (!this.context) {
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.context.destination);
      for (const name of assets) void this.load(name);
      void this.startHum();
      const source = this.context.createOscillator();
      const level = this.context.createGain();
      const filter = this.context.createBiquadFilter();
      source.type = 'triangle';
      filter.frequency.value = 240;
      level.gain.value = 0;
      source.connect(filter).connect(level).connect(this.master);
      source.start();
      this.motor = { source, level };
    }
    if (this.context.state === 'suspended') void this.context.resume().catch(() => undefined);
  }

  public setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.context && this.master) this.master.gain.setTargetAtTime(this.volume, this.context.currentTime, .045);
  }

  public setInGame(active: boolean): void {
    if (this.inGame === active) return;
    this.inGame = active;
    this.mode += 1;
    if (!active) {
      for (const sound of this.playing) sound.stop();
      this.playing.clear();
      if (this.hum && this.context) this.hum.level.gain.setTargetAtTime(0, this.context.currentTime, .11);
      this.updateMotor();
    }
  }

  public footstep({ surface, foot, strength }: Footfall & { surface: 'grass' | 'stone' }): void {
    const index = this.step++ % 3;
    const pan = foot === 'left' ? -.13 : foot === 'right' ? .13 : 0;
    void this.play(`${surface}-${index + 1}`, strength * (surface === 'grass' ? .48 : .37),
      { rate: .94 + index * .064, pan, maxDelayMs: 75 });
  }

  public voice(role: NexusRole): void {
    const request = ++this.dialogueRequest;
    this.dialogue?.stop();
    this.dialogue = undefined;
    void this.play(`voice-${role}`, .44, { dialogueRequest: request });
  }

  public move(move: CombatMove): void { void this.play(move, .66); }

  public compassScan(): void { void this.play('freeze', .38, { rate: 1.28 }); }

  public preview(): void {
    this.unlock();
    void this.play('freeze', .54, { preview: true });
  }

  public updatePrism(player: Vector3, shrine: Vector3, yaw: number): void {
    if (!this.hum || !this.context || !this.inGame) return;
    const x = shrine.x - player.x;
    const z = shrine.z - player.z;
    const distance = Math.hypot(x, player.y - shrine.y - 3, z);
    const falloff = Math.max(0, 1 - distance / 24);
    const pan = (x * Math.cos(yaw) - z * Math.sin(yaw)) / Math.max(5, distance);
    this.hum.level.gain.setTargetAtTime(falloff ** 2 * .35, this.context.currentTime, .19);
    this.hum.pan.pan.setTargetAtTime(pan * .64, this.context.currentTime, .19);
  }

  public updateMotor(vehicle?: SkiffStatus): void {
    if (!this.motor || !this.context) return;
    const { currentTime } = this.context;
    const speed = vehicle?.speed ?? 0;
    this.motor.source.frequency.setTargetAtTime(48 + speed * 3.4, currentTime, .12);
    this.motor.level.gain.setTargetAtTime(this.inGame && vehicle ? .043 + speed * .0022 : 0, currentTime, .14);
  }

  public dispose(): void {
    this.setInGame(false);
    this.hum?.source.stop();
    this.motor?.source.stop();
    void this.context?.close().catch(() => undefined);
    this.context = undefined;
  }

  private load(name: string): Promise<AudioBuffer | undefined> {
    const cached = this.clips.get(name);
    if (cached) return cached;
    const context = this.context!;
    const request = fetch(`${import.meta.env.BASE_URL}assets/audio/${name}.wav`)
      .then((response) => {
        if (!response.ok) throw new Error(`Sound unavailable: ${name}`);
        return response.arrayBuffer();
      })
      .then((bytes) => context.decodeAudioData(bytes))
      .catch(() => undefined);
    this.clips.set(name, request);
    return request;
  }

  private async play(name: string, volume: number, options: SoundOptions = {}): Promise<void> {
    const { rate = 1, pan = 0, preview = false, dialogueRequest, maxDelayMs = Infinity } = options;
    if (!this.context || (!this.inGame && !preview)) return;
    if (Number.isFinite(maxDelayMs) && this.context.state !== 'running') return;
    const mode = this.mode;
    const queuedAt = performance.now();
    const clip = await this.load(name);
    if (!clip || !this.context || mode !== this.mode || (dialogueRequest !== undefined && dialogueRequest !== this.dialogueRequest)) return;
    if (performance.now() - queuedAt > maxDelayMs) return;
    const source = this.context.createBufferSource();
    const level = this.context.createGain();
    source.buffer = clip;
    source.playbackRate.value = rate;
    level.gain.value = volume;
    source.connect(level);
    const stereo = pan ? this.context.createStereoPanner() : undefined;
    if (stereo) {
      stereo.pan.value = pan;
      level.connect(stereo).connect(this.master!);
    } else level.connect(this.master!);
    source.onended = () => {
      this.playing.delete(source);
      if (this.dialogue === source) this.dialogue = undefined;
      source.disconnect();
      level.disconnect();
      stereo?.disconnect();
    };
    if (dialogueRequest !== undefined) this.dialogue = source;
    this.playing.add(source);
    source.start();
  }

  private async startHum(): Promise<void> {
    const clip = await this.load('nexus-prism');
    if (!clip || !this.context || !this.master) return;
    const source = this.context.createBufferSource();
    const level = this.context.createGain();
    const pan = this.context.createStereoPanner();
    source.buffer = clip;
    source.loop = true;
    level.gain.value = 0;
    source.connect(level).connect(pan).connect(this.master);
    source.start();
    this.hum = { source, level, pan };
  }
}
