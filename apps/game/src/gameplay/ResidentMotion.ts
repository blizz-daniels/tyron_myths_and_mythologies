import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { NexusCharacter, NexusRole } from './NexusCharacter';

type Waypoint = readonly [x: number, z: number];

export class ResidentMotion {
  private readonly body: RAPIER.RigidBody;
  private readonly probe: RAPIER.Capsule;
  private readonly center = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly identity = new THREE.Quaternion();
  private readonly route: readonly Waypoint[];
  private readonly offset: number;
  private readonly homeYaw: number;
  private readonly pace: number;
  private readonly stride: number;
  private readonly repeatTalk: boolean;
  private waypoint = 1;
  private delay = 0;
  private speed = 0;
  private blockedFor = 0;
  private talkingFor = 0;
  private travel = 0;
  private idleTime: number;

  public constructor(
    public readonly character: NexusCharacter,
    role: NexusRole,
    private readonly physics: RAPIER.World,
    private readonly rapier: typeof RAPIER,
    waypoints: readonly Waypoint[] = [],
    private readonly interactionPosition?: THREE.Vector3,
  ) {
    const { position, rotation, scale } = character.visual;
    this.homeYaw = rotation.y;
    this.offset = scale.x * .93;
    this.probe = new rapier.Capsule(.51 * scale.x, .31 * scale.x);
    this.pace = (role === 'guard' ? 1.85 : role === 'elder' ? 1.15 : 1.58) * scale.x;
    this.stride = (role === 'guard' || role === 'elder' ? 1.63 : 1.47) * scale.x;
    this.repeatTalk = role !== 'guard' && role !== 'elder';
    this.route = waypoints.length ? [[position.x, position.z], ...waypoints] : [];
    const description = this.route.length ? rapier.RigidBodyDesc.kinematicPositionBased() : rapier.RigidBodyDesc.fixed();
    this.body = physics.createRigidBody(description.setTranslation(position.x, position.y + this.offset, position.z));
    physics.createCollider(rapier.ColliderDesc.capsule(.62 * scale.x, .31 * scale.x), this.body);
    this.idleTime = Math.abs(position.x + position.z * .47) % 16;
  }

  public talk(player: THREE.Vector3): void {
    const { position } = this.character.visual;
    this.turn(Math.atan2(player.x - position.x, player.z - position.z), 1);
    this.speed = 0;
    this.talkingFor = 2.95;
    this.character.play('talk', this.repeatTalk, 1, true);
  }

  public update(delta: number, player: THREE.Vector3): void {
    const { position } = this.character.visual;
    this.talkingFor = position.distanceToSquared(player) < 25 ? Math.max(0, this.talkingFor - delta) : 0;
    if (this.talkingFor) {
      this.turn(Math.atan2(player.x - position.x, player.z - position.z), delta * 9);
    } else if (this.route.length) {
      this.walk(delta);
    } else {
      this.turn(this.homeYaw, delta * 5);
      this.idle(delta);
    }
    this.character.update(delta);
  }

  public dispose(): void {
    this.physics.removeRigidBody(this.body);
    this.character.dispose();
  }

  private walk(delta: number): void {
    if (this.delay > 0) {
      this.delay -= delta;
      this.idle(delta);
      return;
    }
    const { position } = this.character.visual;
    const [x, z] = this.route[this.waypoint];
    const dx = x - position.x;
    const dz = z - position.z;
    const distance = Math.hypot(dx, dz);
    if (distance < .09) {
      this.advance(.42);
      this.idle(delta);
      return;
    }

    const angle = this.turn(Math.atan2(dx, dz), delta * 8);
    this.speed = THREE.MathUtils.damp(this.speed, this.pace * Math.max(0, Math.cos(angle)), 7, delta);
    const step = Math.min(distance, this.speed * delta);
    if (step < .002) {
      this.idle(delta);
      return;
    }
    this.direction.set(dx * step / distance, 0, dz * step / distance);
    this.center.set(position.x, position.y + this.offset, position.z);
    const hit = this.physics.castShape(this.center, this.identity, this.direction, this.probe, .045, 1, false,
      this.rapier.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.body);
    const fraction = hit?.time_of_impact ?? 1;
    if (fraction < .35) {
      this.speed = 0;
      this.blockedFor += delta;
      if (this.blockedFor > 1.3) this.advance(.45);
      this.idle(delta);
      return;
    }

    this.blockedFor = 0;
    position.addScaledVector(this.direction, fraction);
    this.body.setNextKinematicTranslation({ x: position.x, y: position.y + this.offset, z: position.z });
    if (this.interactionPosition) {
      this.interactionPosition.x = position.x;
      this.interactionPosition.z = position.z;
    }
    this.travel = (this.travel + step * fraction / this.stride) % 1;
    this.character.playLocomotion('walk', this.travel);
  }

  private idle(delta: number): void {
    this.idleTime = (this.idleTime + delta) % 16;
    this.character.play(this.idleTime > 10 ? 'idle-alt' : 'idle');
  }

  private advance(delay: number): void {
    this.waypoint = (this.waypoint + 1) % this.route.length;
    this.delay = delay;
    this.speed = 0;
    this.blockedFor = 0;
  }

  private turn(yaw: number, amount: number): number {
    const rotation = this.character.visual.rotation;
    const difference = Math.atan2(Math.sin(yaw - rotation.y), Math.cos(yaw - rotation.y));
    rotation.y += difference * Math.min(1, amount);
    return difference;
  }
}
