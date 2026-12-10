import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { EcsWorld } from '@tyron/engine/ecs/World';
import type { InputManager } from '@tyron/engine/input/Input';
import type { GameSettings, PlayerSnapshot } from '@tyron/shared/types';
import { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import type { CombatMove } from '../gameplay/CombatMoves';
import type { Footfall } from '../gameplay/FootfallClock';
import type { NexusRole } from '../gameplay/NexusCharacter';
import { PLAYER_CAPSULE_HALF_SEGMENT, PLAYER_CAPSULE_RADIUS, PLAYER_FOOT_OFFSET, PlayerController } from '../gameplay/PlayerController';
import { TerrainSystem } from './TerrainSystem';
import { Village, type Interactable } from './Village';
import { WorldEffects } from './WorldEffects';

export interface SceneUpdate {
  health: number;
  stamina: number;
  position: { x: number; z: number };
  interaction?: string;
  interactionMessage?: string;
  entityCount: number;
  chunks: number;
  questStage: number;
  freezeCooldown: number;
  footstep?: Footfall & { surface: 'grass' | 'stone' };
  voice?: NexusRole;
  releasedMove?: CombatMove;
  enemyHealth?: number;
  enemyFrozen: boolean;
}

export class GameScene {
  public readonly scene = new THREE.Scene();
  public readonly world = new EcsWorld();
  public readonly physics = new RAPIER.World({ x: 0, y: -20, z: 0 });
  public readonly terrain: TerrainSystem;
  public readonly village: Village;
  public readonly player: PlayerController;
  public readonly camera = new ThirdPersonCamera();
  private readonly effects = new WorldEffects(this.scene);
  private readonly cameraProbe = new RAPIER.Ball(.3);
  private readonly identity = new THREE.Quaternion();
  private questStage = 0;
  private lastInteraction?: Interactable;

  public constructor(startSnapshot?: PlayerSnapshot) {
    this.scene.background = new THREE.Color(0xb8d8e4);
    this.scene.fog = new THREE.FogExp2(0xb8d8e4, .012);
    this.scene.add(new THREE.HemisphereLight(0xc4e5ff, 0x677467, 1.7));
    const sunlight = new THREE.DirectionalLight(0xffe3a9, 2.55);
    sunlight.position.set(-45, 75, 30);
    sunlight.castShadow = true;
    sunlight.shadow.mapSize.set(1024, 1024);
    sunlight.shadow.camera.left = -90; sunlight.shadow.camera.right = 90;
    sunlight.shadow.camera.top = 90; sunlight.shadow.camera.bottom = -90;
    this.scene.add(sunlight);
    this.terrain = new TerrainSystem(this.scene, this.physics, RAPIER);
    const requestedStart = startSnapshot ? new THREE.Vector3().copy(startSnapshot.position) : this.groundSpawn(-16, -7);
    this.terrain.update(requestedStart);
    this.village = new Village(this.scene, this.physics, RAPIER, (x, z) => this.terrain.getHeight(x, z));
    const start = startSnapshot ? this.clearSavedSpawn(requestedStart) : requestedStart;
    this.terrain.update(start);
    this.player = new PlayerController(this.physics, RAPIER, start);
    this.player.health = startSnapshot?.health ?? 100;
    this.player.stamina = startSnapshot?.stamina ?? 100;
    if (startSnapshot?.collectedItems.includes('developer_test:scrap-core')) {
      this.questStage = 2;
      this.village.defeatEnemy();
    }
    this.player.visual.rotation.y = this.camera.yaw + Math.PI;
    this.scene.add(this.player.visual);
    this.world.add(this.world.createEntity(), 'player', { persistent: true });
    for (let entity = 0; entity < 18; entity += 1) this.world.add(this.world.createEntity(), 'environment', { procedural: true });
  }

  public configure(settings: GameSettings): void { this.terrain.setRenderDistance(settings.renderDistance); }

  public simulate(delta: number, input: InputManager): SceneUpdate {
    this.physics.integrationParameters.dt = delta;
    this.physics.step();
    const action = this.player.update(delta, input, this.camera.yaw);
    this.player.syncVisual(delta);
    const playerPosition = this.player.position;
    this.terrain.update(playerPosition);
    this.lastInteraction = this.village.nearest(playerPosition);
    let interactionMessage: string | undefined;
    let voice: NexusRole | undefined;
    if (input.consumePressed('interact') && this.lastInteraction) {
      if (this.lastInteraction.id === 'guide') this.questStage = Math.max(1, this.questStage);
      interactionMessage = this.village.interact(this.lastInteraction, playerPosition);
      voice = this.lastInteraction.voice;
      this.player.faceInteraction(this.lastInteraction.position);
    }
    this.village.update(delta);
    if (action.releasedMove === 'freeze') {
      this.village.freezeEnemy(playerPosition);
      this.effects.freeze(this.player.visual.position);
    } else if (action.releasedMove) {
      const yaw = this.player.visual.rotation.y;
      this.effects.sweep(action.releasedMove, this.player.visual.position, yaw);
      if (this.village.strikeEnemy(action.releasedMove, playerPosition, yaw, this.player.body)) this.questStage = Math.max(2, this.questStage);
    }
    this.effects.update(delta, playerPosition, this.terrainHeight);
    if (this.village.updateEnemy(delta, playerPosition)) this.player.takeDamage(7);
    if (this.player.health <= 0) this.player.respawn(this.groundSpawn(-16, -7));
    const surface = this.player.visual.position.y > this.terrain.getHeight(playerPosition.x, playerPosition.z) + .24 ? 'stone' : 'grass';
    const footstep = action.footstep ? { ...action.footstep, surface } as const : undefined;
    return {
      health: this.player.health, stamina: this.player.stamina, position: this.player.position,
      interaction: this.lastInteraction?.label, interactionMessage, entityCount: this.world.count, chunks: this.terrain.loadedChunkCount,
      questStage: this.questStage, freezeCooldown: this.player.freezeCooldown, footstep, voice, releasedMove: action.releasedMove,
      enemyHealth: this.village.enemyHealth > 0 && playerPosition.distanceTo(this.village.enemy.position) < 9 ? this.village.enemyHealth : undefined,
      enemyFrozen: this.village.isEnemyFrozen,
    };
  }

  public render(delta: number, input: InputManager, settings: GameSettings): void {
    this.camera.update(delta, input, this.player.position, settings.cameraSensitivity, this.terrainHeight, this.cameraTravel);
  }

  public snapshot(): PlayerSnapshot {
    const position = this.player.position;
    return { version: 1, position: { x: position.x, y: position.y, z: position.z }, health: this.player.health, stamina: this.player.stamina, collectedItems: this.questStage >= 2 ? ['developer_test:scrap-core'] : [], savedAt: new Date().toISOString() };
  }

  public dispose(): void {
    this.village.dispose();
    this.effects.dispose();
    this.terrain.dispose();
    this.scene.remove(this.player.visual);
    this.player.dispose();
    this.physics.free();
  }

  private groundSpawn(x: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(x, this.terrain.getHeight(x, z) + PLAYER_FOOT_OFFSET + .06, z);
  }

  private clearSavedSpawn(position: THREE.Vector3): THREE.Vector3 {
    // Populate Rapier's query structures before checking a save made with older colliders.
    this.physics.step();
    position.y = Math.max(position.y, this.groundSpawn(position.x, position.z).y);
    const capsule = new RAPIER.Capsule(PLAYER_CAPSULE_HALF_SEGMENT - .045, PLAYER_CAPSULE_RADIUS + .045);
    const isFree = (point: THREE.Vector3) => !this.physics.intersectionWithShape(point, this.identity, capsule, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
    if (isFree(position)) return position;
    for (let radius = 1; radius <= 8; radius += 1) {
      for (let point = 0; point < 12; point += 1) {
        const angle = point * Math.PI / 6;
        const candidate = this.groundSpawn(position.x + Math.cos(angle) * radius, position.z + Math.sin(angle) * radius);
        if (isFree(candidate)) return candidate;
      }
    }
    return this.groundSpawn(-16, -7);
  }

  private readonly terrainHeight = (x: number, z: number): number => this.terrain.getHeight(x, z);

  private readonly cameraTravel = (target: THREE.Vector3, arm: THREE.Vector3): number => {
    if (arm.lengthSq() < .0001) return 1;
    const hit = this.physics.castShape(target, this.identity, arm, this.cameraProbe, .035, 1, false,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.player.body);
    return hit?.time_of_impact ?? 1;
  };

}
