import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { bladeMoves, freezeTime, SCRAP_CREATURE_HEALTH, type BladeMove } from '../gameplay/CombatMoves';
import { NexusCharacter, type NexusRole } from '../gameplay/NexusCharacter';
import { dwelling, fortifications, shrine, steamWorkshop, type StructureCollider } from './NexusLandmarks';

export interface Interactable {
  id: string;
  label: string;
  position: THREE.Vector3;
  range: number;
  message: string;
  voice?: NexusRole;
}

interface Resident {
  character: NexusCharacter;
  interaction: Interactable;
  homeYaw: number;
  talkingFor: number;
  repeatTalk: boolean;
}

const brass = new THREE.MeshStandardMaterial({ color: 0xb38a3f, metalness: .55, roughness: .55, flatShading: true });

const residents = [
  { role: 'elder', id: 'guide', title: 'Village elder', x: -10, z: -5, yaw: -1.85, scale: 1.12,
    line: 'Elder: Beyond the east gate, a scrap-creature has been troubling travelers. Bring back its core.' },
  { role: 'worker', id: 'worker', title: 'Young worker', x: -20, z: -11, yaw: 1.28, scale: 1.12,
    line: 'Young worker: I keep the homes supplied. The workshop goes through more charcoal than all of them together.' },
  { role: 'villager', id: 'villager', title: 'Villager with a basket', x: -15, z: .5, yaw: 2.73, scale: 1.06,
    line: 'Villager: The market opens when the shrine catches the morning light. The ovens have been going since before dawn.' },
  { role: 'mechanic', id: 'mechanic', title: 'Mechanic', x: -12.8, z: -18.4, yaw: .14, scale: 1.16,
    line: 'Mechanic: Hear that hiss? That is the pressure valve. Give the brass wheel room to turn.' },
  { role: 'merchant', id: 'merchant', title: 'Merchant', x: -3, z: 8.6, yaw: -2.28, scale: 1.17,
    line: 'Merchant: Cloth, grain, and fittings. I can usually find whoever has the piece you need.' },
  { role: 'guard', id: 'guard', title: 'Gate guard', x: 36, z: -2, yaw: -1.29, scale: 1.18,
    line: 'Guard: The east gate is open. Keep to the road until you clear the wall.' },
] satisfies ReadonlyArray<{ role: NexusRole; id: string; title: string; x: number; z: number; yaw: number; scale: number; line: string }>;

export class Village {
  public readonly group = new THREE.Group();
  public readonly interactables: Interactable[] = [];
  public readonly enemy: THREE.Group;
  private readonly physicsBodies: RAPIER.RigidBody[] = [];
  private readonly residents: Resident[] = [];
  private readonly workshop = steamWorkshop();
  private readonly shrine = shrine();
  private readonly enemyInteraction: Interactable;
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
    this.addResidents();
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
      if (Math.abs(position.y - target.position.y) > 2.3) continue;
      const distance = Math.hypot(position.x - target.position.x, position.z - target.position.z);
      if (distance > target.range || distance >= bestDistance) continue;
      closest = target;
      bestDistance = distance;
    }
    return closest;
  }

  public interact(target: Interactable, player: THREE.Vector3): string {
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

  public update(delta: number): void {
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
    for (const body of this.physicsBodies) this.physics.removeRigidBody(body);
    for (const { character } of this.residents) {
      this.group.remove(character.visual);
      character.dispose();
    }
    this.group.traverse((node) => { if (node instanceof THREE.Mesh) node.geometry.dispose(); });
    this.shrine.crystal.material.dispose();
    for (const puff of this.workshop.steam) (puff.material as THREE.Material).dispose();
    const hull = this.enemy.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    hull.material.dispose();
  }

  private placeLandmarks(): void {
    for (const [x, z] of [[-28, -19], [-24, 17], [-2, 20], [16, -19], [18, 16], [-4, -21]]) {
      const { group: home, colliders } = dwelling();
      const yaw = Math.atan2(-x, -z);
      home.position.set(x, this.heightAt(x, z), z);
      home.rotation.y = yaw;
      this.placeStructure(home, colliders);
      const doorX = x + Math.sin(yaw) * 3.65;
      const doorZ = z + Math.cos(yaw) * 3.65;
      this.addLandmark('dwelling', 'Examine the village dwelling', doorX, doorZ, 2.1,
        'Village dwelling: Oak beams, clay roof tiles, and a warm light through the shutters.');
    }

    const workshop = this.workshop.group;
    workshop.position.set(-18, this.heightAt(-18, -23), -23);
    this.placeStructure(workshop, this.workshop.colliders);
    this.addLandmark('workshop', 'Inspect the arcane steam workshop', -18, -18.9, 2.65,
      'Arcane steam workshop: The pressure climbs, and the brass gear spins faster.');

    const shrine = this.shrine.group;
    shrine.position.y = this.heightAt(0, 0);
    this.placeStructure(shrine, this.shrine.colliders);
    this.addLandmark('shrine', 'Touch the Central Shrine of Nexus', 0, 0, 6.9,
      'Central Shrine of Nexus: The crystal brightens, and the rings answer with a low hum.');
  }

  private addLandmark(id: string, label: string, x: number, z: number, range: number, message: string): void {
    this.interactables.push({ id, label, position: new THREE.Vector3(x, this.heightAt(x, z) + 1.1, z), range, message });
  }

  private addResidents(): void {
    for (const data of residents) {
      const character = new NexusCharacter(data.role, data.scale);
      const ground = this.heightAt(data.x, data.z);
      character.visual.position.set(data.x, ground, data.z);
      character.visual.rotation.y = data.yaw;
      this.group.add(character.visual);
      const body = this.physics.createRigidBody(this.rapier.RigidBodyDesc.fixed().setTranslation(data.x, ground + .93 * data.scale, data.z));
      this.physics.createCollider(this.rapier.ColliderDesc.capsule(.62 * data.scale, .31 * data.scale), body);
      this.physicsBodies.push(body);
      const interaction: Interactable = {
        id: data.id, label: `Speak with the ${data.title.toLowerCase()}`,
        position: new THREE.Vector3(data.x, ground + 1.08, data.z), range: 3, message: data.line, voice: data.role,
      };
      const repeatTalk = data.role !== 'guard' && data.role !== 'elder';
      this.residents.push({ character, interaction, homeYaw: data.yaw, talkingFor: 0, repeatTalk });
      this.interactables.push(interaction);
    }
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
