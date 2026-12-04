import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { EcsWorld } from '@tyron/engine/ecs/World';
import type { InputManager } from '@tyron/engine/input/Input';
import type { GameSettings, PlayerSnapshot } from '@tyron/shared/types';
import { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import { PlayerController } from '../gameplay/PlayerController';
import { TerrainSystem } from './TerrainSystem';
import { Village, type Interactable } from './Village';

export interface SceneUpdate {
  health: number;
  stamina: number;
  position: { x: number; z: number };
  interaction?: string;
  entityCount: number;
  chunks: number;
  questStage: number;
}

export class GameScene {
  public readonly scene = new THREE.Scene();
  public readonly world = new EcsWorld();
  public readonly physics = new RAPIER.World({ x: 0, y: -20, z: 0 });
  public readonly terrain: TerrainSystem;
  public readonly village: Village;
  public readonly player: PlayerController;
  public readonly camera = new ThirdPersonCamera();
  private questStage = 0;
  private lastInteraction?: Interactable;

  public constructor(startSnapshot?: PlayerSnapshot) {
    this.scene.background = new THREE.Color(0x87a4a0);
    this.scene.fog = new THREE.FogExp2(0x87a4a0, .0105);
    this.scene.add(new THREE.HemisphereLight(0xaecbcb, 0x27352e, 1.65));
    const sunlight = new THREE.DirectionalLight(0xffebc0, 2.7);
    sunlight.position.set(-45, 75, 30);
    sunlight.castShadow = true;
    sunlight.shadow.mapSize.set(1024, 1024);
    sunlight.shadow.camera.left = -90; sunlight.shadow.camera.right = 90;
    sunlight.shadow.camera.top = 90; sunlight.shadow.camera.bottom = -90;
    this.scene.add(sunlight);
    this.terrain = new TerrainSystem(this.scene, this.physics, RAPIER);
    this.terrain.update(new THREE.Vector3(0, 0, 0));
    const startX = startSnapshot?.position.x ?? -16;
    const startZ = startSnapshot?.position.z ?? -7;
    const start = new THREE.Vector3(startX, startSnapshot?.position.y ?? this.terrain.getHeight(startX, startZ) + 1.15, startZ);
    this.player = new PlayerController(this.physics, RAPIER, start);
    this.player.health = startSnapshot?.health ?? 100;
    this.player.stamina = startSnapshot?.stamina ?? 100;
    this.scene.add(this.player.visual);
    this.village = new Village(this.scene, this.physics, RAPIER, (x, z) => this.terrain.getHeight(x, z));
    this.world.add(this.world.createEntity(), 'player', { persistent: true });
    for (let entity = 0; entity < 18; entity += 1) this.world.add(this.world.createEntity(), 'environment', { procedural: true });
  }

  public configure(settings: GameSettings): void { this.terrain.setRenderDistance(settings.renderDistance); }

  public simulate(delta: number, input: InputManager): SceneUpdate {
    this.physics.integrationParameters.dt = delta;
    this.physics.step();
    this.player.update(delta, input, this.camera.yaw);
    this.player.syncVisual();
    const playerPosition = this.player.position;
    this.terrain.update(playerPosition);
    this.lastInteraction = this.village.nearest(playerPosition);
    if (input.consumePressed('interact') && this.lastInteraction?.id === 'guide') this.questStage = Math.max(1, this.questStage);
    if (input.consumePressed('attack') && this.player.beginAttack() && this.village.damageEnemy(playerPosition)) this.questStage = Math.max(2, this.questStage);
    if (this.village.updateEnemy(delta, playerPosition)) this.player.takeDamage(7);
    if (this.player.health <= 0) this.player.respawn(new THREE.Vector3(-16, this.terrain.getHeight(-16, -7) + 1.15, -7));
    return this.state();
  }

  public render(delta: number, input: InputManager, settings: GameSettings): void {
    this.camera.update(delta, input, this.player.position, settings.cameraSensitivity, (x, z) => this.terrain.getHeight(x, z));
  }

  public snapshot(): PlayerSnapshot {
    const position = this.player.position;
    return { version: 1, position: { x: position.x, y: position.y, z: position.z }, health: this.player.health, stamina: this.player.stamina, collectedItems: this.questStage >= 2 ? ['developer_test:scrap-core'] : [], savedAt: new Date().toISOString() };
  }

  public dispose(): void {
    this.village.dispose();
    this.terrain.dispose();
    this.scene.remove(this.player.visual);
    this.player.dispose();
    this.physics.free();
  }

  private state(): SceneUpdate {
    const position = this.player.position;
    return { health: this.player.health, stamina: this.player.stamina, position, interaction: this.lastInteraction?.label, entityCount: this.world.count, chunks: this.terrain.loadedChunkCount, questStage: this.questStage };
  }
}
