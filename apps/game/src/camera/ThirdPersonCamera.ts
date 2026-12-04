import * as THREE from 'three';
import type { InputManager } from '@tyron/engine/input/Input';

export class ThirdPersonCamera {
  public readonly camera = new THREE.PerspectiveCamera(58, 1, .1, 450);
  public yaw = Math.PI * .76;
  private pitch = -.3;
  private distance = 8.5;
  private readonly target = new THREE.Vector3();

  public update(delta: number, input: InputManager, player: THREE.Vector3, sensitivity: number, terrainHeight: (x: number, z: number) => number): void {
    const mouse = input.consumeMouseDelta();
    this.yaw -= mouse.x * .0022 * sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch - mouse.y * .0018 * sensitivity, -1.05, .3);
    this.distance = THREE.MathUtils.clamp(this.distance + input.consumeWheelDelta() * .008, 3.2, 14);
    this.target.lerp(new THREE.Vector3(player.x, player.y + .6, player.z), Math.min(1, delta * 12));
    const direction = new THREE.Vector3(0, 0, this.distance).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    const desired = this.target.clone().add(direction);
    desired.y = Math.max(desired.y, terrainHeight(desired.x, desired.z) + 1.15);
    this.camera.position.lerp(desired, Math.min(1, delta * 9));
    this.camera.lookAt(this.target);
  }

  public resize(width: number, height: number): void {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
}
