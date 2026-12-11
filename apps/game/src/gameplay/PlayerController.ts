import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { InputManager } from '@tyron/engine/input/Input';
import { NexusCharacter } from './NexusCharacter';
import { bladeMoves, freezeTime, type CombatMove } from './CombatMoves';
import { FootfallClock, type Footfall } from './FootfallClock';

export interface PlayerUpdateResult {
  jumped: boolean;
  dodged: boolean;
  footstep?: Footfall;
  releasedMove?: CombatMove;
}

const DODGE_DURATION = .42;
const JOG_SPEED = 4.7;
const SPRINT_SPEED = 8.2;
export const PLAYER_CAPSULE_RADIUS = .38;
export const PLAYER_CAPSULE_HALF_SEGMENT = .49;
export const PLAYER_FOOT_OFFSET = PLAYER_CAPSULE_HALF_SEGMENT + PLAYER_CAPSULE_RADIUS;

export class PlayerController {
  private readonly character = new NexusCharacter('martheous', .94);
  public readonly visual = this.character.visual;
  public readonly body: RAPIER.RigidBody;
  public health = 100;
  public stamina = 100;
  public freezeCooldown = 0;
  private readonly collider: RAPIER.Collider;
  private readonly characterController: RAPIER.KinematicCharacterController;
  private readonly movement = new THREE.Vector3();
  private readonly dodgeDirection = new THREE.Vector3();
  private verticalVelocity = 0;
  private dodgeTimer = 0;
  private move?: { kind: CombatMove; elapsed: number };
  private readonly footfalls = new FootfallClock();
  private jumpTimer = 0;
  private landTimer = 0;
  private interactionTimer = 0;
  private idleTime = 0;

  public constructor(
    private readonly physics: RAPIER.World,
    rapier: typeof RAPIER,
    start: THREE.Vector3,
  ) {
    this.body = physics.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(start.x, start.y, start.z));
    this.collider = physics.createCollider(rapier.ColliderDesc.capsule(PLAYER_CAPSULE_HALF_SEGMENT, PLAYER_CAPSULE_RADIUS).setFriction(1.2), this.body);
    this.characterController = physics.createCharacterController(.045);
    this.characterController.setApplyImpulsesToDynamicBodies(true);
    this.characterController.enableAutostep(.28, .39, false);
    this.characterController.enableSnapToGround(0.25);
    this.syncVisual();
  }

  public update(delta: number, input: InputManager, cameraYaw: number): PlayerUpdateResult {
    const result: PlayerUpdateResult = { jumped: false, dodged: false };
    const moveX = Number(input.isDown('right')) - Number(input.isDown('left'));
    const moveZ = Number(input.isDown('back')) - Number(input.isDown('forward'));
    const movement = this.movement.set(moveX, 0, moveZ).normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, cameraYaw);
    const moving = movement.lengthSq() > 0;
    const wantsSprint = input.isDown('sprint') && moving && !this.move;
    const sprinting = wantsSprint && this.stamina > 0;
    this.stamina = wantsSprint ? Math.max(0, this.stamina - delta * 13) : Math.min(100, this.stamina + delta * 18);

    const grounded = this.characterController.computedGrounded();
    if (moving && this.dodgeTimer <= 0 && !this.move) {
      const angle = Math.atan2(movement.x, movement.z) - this.visual.rotation.y;
      this.visual.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-19 * delta));
    }
    this.freezeCooldown = Math.max(0, this.freezeCooldown - delta);
    const light = input.consumePressed('attack');
    const heavy = input.consumePressed('heavyAttack');
    const freeze = input.consumePressed('freezeTime');
    const requestedMove = freeze ? 'freeze' : heavy ? 'heavy' : light ? 'attack' : undefined;
    if (requestedMove && this.dodgeTimer <= 0 && !this.move) {
      const move = requestedMove === 'freeze' ? freezeTime : bladeMoves[requestedMove];
      if (this.stamina >= move.cost && (requestedMove !== 'freeze' || (grounded && this.freezeCooldown === 0))) {
        this.stamina -= move.cost;
        this.move = { kind: requestedMove, elapsed: 0 };
        this.interactionTimer = 0;
        if (requestedMove === 'freeze') this.freezeCooldown = freezeTime.cooldown;
        else this.visual.rotation.y = moving ? Math.atan2(movement.x, movement.z) : cameraYaw + Math.PI;
        this.character.play(requestedMove, false, move.speed, true);
      }
    }
    if (input.consumePressed('jump') && grounded && this.dodgeTimer <= 0 && !this.move) {
      this.verticalVelocity = 7;
      this.jumpTimer = .17;
      this.landTimer = 0;
      result.jumped = true;
    }
    if (input.consumePressed('dodge') && this.stamina >= 20 && this.dodgeTimer <= 0 && grounded && !result.jumped && !this.move) {
      this.dodgeTimer = DODGE_DURATION;
      this.stamina -= 20;
      if (moving) this.visual.rotation.y = Math.atan2(movement.x, movement.z);
      this.dodgeDirection.set(Math.sin(this.visual.rotation.y), 0, Math.cos(this.visual.rotation.y));
      result.dodged = true;
    }

    const dodging = this.dodgeTimer > 0;
    const speed = dodging ? 8.8 : this.move?.kind === 'freeze' ? 0 : this.move ? 2.1 : sprinting ? SPRINT_SPEED : JOG_SPEED;
    const direction = dodging ? this.dodgeDirection : movement;
    this.verticalVelocity = Math.max(-18, this.verticalVelocity - 20 * delta);
    this.characterController.computeColliderMovement(this.collider, {
      x: direction.x * speed * delta, y: this.verticalVelocity * delta, z: direction.z * speed * delta,
    });
    const corrected = this.characterController.computedMovement();
    const nowGrounded = this.characterController.computedGrounded();
    if (nowGrounded && this.verticalVelocity < 0) {
      if (!grounded && this.verticalVelocity < -2) {
        this.landTimer = .19;
        result.footstep = { foot: 'both', strength: Math.min(1.15, Math.abs(this.verticalVelocity) * .13) };
      }
      this.verticalVelocity = -0.5;
    }
    const translation = this.body.translation();
    this.body.setNextKinematicTranslation({ x: translation.x + corrected.x, y: translation.y + corrected.y, z: translation.z + corrected.z });

    this.dodgeTimer = Math.max(0, this.dodgeTimer - delta);
    if (this.move) {
      const action = this.move.kind === 'freeze' ? freezeTime : bladeMoves[this.move.kind];
      const previous = this.move.elapsed;
      this.move.elapsed += delta;
      if (previous < action.windup && this.move.elapsed >= action.windup) result.releasedMove = this.move.kind;
      if (this.move.elapsed >= action.duration) this.move = undefined;
    }
    this.jumpTimer = Math.max(0, this.jumpTimer - delta);
    this.landTimer = Math.max(0, this.landTimer - delta);
    this.interactionTimer = moving ? 0 : Math.max(0, this.interactionTimer - delta);
    this.character.setTimeGlow(this.move?.kind === 'freeze'
      ? Math.sin(Math.min(1, this.move.elapsed / freezeTime.duration) * Math.PI) : 0);
    const travel = Math.hypot(corrected.x, corrected.z);
    const onGait = moving && nowGrounded && !dodging && !this.move && this.jumpTimer === 0 && this.landTimer === 0 && travel > delta * .35;
    if (!onGait) this.footfalls.stop();
    this.idleTime = moving || !nowGrounded || dodging || this.move || this.interactionTimer > 0
      ? 0 : this.idleTime + delta;
    if (dodging) this.character.play('roll', false, 1.467 / DODGE_DURATION);
    else if (this.move) {
      const action = this.move.kind === 'freeze' ? freezeTime : bladeMoves[this.move.kind];
      this.character.play(this.move.kind, false, action.speed);
    }
    else if (this.jumpTimer > 0) this.character.play('takeoff', false, 3.4);
    else if (!nowGrounded) this.character.play('airborne');
    else if (this.landTimer > 0) this.character.play('land', false, 3.8);
    else if (this.interactionTimer > 0) this.character.play('interact', false, 1.6);
    else if (onGait) {
      const gait = sprinting ? 'sprint' : 'jog';
      const cadence = Math.min(1.12, travel / (delta * (sprinting ? SPRINT_SPEED : JOG_SPEED)));
      result.footstep = this.footfalls.advance(gait, delta, cadence);
      this.character.playLocomotion(gait, this.footfalls.phase);
    }
    else this.character.play(this.idleTime % 17 > 10 ? 'idle-alt' : 'idle');
    this.character.update(delta);
    return result;
  }

  public faceInteraction(target: THREE.Vector3): void {
    if (this.dodgeTimer > 0 || this.move) return;
    const position = this.body.translation();
    this.visual.rotation.y = Math.atan2(target.x - position.x, target.z - position.z);
    this.interactionTimer = 1.25;
  }

  public takeDamage(amount: number): void { this.health = Math.max(0, this.health - amount); }

  public respawn(position: THREE.Vector3): void {
    this.health = 100;
    this.stamina = 100;
    this.relocate(position);
  }

  public setRiding(riding: boolean, position: THREE.Vector3, yaw: number): void {
    this.collider.setEnabled(!riding);
    this.relocate(position);
    this.visual.rotation.y = yaw;
    this.character.play(riding ? 'ride' : 'idle');
  }

  public rideFrame(position: THREE.Vector3, yaw: number, delta: number): void {
    this.freezeCooldown = Math.max(0, this.freezeCooldown - delta);
    this.body.setTranslation(position, true);
    this.body.setNextKinematicTranslation(position);
    this.visual.rotation.y = yaw;
    this.character.update(delta);
    this.syncVisual(delta);
  }

  public relocate(position: THREE.Vector3): void {
    this.verticalVelocity = 0;
    this.dodgeTimer = 0;
    this.move = undefined;
    this.footfalls.stop();
    this.jumpTimer = 0;
    this.landTimer = 0;
    this.interactionTimer = 0;
    this.idleTime = 0;
    this.character.setTimeGlow(0);
    this.body.setTranslation(position, true);
    this.body.setNextKinematicTranslation(position);
    this.syncVisual();
  }

  public syncVisual(delta = 0): void {
    const position = this.body.translation();
    this.visual.position.set(position.x, position.y - PLAYER_FOOT_OFFSET, position.z);
    this.character.updateCape(delta);
  }

  public get position(): THREE.Vector3 {
    const position = this.body.translation();
    return new THREE.Vector3(position.x, position.y, position.z);
  }

  public dispose(): void {
    this.character.dispose();
    this.physics.removeCharacterController(this.characterController);
    this.physics.removeRigidBody(this.body);
  }
}
