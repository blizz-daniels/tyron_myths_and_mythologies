/// <reference types="vite/client" />

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export type NexusRole = 'martheous' | 'worker' | 'villager' | 'mechanic' | 'merchant' | 'guard' | 'elder';

const clothing: Record<NexusRole, number> = {
  martheous: 0x813338, worker: 0x766348, villager: 0x44534f, mechanic: 0x806344,
  merchant: 0x73384e, guard: 0x545765, elder: 0x343540,
};

export class NexusCharacter {
  public readonly visual = new THREE.Group();
  private readonly fallback = new THREE.Group();
  private model?: THREE.Group;
  private sword?: THREE.Object3D;
  private mixer?: THREE.AnimationMixer;
  private activeAction?: THREE.AnimationAction;
  private current = { name: 'idle', repeat: true, speed: 1 };
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private disposed = false;

  public constructor(private readonly role: NexusRole, scale: number) {
    this.visual.name = role;
    this.visual.scale.setScalar(scale);
    const tunic = new THREE.Mesh(new THREE.CylinderGeometry(.23, .29, 1.05, 7), new THREE.MeshStandardMaterial({ color: clothing[role] }));
    tunic.position.y = .84;
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(.14, 1), new THREE.MeshStandardMaterial({ color: 0x9f6b4e }));
    head.position.y = 1.58;
    this.fallback.add(tunic, head);
    this.visual.add(this.fallback);
    if (typeof window !== 'undefined') {
      void this.load().catch((error: unknown) => {
        if (!this.disposed) console.warn(`Unable to load ${role}.`, error);
      });
    }
  }

  public play(name: string, repeat = true, speed = 1, restart = false): void {
    this.current = { name, repeat, speed };
    if (this.sword) this.sword.visible = name === 'attack';
    const action = this.actions.get(name);
    if (!action) return;
    action.setEffectiveTimeScale(speed);
    if (this.activeAction === action && !restart) return;

    const previous = this.activeAction;
    this.activeAction = action;
    action.reset().setEffectiveWeight(1).setEffectiveTimeScale(speed);
    action.setLoop(repeat ? THREE.LoopRepeat : THREE.LoopOnce, repeat ? Infinity : 1);
    action.clampWhenFinished = !repeat;
    action.play();
    if (previous && previous !== action) action.crossFadeFrom(previous, .11, false);
  }

  public update(delta: number): void { this.mixer?.update(delta); }

  public dispose(): void {
    this.disposed = true;
    this.mixer?.stopAllAction();
    if (this.model) this.mixer?.uncacheRoot(this.model);
    this.disposeModel(this.visual);
  }

  private async load(): Promise<void> {
    const asset = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/nexus-characters/${this.role}.glb`);
    const model = asset.scene;
    if (this.disposed) {
      this.disposeModel(model);
      return;
    }
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = true;
      object.receiveShadow = true;
      if (object instanceof THREE.SkinnedMesh) object.frustumCulled = false;
    });
    this.model = model;
    this.sword = model.getObjectByName('DrawnBlade');
    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of asset.animations) this.actions.set(clip.name, this.mixer.clipAction(clip));
    this.visual.remove(this.fallback);
    this.disposeModel(this.fallback);
    this.visual.add(model);
    this.play(this.current.name, this.current.repeat, this.current.speed);
    this.mixer.update(0);
  }

  private disposeModel(model: THREE.Object3D): void {
    const skeletons = new Set<THREE.Skeleton>();
    const materials = new Set<THREE.Material>();
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    });
    for (const skeleton of skeletons) skeleton.dispose();
    for (const material of materials) material.dispose();
  }
}
