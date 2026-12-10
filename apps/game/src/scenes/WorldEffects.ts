import * as THREE from 'three';
import { SeededRandom } from '@tyron/shared/random';
import { bladeMoves, freezeTime, type BladeMove } from '../gameplay/CombatMoves';

const MOTES = 180;
const SPAN = 48;

interface Effect {
  root: THREE.Group;
  elapsed: number;
  duration: number;
  animate: (time: number, progress: number) => void;
}

const glowMaterial = (color: number, opacity: number) => new THREE.MeshBasicMaterial({
  color, opacity, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending, toneMapped: false,
});

export class WorldEffects {
  private readonly group = new THREE.Group();
  private readonly sky = this.createSky();
  private readonly motes = this.createMotes();
  private readonly effects: Effect[] = [];
  private time = 0;

  public constructor(scene: THREE.Scene) {
    this.group.add(this.sky, this.motes);
    scene.add(this.group);
  }

  public sweep(move: BladeMove, feet: THREE.Vector3, yaw: number): void {
    const heavy = move === 'heavy';
    const root = new THREE.Group();
    root.name = heavy ? 'Timeblade heavy sweep' : 'Timeblade light sweep';
    root.position.copy(feet).y += heavy ? 1.18 : 1.24;
    root.rotation.y = yaw;
    const pivot = new THREE.Group();
    pivot.rotation.z = heavy ? -.14 : -.33;
    root.add(pivot);
    const reach = bladeMoves[move].reach;
    const start = heavy ? -.46 : -.14;
    const length = heavy ? Math.PI + .92 : Math.PI + .28;
    const outer = new THREE.Mesh(new THREE.RingGeometry(reach * .73, reach, 48, 1, start, length),
      glowMaterial(heavy ? 0xa76bff : 0xf5ae59, .34));
    const edge = new THREE.Mesh(new THREE.RingGeometry(reach * .96, reach, 48, 1, start, length),
      glowMaterial(heavy ? 0xe9c9ff : 0xffe9a9, .8));
    for (const mesh of [outer, edge]) {
      mesh.rotation.x = Math.PI / 2;
      pivot.add(mesh);
    }
    this.add(root, heavy ? .49 : .32, (_time, progress) => {
      const fade = (1 - progress) ** 2;
      pivot.rotation.y = (progress - .5) * (heavy ? .72 : -.63);
      pivot.scale.setScalar(.75 + .25 * Math.min(1, progress * 5));
      outer.material.opacity = .39 * fade;
      edge.material.opacity = .86 * fade;
    });
  }

  public freeze(feet: THREE.Vector3): void {
    const root = new THREE.Group();
    root.name = 'Freeze Time field';
    root.position.copy(feet).y += .33;
    const boundary = new THREE.Mesh(new THREE.RingGeometry(.978, 1.015, 96), glowMaterial(0xbb86ff, .8));
    boundary.rotation.x = -Math.PI / 2;
    const inner = new THREE.Mesh(new THREE.RingGeometry(.72, .733, 80), glowMaterial(0x8dcaff, .66));
    inner.rotation.x = -Math.PI / 2;
    const dial = new THREE.Group();
    const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(.018, .012, .095), glowMaterial(0xe3bbff, .78), 36);
    const stamp = new THREE.Object3D();
    for (let i = 0; i < ticks.count; i += 1) {
      const angle = i * Math.PI * 2 / ticks.count;
      stamp.position.set(Math.sin(angle) * .91, .02, Math.cos(angle) * .91);
      stamp.rotation.y = angle;
      stamp.scale.set(1, 1, i % 3 === 0 ? 1 : .44);
      stamp.updateMatrix();
      ticks.setMatrixAt(i, stamp.matrix);
    }
    dial.add(ticks);
    const sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.12), glowMaterial(0xceb4ff, .8), 36);
    sparks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    sparks.frustumCulled = false;
    const light = new THREE.PointLight(0x9b63ff, 9, 11, 2);
    light.position.y = 1;
    root.add(boundary, inner, dial, sparks, light);
    this.add(root, freezeTime.hold, (time, progress) => {
      const spread = freezeTime.radius * (1 - (1 - Math.min(1, time / .46)) ** 3);
      const fade = Math.min(1, (1 - progress) * 4);
      boundary.scale.setScalar(spread);
      inner.scale.setScalar(spread);
      dial.scale.setScalar(spread);
      dial.rotation.y = time * .44;
      boundary.material.opacity = (.48 + .35 * Math.exp(-time * 3)) * fade;
      inner.material.opacity = .44 * fade;
      ticks.material.opacity = .78 * fade;
      sparks.material.opacity = fade;
      light.intensity = 17 * fade * Math.exp(-time * 1.8);
      for (let i = 0; i < sparks.count; i += 1) {
        const angle = i * 2.39996 + time * .28;
        const radius = spread * (.52 + (i % 7) * .074);
        stamp.position.set(Math.cos(angle) * radius, .28 + (i % 5) * .35 + Math.sin(time * 2 + i) * .21, Math.sin(angle) * radius);
        stamp.rotation.set(time + i, angle, time * .7);
        stamp.scale.set(.65, (i % 4 + 2) * .55, .65);
        stamp.updateMatrix();
        sparks.setMatrixAt(i, stamp.matrix);
      }
      sparks.instanceMatrix.needsUpdate = true;
    });
  }

  public compassPulse(feet: THREE.Vector3): void {
    const root = new THREE.Group();
    root.name = 'Chrono Compass pulse';
    root.position.copy(feet).y += .44;
    const ring = new THREE.Mesh(new THREE.RingGeometry(.963, 1, 72), glowMaterial(0xd7abff, .72));
    ring.rotation.x = -Math.PI / 2;
    root.add(ring);
    this.add(root, .74, (_time, progress) => {
      ring.scale.setScalar(.48 + progress * 10);
      ring.material.opacity = (1 - progress) * .72;
    });
  }

  public update(delta: number, player: THREE.Vector3, heightAt: (x: number, z: number) => number): void {
    this.time += delta;
    this.sky.position.copy(player);
    this.motes.position.set(player.x, heightAt(player.x, player.z), player.z);
    this.motes.material.uniforms.elapsed.value = this.time;
    this.motes.material.uniforms.anchor.value.set(player.x, player.z);
    for (let i = this.effects.length - 1; i >= 0; i -= 1) {
      const effect = this.effects[i];
      effect.elapsed += delta;
      if (effect.elapsed >= effect.duration) {
        this.release(effect.root);
        this.effects.splice(i, 1);
      } else {
        effect.animate(effect.elapsed, effect.elapsed / effect.duration);
      }
    }
  }

  public dispose(): void {
    this.release(this.group);
    this.effects.length = 0;
  }

  private add(root: THREE.Group, duration: number, animate: Effect['animate']): void {
    animate(0, 0);
    this.group.add(root);
    this.effects.push({ root, duration, elapsed: 0, animate });
  }

  private release(object: THREE.Object3D): void {
    object.removeFromParent();
    object.traverse((part) => {
      if (part instanceof THREE.Mesh || part instanceof THREE.Points) {
        part.geometry.dispose();
        (part.material as THREE.Material).dispose();
      }
      if (part instanceof THREE.InstancedMesh) part.dispose();
    });
  }

  private createMotes(): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
    const random = new SeededRandom(667_125);
    const positions = new Float32Array(MOTES * 3);
    const phases = new Float32Array(MOTES);
    for (let i = 0; i < MOTES; i += 1) {
      positions.set([random.range(-SPAN / 2, SPAN / 2), random.range(.45, 7), random.range(-SPAN / 2, SPAN / 2)], i * 3);
      phases[i] = random.next();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('phase', new THREE.BufferAttribute(phases, 1));
    const material = new THREE.ShaderMaterial({
      uniforms: { elapsed: { value: 0 }, span: { value: SPAN }, anchor: { value: new THREE.Vector2() } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: `
        attribute float phase;
        uniform float elapsed, span;
        uniform vec2 anchor;
        varying float alpha, shade;
        void main() {
          vec3 p = position;
          p.x += elapsed * (0.38 + phase * 0.44);
          p.z += sin(elapsed * 0.36 + phase * 21.0) * 1.2;
          p.xz = mod(p.xz - anchor + span * 0.5, span) - span * 0.5;
          p.y += sin(elapsed * 0.65 + phase * 31.0) * 0.58;
          vec4 view = modelViewMatrix * vec4(p, 1.0);
          alpha = (1.0 - smoothstep(span * 0.31, span * 0.48, length(p.xz)))
                  * smoothstep(1.2, 4.0, -view.z) * (0.56 + 0.4 * sin(elapsed * 1.9 + phase * 42.0));
          shade = phase;
          gl_PointSize = clamp((38.0 + phase * 46.0) / max(1.0, -view.z), 2.0, 9.0);
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `
        varying float alpha, shade;
        void main() {
          vec2 p = gl_PointCoord - vec2(0.5);
          float halo = 1.0 - smoothstep(0.04, 0.5, length(p));
          float core = 1.0 - smoothstep(0.06, 0.21, abs(p.x) + abs(p.y));
          vec3 color = mix(vec3(1.0, 0.82, 0.38), vec3(0.66, 0.7, 1.0), step(0.71, shade));
          gl_FragColor = vec4(color, alpha * (halo * 0.36 + core * 0.64));
        }`,
    });
    const motes = new THREE.Points(geometry, material);
    motes.name = 'Drifting golden and violet motes';
    motes.frustumCulled = false;
    return motes;
  }

  private createSky(): THREE.Mesh {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(230, 32, 18), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, toneMapped: false,
      vertexShader: `
        varying vec3 direction;
        void main() {
          direction = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec3 direction;
        void main() {
          vec3 dir = normalize(direction);
          float height = smoothstep(-0.08, 0.82, dir.y);
          vec3 sky = mix(vec3(0.86, 0.91, 0.88), vec3(0.29, 0.60, 0.83), height);
          float sun = max(0.0, dot(dir, normalize(vec3(-0.62, 0.36, 0.38))));
          sky += vec3(0.19, 0.15, 0.06) * pow(sun, 9.0);
          sky = mix(sky, vec3(1.0, 0.95, 0.75), smoothstep(0.9986, 0.9993, sun));
          gl_FragColor = vec4(sky, 1.0);
        }`,
    }));
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    return sky;
  }
}
