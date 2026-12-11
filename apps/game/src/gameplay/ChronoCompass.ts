import * as THREE from 'three';
import type { QuestProgress } from '@tyron/shared/types';
import type { Interactable } from '../scenes/Village';
import { nexusPoint } from '../scenes/NexusLayout';

export const COMPASS_RANGE = 34;

const echoes = [
  { id: 'north-lane', title: 'The unfinished chime', x: 13.8, z: -12.8,
    line: 'A hammer falls twice without touching the bell. For an instant, you hear the Atelier as it was yesterday.' },
  { id: 'shrine', title: 'The unfallen leaf', x: 5.7, z: 7.75,
    line: 'A leaf falls back toward an absent branch. Something beneath the shrine is pulling the moment backward.' },
  { id: 'east-road', title: 'The stalled caravan', x: 64.3, z: -.4,
    line: 'Hoofprints briefly fill with violet light. An echo of the caravan passes, and the road falls silent again.' },
];

interface Echo {
  id: string;
  model: THREE.Group;
  interaction: Interactable;
}

export class ChronoCompass {
  public readonly interactables: Interactable[];
  private readonly group = new THREE.Group();
  private readonly revealed = new Set<string>();
  private readonly read = new Set<string>();
  private readonly echoes: Echo[];
  private time = 0;

  public constructor(
    scene: THREE.Scene, heightAt: (x: number, z: number) => number,
    progress?: QuestProgress,
  ) {
    this.group.name = 'Chrono Compass echoes';
    this.echoes = echoes.map(({ id, title, line, x: localX, z: localZ }) => {
      const { x, z } = nexusPoint(localX, localZ);
      const position = new THREE.Vector3(x, heightAt(x, z) + .83, z);
      const model = this.createEcho(position);
      if (progress?.revealedEchoes?.includes(id) || progress?.readEchoes?.includes(id)) this.revealed.add(id);
      if (progress?.readEchoes?.includes(id)) this.read.add(id);
      model.visible = this.revealed.has(id);
      this.group.add(model);
      const interaction: Interactable = {
        id: `echo:${id}`, label: `Listen to ${title.toLowerCase()}`, position, range: 2.25, message: line,
        available: () => this.revealed.has(id),
        activate: () => {
          this.read.add(id);
          return line;
        },
      };
      return { id, model, interaction };
    });
    scene.add(this.group);
    this.interactables = this.echoes.map(({ interaction }) => interaction);
  }

  public get count(): number { return this.read.size; }
  public get total(): number { return this.echoes.length; }
  public get state(): Pick<QuestProgress, 'revealedEchoes' | 'readEchoes'> {
    return { revealedEchoes: [...this.revealed], readEchoes: [...this.read] };
  }

  public scan(origin: THREE.Vector3): string {
    let found = 0;
    for (const { id, model, interaction } of this.echoes) {
      if (this.revealed.has(id) || origin.distanceToSquared(interaction.position) > COMPASS_RANGE ** 2) continue;
      this.revealed.add(id);
      model.visible = true;
      found += 1;
    }
    if (found > 0) return found === 1 ? 'The compass revealed a nearby time echo.' : `The compass revealed ${found} nearby time echoes.`;
    if (this.nextEcho(origin)) return 'The needle points toward a revealed time echo.';
    return this.count === this.total ? 'All three time echoes have been recorded.' : 'The compass is quiet. Explore another part of the valley and scan again.';
  }

  public nextEcho(origin: THREE.Vector3): Interactable | undefined {
    let nearest: Interactable | undefined;
    let distance = Infinity;
    for (const { id, interaction } of this.echoes) {
      if (!this.revealed.has(id) || this.read.has(id)) continue;
      const candidate = origin.distanceToSquared(interaction.position);
      if (candidate >= distance) continue;
      nearest = interaction;
      distance = candidate;
    }
    return nearest;
  }

  public update(delta: number): void {
    this.time += delta;
    for (const [index, { id, model, interaction }] of this.echoes.entries()) {
      if (!model.visible) continue;
      model.rotation.y = this.time * .62 + index;
      model.position.y = interaction.position.y + Math.sin(this.time * 2.25 + index) * .11;
      model.scale.setScalar(this.read.has(id) ? .69 : 1 + Math.sin(this.time * 2) * .047);
    }
  }

  public dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.geometry.dispose();
        (node.material as THREE.Material).dispose();
      }
    });
  }

  private createEcho(position: THREE.Vector3): THREE.Group {
    const model = new THREE.Group();
    model.position.copy(position);
    const seed = new THREE.Mesh(new THREE.OctahedronGeometry(.31),
      new THREE.MeshStandardMaterial({ color: 0xb1a2ff, emissive: 0xa66bff, emissiveIntensity: 1.3, flatShading: true }));
    seed.scale.y = 1.57;
    model.add(seed);
    for (const angle of [-.51, .64]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.51, .021, 7, 34),
        new THREE.MeshBasicMaterial({ color: 0xc59bff, toneMapped: false }));
      ring.rotation.set(1.07, angle, 0);
      model.add(ring);
    }
    return model;
  }
}
