/// <reference types="vite/client" />

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { CapeCloth } from './CapeCloth';
import type { Gait } from './FootfallClock';

export type NexusRole = 'martheous' | 'worker' | 'villager' | 'mechanic' | 'merchant' | 'guard' | 'elder';
type Locomotion = Gait | 'walk';
const residentAssets = new Map<NexusRole, Promise<GLTF>>();

const clothing: Record<NexusRole, number> = {
  martheous: 0x813338, worker: 0x766348, villager: 0x44534f, mechanic: 0x806344,
  merchant: 0x73384e, guard: 0x545765, elder: 0x343540,
};

export class NexusCharacter {
  public readonly visual = new THREE.Group();
  private readonly fallback = new THREE.Group();
  private model?: THREE.Group;
  private sword?: THREE.Object3D;
  private cape?: CapeCloth;
  private readonly timeMaterials = new Set<THREE.MeshStandardMaterial>();
  private glow = 0;
  private mixer?: THREE.AnimationMixer;
  private activeAction?: THREE.AnimationAction;
  private locomotionPhase?: number;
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
    this.locomotionPhase = undefined;
    this.current = { name, repeat, speed };
    if (this.sword) this.sword.visible = name === 'attack' || name === 'heavy';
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
    if (previous && previous !== action) {
      const blend = name === 'idle' || name === 'idle-alt' || name === 'walk' || name === 'jog' || name === 'sprint' ? .21 : .1;
      action.crossFadeFrom(previous, blend, false);
    }
  }

  public playLocomotion(gait: Locomotion, phase: number): void {
    this.play(gait, true, 0);
    this.locomotionPhase = phase;
    const action = this.actions.get(gait);
    if (action) action.time = action.getClip().duration * phase;
  }

  public update(delta: number): void { this.mixer?.update(delta); }

  public updateCape(delta: number): void { this.cape?.update(delta); }

  public setTimeGlow(strength: number): void {
    this.glow = strength;
    for (const material of this.timeMaterials) material.emissiveIntensity = .2 + strength * 2.2;
  }

  public dispose(): void {
    this.disposed = true;
    this.mixer?.stopAllAction();
    if (this.model) this.mixer?.uncacheRoot(this.model);
    this.cape?.dispose();
    this.disposeModel(this.visual, this.role !== 'martheous' && this.model !== undefined);
  }

  private async load(): Promise<void> {
    const resident = this.role !== 'martheous';
    const source = () => new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/nexus-characters/${this.role}.glb`);
    let pending = resident ? residentAssets.get(this.role) : undefined;
    if (!pending) {
      pending = source();
      if (resident) {
        pending = pending.catch((error: unknown) => {
          residentAssets.delete(this.role);
          throw error;
        });
        residentAssets.set(this.role, pending);
      }
    }
    const asset = await pending;
    if (this.disposed) {
      if (!resident) this.disposeModel(asset.scene);
      return;
    }
    const model = resident ? clone(asset.scene) as THREE.Group : asset.scene;
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = true;
      object.receiveShadow = true;
      if (object instanceof THREE.SkinnedMesh) object.frustumCulled = false;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (!resident && material instanceof THREE.MeshStandardMaterial && material.name.startsWith('Time energy')) this.timeMaterials.add(material);
      }
    });
    this.model = model;
    this.sword = model.getObjectByName('DrawnBlade');
    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of asset.animations) this.actions.set(clip.name, this.mixer.clipAction(clip));
    this.visual.remove(this.fallback);
    this.disposeModel(this.fallback);
    this.visual.add(model);
    if (this.role === 'martheous') {
      const previews: THREE.Object3D[] = [];
      model.traverse((object) => { if (object.userData.capePreview === true) previews.push(object); });
      if (previews.length > 0) {
        this.cape = CapeCloth.attach(this.visual, model);
        if (this.cape) for (const preview of previews) preview.visible = false;
      }
    }
    if (this.locomotionPhase !== undefined) this.playLocomotion(this.current.name as Locomotion, this.locomotionPhase);
    else this.play(this.current.name, this.current.repeat, this.current.speed);
    this.setTimeGlow(this.glow);
    this.mixer.update(0);
    this.updateCape(0);
  }

  private disposeModel(model: THREE.Object3D, shared = false): void {
    const skeletons = new Set<THREE.Skeleton>();
    const materials = new Set<THREE.Material>();
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
      if (!shared) {
        object.geometry.dispose();
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
      }
    });
    for (const skeleton of skeletons) skeleton.dispose();
    for (const material of materials) material.dispose();
  }
}
