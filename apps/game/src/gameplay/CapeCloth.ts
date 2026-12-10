import * as THREE from 'three';

const COLUMNS = 9;
const ROWS = 13;
const CLOTH_CLEARANCE = .038;

// Ellipsoids in the rig's neutral pose. Each follows its own animated bone.
const bodySections = [
  { bone: 'spine_03', center: [0, 1.355, -.026], radii: [.244, .218, .147] },
  { bone: 'spine_02', center: [0, 1.16, -.018], radii: [.213, .194, .126] },
  { bone: 'pelvis', center: [0, .93, -.039], radii: [.247, .22, .172] },
  { bone: 'thigh_l', center: [.098, .72, -.019], radii: [.121, .27, .112] },
  { bone: 'thigh_r', center: [-.098, .72, -.019], radii: [.121, .27, .112] },
] as const;

class BodySection {
  private readonly restToBone: THREE.Matrix4;
  private readonly pose = new THREE.Matrix4();
  private readonly inversePose = new THREE.Matrix4();
  private readonly sample = new THREE.Vector3();

  public constructor(
    private readonly bone: THREE.Object3D,
    rigWorld: THREE.Matrix4,
    private readonly center: readonly [number, number, number],
    private readonly radii: readonly [number, number, number],
  ) {
    this.restToBone = bone.matrixWorld.clone().invert().multiply(rigWorld);
  }

  public update(worldToRig: THREE.Matrix4): void {
    this.pose.copy(worldToRig).multiply(this.bone.matrixWorld).multiply(this.restToBone);
    this.inversePose.copy(this.pose).invert();
  }

  public place(rest: THREE.Vector3, target: THREE.Vector3): void {
    target.copy(rest).applyMatrix4(this.pose);
  }

  public keepBehind(point: THREE.Vector3): void {
    const [cx, cy, cz] = this.center;
    const [rx, ry, rz] = this.radii;
    const local = this.sample.copy(point).applyMatrix4(this.inversePose);
    const radius = ((local.x - cx) / rx) ** 2 + ((local.y - cy) / ry) ** 2;
    if (radius >= 1) return;
    const back = cz - rz * Math.sqrt(1 - radius) - CLOTH_CLEARANCE * (1 - radius);
    if (local.z <= back) return;
    local.z = back;
    point.copy(local).applyMatrix4(this.pose);
  }
}

interface ClothParticle {
  rest: THREE.Vector3;
  point: THREE.Vector3;
  previous: THREE.Vector3;
  pinned: boolean;
}

interface Seam {
  first: ClothParticle;
  second: ClothParticle;
  length: number;
  stiffness: number;
}

export class CapeCloth {
  public readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly particles: ClothParticle[] = [];
  private readonly seams: Seam[] = [];
  private readonly worldToRig = new THREE.Matrix4();
  private readonly previousWorld = new THREE.Matrix4();
  private readonly frameChange = new THREE.Matrix4();
  private readonly difference = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private ready = false;
  private windTime = 0;

  public static attach(rig: THREE.Object3D, model: THREE.Object3D): CapeCloth | undefined {
    const bones = bodySections.map((section) => model.getObjectByName(section.bone));
    if (!bones.every((bone) => bone !== undefined)) return undefined;
    rig.updateWorldMatrix(true, true);
    const bodies = bodySections.map(({ center, radii }, index) => new BodySection(bones[index]!, rig.matrixWorld, center, radii));
    return new CapeCloth(rig, bodies);
  }

  private constructor(private readonly rig: THREE.Object3D, private readonly bodies: BodySection[]) {
    const uv: number[] = [];
    const faces: number[] = [];
    for (let row = 0; row < ROWS; row += 1) {
      const length = row / (ROWS - 1);
      for (let column = 0; column < COLUMNS; column += 1) {
        const width = column / (COLUMNS - 1);
        const side = width * 2 - 1;
        const hem = .96 + .095 * Math.sin(width * Math.PI) + .028 * Math.sin(width * Math.PI * 3.8);
        const rest = new THREE.Vector3(
          side * (.184 + length * .139),
          1.463 - length * hem - .044 * side * side,
          -.182 - length * .151 + .025 * side * side + Math.sin(width * Math.PI * 5) * length * .018,
        );
        const index = this.particles.length;
        this.particles.push({ rest, point: rest.clone(), previous: rest.clone(), pinned: row === 0 });
        uv.push(width, 1 - length);
        if (column > 0) this.addSeam(index - 1, index, 1);
        if (row > 0) this.addSeam(index - COLUMNS, index, 1);
        if (column > 1) this.addSeam(index - 2, index, .29);
        if (row > 1) this.addSeam(index - COLUMNS * 2, index, .31);
        if (row > 0 && column > 0) {
          const upperLeft = index - COLUMNS - 1;
          const upperRight = index - COLUMNS;
          const lowerLeft = index - 1;
          faces.push(upperLeft, upperRight, lowerLeft, upperRight, index, lowerLeft);
          this.addSeam(upperLeft, index, .69);
          this.addSeam(upperRight, lowerLeft, .69);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.particles.length * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(faces);
    const map = capeTexture();
    const material = new THREE.MeshStandardMaterial({
      color: map ? 0xffffff : 0x84324a, map, side: THREE.DoubleSide, roughness: .9,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'Martheous simulated cape';
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    rig.add(this.mesh);
    this.update(0);
  }

  public update(delta: number): void {
    this.rig.updateWorldMatrix(true, true);
    this.worldToRig.copy(this.rig.matrixWorld).invert();
    this.frameChange.copy(this.worldToRig).multiply(this.previousWorld);
    const frame = this.frameChange.elements;
    const reset = !this.ready || delta === 0 || Math.hypot(frame[12], frame[13], frame[14]) > 2 || frame[10] < -.2;
    this.ready = true;
    this.previousWorld.copy(this.rig.matrixWorld);
    for (const body of this.bodies) body.update(this.worldToRig);
    const step = Math.min(delta, 1 / 30);
    this.windTime += step;

    for (const particle of this.particles) {
      if (reset || particle.pinned) {
        this.bodies[0].place(particle.rest, particle.point);
        particle.previous.copy(particle.point);
      } else {
        particle.point.applyMatrix4(this.frameChange);
        particle.previous.applyMatrix4(this.frameChange);
        this.velocity.subVectors(particle.point, particle.previous).multiplyScalar(.965).clampLength(0, .22);
        particle.previous.copy(particle.point);
        particle.point.add(this.velocity);
        particle.point.y -= 9.8 * step * step;
        particle.point.x += Math.sin(this.windTime * 2.1 + particle.rest.y * 4.1) * step * step * 1.1;
        particle.point.z -= step * step * (1.15 + .7 * Math.sin(this.windTime * 3.0 - particle.rest.y * 5.2));
      }
    }

    for (let pass = 0; pass < 7; pass += 1) {
      for (const seam of this.seams) this.solveSeam(seam);
      for (const particle of this.particles) {
        if (particle.pinned) continue;
        particle.point.y = Math.max(.05, particle.point.y);
        // Prioritize the shoulders and back when the hips and legs fold over them during a roll.
        for (let section = this.bodies.length - 1; section >= 0; section -= 1) {
          this.bodies[section].keepBehind(particle.point);
        }
      }
    }
    const attribute = this.mesh.geometry.getAttribute('position');
    for (const [index, { point }] of this.particles.entries()) attribute.setXYZ(index, point.x, point.y, point.z);
    attribute.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
  }

  private addSeam(from: number, to: number, stiffness: number): void {
    const first = this.particles[from];
    const second = this.particles[to];
    this.seams.push({ first, second, stiffness, length: first.rest.distanceTo(second.rest) });
  }

  private solveSeam({ first, second, stiffness, length }: Seam): void {
    if (first.pinned && second.pinned) return;
    const offset = this.difference.subVectors(second.point, first.point);
    const distance = offset.length();
    if (distance < .00001) return;
    offset.multiplyScalar((distance - length) / distance * stiffness);
    if (!first.pinned) first.point.addScaledVector(offset, second.pinned ? 1 : .5);
    if (!second.pinned) second.point.addScaledVector(offset, first.pinned ? -1 : -.5);
  }
}

function capeTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 384;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const fabric = context.createLinearGradient(0, 0, canvas.width, 0);
  fabric.addColorStop(0, '#6a243b');
  fabric.addColorStop(.5, '#8b3547');
  fabric.addColorStop(1, '#6b263b');
  context.fillStyle = fabric;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#c49152';
  context.lineWidth = 3;
  context.strokeRect(9, 10, 238, 362);
  context.strokeStyle = '#ae724a';
  context.lineWidth = 1;
  context.strokeRect(16, 17, 224, 348);
  context.translate(128, 250);
  context.strokeStyle = '#d8a35a';
  context.lineWidth = 2.3;
  for (const radius of [43, 51]) {
    context.beginPath();
    context.arc(0, 0, radius, 0, Math.PI * 2);
    context.stroke();
  }
  context.beginPath();
  context.moveTo(-20, -23);
  context.lineTo(20, -23);
  context.lineTo(-18, 23);
  context.lineTo(18, 23);
  context.closePath();
  for (let tick = 0; tick < 12; tick += 1) {
    const direction = tick * Math.PI / 6;
    const x = Math.sin(direction);
    const y = Math.cos(direction);
    const tip = tick % 3 === 0 ? 73 : 58;
    context.moveTo(x * 46, y * 46);
    context.lineTo(x * tip, y * tip);
  }
  context.stroke();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
