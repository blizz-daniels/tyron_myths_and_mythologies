import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { InputManager } from '@tyron/engine/input/Input';
import type { SkiffSnapshot } from '@tyron/shared/types';
import { architecture, Structure } from '../scenes/NexusLandmarks';
import { PLAYER_CAPSULE_HALF_SEGMENT, PLAYER_CAPSULE_RADIUS, PLAYER_FOOT_OFFSET, type PlayerController } from './PlayerController';

const { damp, clamp } = THREE.MathUtils;
const WORLD_UP = THREE.Object3D.DEFAULT_UP;
const HALF_WIDTH = 1.16;
const HALF_DEPTH = 1.94;
const CRAFT_CENTER = 1.02;
const CRUISE_SPEED = 14;
const BOOST_SPEED = 25;
const DOCK = { x: 14, z: 34, yaw: Math.PI + .16 };

export interface SkiffStatus {
  speed: number;
  charge: number;
  boosting: boolean;
}

export class WindSkiff {
  public readonly visual = new THREE.Group();
  public readonly boardPoint = new THREE.Vector3();
  private readonly hull = new THREE.Group();
  private readonly sail = new THREE.Group();
  private readonly chassis: RAPIER.RigidBody;
  private readonly shape: RAPIER.Cuboid;
  private readonly passengerProbe: RAPIER.Capsule;
  private readonly pose = new THREE.Quaternion();
  private readonly trialPose = new THREE.Quaternion();
  private readonly upright = new THREE.Quaternion();
  private readonly anchor = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly move = new THREE.Vector3();
  private readonly exit = new THREE.Vector3();
  private readonly seat = new THREE.Vector3();
  private readonly candidate = new THREE.Vector3();
  private readonly rotor = new THREE.Group();
  private readonly exhaust: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>;
  private readonly core = new THREE.MeshStandardMaterial({
    color: 0x77e8f6, emissive: 0x54b8f6, emissiveIntensity: 1.7, metalness: .25, roughness: .34,
  });
  private speed = 0;
  private charge = 100;
  private boosting = false;
  private boostLocked = false;
  private elapsed = 0;
  private driving = false;

  public constructor(
    scene: THREE.Scene, private readonly physics: RAPIER.World, private readonly rapier: typeof RAPIER,
    private readonly floor: number, private readonly halfWorld: number, saved?: SkiffSnapshot,
  ) {
    this.shape = new rapier.Cuboid(HALF_WIDTH, .82, HALF_DEPTH);
    this.passengerProbe = new rapier.Capsule(PLAYER_CAPSULE_HALF_SEGMENT - .045, PLAYER_CAPSULE_RADIUS + .035);
    this.chassis = physics.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased());
    physics.createCollider(rapier.ColliderDesc.cuboid(HALF_WIDTH, .82, HALF_DEPTH), this.chassis);
    this.visual.name = 'Windskiff';
    this.visual.add(this.hull);
    this.buildHull();
    this.exhaust = new THREE.Mesh(new THREE.ConeGeometry(.35, 1.5, 12), new THREE.MeshBasicMaterial({
      color: 0x7ae7ff, transparent: true, opacity: .35, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.exhaust.position.set(0, .51, -2.15);
    this.exhaust.rotation.x = -Math.PI / 2;
    this.hull.add(this.exhaust);
    const validSave = saved && [saved.x, saved.z, saved.yaw].every(Number.isFinite)
      && Math.abs(saved.x) < halfWorld - 2 && Math.abs(saved.z) < halfWorld - 2;
    const start = validSave ? saved : DOCK;
    this.park(start.x, start.z, start.yaw);
    scene.add(this.visual);
    this.animate(0, 0);
  }

  public get mounted(): boolean { return this.driving; }
  public get heading(): number { return this.visual.rotation.y; }
  public get position(): THREE.Vector3 { return this.visual.position; }
  public owns(collider: RAPIER.Collider): boolean { return collider.parent()?.handle === this.chassis.handle; }
  public get status(): SkiffStatus | undefined {
    return this.driving ? { speed: this.velocity.length(), charge: this.charge, boosting: this.boosting } : undefined;
  }

  public canBoard(player: THREE.Vector3): boolean {
    return !this.driving && player.y <= this.floor + 1.58 && player.distanceToSquared(this.boardPoint) <= 3.4 ** 2;
  }

  public board(player: PlayerController): void {
    this.driving = true;
    player.setRiding(true, this.seatPosition(), this.heading);
  }

  public dismount(player: PlayerController): boolean {
    if (this.velocity.lengthSq() > 3.2 ** 2) return false;
    const { x, z } = this.visual.position;
    const y = this.floor + PLAYER_FOOT_OFFSET + .06;
    this.anchor.set(x, y, z);
    for (const side of [1, -1, 2]) {
      const dx = side === 2 ? 0 : side * 2.15;
      const dz = side === 2 ? -2.77 : 0;
      this.exit.set(dx, 0, dz).applyAxisAngle(WORLD_UP, this.heading).add(this.anchor);
      this.move.subVectors(this.exit, this.anchor);
      const collision = this.physics.castShape(this.anchor, this.upright, this.move, this.passengerProbe, .025, 1, false,
        this.rapier.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.chassis,
        (collider) => collider.parent()?.handle !== player.body.handle);
      if (collision) continue;
      this.leave(player, this.exit);
      return true;
    }
    return false;
  }

  public leave(player: PlayerController, position: THREE.Vector3): void {
    this.driving = false;
    this.boosting = false;
    this.velocity.set(0, 0, 0);
    this.speed = 0;
    player.setRiding(false, position, this.heading);
  }

  public recall(player: PlayerController, heading: number): boolean {
    if (this.driving) return false;
    const from = player.position;
    const yaw = Number.isFinite(heading) ? heading : 0;
    this.trialPose.setFromAxisAngle(WORLD_UP, yaw);
    for (const angle of [0, -.75, .75, -1.55, 1.55, Math.PI]) {
      this.candidate.set(from.x + Math.sin(yaw + angle) * 4.8, this.floor + CRAFT_CENTER, from.z + Math.cos(yaw + angle) * 4.8);
      if (Math.abs(this.candidate.x) > this.halfWorld - 2.2 || Math.abs(this.candidate.z) > this.halfWorld - 2.2) continue;
      this.anchor.set(from.x, this.floor + CRAFT_CENTER, from.z);
      this.move.subVectors(this.candidate, this.anchor);
      const obstruction = this.physics.castRay(new this.rapier.Ray(this.anchor, this.move), 1, true,
        this.rapier.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.chassis,
        (collider) => collider.parent()?.handle !== player.body.handle);
      if (obstruction || !this.clear(this.candidate, this.trialPose, player)) continue;
      this.park(this.candidate.x, this.candidate.z, yaw);
      return true;
    }
    return false;
  }

  public update(delta: number, input: InputManager, player: PlayerController): void {
    this.elapsed += delta;
    if (!this.driving) {
      this.charge = Math.min(100, this.charge + delta * 17);
      this.animate(delta, 0);
      return;
    }

    const throttle = Number(input.isDown('forward')) - Number(input.isDown('back'));
    const steering = Number(input.isDown('right')) - Number(input.isDown('left'));
    const brake = input.isDown('jump');
    const boost = input.isDown('sprint');
    if (!boost) this.boostLocked = false;
    this.boosting = boost && !brake && !this.boostLocked && throttle > 0 && this.charge > 0;
    this.charge = clamp(this.charge + delta * (this.boosting ? -27 : 16), 0, 100);
    if (this.charge === 0) this.boostLocked = true;

    const target = brake ? 0 : throttle < 0 ? -5.4 : throttle * (this.boosting ? BOOST_SPEED : CRUISE_SPEED);
    this.speed = damp(this.speed, target, brake ? 8 : throttle ? 2.15 : .98, delta);
    const turnRate = brake ? 2.4 : 1.65 - .67 * clamp(Math.abs(this.speed) / BOOST_SPEED, 0, 1);
    const yaw = this.heading + steering * turnRate * delta * (this.speed < -1 ? -1 : 1);
    this.trialPose.setFromAxisAngle(WORLD_UP, yaw);
    const { x, z } = this.visual.position;
    this.anchor.set(x, this.floor + CRAFT_CENTER, z);
    if (steering && this.clear(this.anchor, this.trialPose, player)) {
      this.visual.rotation.y = yaw;
      this.pose.copy(this.trialPose);
    }
    this.velocity.x = damp(this.velocity.x, Math.sin(this.heading) * this.speed, brake ? 6 : 2.85, delta);
    this.velocity.z = damp(this.velocity.z, Math.cos(this.heading) * this.speed, brake ? 6 : 2.85, delta);
    this.move.copy(this.velocity).multiplyScalar(delta);
    const collision = this.physics.castShape(this.anchor, this.pose, this.move, this.shape, .065, 1, false,
      this.rapier.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.chassis,
      (collider) => collider.parent()?.handle !== player.body.handle);
    const fraction = collision?.time_of_impact ?? 1;
    this.visual.position.addScaledVector(this.move, fraction);
    if (collision) {
      this.speed *= .35;
      this.velocity.multiplyScalar(.28);
    }
    this.placeChassis();
    this.animate(delta, steering);
    player.rideFrame(this.seatPosition(), this.heading, delta);
  }

  public snapshot(): SkiffSnapshot {
    return { x: this.position.x, z: this.position.z, yaw: this.heading, mounted: this.driving };
  }

  public dispose(): void {
    this.visual.removeFromParent();
    const materials = new Set<THREE.Material>();
    this.visual.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      part.geometry.dispose();
      for (const material of Array.isArray(part.material) ? part.material : [part.material]) materials.add(material);
    });
    const shared = new Set<THREE.Material>(Object.values(architecture).flat());
    for (const material of materials) if (!shared.has(material)) material.dispose();
    this.physics.removeRigidBody(this.chassis);
  }

  private clear(position: THREE.Vector3, pose: THREE.Quaternion, player: PlayerController): boolean {
    return !this.physics.intersectionWithShape(position, pose, this.shape, this.rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined, undefined, this.chassis, (collider) => collider.parent()?.handle !== player.body.handle);
  }

  private seatPosition(): THREE.Vector3 {
    return this.seat.set(0, PLAYER_FOOT_OFFSET + .45 + this.hull.position.y, -.42).applyAxisAngle(WORLD_UP, this.heading).add(this.visual.position);
  }

  private park(x: number, z: number, yaw: number): void {
    this.visual.position.set(x, this.floor, z);
    this.visual.rotation.y = yaw;
    this.pose.setFromAxisAngle(WORLD_UP, yaw);
    this.placeChassis();
    this.chassis.setTranslation(this.anchor, true);
    this.chassis.setRotation(this.pose, true);
  }

  private placeChassis(): void {
    const { x, z } = this.visual.position;
    this.anchor.set(x, this.floor + CRAFT_CENTER, z);
    this.chassis.setNextKinematicTranslation(this.anchor);
    this.chassis.setNextKinematicRotation(this.pose);
    this.boardPoint.set(x, this.floor + 1.06, z);
  }

  private animate(delta: number, steering: number): void {
    this.hull.position.y = Math.sin(this.elapsed * 3.4) * .069;
    this.hull.rotation.z = damp(this.hull.rotation.z, -steering * .18 * Math.min(1, this.velocity.length() / 8), 5, delta);
    this.sail.rotation.y = damp(this.sail.rotation.y, steering * .27, 7, delta);
    this.rotor.rotation.x += delta * (this.boosting ? 14 : 5 + this.velocity.length() * .42);
    this.core.emissiveIntensity = this.boosting ? 4.6 : 1.3 + .28 * Math.sin(this.elapsed * 4.6);
    this.exhaust.scale.set(.65 + this.velocity.length() / 24, this.boosting ? 1.85 : .35 + this.velocity.length() / 20, .8);
    this.exhaust.material.opacity = this.boosting ? .72 : .08 + this.velocity.length() * .025;
  }

  private buildHull(): void {
    const { brass, iron, timber, dark, cloth } = architecture;
    const blue = new THREE.MeshStandardMaterial({ color: 0x274854, metalness: .45, roughness: .38 });
    const shape = new THREE.Shape();
    shape.moveTo(0, -2.08);
    shape.bezierCurveTo(.9, -1.49, 1.12, -.52, .89, 1.33);
    shape.quadraticCurveTo(.66, 1.8, 0, 1.78);
    shape.quadraticCurveTo(-.66, 1.8, -.89, 1.33);
    shape.bezierCurveTo(-1.12, -.52, -.9, -1.49, 0, -2.08);
    const hull = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {
      depth: .35, bevelEnabled: true, bevelThickness: .12, bevelSize: .1, bevelSegments: 2, steps: 1, curveSegments: 8,
    }).rotateX(-Math.PI / 2).translate(0, .43, 0), blue);
    hull.castShadow = hull.receiveShadow = true;
    this.hull.add(hull);
    const trim = new Structure();
    for (const side of [-1, 1]) {
      trim.brace(side * .91, .82, -1.15, side * .72, .87, .96, .09, brass);
      trim.brace(side * .72, .87, .96, 0, .86, 1.91, .09, brass);
      trim.box(side * .91, .52, -.8, .53, .21, 1.53, iron);
      trim.box(side * 1.16, .55, -.82, .115, .075, 1.01, this.core);
      trim.column(side * .94, .31, -.78, .25, .19, .34, brass, 10);
    }
    trim.box(0, .91, -.43, .83, .13, .77, dark);
    trim.box(0, 1.15, -.84, .8, .44, .11, cloth);
    trim.box(0, .91, .64, .86, .26, .55, iron);
    trim.box(0, 1.25, .49, .58, .09, .1, timber);
    trim.box(0, 1.09, .49, .09, .33, .12, brass);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(.245).scale(.75, 1.25, .75).translate(0, 1.22, 1.12), this.core);
    this.hull.add(crystal);
    trim.finish(this.hull);

    const sail = new THREE.Shape();
    sail.moveTo(0, .14);
    sail.quadraticCurveTo(.28, .6, .95, 1.68);
    sail.quadraticCurveTo(.52, 1.48, .04, 1.44);
    sail.closePath();
    const fabric = cloth.clone();
    fabric.side = THREE.DoubleSide;
    const panel = new THREE.Mesh(new THREE.ShapeGeometry(sail), fabric);
    panel.castShadow = true;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(.025, .045, 1.72, 7), brass);
    mast.position.y = .88;
    this.sail.add(panel, mast);
    this.sail.position.set(-.48, .65, -.97);
    this.hull.add(this.sail);

    const turbine = new Structure();
    turbine.add(new THREE.TorusGeometry(.40, .075, 8, 20).rotateY(Math.PI / 2), brass);
    for (let blade = 0; blade < 5; blade += 1) {
      turbine.add(new THREE.BoxGeometry(.11, .38, .08).translate(0, .18, 0).rotateX(blade * Math.PI * .4), iron);
    }
    turbine.finish(this.rotor);
    this.rotor.rotation.y = Math.PI / 2;
    this.rotor.position.set(0, .57, -1.72);
    this.hull.add(this.rotor);
  }
}
