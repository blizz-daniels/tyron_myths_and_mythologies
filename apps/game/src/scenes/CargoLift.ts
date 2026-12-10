import * as THREE from 'three';
import { freezeTime } from '../gameplay/CombatMoves';
import type { LiftPickup } from '../gameplay/MissingShipment';
import { architecture, Structure, type StructureCollider } from './NexusLandmarks';
import { cargoLiftSite } from './NexusLayout';

const { timber, brass, iron, stone, darkStone, paleStone, cloth } = architecture;
const LANDING_HEIGHT = .72;
const TRAVEL = 2.56;
const CYCLE = 6.4;

export class CargoLift {
  public readonly group = new THREE.Group();
  public readonly colliders: StructureCollider[];
  public readonly interactionPosition: THREE.Vector3;
  private readonly carriage = new THREE.Group();
  private readonly crate = new THREE.Group();
  private readonly wheel = new THREE.Group();
  private readonly cable: THREE.Mesh;
  private readonly lamp = new THREE.MeshStandardMaterial({ color: 0xdfa44f, emissive: 0xc17a2c, emissiveIntensity: 1.06 });
  private readonly inverse: THREE.Matrix4;
  private readonly localPlayer = new THREE.Vector3();
  private readonly freezeCenter: THREE.Vector3;
  private phase = 3.35;
  private heldFor = 0;

  public constructor(heightAt: (x: number, z: number) => number) {
    const { x, z, yaw } = cargoLiftSite;
    this.group.name = 'East Road cargo lift';
    this.group.position.set(x, heightAt(x, z), z);
    this.group.rotation.y = yaw;
    const frame = new Structure();
    frame.solidBox(0, -.21, -.55, 3.23, .66, 2.45, darkStone);
    frame.solidBox(0, .15, 1.4, 4.26, 1.14, 2.62, stone);
    frame.stairFlight(3.66, 0, 4, LANDING_HEIGHT / 4, .29, 2.13);
    for (let plank = 0; plank < 9; plank += 1) {
      frame.box(0, LANDING_HEIGHT + .008, .21 + plank * .289, 4.26, .04, .265, timber);
    }

    for (const side of [-1, 1]) {
      frame.solidBox(side * 1.32, 2.12, -1.08, .26, 4.34, .27, timber);
      frame.solidBox(side * 1.32, 2.12, .05, .26, 4.34, .27, timber);
      frame.solidBox(side * .465, 2.04, .06, .19, 3.98, .22, iron);
      frame.solidBox(side * 1.95, LANDING_HEIGHT + .56, 1.48, .155, 1.1, 2.5, timber);
      frame.box(side * 1.93, LANDING_HEIGHT + 1.15, 1.48, .225, .138, 2.56, brass);
      for (const post of [.32, 1.47, 2.67]) frame.box(side * 1.96, LANDING_HEIGHT + .55, post, .245, 1.1, .24, timber);
      frame.brace(side * 1.24, 3.98, -.01, side * .48, 3.25, -.01, .19, timber);
      frame.solidBox(side * 1.13, 1.84, -.59, .17, 3.67, 1.07, iron);
      frame.box(side * 1.4, 1.8, .26, .173, .06, .105, paleStone);
      frame.box(side * 1.42, 1.18, .26, .173, .06, .105, paleStone);
    }
    frame.solidBox(0, 2.01, -1.3, 2.29, 4.02, .18, timber);
    frame.box(0, 4.28, -.52, 3.26, .32, 1.73, timber);
    frame.box(0, 4.57, -.51, 3.57, .245, 1.97, iron);
    frame.box(0, 3.79, .25, 2.45, .22, .29, timber);
    frame.box(0, 1.57, .16, 2.24, .064, .14, brass);
    frame.box(0, .858, .174, 2.27, .26, .161, stone);
    frame.box(1.62, 2.07, .28, .26, .47, .21, iron);
    frame.column(1.62, 2.03, .448, .095, .112, .29, this.lamp, 10);
    frame.box(1.62, 2.27, .37, .34, .093, .34, brass);
    frame.box(-1.46, 2.88, .22, .43, .69, .065, cloth);
    frame.box(-1.46, 2.88, .261, .24, .051, .019, brass);
    frame.box(-1.46, 2.88, .262, .047, .25, .019, brass);
    frame.finish(this.group);
    this.colliders = frame.colliders;

    const trolley = new Structure();
    trolley.box(0, -.08, -.59, 1.79, .19, 1.19, iron);
    trolley.box(0, .026, -.59, 1.66, .066, 1.12, timber);
    for (const side of [-1, 1]) {
      trolley.box(side * .76, .16, -.59, .083, .26, 1.13, brass);
      trolley.box(side * .95, .38, -.59, .22, .73, .26, iron);
    }
    trolley.finish(this.carriage);
    const shipment = new Structure();
    shipment.box(0, .38, -.56, .61, .64, .59, timber);
    shipment.box(0, .728, -.56, .64, .09, .62, paleStone);
    shipment.box(0, .424, -.255, .31, .235, .022, cloth);
    shipment.box(0, .421, -.239, .106, .16, .013, brass, .78);
    for (const side of [-1, 1]) shipment.box(side * .22, .4, -.262, .08, .635, .045, brass);
    shipment.finish(this.crate);
    this.crate.name = 'Atelier shipment crate';
    this.carriage.add(this.crate);

    const pulley = new Structure();
    pulley.add(new THREE.TorusGeometry(.4, .076, 6, 18), brass);
    for (const angle of [0, Math.PI / 3, 2 * Math.PI / 3]) pulley.box(0, 0, 0, .8, .079, .084, iron, angle);
    pulley.finish(this.wheel);
    this.wheel.position.set(0, 4.02, .465);
    this.cable = new THREE.Mesh(new THREE.CylinderGeometry(.034, .034, 1, 7), timber);
    this.group.add(this.carriage, this.wheel, this.cable);
    this.group.updateMatrixWorld(true);
    this.inverse = this.group.matrixWorld.clone().invert();
    this.interactionPosition = this.group.localToWorld(new THREE.Vector3(0, LANDING_HEIGHT + .91, .83));
    this.freezeCenter = this.group.localToWorld(new THREE.Vector3(0, 1.33, -.28));
    this.update(0);
  }

  public get pickupStatus(): LiftPickup {
    if (this.heldFor <= 0) return 'moving';
    return this.atLanding ? 'ready' : 'out-of-line';
  }

  public get atLanding(): boolean { return this.carriage.position.y < LANDING_HEIGHT + .24; }

  public canReach(player: THREE.Vector3): boolean {
    const local = this.localPlayer.copy(player).applyMatrix4(this.inverse);
    return local.y > LANDING_HEIGHT + .47 && local.y < LANDING_HEIGHT + 1.43 &&
      Math.abs(local.x) < 1.35 && local.z > .12 && local.z < 2.16;
  }

  public freezeAt(origin: THREE.Vector3): boolean {
    if (origin.distanceToSquared(this.freezeCenter) > freezeTime.radius ** 2) return false;
    this.heldFor = freezeTime.hold;
    return true;
  }

  public setRecovered(recovered: boolean): void { this.crate.visible = !recovered; }

  public update(delta: number): void {
    const held = Math.min(this.heldFor, delta);
    this.heldFor -= held;
    const motion = delta - held;
    this.phase = (this.phase + motion) % CYCLE;
    let height = 0;
    if (this.phase >= 3.91) height = 1 - THREE.MathUtils.smoothstep(this.phase, 3.91, 6.34);
    else height = THREE.MathUtils.smoothstep(this.phase, 1.46, 3.48);
    this.carriage.position.y = LANDING_HEIGHT + TRAVEL * height;
    this.wheel.rotation.z += motion * 1.4;
    const cableBase = this.carriage.position.y + .72;
    this.cable.position.set(0, (cableBase + 4.24) / 2, -.59);
    this.cable.scale.y = 4.24 - cableBase;
    const color = this.atLanding ? 0x72f1a5 : this.heldFor > 0 ? 0xb18cff : 0xffa754;
    this.lamp.color.setHex(color);
    this.lamp.emissive.setHex(color);
  }

  public dispose(): void { this.lamp.dispose(); }
}
