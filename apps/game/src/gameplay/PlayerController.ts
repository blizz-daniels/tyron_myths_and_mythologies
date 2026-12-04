import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { InputManager } from '@tyron/engine/input/Input';

export interface PlayerUpdateResult {
  jumped: boolean;
  dodged: boolean;
}

export class PlayerController {
  public readonly visual = new THREE.Group();
  public readonly body: RAPIER.RigidBody;
  public health = 100;
  public stamina = 100;
  public attacking = false;
  private readonly collider: RAPIER.Collider;
  private readonly characterController: RAPIER.KinematicCharacterController;
  private verticalVelocity = 0;
  private dodgeTimer = 0;
  private attackTimer = 0;

  public constructor(
    private readonly physics: RAPIER.World,
    rapier: typeof RAPIER,
    start: THREE.Vector3,
  ) {
    this.body = physics.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(start.x, start.y, start.z));
    this.collider = physics.createCollider(rapier.ColliderDesc.capsule(0.72, 0.36).setFriction(1.2), this.body);
    this.characterController = physics.createCharacterController(0.04);
    this.characterController.setApplyImpulsesToDynamicBodies(true);
    this.characterController.enableAutostep(0.42, 0.25, true);
    this.characterController.enableSnapToGround(0.25);
    this.createVisual();
    this.visual.position.copy(start);
  }

  public update(delta: number, input: InputManager, cameraYaw: number): PlayerUpdateResult {
    const result = { jumped: false, dodged: false };
    const moveX = Number(input.isDown('right')) - Number(input.isDown('left'));
    const moveZ = Number(input.isDown('back')) - Number(input.isDown('forward'));
    const movement = new THREE.Vector3(moveX, 0, moveZ);
    if (movement.lengthSq() > 0) movement.normalize();
    const speed = input.isDown('sprint') && this.stamina > 0 ? 8.2 : 4.7;
    if (input.isDown('sprint') && movement.lengthSq() > 0) this.stamina = Math.max(0, this.stamina - delta * 13);
    else this.stamina = Math.min(100, this.stamina + delta * 18);

    const yawRotation = new THREE.Matrix4().makeRotationY(cameraYaw);
    movement.applyMatrix4(yawRotation);
    if (movement.lengthSq() > 0) this.visual.rotation.y = Math.atan2(movement.x, movement.z);
    if (input.consumePressed('jump') && this.characterController.computedGrounded()) {
      this.verticalVelocity = 7;
      result.jumped = true;
    }
    if (input.consumePressed('dodge') && this.stamina >= 20 && this.dodgeTimer <= 0) {
      this.dodgeTimer = 0.34;
      this.stamina -= 20;
      movement.multiplyScalar(2.35);
      result.dodged = true;
    }
    this.dodgeTimer = Math.max(0, this.dodgeTimer - delta);
    this.verticalVelocity = Math.max(-18, this.verticalVelocity - 20 * delta);
    const desired = { x: movement.x * speed * delta, y: this.verticalVelocity * delta, z: movement.z * speed * delta };
    this.characterController.computeColliderMovement(this.collider, desired);
    const corrected = this.characterController.computedMovement();
    if (this.characterController.computedGrounded() && this.verticalVelocity < 0) this.verticalVelocity = -0.5;
    const translation = this.body.translation();
    this.body.setNextKinematicTranslation({ x: translation.x + corrected.x, y: translation.y + corrected.y, z: translation.z + corrected.z });
    this.attackTimer = Math.max(0, this.attackTimer - delta);
    this.attacking = this.attackTimer > 0;
    if (this.attacking) this.visual.rotation.z = Math.sin((this.attackTimer / .34) * Math.PI) * -.75;
    else this.visual.rotation.z *= 0.72;
    return result;
  }

  public beginAttack(): boolean {
    if (this.attackTimer > 0 || this.stamina < 10) return false;
    this.stamina -= 10;
    this.attackTimer = .34;
    return true;
  }

  public takeDamage(amount: number): void { this.health = Math.max(0, this.health - amount); }

  public respawn(position: THREE.Vector3): void {
    this.health = 100;
    this.stamina = 100;
    this.verticalVelocity = 0;
    this.body.setTranslation(position, true);
    this.body.setNextKinematicTranslation(position);
    this.visual.position.copy(position);
  }

  public syncVisual(): void {
    const position = this.body.translation();
    this.visual.position.set(position.x, position.y - 1.08, position.z);
  }

  public get position(): THREE.Vector3 {
    const position = this.body.translation();
    return new THREE.Vector3(position.x, position.y, position.z);
  }

  public dispose(): void {
    this.physics.removeRigidBody(this.body);
  }

  private createVisual(): void {
    const cloak = new THREE.Mesh(new THREE.ConeGeometry(.55, 1.85, 5), new THREE.MeshStandardMaterial({ color: 0x284e66, flatShading: true }));
    cloak.position.y = 1.1;
    cloak.rotation.x = Math.PI;
    const head = new THREE.Mesh(new THREE.SphereGeometry(.32, 7, 5), new THREE.MeshStandardMaterial({ color: 0x956953, flatShading: true }));
    head.position.y = 1.93;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(.1, .1, 1.3), new THREE.MeshStandardMaterial({ color: 0xbab8ad, metalness: .7, roughness: .3 }));
    blade.position.set(.48, 1.15, .28);
    blade.rotation.x = Math.PI / 2;
    this.visual.add(cloak, head, blade);
    this.visual.traverse((node) => { if (node instanceof THREE.Mesh) node.castShadow = true; });
  }
}
