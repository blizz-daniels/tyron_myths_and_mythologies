import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { NexusCharacter, type NexusRole } from '../gameplay/NexusCharacter';
import { ResidentMotion } from '../gameplay/ResidentMotion';
import { buildShop, GROUND_FLOOR, UPPER_FLOOR, type ShopInterior } from '../scenes/NexusBuildings';
import { NexusDoor } from '../scenes/NexusDoor';
import { addShopPlaque } from '../scenes/NexusStreets';
import type { Interactable } from '../scenes/Village';
import type { Point } from './BlueprintData';
import { capitalPaving } from './BlueprintWorld';
import { cityLots, cityOrder, cityPlans, cityPoint, cityService, mapCity, type CityId } from './CityPlans';
import { astralOrrery, charterMonument, cityLamp, cityPalettes, citySign, crane, furnace, herbBeds,
  marketCanopy, marketFountain, rowHouse, type CityLandmark } from './CityStreets';
import { tyronBlueprint } from './TyronBlueprint';

interface Interior {
  shop: ShopInterior;
  inverse: THREE.Matrix4;
  door: NexusDoor;
  prompt: Interactable;
}

interface District {
  root: THREE.Group;
  interiors: Interior[];
  interactions: Interactable[];
  residents: ResidentMotion[];
  bodies: RAPIER.RigidBody[];
  animated: Array<(delta: number) => void>;
}

const streetRows: Point[] = [
  [-34, 15], [-32, 28], [-17, 32], [34, -15], [32, -28], [17, -32], [-10, -34], [10, 34],
];
const streetLights: Point[] = [[-11, 5.7], [11, -5.7], [-34, 5.7], [34, -5.7], [-5.6, -22], [5.6, 22]];

export class CityDistricts {
  private readonly districts = new Map<string, District>();
  private readonly local = new THREE.Vector3();
  private readonly floor = tyronBlueprint.floor;
  private readonly nexus: District;

  public constructor(
    scene: THREE.Scene, private readonly physics: RAPIER.World, private readonly rapier: typeof RAPIER,
    private readonly items: string[],
  ) {
    this.nexus = this.create('Central Nexus road stations');
    scene.add(this.nexus.root);
    const { center: [x, z] } = tyronBlueprint.map.centralPlaza;
    const positions: Point[] = [[-18, 41], [-5, 41], [33, 40], [44, 32]];
    cityOrder.forEach((id, i) => this.place(this.nexus, citySign(cityPlans[id].name, cityPalettes[id].banner),
      [x + positions[i][0], z + positions[i][1]], i > 1 ? -.35 : .28));
    for (const [i, [dx, dz]] of ([[-23, 33], [-13, 31], [43, 24], [49, 16]] satisfies Point[]).entries()) {
      this.place(this.nexus, marketCanopy(i), [x + dx, z + dz], i < 2 ? .31 : -.71);
    }
    for (const [dx, dz] of [[-16, -20], [16, -20], [-18, 21], [19, 20], [-41, -42], [41, -42], [-44, 48], [45, 48], [14, 55], [-14, 54]]) {
      this.place(this.nexus, cityLamp(), [x + dx, z + dz], Math.atan2(-dx, -dz));
    }
    const envoy = {
      id: 'capital-envoy', name: 'Roadwarden Imani', role: 'guard' as const,
      message: 'Four cities share these walls. Press M to choose a city, or follow the marked roads. Begin the Capital Ledger at Vareth’s Council Hall.',
    };
    this.resident(this.nexus, envoy, new THREE.Vector3(x + 23, this.floor, z + 44), .3);
    const plaza = (points: Point[]) => points.map(([dx, dz]): Point => [x + dx, z + dz]);
    this.resident(this.nexus, {
      id: 'capital-courier', name: 'Courier Mira', role: 'worker',
      message: 'I carry the route reports between the city posts. All four cities share the same road stations.',
    }, new THREE.Vector3(x + 11, this.floor, z + 39), Math.PI / 2, true, plaza([[29, 38], [35, 30], [14, 28]]));
    this.resident(this.nexus, {
      id: 'capital-porter', name: 'Porter Nasim', role: 'villager',
      message: 'The Lantern Lane merchants check their deliveries in the south quarter.',
    }, new THREE.Vector3(x + 10, this.floor, z + 51), -1.6, true, plaza([[-12, 50], [-17, 45], [7, 46]]));
    this.resident(this.nexus, {
      id: 'capital-patrol', name: 'Shrine watch', role: 'guard',
      message: 'Visitors are welcome around the shrine. Keep the paths to the road stations clear.',
    }, new THREE.Vector3(x - 8, this.floor, z + 22), -Math.PI / 2, true, plaza([[-20, 19], [-25, 25], [-17, 33], [-10, 29]]));
  }

  public mount(cx: number, cz: number, chunk: THREE.Group): void {
    for (const id of cityOrder) {
      const [x, z] = mapCity(id).center;
      const size = tyronBlueprint.size;
      if (Math.floor(x / size) !== cx || Math.floor(z / size) !== cz) continue;
      const district = this.create(cityPlans[id].district);
      this.districts.set(id, district);
      chunk.add(district.root);
      this.buildDistrict(id, district);
    }
  }

  public unmount(chunk: THREE.Group): void {
    for (const [id, district] of this.districts) {
      if (district.root.parent !== chunk) continue;
      this.clear(district);
      this.districts.delete(id);
    }
  }

  public dispose(): void {
    this.clear(this.nexus);
    for (const district of this.districts.values()) this.clear(district);
    this.districts.clear();
  }

  public update(delta: number, player: THREE.Vector3): void {
    for (const district of this.loaded()) {
      for (const animate of district.animated) animate(delta);
      for (const resident of district.residents) resident.update(delta, player);
      for (const { door, prompt } of district.interiors) {
        door.update(delta, player);
        prompt.label = door.label;
      }
    }
  }

  public get interactions(): Interactable[] {
    return this.loaded().flatMap((district) => district.interactions);
  }

  public roomAt(position: THREE.Vector3) {
    for (const district of this.districts.values()) {
      for (const interior of district.interiors) {
        if (!this.inside(interior, position)) continue;
        const { lot } = interior.shop;
        const upstairs = this.local.y > UPPER_FLOOR + .65;
        return { id: lot.id, name: upstairs ? `${lot.name} · Upstairs` : lot.name,
          floor: this.floor + (upstairs ? UPPER_FLOOR : GROUND_FLOOR) };
      }
    }
    return undefined;
  }

  public serviceTarget(city: CityId, roomId?: string): THREE.Vector3 | undefined {
    const district = this.districts.get(city);
    if (!district) return undefined;
    const id = roomId === `${city}:hall` ? `${city}:service` : `door:${city}:hall`;
    return district.interactions.find((target) => target.id === id)?.position;
  }

  private loaded(): District[] { return [this.nexus, ...this.districts.values()]; }

  private create(name: string): District {
    const root = new THREE.Group();
    root.name = name;
    return { root, interiors: [], interactions: [], residents: [], bodies: [], animated: [] };
  }

  private buildDistrict(id: CityId, district: District): void {
    const plan = cityPlans[id];
    const route = (points: Point[]) => points.map(([x, z]) => cityPoint(id, x, z));
    this.paving(district, cityPoint(id, 0, 0), 84, 9.3);
    this.paving(district, cityPoint(id, 0, 0), 9.3, 84);
    for (const [i, lot] of cityLots(id).entries()) {
      this.buildInterior(district, id, lot, i === 0);
      this.paving(district, [lot.x, lot.z + Math.cos(lot.yaw) * (lot.depth / 2 + 2.8)], 4.2, 5.8);
    }
    for (const [i, [x, z]] of streetRows.entries()) this.place(district, rowHouse(id, i), cityPoint(id, x, z),
      z * mapCity(id).center[1] > 0 ? Math.PI : 0);
    for (const [x, z] of streetLights) this.place(district, cityLamp(), cityPoint(id, x, z));
    this.place(district, citySign(plan.district, cityPalettes[id].banner), cityPoint(id, -23, -13), Math.PI / 2);
    const [residentX, residentZ] = cityPoint(id, -13.5, 6.8);
    this.resident(district, { ...plan.resident, message: plan.resident.line, id: `${id}:resident` },
      new THREE.Vector3(residentX, this.floor, residentZ), 0, true, route([[-14, 3.8], [-3, 3.8], [14, 3.8], [15, 7.8], [4, 7.8]]));
    const [visitorX, visitorZ] = cityPoint(id, -27, -8);
    const streetTalk = {
      vareth: { name: 'Watch officer Salim', role: 'guard', message: 'Council Hall keeps the city records. The Watch House is across the square.' },
      melsor: { name: 'Market cook Yasmin', role: 'merchant', message: 'The stalls open at first light. The Caravan Inn across the square keeps a room for travelers.' },
      eldran: { name: 'Gardener Asra', role: 'villager', message: 'Walk around the orrery to see its tilted rings. Fresh moonleaf grows beside the Herbarium.' },
      tharun: { name: 'Furnace tender Farah', role: 'mechanic', message: 'Follow the copper pipes to the casting furnace. Foreman Nadir takes orders inside.' },
    } as const;
    this.resident(district, { ...streetTalk[id], id: `${id}:street-resident` },
      new THREE.Vector3(visitorX, this.floor, visitorZ), 0, true, route([[-24, -4], [-9, -3.4], [10, -3.4], [-9, -3.4], [-24, -4]]));
    const [watchX, watchZ] = cityPoint(id, -36, -31);
    this.resident(district, {
      id: `${id}:patrol`, name: `${plan.name} watch`, role: 'guard', message: 'This avenue runs from Central Nexus to the nearest city gate.',
    }, new THREE.Vector3(watchX, this.floor, watchZ), Math.atan2(-watchX, -watchZ), true,
    route([[-21, -18], [-9, -8], [9, 10], [25, 26], [9, 10], [-9, -8], [-21, -18]]));
    this.addLandmarks(id, district);
  }

  private addLandmarks(id: CityId, district: District): void {
    const place = (landmark: CityLandmark, x: number, z: number, yaw = 0) => this.place(district, landmark, cityPoint(id, x, z), yaw);
    const plaza = cityPoint(id, -33, -13.5);
    this.paving(district, plaza, 11, 13);
    let landmark: CityLandmark, label: string, message: string;
    switch (id) {
      case 'vareth':
        landmark = charterMonument();
        label = 'Read the Charter Monument';
        message = 'The charter gives four cities equal passage through all eight gates. The seal is kept in Council Hall.';
        place(citySign('Council Hall', cityPalettes.vareth.banner), -24, 6.5, 0);
        break;
      case 'melsor':
        landmark = marketFountain();
        label = 'Inspect the Caravan Fountain';
        message = 'Drivers refill their flasks here before crossing the capital. Daria pays a fair price for freight at the Exchange.';
        for (const [i, [x, z]] of ([[-29, -7], [-22, -8], [-15, -8], [10, 12], [15, 16], [22, 17]] satisfies Point[]).entries()) {
          place(marketCanopy(i), x, z, i < 3 ? 0 : Math.PI);
        }
        break;
      case 'eldran':
        landmark = astralOrrery();
        label = 'Study the Garden Orrery';
        message = 'The inner ring tracks the shrine’s pulse. The outer ring follows the wanderer that guides the planting calendar.';
        place(herbBeds(), 16, 23);
        place(herbBeds(), 24, 29);
        break;
      case 'tharun':
        landmark = furnace();
        label = 'Inspect the Furnace Viewing Yard';
        message = 'Copper pipes feed the furnace. The foundry uses Eldran’s lens plans to cast a replacement frame.';
        place(crane(), 22, 12, Math.PI / 2);
        place(crane(), 34, 25, -Math.PI / 2);
        break;
    }
    this.place(district, landmark, plaza, Math.PI * .5);
    const [x, z] = cityPoint(id, -28.5, -13.5);
    district.interactions.push({ id: `${id}:landmark`, label, message, range: 2.85,
      position: new THREE.Vector3(x, this.floor + .94, z) });
  }

  private buildInterior(district: District, id: CityId, lot: ReturnType<typeof cityLots>[number], primary: boolean): void {
    const plan = cityPlans[id];
    const details = primary ? plan.hall : plan.second;
    const shop = buildShop(lot, cityPalettes[id]);
    shop.group.name = lot.name;
    this.place(district, shop, [lot.x, lot.z], lot.yaw);
    addShopPlaque(shop.group, lot.name, 0, 3.93, lot.depth / 2 + (lot.kind === 'guildhouse' ? 1.35 : .3), 4.25);
    const door = new NexusDoor(shop, this.physics, this.rapier);
    const position = shop.group.localToWorld(shop.door.opening.clone().add(new THREE.Vector3(0, .91, 0)));
    const prompt: Interactable = {
      id: `door:${lot.id}`, label: door.label, position, message: '', range: 2.05, floorRange: 1.05,
      available: (player) => door.canReach(player), activate: (player) => door.toggle(player),
    };
    const interior = { shop, inverse: shop.group.matrixWorld.clone().invert(), door, prompt };
    district.interactions.push(prompt);
    district.interiors.push(interior);
    const stock = shop.points.find((point) => point.id === 'stock')!;
    const clerk = shop.group.localToWorld(new THREE.Vector3(-lot.width * .275, GROUND_FLOOR, -lot.depth * .12 - .98));
    const resident = this.resident(district, { name: details.keeper, role: details.role, id: `${lot.id}:keeper`,
      message: primary ? '' : plan.second.line }, clerk, lot.yaw, false);
    district.interactions.push({
      id: primary ? `${id}:service` : `${id}:information`,
      label: primary ? plan.hall.action : `Speak with ${details.keeper}`,
      position: shop.group.localToWorld(stock.local.clone()), range: 1.85, floorRange: 1.05, message: '',
      voice: details.role, available: (player) => this.inside(interior, player, GROUND_FLOOR),
      activate: (player) => {
        resident.talk(player);
        return primary ? cityService(id, this.items) : plan.second.line;
      },
    });
    for (const point of shop.points.filter(({ rest }) => rest)) {
      district.interactions.push({
        id: `${lot.id}:${point.id}`, label: point.label, position: shop.group.localToWorld(point.local.clone()),
        range: 1.45, floorRange: .96, message: point.message, rest: true,
        available: (player) => this.inside(interior, player, point.floor),
      });
    }
  }

  private inside({ shop, inverse }: Interior, position: THREE.Vector3, floor?: number): boolean {
    const { x, y, z } = this.local.copy(position).applyMatrix4(inverse);
    return Math.abs(x) < shop.lot.width / 2 - .13 && Math.abs(z) < shop.lot.depth / 2 - .13
      && (floor === undefined ? y > .12 && y < 6.28 : Math.abs(y - floor - .89) < 1);
  }

  private resident(district: District, data: { id: string; name: string; role: NexusRole; message: string },
    position: THREE.Vector3, yaw: number, publicPrompt = true, waypoints: readonly Point[] = []): ResidentMotion {
    const model = new NexusCharacter(data.role, 1.06);
    model.visual.name = data.name;
    model.visual.position.copy(position);
    model.visual.rotation.y = yaw;
    district.root.add(model.visual);
    const interactionPosition = position.clone().add(new THREE.Vector3(0, 1.02, 0));
    const resident = new ResidentMotion(model, data.role, this.physics, this.rapier, waypoints, interactionPosition);
    district.residents.push(resident);
    if (publicPrompt) {
      district.interactions.push({
        id: data.id, label: `Speak with ${data.name}`, position: interactionPosition,
        message: data.message, range: 2.7, floorRange: 1.15, voice: data.role,
        activate: (player) => { resident.talk(player); return data.message; },
      });
    }
    return resident;
  }

  private place(district: District, { group, colliders, animate }: CityLandmark, [x, z]: Point, yaw = 0): void {
    group.position.set(x, this.floor, z);
    group.rotation.y = yaw;
    district.root.add(group);
    if (animate) district.animated.push(animate);
    if (!colliders.length) return;
    const body = this.physics.createRigidBody(this.rapier.RigidBodyDesc.fixed().setTranslation(x, this.floor, z).setRotation(group.quaternion));
    district.bodies.push(body);
    for (const collider of colliders) {
      if (collider.type === 'box') {
        const [w, h, d] = collider.size;
        this.physics.createCollider(this.rapier.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(...collider.position), body);
      } else {
        const shape = this.rapier.ColliderDesc.convexHull(collider.points);
        if (shape) this.physics.createCollider(shape, body);
      }
    }
  }

  private paving(district: District, [x, z]: Point, width: number, depth: number): void {
    const geometry = new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2);
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, (x + width * (uv.getX(i) - .5)) / 4, (-z + depth * (uv.getY(i) - .5)) / 4);
    const mesh = new THREE.Mesh(geometry, capitalPaving);
    mesh.position.set(x, this.floor + .023 + district.root.children.length * .000025, z);
    mesh.receiveShadow = true;
    district.root.add(mesh);
  }

  private clear(district: District): void {
    for (const { door } of district.interiors) door.dispose(this.physics);
    for (const body of district.bodies) this.physics.removeRigidBody(body);
    for (const resident of district.residents) {
      resident.character.visual.removeFromParent();
      resident.dispose();
    }
    district.root.removeFromParent();
    district.root.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry.dispose();
      if (node.userData.disposeMaterial && node.material instanceof THREE.MeshBasicMaterial) {
        node.material.map?.dispose();
        node.material.dispose();
      }
    });
  }
}
