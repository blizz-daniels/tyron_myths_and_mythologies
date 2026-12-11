import * as THREE from 'three';
import type { InputManager } from '@tyron/engine/input/Input';

type CameraMode = 'foot' | 'interior' | 'skiff';
const FOOT_FOV = 42;
const REST_PITCH = -.16;

export class ThirdPersonCamera {
  public readonly camera = new THREE.PerspectiveCamera(FOOT_FOV, 1, .08, 450);
  public yaw = -1.89;
  private pitch = REST_PITCH;
  private distance = 4.85;
  private readonly target = new THREE.Vector3();
  private readonly focus = new THREE.Vector3();
  private readonly shoulder = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private readonly arm = new THREE.Vector3();
  private readonly orbit = new THREE.Euler(0, 0, 0, 'YXZ');
  private initialised = false;

  public face(yaw: number): void {
    this.yaw = yaw;
    this.pitch = REST_PITCH;
    this.initialised = false;
  }

  public followHeading(heading: number, delta: number): void {
    const angle = heading + Math.PI - this.yaw;
    this.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-delta * 3.1));
  }

  public update(
    delta: number, input: InputManager, player: THREE.Vector3, sensitivity: number,
    terrainHeight: (x: number, z: number) => number,
    unobstructedFraction: (target: THREE.Vector3, arm: THREE.Vector3) => number,
    mode: CameraMode = 'foot',
  ): void {
    const mouse = input.consumeMouseDelta();
    this.yaw -= mouse.x * .0022 * sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch - mouse.y * .0018 * sensitivity, -1.05, .3);
    this.distance = THREE.MathUtils.clamp(this.distance + input.consumeWheelDelta() * .006, 3.35, 8.7);
    const indoors = mode === 'interior';
    const riding = mode === 'skiff';
    const fov = THREE.MathUtils.damp(this.camera.fov, riding ? 45 : FOOT_FOV, 7, delta);
    if (Math.abs(fov - this.camera.fov) > .006) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.focus.set(player.x, player.y + (riding ? .73 : .49), player.z);
    const offset = indoors ? .18 : riding ? .8 : .66;
    this.shoulder.set(Math.cos(this.yaw) * offset, 0, -Math.sin(this.yaw) * offset);
    this.focus.addScaledVector(this.shoulder, unobstructedFraction(this.focus, this.shoulder));
    const snap = !this.initialised || this.target.distanceToSquared(this.focus) > 36;
    this.target.lerp(this.focus, snap ? 1 : 1 - Math.exp(-delta * 14));
    const distance = indoors ? Math.min(this.distance, 3.35) : this.distance + (riding ? 1.4 : 0);
    this.desired.set(0, 0, distance).applyEuler(this.orbit.set(this.pitch, this.yaw, 0)).add(this.target);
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
