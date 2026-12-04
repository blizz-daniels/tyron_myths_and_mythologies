import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';

export interface Interactable {
  id: 'guide' | 'enemy';
  label: string;
  position: THREE.Vector3;
  range: number;
}

const stone = new THREE.MeshStandardMaterial({ color: 0x515159, roughness: 0.95, flatShading: true });
const timber = new THREE.MeshStandardMaterial({ color: 0x6c4837, roughness: 1, flatShading: true });
const plaster = new THREE.MeshStandardMaterial({ color: 0xa79879, roughness: 1, flatShading: true });
const roof = new THREE.MeshStandardMaterial({ color: 0x5c3234, roughness: 1, flatShading: true });
const brass = new THREE.MeshStandardMaterial({ color: 0xb38a3f, metalness: 0.55, roughness: 0.55, flatShading: true });

export class Village {
  public readonly group = new THREE.Group();
  public readonly interactables: Interactable[];
  public readonly enemy: THREE.Group;
  private readonly physicsBodies: RAPIER.RigidBody[] = [];
  private enemyAlive = true;
  private enemyAttackCooldown = 0;

  public constructor(
    private readonly scene: THREE.Scene,
    private readonly physics: RAPIER.World,
    private readonly rapier: typeof RAPIER,
    private readonly heightAt: (x: number, z: number) => number,
  ) {
    this.group.name = 'prototype-walled-village';
    this.buildWalls();
    this.buildHouses();
    this.buildNexusMarker();
    this.addGuide();
    this.enemy = this.createEnemy();
    this.group.add(this.enemy);
    this.scene.add(this.group);
    this.interactables = [
      { id: 'guide', label: 'Speak with the village guide', position: new THREE.Vector3(-10, 0, -5), range: 3.2 },
      { id: 'enemy', label: 'Challenge the scrap-creature', position: this.enemy.position, range: 3.4 },
    ];
  }

  public nearest(position: THREE.Vector3): Interactable | undefined {
    const guide = this.interactables[0];
    if (position.distanceTo(guide.position) <= guide.range) return guide;
    const enemy = this.interactables[1];
    if (this.enemyAlive && position.distanceTo(enemy.position) <= enemy.range) return enemy;
    return undefined;
  }

  public damageEnemy(origin: THREE.Vector3): boolean {
    if (!this.enemyAlive || origin.distanceTo(this.enemy.position) > 4) return false;
    this.enemyAlive = false;
    this.enemy.rotation.z = Math.PI / 2;
    this.enemy.position.y = this.heightAt(this.enemy.position.x, this.enemy.position.z) + 0.45;
    return true;
  }

  public updateEnemy(delta: number, player: THREE.Vector3): boolean {
    if (!this.enemyAlive || player.distanceTo(this.enemy.position) > 6) return false;
    this.enemy.lookAt(player.x, this.enemy.position.y, player.z);
    this.enemyAttackCooldown -= delta;
    if (this.enemyAttackCooldown > 0 || player.distanceTo(this.enemy.position) > 2.1) return false;
    this.enemyAttackCooldown = 1.4;
    return true;
  }

  public dispose(): void {
    this.scene.remove(this.group);
    for (const body of this.physicsBodies) this.physics.removeRigidBody(body);
    this.group.traverse((node) => { if (node instanceof THREE.Mesh) node.geometry.dispose(); });
  }

  private buildWalls(): void {
    const topY = 3.2;
    const addWall = (x: number, z: number, width: number, depth: number): void => this.addSolid(x, z, width, 6, depth, topY, stone);
    addWall(0, -36, 84, 2.7);
    addWall(0, 36, 84, 2.7);
    addWall(-42, 0, 2.7, 72);
    addWall(42, -23, 2.7, 24);
    addWall(42, 23, 2.7, 24);
    for (const [x, z] of [[-40, -34], [-40, 34], [40, -34], [40, 34]] as const) {
      this.addSolid(x, z, 6, 9, 6, 4.5, stone);
    }
    const gate = new THREE.Mesh(new THREE.BoxGeometry(2.2, 5, 15), timber);
    gate.position.set(41.1, this.heightAt(41.1, 0) + 2.5, 0);
    this.group.add(gate);
  }

  private buildHouses(): void {
    const houses: ReadonlyArray<readonly [number, number, number]> = [[-25, -19, 0], [-24, 17, 0], [-2, 20, 1], [16, -19, 1], [18, 16, 0], [-4, -21, 1]];
    for (const [x, z, rotation] of houses) {
      const baseY = this.heightAt(x, z);
      const home = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(8, 4.5, 6), plaster);
      base.position.y = 2.25;
      const beams = new THREE.Mesh(new THREE.BoxGeometry(8.25, 0.35, 6.25), timber);
      beams.position.y = 4.3;
      const top = new THREE.Mesh(new THREE.ConeGeometry(5.6, 3, 4), roof);
      top.position.y = 6;
      top.rotation.y = Math.PI / 4;
      home.add(base, beams, top);
      home.position.set(x, baseY, z);
      home.rotation.y = rotation * Math.PI / 2;
      home.traverse((node) => { if (node instanceof THREE.Mesh) { node.castShadow = true; node.receiveShadow = true; } });
      this.group.add(home);
    }
  }

  private buildNexusMarker(): void {
    const y = this.heightAt(0, 0);
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(5, 6, 1.2, 8), stone);
    plinth.position.set(0, y + .6, 0);
    const relic = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 0), brass);
    relic.position.set(0, y + 2.2, 0);
    relic.castShadow = true;
    this.group.add(plinth, relic);
  }

  private addGuide(): void {
    const guide = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(.45, .55, 1.65, 6), new THREE.MeshStandardMaterial({ color: 0x315f77, flatShading: true }));
    body.position.y = .85;
    const head = new THREE.Mesh(new THREE.SphereGeometry(.34, 8, 6), new THREE.MeshStandardMaterial({ color: 0x9a6d55, flatShading: true }));
    head.position.y = 1.85;
    guide.add(body, head);
    guide.position.set(-10, this.heightAt(-10, -5), -5);
    this.group.add(guide);
  }

  private createEnemy(): THREE.Group {
    const creature = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.DodecahedronGeometry(.85, 0), new THREE.MeshStandardMaterial({ color: 0x915046, metalness: .25, roughness: .75, flatShading: true }));
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.16, 6, 5), brass);
    eye.position.set(0, .08, .76);
    creature.add(hull, eye);
    creature.position.set(57, this.heightAt(57, 7) + .85, 7);
    creature.castShadow = true;
    return creature;
  }

  private addSolid(x: number, z: number, width: number, height: number, depth: number, centerY: number, material: THREE.Material): void {
    const y = this.heightAt(x, z) + centerY;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    const body = this.physics.createRigidBody(this.rapier.RigidBodyDesc.fixed().setTranslation(x, y, z));
    this.physics.createCollider(this.rapier.ColliderDesc.cuboid(width / 2, height / 2, depth / 2), body);
    this.physicsBodies.push(body);
  }
}
