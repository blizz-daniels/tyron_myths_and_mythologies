import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { EcsWorld } from '@tyron/engine/ecs/World';
import type { InputManager } from '@tyron/engine/input/Input';
import type { GameSettings, PlayerSnapshot, ShipmentStage } from '@tyron/shared/types';
import { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import { freezeTime, type CombatMove } from '../gameplay/CombatMoves';
import { ChronoCompass } from '../gameplay/ChronoCompass';
import type { Footfall } from '../gameplay/FootfallClock';
import type { NexusRole } from '../gameplay/NexusCharacter';
import { CHRONO_COMPASS, MissingShipment, SHIPMENT_CRATE, SHIPMENT_TITLE } from '../gameplay/MissingShipment';
import { PLAYER_CAPSULE_HALF_SEGMENT, PLAYER_CAPSULE_RADIUS, PLAYER_FOOT_OFFSET, PlayerController } from '../gameplay/PlayerController';
import { TerrainSystem } from './TerrainSystem';
import { eastGateSite } from './NexusLayout';
import { Village, type Interactable } from './Village';
import { WorldEffects } from './WorldEffects';

const SCRAP_CORE = 'developer_test:scrap-core';
const QUEST_ITEMS = new Set([SCRAP_CORE, SHIPMENT_CRATE, CHRONO_COMPASS]);

export interface QuestObjective {
  description: string;
  distance?: number;
  bearing?: number;
}

export interface SceneUpdate {
  health: number;
  stamina: number;
  position: { x: number; z: number };
  interaction?: string;
  interactionMessage?: string;
  entityCount: number;
  chunks: number;
  questStage: number;
  shipmentStage: ShipmentStage;
  objective: QuestObjective;
  liftCue?: string;
  compass?: { recorded: number; total: number };
  compassScanned: boolean;
  freezeCooldown: number;
  footstep?: Footfall & { surface: 'grass' | 'stone' };
  voice?: NexusRole;
  releasedMove?: CombatMove;
  enemyHealth?: number;
  enemyFrozen: boolean;
  location?: string;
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
  private readonly shipment: MissingShipment;
  private readonly compass: ChronoCompass;
  private readonly savedItems: string[];
  private readonly objectiveMarker = new THREE.Mesh(
    new THREE.OctahedronGeometry(.157),
    new THREE.MeshBasicMaterial({ color: 0xffdb7f, toneMapped: false }),
  );
  private readonly cameraProbe = new RAPIER.Ball(.3);
  private readonly interiorLight = new THREE.PointLight(0xffbd75, 0, 7.5, 2);
  private readonly identity = new THREE.Quaternion();
  private questStage: 0 | 1 | 2 = 0;
  private compassCooldown = 0;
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
    this.scene.add(this.interiorLight);
    this.terrain = new TerrainSystem(this.scene, this.physics, RAPIER);
    const requestedStart = startSnapshot ? new THREE.Vector3().copy(startSnapshot.position) : this.groundSpawn(-16, -7);
    this.terrain.update(requestedStart);
    this.village = new Village(this.scene, this.physics, RAPIER, (x, z) => this.terrain.getHeight(x, z));
    const items = startSnapshot?.collectedItems ?? [];
    this.savedItems = items.filter((item) => !QUEST_ITEMS.has(item));
    this.shipment = new MissingShipment(startSnapshot?.questProgress?.shipment, items);
    this.compass = new ChronoCompass(this.scene, this.terrainHeight, this.shipment.hasCompass ? startSnapshot?.questProgress : undefined);
    this.village.interactables.push(...this.compass.interactables);
    this.village.cargoLift.setRecovered(this.shipment.crateRecovered);
    this.objectiveMarker.name = SHIPMENT_TITLE + ' objective';
    this.objectiveMarker.visible = false;
    this.scene.add(this.objectiveMarker);
    const start = startSnapshot ? this.clearSavedSpawn(requestedStart) : requestedStart;
    this.terrain.update(start);
    this.player = new PlayerController(this.physics, RAPIER, start);
    this.player.health = startSnapshot?.health ?? 100;
    this.player.stamina = startSnapshot?.stamina ?? 100;
    this.questStage = items.includes(SCRAP_CORE) ? 2 : startSnapshot?.questProgress?.firstSteps ?? 0;
    if (this.questStage === 2) this.village.defeatEnemy();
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
    const target = this.lastInteraction;
    if (input.consumePressed('interact') && target) {
      if (target.id === 'guide' && this.questStage === 0) this.questStage = 1;
      const defaultMessage = this.village.interact(target, playerPosition);
      interactionMessage = this.shipment.interact(target.id, this.village.cargoLift.pickupStatus) ?? defaultMessage;
      this.village.cargoLift.setRecovered(this.shipment.crateRecovered);
      voice = target.voice;
      if (target.rest) {
        this.player.health = 100;
        this.player.stamina = 100;
      }
      this.player.faceInteraction(target.position);
    }
    this.village.update(delta, playerPosition, this.shipment.stage === 'recover');
    if (action.releasedMove === 'freeze') {
      this.village.freezeEnemy(playerPosition);
      this.village.cargoLift.freezeAt(playerPosition);
      this.effects.freeze(this.player.visual.position);
    } else if (action.releasedMove) {
      const yaw = this.player.visual.rotation.y;
      this.effects.sweep(action.releasedMove, this.player.visual.position, yaw);
      if (this.village.strikeEnemy(action.releasedMove, playerPosition, yaw, this.player.body)) this.questStage = 2;
    }
    this.compassCooldown = Math.max(0, this.compassCooldown - delta);
    const compassScanned = input.consumePressed('compass') && this.shipment.hasCompass && this.compassCooldown === 0;
    if (compassScanned) {
      this.compassCooldown = .85;
      interactionMessage = this.compass.scan(playerPosition);
      this.effects.compassPulse(this.player.visual.position);
    }
    this.compass.update(delta);
    this.effects.update(delta, playerPosition, this.terrainHeight);
    if (this.village.updateEnemy(delta, playerPosition)) this.player.takeDamage(7);
    if (this.player.health <= 0) this.player.respawn(this.groundSpawn(-16, -7));
    const room = this.village.roomAt(playerPosition);
    const surface = room || this.player.visual.position.y > this.terrain.getHeight(playerPosition.x, playerPosition.z) + .24 ? 'stone' : 'grass';
    const footstep = action.footstep ? { ...action.footstep, surface } as const : undefined;
    return {
      health: this.player.health, stamina: this.player.stamina, position: this.player.position,
      interaction: this.lastInteraction?.label, interactionMessage, entityCount: this.world.count, chunks: this.terrain.loadedChunkCount,
      questStage: this.questStage, freezeCooldown: this.player.freezeCooldown, footstep, voice, releasedMove: action.releasedMove,
      shipmentStage: this.shipment.stage, objective: this.updateObjective(playerPosition, delta, room?.id),
      liftCue: this.liftCue(playerPosition),
      compass: this.shipment.hasCompass ? { recorded: this.compass.count, total: this.compass.total } : undefined, compassScanned,
      enemyHealth: this.village.enemyHealth > 0 && playerPosition.distanceTo(this.village.enemy.position) < 9 ? this.village.enemyHealth : undefined,
      enemyFrozen: this.village.isEnemyFrozen,
      location: room?.name,
    };
  }

  public render(delta: number, input: InputManager, settings: GameSettings): void {
    const player = this.player.position;
    const room = this.village.roomAt(player);
    this.interiorLight.intensity = THREE.MathUtils.lerp(this.interiorLight.intensity, room ? 13.5 : 0, Math.min(1, delta * 9));
    this.interiorLight.position.set(player.x, room ? room.floor + 2.33 : player.y + 1.5, player.z);
    this.camera.update(delta, input, player, settings.cameraSensitivity, this.terrainHeight, this.cameraTravel, room ? 3.35 : 14);
  }

  public snapshot(): PlayerSnapshot {
    const position = this.player.position;
    const collectedItems = [...this.savedItems];
    if (this.questStage === 2) collectedItems.push(SCRAP_CORE);
    if (this.shipment.stage === 'deliver') collectedItems.push(SHIPMENT_CRATE);
    if (this.shipment.hasCompass) collectedItems.push(CHRONO_COMPASS);
    return {
      version: 1, position: { x: position.x, y: position.y, z: position.z },
      health: this.player.health, stamina: this.player.stamina, collectedItems,
      questProgress: { firstSteps: this.questStage, shipment: this.shipment.stage, ...this.compass.state },
      savedAt: new Date().toISOString(),
    };
  }

  public dispose(): void {
    this.village.dispose();
    this.compass.dispose();
    this.objectiveMarker.removeFromParent();
    this.objectiveMarker.geometry.dispose();
    this.objectiveMarker.material.dispose();
    this.effects.dispose();
    this.terrain.dispose();
    this.scene.remove(this.player.visual);
    this.player.dispose();
    this.physics.free();
  }

  private updateObjective(player: THREE.Vector3, delta: number, roomId?: string): QuestObjective {
    const step = this.shipment.objective;
    const nextEcho = this.shipment.hasCompass ? this.compass.nextEcho(player) : undefined;
    const targetId = step.building && roomId !== step.building ? `door:${step.building}` : step.target;
    let target = nextEcho?.position ?? this.village.interactables.find((item) => item.id === targetId)?.position;
    let description: string = step.description;
    if (nextEcho) description = 'Follow the compass needle to a revealed time echo.';
    else if (this.shipment.hasCompass && this.compass.count === this.compass.total) description = 'Shipment delivered. All three time echoes recorded.';
    const outside = player.x > eastGateSite.x + .5;
    const needsGate = (this.shipment.stage === 'recover' && !outside) || (this.shipment.stage === 'deliver' && outside);
    if (needsGate) {
      const x = eastGateSite.x + (outside ? -2.6 : 2.6);
      const z = eastGateSite.z;
      target = new THREE.Vector3(x, this.terrain.getHeight(x, z) + .98, z);
    }
    this.objectiveMarker.visible = Boolean(target);
    if (!target) return { description };
    this.objectiveMarker.position.copy(target).y += .85;
    this.objectiveMarker.rotation.y += delta * 1.7;
    const x = target.x - player.x;
    const z = target.z - player.z;
    const bearing = THREE.MathUtils.radToDeg(this.camera.yaw + Math.PI - Math.atan2(x, z));
    return { description, distance: Math.round(Math.hypot(x, z)), bearing };
  }

  private liftCue(player: THREE.Vector3): string | undefined {
    const lift = this.village.cargoLift;
    if (this.shipment.stage !== 'recover' || !lift.canReach(player)) return;
    if (lift.pickupStatus === 'ready') return 'Carriage secured · Press F to recover the crate';
    if (lift.pickupStatus === 'out-of-line') return 'Frozen out of reach · Wait for the carriage to resume';
    if (!lift.atLanding) return 'Wait for the carriage to align with the landing';
    if (this.player.freezeCooldown > 0) return 'Carriage aligned · Freeze Time is recharging';
    if (this.player.stamina < freezeTime.cost) return 'Carriage aligned · Recover stamina to cast';
    return 'Carriage aligned · Press E to Freeze Time';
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
