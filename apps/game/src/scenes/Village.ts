import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { bladeMoves, freezeTime, SCRAP_CREATURE_HEALTH, type BladeMove } from '../gameplay/CombatMoves';
import { NexusCharacter, type NexusRole } from '../gameplay/NexusCharacter';
import { fortifications, shrine, steamWorkshop, type StructureCollider } from './NexusLandmarks';
import { buildShop, GROUND_FLOOR, UPPER_FLOOR, type ShopInterior } from './NexusBuildings';
import { CargoLift } from './CargoLift';
import { NexusDoor } from './NexusDoor';
import { townLots, workshopSite } from './NexusLayout';
import { addShopPlaque, marketStall, noticeBoard, pavedStreets, streetLamp, villageWell } from './NexusStreets';

export interface Interactable {
  id: string;
  label: string;
  position: THREE.Vector3;
  range: number;
  message: string;
  voice?: NexusRole;
  floorRange?: number;
  available?: (player: THREE.Vector3) => boolean;
  activate?: (player: THREE.Vector3) => string;
  rest?: boolean;
}

interface Resident {
  character: NexusCharacter;
  interaction: Interactable;
  homeYaw: number;
  talkingFor: number;
  repeatTalk: boolean;
}

interface Interior {
  model: ShopInterior;
  inverse: THREE.Matrix4;
  door: NexusDoor;
  doorway: Interactable;
}

interface ResidentIdentity {
  id: string;
  role: NexusRole;
  title: string;
  line: string;
  yaw: number;
  scale: number;
}

const brass = new THREE.MeshStandardMaterial({ color: 0xb38a3f, metalness: .55, roughness: .55, flatShading: true });

const residents = [
  { role: 'elder', id: 'guide', title: 'Village elder', x: -10, z: -5, yaw: -1.85, scale: 1.12,
    line: 'Elder: Beyond the east gate, a scrap-creature has been troubling travelers. Bring back its core.' },
  { role: 'worker', id: 'worker', title: 'Young worker', x: -20, z: -11, yaw: 1.28, scale: 1.12,
    line: 'Young worker: I keep the homes supplied. The workshop goes through more charcoal than all of them together.' },
  { role: 'villager', id: 'villager', title: 'Villager with a basket', x: -15, z: .5, yaw: 2.73, scale: 1.06,
    line: 'Villager: The market opens when the shrine catches the morning light. The ovens have been going since before dawn.' },
  { role: 'mechanic', id: 'mechanic', title: 'Mechanic', x: -24.7, z: -18.65, yaw: .14, scale: 1.16,
    line: 'Mechanic: Hear that hiss? That is the pressure valve. Give the brass wheel room to turn.' },
  { role: 'merchant', id: 'merchant', title: 'Merchant', x: -3, z: 8.6, yaw: -2.28, scale: 1.17,
    line: 'Merchant: Cloth, grain, and fittings. I can usually find whoever has the piece you need.' },
  { role: 'guard', id: 'guard', title: 'Gate guard', x: 36, z: -2, yaw: -1.29, scale: 1.18,
    line: 'Guard: The east gate is open. Keep to the road until you clear the wall.' },
  { role: 'worker', id: 'east-courier', title: 'Tariq the courier', x: 31.8, z: 4.35, yaw: -2.3, scale: 1.01,
    line: 'Tariq: Follow the slate roofs north to the alchemists. The red roofs by the gate are for provisions.' },
  { role: 'villager', id: 'market-grower', title: 'Nura the grower', x: 23.3, z: 7.1, yaw: .62, scale: 1.11,
    line: 'Nura: The earliest apples go to the Trading Post. These are for anyone with time to stop.' },
  { role: 'elder', id: 'square-steward', title: 'Ilyas the steward', x: -2.65, z: 15.3, yaw: .7, scale: 1.05,
    line: 'Ilyas: From the shrine, follow the south road to the guild. The contracts ledger and the taproom are downstairs.' },
] satisfies ReadonlyArray<ResidentIdentity & { x: number; z: number }>;

const shopkeepers: Record<string, Pick<ResidentIdentity, 'role' | 'title' | 'line'>> = {
  provisioner: { role: 'villager', title: 'Safiya the provisioner', line: 'Safiya: Field salves below, the spare bed above. Please ask before opening a violet vial.' },
  atelier: { role: 'mechanic', title: 'Amin the artisan', line: 'Amin: The lens on the bench is tuned to the shrine. The research journal explains the calibration.' },
  guildhouse: { role: 'merchant', title: 'Rafiq the guildkeeper', line: 'Rafiq: The contracts are beside the taps. Pull up a stool, or take the stairs to the guest room.' },
  goods: { role: 'villager', title: 'Mina the shopkeeper', line: 'Mina: Bread, oil, and rope are on the ground floor. I keep the spare stock and my bed upstairs.' },
  trading: { role: 'merchant', title: 'Bashir the trader', line: 'Bashir: Read the cargo manifest if you are carrying a delivery. The Atelier has been waiting on one of these crates.' },
};

export class Village {
  public readonly group = new THREE.Group();
  public readonly interactables: Interactable[] = [];
  public readonly enemy: THREE.Group;
  public readonly cargoLift: CargoLift;
  private readonly physicsBodies: RAPIER.RigidBody[] = [];
  private readonly residents: Resident[] = [];
  private readonly interiors: Interior[] = [];
  private readonly roomSample = new THREE.Vector3();
  private readonly workshop = steamWorkshop();
  private readonly shrine = shrine();
  private readonly enemyInteraction: Interactable;
  private readonly liftInteraction: Interactable;
  private readonly enemyCollider: RAPIER.Collider;
  public enemyHealth = SCRAP_CREATURE_HEALTH;
  private enemyFrozenFor = 0;
  private enemyHitFor = 0;
  private enemyAttackCooldown = 0;
  private workshopActive = 0;
  private shrineActive = 0;
  private time = 0;

  public constructor(
    private readonly scene: THREE.Scene,
    private readonly physics: RAPIER.World,
    private readonly rapier: typeof RAPIER,
    private readonly heightAt: (x: number, z: number) => number,
  ) {
    this.group.name = 'nexus-village';
    const walls = fortifications(this.heightAt);
    this.placeStructure(walls.group, walls.colliders);
    this.placeLandmarks();
    this.placeBuildings();
    this.placeStreetFurniture();
    this.addResidents();
    this.cargoLift = new CargoLift(this.heightAt);
    this.placeStructure(this.cargoLift.group, this.cargoLift.colliders);
    this.liftInteraction = {
      id: 'cargo-lift', label: 'Inspect the cargo lift', position: this.cargoLift.interactionPosition,
      range: 1.65, floorRange: .85, message: '', available: (player) => this.cargoLift.canReach(player),
    };
    this.interactables.push(this.liftInteraction);
    this.enemy = this.createEnemy();
    this.group.add(this.enemy);
    const enemyBody = this.physics.createRigidBody(this.rapier.RigidBodyDesc.fixed().setTranslation(
      this.enemy.position.x, this.enemy.position.y, this.enemy.position.z,
    ));
    this.enemyCollider = this.physics.createCollider(this.rapier.ColliderDesc.ball(.79), enemyBody);
    this.physicsBodies.push(enemyBody);
    this.scene.add(this.group);
    this.enemyInteraction = {
      id: 'enemy', label: 'Inspect the scrap-creature', position: this.enemy.position, range: 3.4,
      message: 'Scrap-creature — use the Timeblade or Freeze Time to gain an opening.',
    };
    this.interactables.push(this.enemyInteraction);
  }

  public nearest(position: THREE.Vector3): Interactable | undefined {
    let closest: Interactable | undefined;
    let bestDistance = Infinity;
    for (const target of this.interactables) {
      if (target === this.enemyInteraction && this.enemyHealth === 0) continue;
      const height = Math.abs(position.y - target.position.y);
      if (height > (target.floorRange ?? 2.3) || (target.available && !target.available(position))) continue;
      const distance = Math.hypot(position.x - target.position.x, position.z - target.position.z);
      const priority = Math.hypot(distance, height * .7);
      if (distance > target.range || priority >= bestDistance) continue;
      closest = target;
      bestDistance = priority;
    }
    return closest;
  }

  public interact(target: Interactable, player: THREE.Vector3): string {
    if (target.activate) return target.activate(player);
    const resident = this.residents.find(({ interaction }) => interaction === target);
    if (resident) {
      const visual = resident.character.visual;
      visual.rotation.y = Math.atan2(player.x - visual.position.x, player.z - visual.position.z);
      resident.talkingFor = 2.95;
      resident.character.play('talk', resident.repeatTalk, 1, true);
    }
    if (target.id === 'workshop') this.workshopActive = 4;
    if (target.id === 'shrine') this.shrineActive = 4;
    return target.message;
  }

  public update(delta: number, player: THREE.Vector3, recoveringCargo = false): void {
    this.cargoLift.update(delta);
    this.liftInteraction.label = recoveringCargo && this.cargoLift.pickupStatus === 'ready'
      ? 'Recover the Atelier shipment' : 'Inspect the cargo lift';
    for (const { door, doorway } of this.interiors) {
      door.update(delta, player);
      doorway.label = door.label;
    }
    for (const resident of this.residents) {
      if (resident.talkingFor > 0) {
        resident.talkingFor -= delta;
        if (resident.talkingFor <= 0) resident.character.play('idle');
      } else {
        const rotation = resident.character.visual.rotation;
        const difference = resident.homeYaw - rotation.y;
        rotation.y += Math.atan2(Math.sin(difference), Math.cos(difference)) * Math.min(1, 5 * delta);
      }
      resident.character.update(delta);
    }
    this.time += delta;
    this.workshopActive = Math.max(0, this.workshopActive - delta);
    this.shrineActive = Math.max(0, this.shrineActive - delta);
    this.workshop.gear.rotation.z -= delta * (this.workshopActive > 0 ? 1.6 : .34);
    for (const [index, puff] of this.workshop.steam.entries()) {
      const phase = (this.time * .33 + index / this.workshop.steam.length) % 1;
      puff.position.set(2.16 + 1.2 * phase * phase, 7.18 + phase * 2.9, -1.82 + Math.sin(phase * 4) * .43);
      puff.scale.setScalar(.23 + phase * .6);
      (puff.material as THREE.MeshStandardMaterial).opacity = (1 - phase) * (this.workshopActive > 0 ? .62 : .37);
    }
    this.shrine.crystal.rotation.y += delta * (this.shrineActive > 0 ? 1.6 : .45);
    this.shrine.crystal.position.y = 3.31 + Math.sin(this.time * 1.7) * .16;
    this.shrine.crystal.material.emissiveIntensity = 1.5 + this.shrineActive * .41;
    this.shrine.rings.rotation.y -= delta * (this.shrineActive > 0 ? 1.8 : .27);
  }

  public strikeEnemy(kind: BladeMove, origin: THREE.Vector3, yaw: number, playerBody: RAPIER.RigidBody): boolean {
    if (this.enemyHealth === 0) return false;
    const move = bladeMoves[kind];
    const offset = this.enemy.position.clone().sub(origin);
    const horizontal = Math.hypot(offset.x, offset.z);
    if (horizontal > move.reach || Math.abs(offset.y) > 1.7) return false;
    if (offset.x * Math.sin(yaw) + offset.z * Math.cos(yaw) < move.facing * horizontal) return false;
    const ray = new this.rapier.Ray(origin, offset);
    if (this.physics.castRay(ray, 1, true, this.rapier.QueryFilterFlags.EXCLUDE_SENSORS, undefined, this.enemyCollider, playerBody)) return false;
    this.enemyHealth = Math.max(0, this.enemyHealth - move.damage);
    this.enemyHitFor = .19;
    if (this.enemyHealth > 0) return false;
    this.defeatEnemy();
    return true;
  }

  public defeatEnemy(): void {
    this.enemyHealth = 0;
    this.enemyCollider.setEnabled(false);
    this.enemy.rotation.z = Math.PI / 2;
    this.enemy.position.y = this.heightAt(this.enemy.position.x, this.enemy.position.z) + .45;
  }

  public freezeEnemy(origin: THREE.Vector3): void {
    if (this.enemyHealth > 0 && origin.distanceTo(this.enemy.position) <= freezeTime.radius) this.enemyFrozenFor = freezeTime.hold;
  }

  public get isEnemyFrozen(): boolean { return this.enemyHealth > 0 && this.enemyFrozenFor > 0; }

  public get prismPosition(): THREE.Vector3 { return this.shrine.group.position; }

  public roomAt(position: THREE.Vector3): { id: string; name: string; floor: number } | undefined {
    for (const interior of this.interiors) {
      if (!this.inside(interior, position)) continue;
      const upper = interior.model.stair && this.roomSample.y >= UPPER_FLOOR + .65;
      return { id: interior.model.lot.id, name: upper ? `${interior.model.lot.name} · Upstairs` : interior.model.lot.name,
        floor: interior.model.group.position.y + (upper ? UPPER_FLOOR : GROUND_FLOOR) };
    }
    return undefined;
  }

  public updateEnemy(delta: number, player: THREE.Vector3): boolean {
    this.enemyFrozenFor = Math.max(0, this.enemyFrozenFor - delta);
    this.enemyHitFor = Math.max(0, this.enemyHitFor - delta);
    const shell = this.enemy.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    shell.material.emissive.setHex(this.isEnemyFrozen ? 0x8365ff : this.enemyHitFor > 0 ? 0xff9b50 : 0x000000);
    shell.material.emissiveIntensity = this.isEnemyFrozen ? .78 : this.enemyHitFor * 4;
    const distance = player.distanceTo(this.enemy.position);
    if (this.enemyHealth === 0 || this.isEnemyFrozen || distance > 6) return false;
    this.enemy.lookAt(player.x, this.enemy.position.y, player.z);
    this.enemyAttackCooldown = Math.max(0, this.enemyAttackCooldown - delta);
    if (this.enemyAttackCooldown > 0 || distance > 2.1) return false;
    this.enemyAttackCooldown = 1.4;
    return true;
  }

  public dispose(): void {
    this.scene.remove(this.group);
    for (const { door } of this.interiors) door.dispose(this.physics);
    for (const body of this.physicsBodies) this.physics.removeRigidBody(body);
    for (const { character } of this.residents) {
      this.group.remove(character.visual);
      character.dispose();
    }
    this.group.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry.dispose();
      if (node.userData.disposeMaterial && node.material instanceof THREE.MeshBasicMaterial) {
        node.material.map?.dispose();
        node.material.dispose();
      }
    });
    this.shrine.crystal.material.dispose();
    this.cargoLift.dispose();
    for (const puff of this.workshop.steam) (puff.material as THREE.Material).dispose();
    const hull = this.enemy.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    hull.material.dispose();
  }

  private placeLandmarks(): void {
    const { x, z } = workshopSite;
    const workshop = this.workshop.group;
    workshop.position.set(x, this.heightAt(x, z), z);
    this.placeStructure(workshop, this.workshop.colliders);
    this.addLandmark('workshop', 'Inspect the arcane steam workshop', x, z + 4.6, 2.65,
      'Arcane steam workshop: The pressure climbs, and the brass gear spins faster.');

    const shrine = this.shrine.group;
    shrine.position.y = this.heightAt(0, 0);
    this.placeStructure(shrine, this.shrine.colliders);
    this.addLandmark('shrine', 'Touch the Central Shrine of Nexus', 0, 0, 6.9,
      'Central Shrine of Nexus: The crystal brightens, and the rings answer with a low hum.');
  }

  private placeBuildings(): void {
    for (const lot of townLots) {
      const model = buildShop(lot);
      const { group, colliders } = model;
      group.position.set(lot.x, this.heightAt(lot.x, lot.z), lot.z);
      group.rotation.y = lot.yaw;
      this.placeStructure(group, colliders);
      const plaqueX = lot.kind === 'home' ? 2.12 : 0;
      const plaqueY = lot.kind === 'home' ? 2.76 : lot.kind === 'guildhouse' ? 4.076 : 3.91;
      const plaqueZ = lot.depth / 2 + (lot.kind === 'guildhouse' ? 1.34 : .28);
      addShopPlaque(group, lot.name, plaqueX, plaqueY, plaqueZ);
      const door = new NexusDoor(model, this.physics, this.rapier);
      const doorPosition = model.door.opening.clone().add(new THREE.Vector3(0, .91, 0));
      const doorway: Interactable = {
        id: `door:${lot.id}`, label: door.label, position: group.localToWorld(doorPosition),
        range: 2.05, message: '', floorRange: 1.05,
        available: (position) => door.canReach(position), activate: (position) => door.toggle(position),
      };
      const interior = { model, door, doorway, inverse: group.matrixWorld.clone().invert() };
      this.interiors.push(interior);
      this.interactables.push(doorway);
      for (const point of model.points) {
        this.interactables.push({
          id: `${lot.id}:${point.id}`, label: point.label, message: point.message, rest: point.rest,
          position: group.localToWorld(point.local.clone()), range: 1.45, floorRange: .96,
          available: (position) => this.inside(interior, position, point.floor),
        });
      }
      const shopkeeper = shopkeepers[lot.kind];
      if (shopkeeper) {
        const position = group.localToWorld(new THREE.Vector3(-lot.width * .275, GROUND_FLOOR, -lot.depth * .12 - .98));
        this.spawnResident({ ...shopkeeper, id: `${lot.id}-keeper`, yaw: lot.yaw, scale: 1.04 }, position,
          (player) => this.inside(interior, player, GROUND_FLOOR));
      }
      if (lot.kind === 'atelier') {
        const position = group.localToWorld(new THREE.Vector3(-1.7, UPPER_FLOOR, -lot.depth * .28));
        this.spawnResident({ id: 'atelier-researcher', role: 'elder', title: 'Samir the researcher', yaw: .5, scale: 1.1,
          line: 'Samir: The tower lens is sending back two readings. Compare the figures in the journal by the desk.' }, position,
        (player) => this.inside(interior, player, UPPER_FLOOR));
      }
      if (lot.id === 'orchard-home') {
        const position = group.localToWorld(new THREE.Vector3(1.62, GROUND_FLOOR, -1.42));
        this.spawnResident({ id: 'orchard-baker', role: 'villager', title: 'Dalia the baker', yaw: -1.1, scale: .99,
          line: 'Dalia: The safe roads run past the well and the shrine. Rest here if the walk was long.' }, position,
        (player) => this.inside(interior, player, GROUND_FLOOR));
      }
    }
  }

  private placeStreetFurniture(): void {
    this.group.add(pavedStreets(this.heightAt));
    const well = villageWell();
    well.group.position.set(-18.32, this.heightAt(-18.32, 2.2), 2.2);
    this.placeStructure(well.group, well.colliders);
    this.addLandmark('lane-well', 'Inspect the Lantern Lane well', -17.01, 2.22, 1.85,
      'Lantern Lane well. The north road leads to the provisioner and the workshop. Follow the paving southeast toward the Guildhouse.');
    const board = noticeBoard();
    board.group.position.set(4.98, this.heightAt(4.98, 14.34), 14.34);
    board.group.rotation.y = Math.PI;
    this.placeStructure(board.group, board.colliders);
    this.addLandmark('square-board', 'Read the South Square notice board', 4.98, 13.05, 1.9,
      'Nexus guide · North lane: Arcane Provisioner and Atelier. South Square: Merchant Guildhouse. East Market: General Goods and Nexus Trading Post.');
    for (const [index, [x, z]] of [[23.15, 9.72], [26.24, 6.87]].entries()) {
      const stall = marketStall(index);
      stall.group.position.set(x, this.heightAt(x, z), z);
      stall.group.rotation.y = index ? Math.PI / 2 : Math.PI;
      this.placeStructure(stall.group, stall.colliders);
      this.addLandmark(`market-stall-${index}`, index ? 'Inspect the spice stall' : 'Inspect the orchard stall',
        x + (index ? 1.4 : 0), z - (index ? 0 : 1.45), 1.65,
        index ? 'Bundles of saffron and cumin are set out for the next caravan.' : 'Fresh fruit from the west gardens. The grower keeps the best apples for the east road.');
    }
    for (const [x, z] of [[-24, -13.5], [-13, -12.7], [11.6, -11.7], [24.2, -6.9], [11.35, 4.1], [-10.55, 9.55], [1.9, 15.82], [32.7, 7.6]]) {
      const lamp = streetLamp();
      lamp.group.position.set(x, this.heightAt(x, z), z);
      this.placeStructure(lamp.group, lamp.colliders);
    }
  }

  private inside(interior: Interior, position: THREE.Vector3, floor?: number): boolean {
    const local = this.roomSample.copy(position).applyMatrix4(interior.inverse);
    const { lot, stair } = interior.model;
    if (Math.abs(local.x) >= lot.width / 2 - .13 || Math.abs(local.z) >= lot.depth / 2 - .13) return false;
    return floor === undefined
      ? local.y > .12 && local.y < (stair ? 6.28 : 3.23)
      : Math.abs(local.y - floor - .89) < 1;
  }

  private addLandmark(id: string, label: string, x: number, z: number, range: number, message: string): void {
    this.interactables.push({ id, label, position: new THREE.Vector3(x, this.heightAt(x, z) + 1.1, z), range, message });
  }

  private addResidents(): void {
    for (const data of residents) {
      this.spawnResident(data, new THREE.Vector3(data.x, this.heightAt(data.x, data.z), data.z));
    }
  }

  private spawnResident(data: ResidentIdentity, position: THREE.Vector3, available?: Interactable['available']): void {
    const character = new NexusCharacter(data.role, data.scale);
    character.visual.position.copy(position);
    character.visual.rotation.y = data.yaw;
    this.group.add(character.visual);
    const body = this.physics.createRigidBody(this.rapier.RigidBodyDesc.fixed()
      .setTranslation(position.x, position.y + .93 * data.scale, position.z));
    this.physics.createCollider(this.rapier.ColliderDesc.capsule(.62 * data.scale, .31 * data.scale), body);
    this.physicsBodies.push(body);
    const interaction: Interactable = {
      id: data.id, label: `Speak with ${data.title}`, position: position.clone().add(new THREE.Vector3(0, 1.02, 0)),
      range: available ? 2.58 : 3, message: data.line, voice: data.role, available, floorRange: 1.18,
    };
    const repeatTalk = data.role !== 'guard' && data.role !== 'elder';
    this.residents.push({ character, interaction, homeYaw: data.yaw, talkingFor: 0, repeatTalk });
    this.interactables.push(interaction);
  }

  private createEnemy(): THREE.Group {
    const creature = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.DodecahedronGeometry(.85, 0), new THREE.MeshStandardMaterial({ color: 0x915046, metalness: .25, roughness: .75, flatShading: true }));
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.16, 6, 5), brass);
    eye.position.set(0, .08, .76);
    hull.castShadow = true;
    creature.add(hull, eye);
    creature.position.set(57, this.heightAt(57, 7) + .85, 7);
    return creature;
  }

  private placeStructure(group: THREE.Group, colliders: StructureCollider[]): void {
    this.group.add(group);
    const body = this.physics.createRigidBody(this.rapier.RigidBodyDesc.fixed()
      .setTranslation(group.position.x, group.position.y, group.position.z).setRotation(group.quaternion));
    this.physicsBodies.push(body);
    for (const collider of colliders) {
      if (collider.type === 'box') {
        const [width, height, depth] = collider.size;
        this.physics.createCollider(this.rapier.ColliderDesc.cuboid(width / 2, height / 2, depth / 2)
          .setTranslation(...collider.position), body);
      } else {
        const hull = this.rapier.ColliderDesc.convexHull(collider.points);
        if (!hull) throw new Error(`Invalid collision geometry for ${group.name}.`);
        this.physics.createCollider(hull, body);
      }
    }
  }
}
