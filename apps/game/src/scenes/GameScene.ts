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
import { WindSkiff, type SkiffStatus } from '../gameplay/WindSkiff';
import { TerrainSystem } from './TerrainSystem';
import { nexusPoint, nexusStart } from './NexusLayout';
import type { loadBlueprintAssets } from '../world/BlueprintWorld';
import { arrival, cityAt, cityOrder, cityPlans, nextCity, type CityId, type Destination } from '../world/CityPlans';
import { TYRON_WORLD_ID, tyronBlueprint } from '../world/TyronBlueprint';
import { compactSavedPoint } from '../world/CapitalSpacing';
import { Village, type Interactable } from './Village';
import { WorldEffects } from './WorldEffects';
import { DayNight } from './DayNight';

const SCRAP_CORE = 'developer_test:scrap-core';
const QUEST_ITEMS = new Set([SCRAP_CORE, SHIPMENT_CRATE, CHRONO_COMPASS]);

export interface QuestObjective {
  title?: string;
  description: string;
  distance?: number;
  bearing?: number;
}

export interface SceneUpdate {
  health: number;
  stamina: number;
  position: { x: number; z: number };
  heading: number;
  minutes: number;
  vehicle?: SkiffStatus;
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
  public readonly skiff: WindSkiff;
  public readonly daylight: DayNight;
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

  public constructor(startSnapshot?: PlayerSnapshot, assets?: Awaited<ReturnType<typeof loadBlueprintAssets>>) {
    const items = startSnapshot?.collectedItems ?? [];
    this.savedItems = items.filter((item) => !QUEST_ITEMS.has(item));
    this.daylight = new DayNight(this.scene, startSnapshot?.worldTime);
    this.scene.add(this.interiorLight);
    this.terrain = new TerrainSystem(this.scene, this.physics, RAPIER, assets, this.savedItems);
    this.addWorldBoundary();
    const startLocation = arrival('nexus');
    const requestedStart = startSnapshot ? this.savedPosition(startSnapshot) : this.groundSpawn(...startLocation.position);
    if (startSnapshot) {
      const savedCity = cityAt(requestedStart.x, requestedStart.z);
      if (savedCity) this.camera.face(arrival(savedCity).yaw);
    } else this.camera.face(startLocation.yaw);
    this.terrain.update(requestedStart);
    this.village = new Village(this.scene, this.physics, RAPIER, (x, z) => this.terrain.getHeight(x, z));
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
    const savedSkiff = startSnapshot?.skiff;
    const skiffPosition = savedSkiff ? { ...savedSkiff, ...this.savedMapPoint(savedSkiff.x, savedSkiff.z, startSnapshot?.world) } : undefined;
    this.skiff = new WindSkiff(this.scene, this.physics, RAPIER, tyronBlueprint.floor, tyronBlueprint.map.world.width / 2, skiffPosition);
    if (startSnapshot?.skiff?.mounted && this.skiff.canBoard(start)) {
      this.skiff.board(this.player);
      this.camera.face(this.skiff.heading + Math.PI);
    }
    this.world.add(this.world.createEntity(), 'player', { persistent: true });
    for (let entity = 0; entity < 18; entity += 1) this.world.add(this.world.createEntity(), 'environment', { procedural: true });
  }

  public configure(settings: GameSettings): void { this.terrain.setRenderDistance(settings.renderDistance); }

  public travel(destination: Destination): string {
    const { position, yaw } = arrival(destination);
    const landing = this.groundSpawn(...position);
    this.terrain.update(landing);
    if (this.skiff.mounted) {
      this.skiff.leave(this.player, landing);
      this.physics.step();
      this.skiff.recall(this.player, yaw + Math.PI);
    } else this.player.relocate(landing);
    this.camera.face(yaw);
    this.player.visual.rotation.y = yaw + Math.PI;
    this.lastInteraction = undefined;
    return destination === 'nexus' ? 'Central Nexus' : `${cityPlans[destination].name} · ${cityPlans[destination].district}`;
  }

  public mapState() {
    const { x, z } = this.player.position;
    return { position: { x, z }, completed: cityOrder.filter((id) => this.savedItems.includes(cityPlans[id].reward)) };
  }

  public simulate(delta: number, input: InputManager): SceneUpdate {
    this.daylight.advance(delta);
    this.physics.integrationParameters.dt = delta;
    this.physics.step();
    const action = this.skiff.mounted ? undefined : this.player.update(delta, input, this.camera.yaw);
    if (!this.skiff.mounted) this.player.syncVisual(delta);
    this.skiff.update(delta, input, this.player);
    const playerPosition = this.player.position;
    this.terrain.update(playerPosition);
    this.terrain.updateResidents(delta);
    this.terrain.cities.update(delta, playerPosition);
    this.lastInteraction = this.skiff.mounted ? undefined : this.village.nearest(playerPosition, this.terrain.cities.interactions);
    let interactionMessage: string | undefined;
    let voice: NexusRole | undefined;
    const target = this.lastInteraction;
    const room = this.village.roomAt(playerPosition) ?? this.terrain.cities.roomAt(playerPosition);
    if (input.consumePressed('recallSkiff') && !this.skiff.mounted) {
      interactionMessage = !room && this.skiff.recall(this.player, this.camera.yaw + Math.PI)
        ? 'Windskiff recalled. Approach it and press F to board.' : 'Find some clear ground to recall the windskiff.';
    }
    const boardable = this.skiff.canBoard(playerPosition) && !room
      && (!target || playerPosition.distanceToSquared(target.position) > playerPosition.distanceToSquared(this.skiff.boardPoint));
    if (input.consumePressed('interact')) {
      if (this.skiff.mounted) {
        if (!this.skiff.dismount(this.player)) interactionMessage = 'Slow down and leave room beside the windskiff to dismount.';
      } else if (boardable) {
        this.skiff.board(this.player);
        this.camera.face(this.skiff.heading + Math.PI);
        interactionMessage = 'WASD to drive. Hold Shift to boost or Space to brake.';
      } else if (target) {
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
    }
    this.village.update(delta, playerPosition, this.shipment.stage === 'recover');
    if (action?.releasedMove === 'freeze') {
      this.village.freezeEnemy(playerPosition);
      this.village.cargoLift.freezeAt(playerPosition);
      this.effects.freeze(this.player.visual.position);
    } else if (action?.releasedMove) {
      const yaw = this.player.visual.rotation.y;
      this.effects.sweep(action.releasedMove, this.player.visual.position, yaw);
      if (this.village.strikeEnemy(action.releasedMove, playerPosition, yaw, this.player.body)) this.questStage = 2;
    }
    this.compassCooldown = Math.max(0, this.compassCooldown - delta);
    const compassScanned = input.consumePressed('compass') && !this.skiff.mounted && this.shipment.hasCompass && this.compassCooldown === 0;
    if (compassScanned) {
      this.compassCooldown = .85;
      interactionMessage = this.compass.scan(playerPosition);
      this.effects.compassPulse(this.player.visual.position);
    }
    this.compass.update(delta);
    this.effects.update(delta, playerPosition, this.terrainHeight);
    if (this.village.updateEnemy(delta, playerPosition)) this.player.takeDamage(7);
    if (this.player.health <= 0) {
      const respawn = this.groundSpawn(nexusStart.x, nexusStart.z);
      if (this.skiff.mounted) this.skiff.leave(this.player, respawn);
      this.player.respawn(respawn);
    }
    const district = cityAt(playerPosition.x, playerPosition.z);
    const surface = room || tyronBlueprint.isPaved(playerPosition.x, playerPosition.z)
      || this.player.visual.position.y > this.terrain.getHeight(playerPosition.x, playerPosition.z) + .24 ? 'stone' : 'grass';
    const footstep = action?.footstep ? { ...action.footstep, surface } as const : undefined;
    return {
      health: this.player.health, stamina: this.player.stamina, position: this.player.position, heading: this.player.visual.rotation.y,
      minutes: this.daylight.minutes, vehicle: this.skiff.status,
      interaction: this.skiff.mounted ? 'Dismount windskiff' : boardable ? 'Board the windskiff' : this.lastInteraction?.label,
      interactionMessage, entityCount: this.world.count, chunks: this.terrain.loadedChunkCount,
      questStage: this.questStage, freezeCooldown: this.player.freezeCooldown, footstep, voice, releasedMove: action?.releasedMove,
      shipmentStage: this.shipment.stage, objective: this.updateObjective(playerPosition, delta, room?.id, district),
      liftCue: this.liftCue(playerPosition),
      compass: this.shipment.hasCompass ? { recorded: this.compass.count, total: this.compass.total } : undefined, compassScanned,
      enemyHealth: this.village.enemyHealth > 0 && playerPosition.distanceTo(this.village.enemy.position) < 9 ? this.village.enemyHealth : undefined,
      enemyFrozen: this.village.isEnemyFrozen,
      location: room?.name ?? (district ? cityPlans[district].name : undefined),
    };
  }

  public render(delta: number, input: InputManager, settings: GameSettings): void {
    const player = this.player.position;
    this.daylight.positionLights(player);
    if (this.skiff.mounted && (this.skiff.status?.speed ?? 0) > 1) this.camera.followHeading(this.skiff.heading, delta);
    const room = this.village.roomAt(player) ?? this.terrain.cities.roomAt(player);
    this.interiorLight.intensity = THREE.MathUtils.lerp(this.interiorLight.intensity, room ? 13.5 : 0, Math.min(1, delta * 9));
    this.interiorLight.position.set(player.x, room ? room.floor + 2.33 : player.y + 1.5, player.z);
    this.camera.update(delta, input, player, settings.cameraSensitivity, this.terrainHeight, this.cameraTravel,
      this.skiff.mounted ? 'skiff' : room ? 'interior' : 'foot');
  }

  public snapshot(): PlayerSnapshot {
    const position = this.player.position;
    const collectedItems = [...this.savedItems];
    if (this.questStage === 2) collectedItems.push(SCRAP_CORE);
    if (this.shipment.stage === 'deliver') collectedItems.push(SHIPMENT_CRATE);
    if (this.shipment.hasCompass) collectedItems.push(CHRONO_COMPASS);
    return {
      version: 1, world: TYRON_WORLD_ID, position: { x: position.x, y: position.y, z: position.z },
      health: this.player.health, stamina: this.player.stamina, collectedItems,
      worldTime: this.daylight.time, skiff: this.skiff.snapshot(),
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
    this.daylight.dispose();
    this.skiff.dispose();
    this.terrain.dispose();
    this.scene.remove(this.player.visual);
    this.player.dispose();
    this.physics.free();
  }

  private updateObjective(player: THREE.Vector3, delta: number, roomId?: string, district?: CityId): QuestObjective {
    const step = this.shipment.objective;
    const nextEcho = this.shipment.hasCompass ? this.compass.nextEcho(player) : undefined;
    const targetId = step.building && roomId !== step.building ? `door:${step.building}` : step.target;
    let target = nextEcho?.position ?? this.village.interactables.find((item) => item.id === targetId)?.position;
    let description: string = step.description;
    let title: string | undefined;
    if (nextEcho) description = 'Follow the compass needle to a revealed time echo.';
    else if (this.shipment.hasCompass && this.compass.count === this.compass.total) description = 'Shipment delivered. All three time echoes recorded.';
    if (district) {
      title = 'Capital Ledger';
      const next = nextCity(this.savedItems);
      target = next === district ? this.terrain.cities.serviceTarget(district, roomId) : undefined;
      description = next === district ? `${cityPlans[district].hall.action} at ${cityPlans[district].hall.name}.`
        : next ? `Visit ${cityPlans[next].hall.name} in ${cityPlans[next].name}. Press M to travel.`
          : 'All four cities stamped the ledger. The Nexus lens frame is complete.';
    }
    this.objectiveMarker.visible = Boolean(target);
    if (!target) return { title, description };
    this.objectiveMarker.position.copy(target).y += .85;
    this.objectiveMarker.rotation.y += delta * 1.7;
    const x = target.x - player.x;
    const z = target.z - player.z;
    const bearing = THREE.MathUtils.radToDeg(this.camera.yaw + Math.PI - Math.atan2(x, z));
    return { title, description, distance: Math.round(Math.hypot(x, z)), bearing };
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

  private addWorldBoundary(): void {
    const { width, length } = tyronBlueprint.map.world;
    for (const side of [-1, 1]) {
      this.physics.createCollider(RAPIER.ColliderDesc.cuboid(1, 80, length / 2 + 2).setTranslation(side * (width / 2 + 1), 0, 0));
      this.physics.createCollider(RAPIER.ColliderDesc.cuboid(width / 2 + 2, 80, 1).setTranslation(0, 0, side * (length / 2 + 1)));
    }
  }

  private savedPosition(snapshot: PlayerSnapshot): THREE.Vector3 {
    const { x, y, z } = snapshot.position;
    if (![x, y, z].every(Number.isFinite)) return this.groundSpawn(nexusStart.x, nexusStart.z);
    const point = this.savedMapPoint(x, z, snapshot.world);
    const { width, length } = tyronBlueprint.map.world;
    return new THREE.Vector3(
      THREE.MathUtils.clamp(point.x, 1 - width / 2, width / 2 - 1), y,
      THREE.MathUtils.clamp(point.z, 1 - length / 2, length / 2 - 1),
    );
  }

  private savedMapPoint(x: number, z: number, world: PlayerSnapshot['world']): { x: number; z: number } {
    if (!world) return nexusPoint(x, z);
    if (world === TYRON_WORLD_ID || Math.hypot(x, z) <= 80) return { x, z };
    if (world === 'tyron-capital-v2' || world === 'tyron-capital-v3') {
      const laneX = x - 39, laneZ = z - 109;
      if (laneX >= -41 && laneX <= 81 && Math.abs(laneZ) <= 36) return nexusPoint(laneX, laneZ);
      return compactSavedPoint(x, z, world);
    }
    const laneX = x - 94, laneZ = z - 195;
    if (laneX >= -43 && laneX <= 85 && Math.abs(laneZ) <= 37) {
      return nexusPoint(laneX >= 66 && Math.abs(laneZ - 8.2) < 4 ? laneX - 6 : laneX, laneZ);
    }
    return compactSavedPoint(x, z);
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
    return this.groundSpawn(nexusStart.x, nexusStart.z);
  }

  private readonly terrainHeight = (x: number, z: number): number => this.terrain.getHeight(x, z);

  private readonly cameraTravel = (target: THREE.Vector3, arm: THREE.Vector3): number => {
    if (arm.lengthSq() < .0001) return 1;
    const hit = this.physics.castShape(target, this.identity, arm, this.cameraProbe, .035, 1, false,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.player.body,
      (collider) => !this.skiff.mounted || !this.skiff.owns(collider));
    return hit?.time_of_impact ?? 1;
  };

}
