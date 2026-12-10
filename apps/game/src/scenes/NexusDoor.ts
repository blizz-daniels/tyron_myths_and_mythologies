import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { ShopInterior } from './NexusBuildings';

const OPEN_ANGLE = Math.PI * .51;

export class NexusDoor {
  private readonly hinges: { leaf: THREE.Group; body: RAPIER.RigidBody }[];
  private readonly inverse: THREE.Matrix4;
  private readonly scratch = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private swing = 1;
  private amount = 0;
  private opening = false;

  public constructor(
    private readonly building: ShopInterior,
    physics: RAPIER.World,
    rapier: typeof RAPIER,
  ) {
    building.group.updateWorldMatrix(true, true);
    this.inverse = building.group.matrixWorld.clone().invert();
    const leafWidth = building.door.width / 2;
    this.hinges = building.door.leaves.map((leaf, index) => {
      const hinge = leaf.getWorldPosition(new THREE.Vector3());
      const body = physics.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(hinge.x, hinge.y, hinge.z)
        .setRotation(leaf.getWorldQuaternion(new THREE.Quaternion())));
      const shift = (index === 0 ? 1 : -1) * leafWidth / 2;
      physics.createCollider(rapier.ColliderDesc.cuboid(leafWidth / 2, building.door.height / 2, .102)
        .setTranslation(shift, building.door.height / 2, 0), body);
      return { body, leaf };
    });
  }

  public get label(): string {
    return `${this.opening ? 'Close' : 'Open'} ${this.building.lot.name}`;
  }

  public canReach(world: THREE.Vector3): boolean {
    const local = this.scratch.copy(world).applyMatrix4(this.inverse);
    const opening = this.building.door.opening;
    return Math.abs(local.x) < 1.78 && Math.abs(local.z - opening.z) < 2.05 && Math.abs(local.y - opening.y - .91) < 1.0;
  }

  public toggle(player: THREE.Vector3): string {
    const local = this.scratch.copy(player).applyMatrix4(this.inverse);
    if (this.opening && this.blocksSwing(local)) return 'Step clear of the doorway to close it.';
    if (!this.opening && this.amount < .05) this.swing = local.z >= this.building.door.opening.z ? 1 : -1;
    this.opening = !this.opening;
    return '';
  }

  public update(delta: number, player: THREE.Vector3): void {
    if (!this.opening && this.amount > 0 && this.blocksSwing(this.scratch.copy(player).applyMatrix4(this.inverse))) this.opening = true;
    const amount = THREE.MathUtils.clamp(this.amount + delta * (this.opening ? 1 : -1) * 2.2, 0, 1);
    if (amount === this.amount) return;
    this.amount = amount;
    const eased = amount * amount * (3 - 2 * amount);
    for (const [index, { leaf, body }] of this.hinges.entries()) {
      leaf.rotation.y = (index === 0 ? 1 : -1) * this.swing * OPEN_ANGLE * eased;
      body.setRotation(leaf.getWorldQuaternion(this.rotation), false);
    }
  }

  public dispose(physics: RAPIER.World): void {
    for (const { body } of this.hinges) physics.removeRigidBody(body);
  }

  private blocksSwing(local: THREE.Vector3): boolean {
    const opening = this.building.door.opening;
    if (local.y < opening.y || local.y > opening.y + this.building.door.height + .26 || Math.abs(local.x) > 1.6) return false;
    const depth = (local.z - opening.z) * this.swing;
    return depth > -1.63 && depth < .48;
  }
}
