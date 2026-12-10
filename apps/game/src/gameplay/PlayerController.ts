import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { InputManager } from '@tyron/engine/input/Input';
import { NexusCharacter } from './NexusCharacter';

export interface PlayerUpdateResult {
  jumped: boolean;
  dodged: boolean;
}

const DODGE_DURATION = .42;
const ATTACK_DURATION = .34;
export const PLAYER_CAPSULE_RADIUS = .38;
export const PLAYER_CAPSULE_HALF_SEGMENT = .72;
export const PLAYER_FOOT_OFFSET = PLAYER_CAPSULE_HALF_SEGMENT + PLAYER_CAPSULE_RADIUS;

export class PlayerController {
  private readonly character = new NexusCharacter('martheous', 1.16);
  public readonly visual = this.character.visual;
  public readonly body: RAPIER.RigidBody;
  public health = 100;
  public stamina = 100;
  public attacking = false;
  private readonly collider: RAPIER.Collider;
  private readonly characterController: RAPIER.KinematicCharacterController;
  private readonly movement = new THREE.Vector3();
  private readonly dodgeDirection = new THREE.Vector3();
  private verticalVelocity = 0;
  private dodgeTimer = 0;
  private attackTimer = 0;
  private jumpTimer = 0;
  private landTimer = 0;
  private interactionTimer = 0;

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
    const result = { jumped: false, dodged: false };
    const moveX = Number(input.isDown('right')) - Number(input.isDown('left'));
    const moveZ = Number(input.isDown('back')) - Number(input.isDown('forward'));
    const movement = this.movement.set(moveX, 0, moveZ).normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, cameraYaw);
    const moving = movement.lengthSq() > 0;
    const wantsSprint = input.isDown('sprint') && moving;
    const sprinting = wantsSprint && this.stamina > 0;
    this.stamina = wantsSprint ? Math.max(0, this.stamina - delta * 13) : Math.min(100, this.stamina + delta * 18);

    const grounded = this.characterController.computedGrounded();
    if (moving && this.dodgeTimer <= 0) this.visual.rotation.y = Math.atan2(movement.x, movement.z);
    if (input.consumePressed('jump') && grounded && this.dodgeTimer <= 0) {
      this.verticalVelocity = 7;
      this.jumpTimer = .17;
      this.landTimer = 0;
      result.jumped = true;
    }
    if (input.consumePressed('dodge') && this.stamina >= 20 && this.dodgeTimer <= 0 && grounded && !result.jumped) {
      this.dodgeTimer = DODGE_DURATION;
      this.stamina -= 20;
      this.dodgeDirection.set(Math.sin(this.visual.rotation.y), 0, Math.cos(this.visual.rotation.y));
      result.dodged = true;
    }

    const dodging = this.dodgeTimer > 0;
    const speed = dodging ? 8.8 : sprinting ? 8.2 : 4.7;
    const direction = dodging ? this.dodgeDirection : movement;
    this.verticalVelocity = Math.max(-18, this.verticalVelocity - 20 * delta);
    this.characterController.computeColliderMovement(this.collider, {
      x: direction.x * speed * delta, y: this.verticalVelocity * delta, z: direction.z * speed * delta,
    });
    const corrected = this.characterController.computedMovement();
    const nowGrounded = this.characterController.computedGrounded();
    if (nowGrounded && this.verticalVelocity < 0) {
      if (!grounded && this.verticalVelocity < -2) this.landTimer = .19;
      this.verticalVelocity = -0.5;
    }
    const translation = this.body.translation();
    this.body.setNextKinematicTranslation({ x: translation.x + corrected.x, y: translation.y + corrected.y, z: translation.z + corrected.z });

    this.dodgeTimer = Math.max(0, this.dodgeTimer - delta);
    this.attackTimer = Math.max(0, this.attackTimer - delta);
    this.jumpTimer = Math.max(0, this.jumpTimer - delta);
    this.landTimer = Math.max(0, this.landTimer - delta);
    this.interactionTimer = moving ? 0 : Math.max(0, this.interactionTimer - delta);
    this.attacking = this.attackTimer > 0;
    if (dodging) this.character.play('roll', false, 1.467 / DODGE_DURATION);
    else if (this.attacking) this.character.play('attack', false, 1.27);
    else if (this.jumpTimer > 0) this.character.play('takeoff', false, 3.4);
    else if (!nowGrounded) this.character.play('airborne');
    else if (this.landTimer > 0) this.character.play('land', false, 3.8);
    else if (this.interactionTimer > 0) this.character.play('interact', false, 1.6);
    else if (moving) this.character.play(sprinting ? 'sprint' : 'jog');
    else this.character.play('idle');
    this.character.update(delta);
    return result;
  }

  public beginAttack(): boolean {
    if (this.attackTimer > 0 || this.dodgeTimer > 0 || this.stamina < 10) return false;
    this.stamina -= 10;
    this.attackTimer = ATTACK_DURATION;
    this.attacking = true;
    return true;
  }

  public faceInteraction(target: THREE.Vector3): void {
    if (this.dodgeTimer > 0 || this.attacking) return;
    const position = this.body.translation();
    this.visual.rotation.y = Math.atan2(target.x - position.x, target.z - position.z);
    this.interactionTimer = 1.25;
  }

  public takeDamage(amount: number): void { this.health = Math.max(0, this.health - amount); }

  public respawn(position: THREE.Vector3): void {
    this.health = 100;
    this.stamina = 100;
    this.verticalVelocity = 0;
    this.dodgeTimer = 0;
    this.attackTimer = 0;
    this.jumpTimer = 0;
    this.landTimer = 0;
    this.interactionTimer = 0;
    this.attacking = false;
    this.body.setTranslation(position, true);
    this.body.setNextKinematicTranslation(position);
    this.syncVisual();
  }

  public syncVisual(): void {
    const position = this.body.translation();
    this.visual.position.set(position.x, position.y - PLAYER_FOOT_OFFSET, position.z);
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
