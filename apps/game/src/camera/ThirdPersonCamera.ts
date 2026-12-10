import * as THREE from 'three';
import type { InputManager } from '@tyron/engine/input/Input';

export class ThirdPersonCamera {
  public readonly camera = new THREE.PerspectiveCamera(58, 1, .1, 450);
  public yaw = -1.89;
  private pitch = -.3;
  private distance = 8.5;
  private readonly target = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private readonly arm = new THREE.Vector3();
  private initialised = false;

  public update(
    delta: number, input: InputManager, player: THREE.Vector3, sensitivity: number,
    terrainHeight: (x: number, z: number) => number,
    unobstructedFraction: (target: THREE.Vector3, arm: THREE.Vector3) => number,
    indoorLimit = 14,
  ): void {
    const mouse = input.consumeMouseDelta();
    this.yaw -= mouse.x * .0022 * sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch - mouse.y * .0018 * sensitivity, -1.05, .3);
    this.distance = THREE.MathUtils.clamp(this.distance + input.consumeWheelDelta() * .008, 3.2, 14);
    this.desired.set(player.x, player.y + .6, player.z);
    const snap = !this.initialised || this.target.distanceToSquared(this.desired) > 36;
    this.target.lerp(this.desired, snap ? 1 : Math.min(1, delta * 12));
    this.desired.set(0, 0, Math.min(this.distance, indoorLimit)).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ')).add(this.target);
    this.desired.y = Math.max(this.desired.y, terrainHeight(this.desired.x, this.desired.z) + 1.15);
    this.camera.position.lerp(this.desired, snap ? 1 : Math.min(1, delta * 9));
    this.arm.subVectors(this.camera.position, this.target);
    this.camera.position.copy(this.target).addScaledVector(this.arm, unobstructedFraction(this.target, this.arm));
    this.camera.lookAt(this.target);
    this.initialised = true;
  }

  public resize(width: number, height: number): void {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
}
