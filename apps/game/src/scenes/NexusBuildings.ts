import * as THREE from 'three';
import { Structure, architecture, gable, windowFrame, type Landmark } from './NexusLandmarks';
import type { LotKind, TownLot } from './NexusLayout';

const { stone, darkStone, paleStone, plaster, timber, dark, tiles, slate, iron, brass, cloth, glass, amethyst } = architecture;
const finish = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: .88 });
const boards = [finish(0x926643), finish(0xa2724d), finish(0x805638)];
const plum = finish(0x65356f);
const plumLight = finish(0x94558d);
const linen = finish(0xd7bb8b);
const leaf = finish(0x62723f);
const flower = finish(0xac6ec7);
const produce = [finish(0xc85b3f), finish(0xb78c41), finish(0x68824c)];
const paper = finish(0xead6a7);
const bottleColors = [amethyst, finish(0x79bfab), finish(0xd59253), finish(0x795db7)];
const domeGlass = new THREE.MeshStandardMaterial({
  color: 0xb273e4, emissive: 0x682c95, emissiveIntensity: .45, transparent: true,
  opacity: .47, roughness: .28, depthWrite: false, side: THREE.DoubleSide,
});

export const GROUND_FLOOR = .18;
export const UPPER_FLOOR = 3.32;
const doorwayWidth = 2.32;
const doorwayHeight = 2.6;

export interface RoomPoint {
  id: string;
  label: string;
  message: string;
  local: THREE.Vector3;
  floor: number;
  rest?: boolean;
}

export interface ShopInterior extends Landmark {
  lot: TownLot;
  door: { opening: THREE.Vector3; leaves: readonly THREE.Group[]; width: number; height: number };
  points: RoomPoint[];
  stair?: { x: number; approach: number; landing: number };
}

const styles = {
  provisioner: { roof: slate, banner: plum, awning: plumLight, eaves: 6.1, ridge: 8.75 },
  atelier: { roof: slate, banner: plum, awning: plumLight, eaves: 6.3, ridge: 9.2 },
  guildhouse: { roof: tiles, banner: cloth, awning: cloth, eaves: 6.15, ridge: 9.15 },
  goods: { roof: tiles, banner: plum, awning: plumLight, eaves: 6.15, ridge: 8.4 },
  trading: { roof: tiles, banner: cloth, awning: cloth, eaves: 6.0, ridge: 7.85 },
  home: { roof: tiles, banner: cloth, awning: cloth, eaves: 3.22, ridge: 5.25 },
} satisfies Record<LotKind, { roof: THREE.Material[]; banner: THREE.Material; awning: THREE.Material; eaves: number; ridge: number }>;

const stock = {
  provisioner: { title: 'Examine the provisioner’s stock', line: 'Tonic, dried herbs, and lamp oil are arranged by use. A single violet vial is tagged for the shrine.' },
  atelier: { title: 'Inspect the calibration bench', line: 'The lens magnifies a hairline fracture in a brass compass. The artisan marked it for a new spring.' },
  guildhouse: { title: 'Read the contracts ledger', line: 'The guild is recording escort requests for the east road. A scrap-core is listed as proof of safe passage.' },
  goods: { title: 'Inspect the goods display', line: 'The shelves hold flour, cord, and fresh oil. Every delivery bears the same road stamp from the east gate.' },
  trading: { title: 'Open the cargo manifest', line: 'Two crates of apples, one coil of rope, and a parcel addressed to the Arcane Atelier.' },
  home: { title: 'Examine the hearth', line: 'The kettle is warm. The next batch of bread is resting beneath a linen cloth.' },
} satisfies Record<LotKind, { title: string; line: string }>;

export function buildShop(lot: TownLot, palette?: { roof: THREE.Material[]; banner: THREE.Material; wall: THREE.Material }): ShopInterior {
  const group = new THREE.Group();
  group.name = lot.name;
  const shell = new Structure();
  const { width, depth } = lot;
  const hw = width / 2;
  const hd = depth / 2;
  const standard = styles[lot.kind];
  const style = palette ? { ...standard, roof: palette.roof, banner: palette.banner, awning: palette.banner } : standard;
  const upstairs = lot.kind !== 'home';
  const front = hd - .15;
  const openingTop = GROUND_FLOOR + doorwayHeight;
  const wall = .36;
  const middle = (style.eaves - .08) / 2;
  const brickwork = palette?.wall ?? (lot.kind === 'atelier' || lot.kind === 'guildhouse' ? paleStone : plaster);
  shell.solidBox(0, -.32, 0, width, 1, depth, darkStone);
  plankFloor(shell, -hw + .15, hw - .15, -hd + .15, hd - .15, GROUND_FLOOR);
  shell.solidBox(0, middle, -hd + .16, width, style.eaves + .08, wall, brickwork);
  for (const sign of [-1, 1]) {
    shell.solidBox(sign * (hw - .17), middle, 0, wall, style.eaves + .08, depth, brickwork);
    const panel = (width - doorwayWidth) / 2;
    shell.solidBox(sign * (doorwayWidth / 2 + panel / 2), middle, front, panel, style.eaves + .08, wall, brickwork);
    for (const x of [sign * (hw - .21), sign * (doorwayWidth / 2 + .23)]) {
      shell.box(x, style.eaves / 2, hd + .047, .23, style.eaves, .22, timber);
      shell.box(x, .66, hd + .116, .37, .98, .19, stone);
    }
    const windowX = sign * (hw + doorwayWidth / 2) / 2;
    archedWindow(shell, windowX, 1.57, hd + .066, upstairs ? 1.04 : .82, 1.16);
    archedWindow(shell, windowX, 1.57, hd - .353, upstairs ? 1.04 : .82, 1.16, -1);
    shopLantern(shell, sign * (doorwayWidth / 2 + .34), 2.09, hd + .33);
    if (upstairs) {
      archedWindow(shell, windowX, 4.67, hd + .066, 1.05, 1.29);
      archedWindow(shell, windowX, 4.67, hd - .353, 1.05, 1.29, -1);
      shell.brace(sign * (hw - .26), 3.43, hd + .116, sign * (hw - 1.59), 4.12, hd + .116, .14, timber);
      flowerBox(shell, windowX, 3.92, hd + .36, 1.31);
    }
    shell.box(sign * (doorwayWidth / 2 + .1), .92, hd + .06, .22, 1.48, .38, stone);
    for (const y of [.37, .7, 1.04, 1.36]) {
      shell.box(sign * (doorwayWidth / 2 + .14), y, hd + .269, .29, .26, .08, paleStone);
    }
  }
  const header = style.eaves - openingTop;
  shell.solidBox(0, openingTop + header / 2, front, doorwayWidth, header + .025, wall, brickwork);
  shell.arch(0, GROUND_FLOOR + 1.52, hd + .166, doorwayWidth / 2 + .09, paleStone);
  shell.solidBox(0, -.093, hd + .19, doorwayWidth + .38, .35, .62, paleStone);
  for (const y of [.27, upstairs ? UPPER_FLOOR : 2.87, style.eaves - .14]) {
    shell.box(0, y, -hd, width + .12, .16, .18, timber);
    for (const sign of [-1, 1]) shell.box(sign * (hw - .02), y, 0, .16, .2, depth + .12, timber);
    if (y > openingTop) shell.box(0, y, hd + .084, width + .16, .21, .2, timber);
  }
  stoneCourses(shell, hw, hd);
  roomTimbers(shell, hw, hd, upstairs);
  gable(shell, width, depth, style.eaves, style.ridge, style.roof);
  shell.gableFill(width, depth, style.eaves, style.ridge, plaster);
  shell.brace(-hw * .86, style.eaves + .17, hd + .093, hw * .86, style.eaves + .17, hd + .093, .15, timber);
  shell.brace(0, style.eaves + .05, hd + .111, 0, style.ridge - .21, hd + .111, .18, timber);
  if (upstairs) {
    archedWindow(shell, .02, style.eaves + .81, hd + .11, .85, 1.11);
    crest(shell, 0, 3.36, hd + .193, lot.kind === 'goods' ? .52 : .29);
    banner(shell, -doorwayWidth / 2 - .51, 4.07, hd + .27, style.banner);
    shopSign(shell, hw - .66, 3.14, hd + .62, lot.kind === 'atelier' || lot.kind === 'provisioner');
    canopy(shell, -(hw + doorwayWidth / 2) / 2, hd, Math.min(3.2, hw - .95), style.awning, lot.kind === 'trading' ? 1.71 : 1.42);
    if (lot.kind === 'guildhouse' || lot.kind === 'goods') canopy(shell, (hw + doorwayWidth / 2) / 2, hd, Math.min(3.1, hw - .95), style.awning, 1.28);
    if (lot.kind === 'provisioner') roofBay(group, -hw * .47, 5.09, hd, 2.34, slate);
    if (lot.kind === 'goods') {
      roofBay(group, .77, 5.26, hd, 3.26, tiles);
      roofBay(group, -hw * .55, 4.85, hd, 1.72, tiles);
    }
    if (lot.kind === 'guildhouse') guildBalcony(shell, hd);
    if (lot.kind === 'trading') tradeCart(shell, -hw + .94, hd + .54);
    if (lot.kind === 'atelier' || lot.kind === 'guildhouse') {
      dome(shell, lot.kind === 'atelier' ? hw - 1.03 : -hw + 1.23, -hd * .35, style.eaves - .1, lot.kind === 'atelier');
    }
    climbingVine(shell, lot.kind === 'atelier' ? hw - .36 : -hw + .35, hd + .22, lot.kind === 'provisioner' || lot.kind === 'atelier' ? 4.95 : 3.95);
  }
  const chimneyX = lot.kind === 'atelier' || lot.kind === 'trading' ? -hw * .49 : hw * .5;
  shell.solidBox(chimneyX, style.eaves + 1.06, -hd * .56, .84, 3.26, .8, stone);
  for (const y of [style.eaves + .45, style.eaves + 1.74, style.eaves + 2.61]) {
    shell.box(chimneyX, y, -hd * .56, .99, .16, .94, paleStone);
  }
  shell.column(0, style.ridge + .29, hd + .29, .035, .12, .52, brass, 6);

  const points: RoomPoint[] = [];
  const stair = upstairs ? upperLevel(shell, hw, hd) : undefined;
  furnishGround(shell, lot, hw, hd, points);
  if (upstairs) furnishUpper(shell, lot, hw, hd, points);
  const opening = new THREE.Vector3(0, GROUND_FLOOR, front);
  const leaves = [-1, 1].map((side) => doorLeaf(group, opening, side));
  shell.finish(group);
  return { group, lot, colliders: shell.colliders, door: { opening, leaves, width: doorwayWidth, height: doorwayHeight }, points, stair };
}

function upperLevel(shell: Structure, hw: number, hd: number): NonNullable<ShopInterior['stair']> {
  const x = hw - 1.36;
  const forward = hd - 1.52;
  const rear = -hd + 1.56;
  const steps = 16;
  const tread = (forward - rear) / steps;
  const gapEdge = x - 1.01;
  shell.stairFlight(forward, GROUND_FLOOR, steps, (UPPER_FLOOR - GROUND_FLOOR) / steps, tread, 1.74, 1, x, boards[0]);
  const perimeter = -hd + .16;
  const back = hd - .16;
  floorSection(shell, -hw + .16, gapEdge, perimeter, back);
  floorSection(shell, gapEdge, hw - .16, perimeter, rear + .09);
  floorSection(shell, gapEdge, hw - .16, forward + .14, back);
  const railFront = forward + .12;
  const railRear = rear + .43;
  const railLength = railFront - railRear;
  shell.solidBox(gapEdge - .02, UPPER_FLOOR + .45, (railFront + railRear) / 2, .12, .91, railLength, timber);
  shell.box(gapEdge, UPPER_FLOOR + .96, (railFront + railRear) / 2, .23, .11, railLength + .2, boards[1]);
  shell.solidBox((gapEdge + hw - .15) / 2, UPPER_FLOOR + .46, railFront, hw - .15 - gapEdge, .92, .1, timber);
  for (let z = railRear + .15; z < railFront; z += .55) {
    shell.box(gapEdge - .095, UPPER_FLOOR + .5, z, .16, .91, .14, boards[1]);
  }
  return { x, approach: forward + .44, landing: rear - .52 };
}

function floorSection(shell: Structure, left: number, right: number, minZ: number, maxZ: number): void {
  shell.solidBox((left + right) / 2, UPPER_FLOOR - .125, (minZ + maxZ) / 2, right - left, .25, maxZ - minZ, timber);
  plankFloor(shell, left, right, minZ, maxZ, UPPER_FLOOR);
}

function plankFloor(shell: Structure, left: number, right: number, minZ: number, maxZ: number, y: number): void {
  const rows = Math.ceil((maxZ - minZ) / .34);
  const depth = (maxZ - minZ) / rows;
  for (let row = 0; row < rows; row += 1) {
    shell.box((left + right) / 2, y + .004, minZ + (row + .5) * depth, right - left, .025, depth - .014, boards[row % boards.length]);
  }
}

function furnishGround(shell: Structure, lot: TownLot, hw: number, hd: number, points: RoomPoint[]): void {
  if (lot.kind === 'home') {
    addBed(shell, -hw + 1.07, GROUND_FLOOR, -.81, cloth);
    shell.solidBox(-1.37, GROUND_FLOOR + .27, hd - .65, .96, .54, .51, timber);
    shell.solidBox(hw - .74, GROUND_FLOOR + .61, -hd + .69, .99, 1.2, .8, darkStone);
    shell.box(hw - .74, GROUND_FLOOR + .49, -hd + 1.13, .54, .39, .05, glass);
    rug(shell, .02, GROUND_FLOOR, -.17, 1.77, 1.96, cloth);
    shopLantern(shell, 1.55, 2.24, -hd + .58);
    roomPoint(points, 'hearth', stock.home.title, stock.home.line, hw - 1.45, -hd + 1.4, GROUND_FLOOR);
    roomPoint(points, 'bed', 'Rest on the bed', 'Martheous rests by the hearth. Vitality and stamina restored.', -.64, -.65, GROUND_FLOOR, true);
    return;
  }
  const bar = lot.kind === 'guildhouse';
  const alchemy = lot.kind === 'provisioner' || lot.kind === 'atelier';
  const x = -hw * .55;
  const z = -hd * .24;
  const counterWidth = Math.min(bar ? 4.7 : 3.37, hw - .5);
  counter(shell, x, GROUND_FLOOR, z, counterWidth, bar ? 1.06 : .86, styles[lot.kind].banner);
  if (bar) {
    for (let i = -2; i <= 2; i += 1) stool(shell, x + i * .84, GROUND_FLOOR, z + 1.08);
    const tableX = -1.37;
    table(shell, tableX, GROUND_FLOOR, hd * .49, 1.83, .98);
    for (const dx of [-.54, .45]) bottle(shell, tableX + dx, GROUND_FLOOR + .84, hd * .49, glass, .9);
    stool(shell, tableX + .74, GROUND_FLOOR, hd * .49 + .7);
    stool(shell, tableX - .56, GROUND_FLOOR, hd * .49 - .76);
  }
  for (let i = 0; i < 5; i += 1) bottle(shell, x + (i - 2) * .27, GROUND_FLOOR + 1.18, z + .11, bottleColors[i % 4], alchemy ? 1.1 : .88);
  shelves(shell, -hw * .5, GROUND_FLOOR, -hd + .62, Math.min(hw - .34, 3.48), alchemy);
  if (lot.kind === 'atelier') {
    shell.column(.3, GROUND_FLOOR + .52, -.54, .54, .65, 1.04, darkStone, 8, true);
    crystal(shell, .3, GROUND_FLOOR + 1.06, -.54, .84);
  }
  if (lot.kind === 'goods' || lot.kind === 'trading') {
    const crateX = -hw + .81;
    const crateZ = hd * .52;
    crate(shell, crateX, GROUND_FLOOR, crateZ, 1);
    for (let i = 0; i < 6; i += 1) {
      shell.column(crateX + (i % 3 - 1) * .164, GROUND_FLOOR + .58 + i % 2 * .033, crateZ + (i < 3 ? -.13 : .13),
        .085, .065, .135, produce[i % produce.length], 6);
    }
  }
  rug(shell, .02, GROUND_FLOOR, hd * .34, 2.03, 1.62, styles[lot.kind].banner);
  for (const xLight of [-hw + .62, hw - .75]) shopLantern(shell, xLight, 2.37, -hd + .65);
  const info = stock[lot.kind];
  roomPoint(points, 'stock', info.title, info.line, x, z + (bar ? 1.74 : .92), GROUND_FLOOR);
}

function furnishUpper(shell: Structure, lot: TownLot, hw: number, hd: number, points: RoomPoint[]): void {
  const y = UPPER_FLOOR;
  const x = -hw + 1.21;
  const bedZ = -.39;
  addBed(shell, x, y, bedZ, styles[lot.kind].banner);
  roomPoint(points, 'bed', 'Rest on the bed', 'Martheous rests in the upstairs room. Vitality and stamina restored.', x + .92, bedZ + .51, y, true);
  const deskX = .47;
  const deskZ = -hd + .78;
  shell.solidBox(deskX, y + .41, deskZ, 1.59, .81, .66, timber);
  shell.box(deskX, y + .86, deskZ, 1.76, .115, .78, boards[1]);
  shell.box(deskX - .14, y + .931, deskZ + .14, .44, .027, .27, paper, .06);
  for (const dx of [-.22, -.09, .066]) shell.box(deskX + dx, y + .951, deskZ + .154, .034, .008, .17, dark);
  bottle(shell, deskX + .58, y + .932, deskZ - .09, amethyst, .66);
  shelves(shell, -hw + 1.77, y, -hd + .54, 1.98, lot.kind === 'atelier');
  crate(shell, -hw + .7, y, hd - .78, .87);
  shopLantern(shell, -hw + .55, y + 1.94, -hd + .66);
  rug(shell, -1.18, y, hd * .32, 1.94, 1.51, styles[lot.kind].banner);
  roomPoint(points, 'upstairs-note', lot.kind === 'atelier' ? 'Read the research journal' : 'Read the upstairs notes',
    lot.kind === 'atelier'
      ? 'Research journal: The tower crystal rings in phase with the Central Shrine. Record the interval before touching either core.'
      : `${lot.name}: The next shipment will be counted at dawn, once the east gate opens.`,
    deskX, deskZ + 1.01, y);
}

function roomPoint(
  list: RoomPoint[], id: string, label: string, message: string, x: number, z: number, floor: number, rest = false,
): void {
  list.push({ id, label, message, floor, local: new THREE.Vector3(x, floor + .94, z), rest });
}

function addBed(shell: Structure, x: number, y: number, z: number, blanket: THREE.Material): void {
  shell.solidBox(x, y + .28, z, 1.12, .56, 2.09, timber);
  shell.box(x, y + .56, z, 1.02, .16, 1.98, linen);
  shell.box(x, y + .657, z + .27, 1.05, .075, 1.43, blanket);
  shell.box(x, y + .682, z + .7, 1.05, .03, .16, brass);
  shell.box(x, y + .674, z - .69, .81, .155, .43, paper);
  shell.box(x, y + .57, z - 1.05, 1.15, 1.08, .115, timber);
}

function rug(shell: Structure, x: number, y: number, z: number, width: number, depth: number, fabric: THREE.Material): void {
  shell.box(x, y + .022, z, width, .023, depth, fabric);
  for (const side of [-1, 1]) {
    shell.box(x + side * (width / 2 - .09), y + .038, z, .036, .006, depth - .13, brass);
    shell.box(x, y + .038, z + side * (depth / 2 - .09), width - .13, .006, .036, brass);
  }
  shell.add(new THREE.TorusGeometry(.29, .013, 5, 22).rotateX(-Math.PI / 2).translate(x, y + .041, z), brass);
}

function table(shell: Structure, x: number, y: number, z: number, width: number, depth: number): void {
  shell.box(x, y + .785, z, width, .113, depth, boards[1]);
  shell.box(x, y + .701, z, width - .12, .083, depth - .14, timber);
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
    shell.box(x + dx * (width / 2 - .14), y + .368, z + dz * (depth / 2 - .13), .12, .736, .12, timber);
  }
  shell.colliders.push({ type: 'box', position: [x, y + .42, z], size: [width, .84, depth] });
}

function counter(shell: Structure, x: number, y: number, z: number, width: number, depth: number, accent: THREE.Material): void {
  shell.solidBox(x, y + .53, z, width, 1.06, depth, timber);
  shell.box(x, y + 1.115, z, width + .18, .146, depth + .16, boards[1]);
  shell.box(x, y + .67, z + depth / 2 + .018, width * .39, .61, .055, accent);
  for (let offset = -width / 2 + .27; offset < width / 2; offset += .44) {
    shell.box(x + offset, y + .46, z + depth / 2, .16, .76, .1, boards[0]);
  }
}

function stool(shell: Structure, x: number, y: number, z: number): void {
  shell.column(x, y + .27, z, .082, .11, .54, timber, 6);
  shell.column(x, y + .55, z, .225, .218, .11, boards[1], 9);
}

function shelves(shell: Structure, x: number, y: number, z: number, width: number, alchemy: boolean): void {
  shell.solidBox(x, y + 1.04, z, width, 2.08, .59, timber);
  shell.box(x, y + 1.163, z + .307, width - .19, 1.57, .052, dark);
  for (const tier of [.55, 1.09, 1.63]) {
    shell.box(x, y + tier, z + .255, width + .04, .1, .54, boards[1]);
    for (let i = 0; i < 6; i += 1) {
      const itemX = x + (i - 2.5) * width / 7.3;
      if (alchemy || i % 3 === 0) bottle(shell, itemX, y + tier + .05, z + .42, bottleColors[i % 4], .63 + (i % 3) * .18);
      else shell.box(itemX, y + tier + .17, z + .43, .13 + (i % 2) * .052, .22, .19, (i % 2 ? linen : cloth), .06 * (i - 2));
    }
  }
}

function bottle(shell: Structure, x: number, y: number, z: number, surface: THREE.Material, scale: number): void {
  shell.column(x, y + .116 * scale, z, .074 * scale, .105 * scale, .232 * scale, surface, 7);
  shell.column(x, y + .25 * scale, z, .039 * scale, .055 * scale, .082 * scale, surface, 7);
  shell.column(x, y + .3 * scale, z, .057 * scale, .051 * scale, .055 * scale, timber, 6);
}

function crate(shell: Structure, x: number, y: number, z: number, scale: number): void {
  shell.solidBox(x, y + .25 * scale, z, .72 * scale, .5 * scale, .62 * scale, boards[0]);
  for (const dx of [-.27, .27]) shell.box(x + dx * scale, y + .258 * scale, z + .323 * scale, .084 * scale, .5 * scale, .07, timber);
}

function archedWindow(shell: Structure, x: number, y: number, z: number, width: number, height: number, side = 1): void {
  windowFrame(shell, x, y, z, width, height, side);
  shell.arch(x, y + height / 2 - .045, z + .134 * side, width / 2 + .063, brass);
  shell.box(x, y + height / 2 + width * .145, z + .123 * side, width * .63, width * .413, .04, glass);
  for (const dx of [-.27, .27]) shell.box(x + dx * width, y + .019, z + .174 * side, .04, height - .05, .047, timber);
}

function climbingVine(shell: Structure, x: number, z: number, height: number): void {
  const stems = 24;
  for (let i = 0; i < stems; i += 1) {
    const t = i / (stems - 1);
    const y = .43 + t * height;
    const offset = Math.sin(t * 11.5) * .26 + Math.sin(i * 2.38) * .14;
    const blade = new THREE.SphereGeometry(.17, 6, 4).scale(.89, 1.42, .44).rotateZ(i * .81);
    shell.add(blade.translate(x + offset, y, z + i % 3 * .039), leaf);
    if (i % 6 === 3) shell.add(new THREE.SphereGeometry(.094, 6, 4).translate(x + offset + .06, y + .081, z + .11), flower);
  }
}

function stoneCourses(shell: Structure, hw: number, hd: number): void {
  const cell = .69;
  for (let row = 0; row < 2; row += 1) {
    for (let x = -hw + .35 + row * .22; x < hw - .21; x += cell) {
      if (Math.abs(x) < doorwayWidth / 2 + .27) continue;
      const finish = Math.round((x + hw) / cell + row) % 3 === 0 ? paleStone : stone;
      shell.box(x, .43 + row * .29, hd + .06, cell - .029, .275, .094, finish);
    }
    for (const side of [-1, 1]) {
      for (let z = -hd + .35 + row * .22; z < hd - .21; z += cell) {
        const finish = Math.round((z + hd) / cell + row) % 3 === 0 ? paleStone : stone;
        shell.box(side * (hw + .012), .43 + row * .29, z, .101, .274, cell - .03, finish);
      }
    }
  }
}

function roomTimbers(shell: Structure, hw: number, hd: number, upstairs: boolean): void {
  for (const side of [-1, 1]) {
    for (const z of [-hd * .55, hd * .58]) {
      shell.box(side * (hw - .34), 1.65, z, .16, 2.89, .21, timber);
      if (upstairs) shell.box(side * (hw - .34), 4.7, z, .16, 2.65, .21, timber);
    }
    for (const floor of upstairs ? [GROUND_FLOOR, UPPER_FLOOR] : [GROUND_FLOOR]) {
      shell.box(side * (hw - .358), floor + .36, 0, .046, .62, hd * 2 - .61, boards[2]);
      shell.box(side * (hw - .367), floor + .7, 0, .064, .091, hd * 2 - .55, timber);
    }
  }
  const beamWidth = upstairs ? hw * 2 - 2.37 : hw * 2 - .52;
  for (const z of [-hd * .6, -.18, hd * .6]) {
    shell.box(upstairs ? -1.06 : 0, upstairs ? UPPER_FLOOR - .26 : 3.03, z, beamWidth, .18, .185, timber);
  }
}

function roofBay(group: THREE.Group, x: number, y: number, z: number, width: number, roof: THREE.Material[]): void {
  const bay = new THREE.Group();
  bay.position.set(x, y, z + .42);
  const pieces = new Structure();
  pieces.box(0, 0, 0, width - .15, 1.37, .99, plaster);
  pieces.box(0, -.65, .43, width + .14, .19, .31, timber);
  for (const sign of [-1, 1]) {
    pieces.box(sign * (width / 2 - .13), .002, .49, .14, 1.42, .14, timber);
    pieces.brace(sign * (width / 2 - .15), -.68, .44, sign * (width / 2 - .37), -1.23, -.34, .14, timber);
  }
  archedWindow(pieces, 0, -.02, .535, Math.min(1.16, width * .54), .97);
  flowerBox(pieces, 0, -.63, .72, Math.min(1.54, width - .28));
  gable(pieces, width, 1.21, .69, 1.7, roof);
  pieces.gableFill(width, 1.18, .69, 1.69, plaster);
  pieces.finish(bay);
  group.add(bay);
}

function guildBalcony(shell: Structure, front: number): void {
  shell.box(0, 3.63, front + .57, 4.12, .22, 1.31, timber);
  shell.box(0, 4.4, front + 1.25, 4.17, .098, .13, brass);
  for (let i = -5; i <= 5; i += 1) shell.box(i * .372, 4.035, front + 1.23, .069, .71, .077, timber);
  for (const side of [-1, 1]) {
    shell.box(side * 2.03, 4.03, front + .64, .092, .73, 1.17, timber);
    shell.brace(side * 1.75, 3.55, front + .98, side * 1.75, 2.9, front + .06, .142, timber);
  }
}

function tradeCart(shell: Structure, x: number, z: number): void {
  shell.solidBox(x, .49, z, 1.12, .48, .77, timber);
  shell.box(x, .78, z, 1.27, .16, .89, boards[1]);
  for (const sign of [-1, 1]) {
    const wheelZ = z + sign * .45;
    shell.add(new THREE.TorusGeometry(.344, .061, 6, 16).translate(x, .383, wheelZ), dark);
    for (let beam = 0; beam < 3; beam += 1) shell.box(x, .383, wheelZ, .67, .051, .045, brass, beam * Math.PI / 3);
  }
  for (let i = 0; i < 7; i += 1) {
    shell.column(x + (i % 4 - 1.5) * .22, .92 + i % 3 * .029, z + (i < 4 ? -.16 : .16), .089, .075, .158, produce[i % 3], 6);
  }
}

export function shopLantern(shell: Structure, x: number, y: number, z: number): void {
  shell.lanternAt(x, y + .07, z);
  shell.column(x, y + .07, z, .128, .10, .27, glass, 6);
  shell.column(x, y + .253, z, .06, .167, .13, iron, 6);
  shell.column(x, y - .077, z, .148, .111, .055, iron, 6);
  for (const dx of [-.102, .102]) shell.box(x + dx, y + .075, z + .063, .021, .279, .024, brass);
}

function flowerBox(shell: Structure, x: number, y: number, z: number, width: number): void {
  shell.box(x, y, z, width, .21, .32, boards[0]);
  for (let petal = 0; petal < 9; petal += 1) {
    const dx = (petal - 4) * width / 10;
    shell.column(x + dx, y + .162, z + (petal % 3) * .078 - .08, .113, .088, .17 + (petal % 2) * .08, leaf, 5);
    shell.column(x + dx, y + .267 + petal % 3 * .035, z + .038, .075, .062, .089, flower, 6);
  }
}

function crest(shell: Structure, x: number, y: number, z: number, radius: number): void {
  shell.add(new THREE.TorusGeometry(radius, .036, 6, 24).translate(x, y, z), brass);
  shell.add(new THREE.TorusGeometry(radius * .62, .021, 5, 16).translate(x, y, z + .022), brass);
  for (let i = 0; i < 8; i += 1) {
    const theta = i * Math.PI / 4;
    shell.box(x + Math.cos(theta) * radius * .84, y + Math.sin(theta) * radius * .84, z + .019, radius * .62, .031, .035, brass, theta);
  }
}

function banner(shell: Structure, x: number, y: number, z: number, material: THREE.Material): void {
  shell.box(x, y, z, .63, 1.37, .044, material);
  for (const side of [-1, 1]) shell.box(x + side * .294, y, z + .026, .026, 1.38, .019, brass);
  shell.box(x, y + .71, z, .85, .072, .09, brass);
  crest(shell, x, y + .02, z + .047, .197);
}

function shopSign(shell: Structure, x: number, y: number, z: number, magical: boolean): void {
  shell.box(x, y + .35, z - .16, .114, .112, 1.14, timber);
  shell.brace(x, y + .33, z - .69, x, y + .65, z + .32, .073, timber);
  shell.add(new THREE.CylinderGeometry(.39, .39, .105, 14).rotateX(Math.PI / 2).translate(x, y - .13, z + .48), magical ? plum : timber);
  crest(shell, x, y - .13, z + .545, .318);
  if (magical) shell.box(x, y - .128, z + .6, .14, .19, .055, amethyst, .26);
}

function canopy(shell: Structure, x: number, z: number, width: number, roof: THREE.Material, extension: number): void {
  const incline = .24;
  const count = 9;
  for (let i = 0; i < count; i += 1) {
    const dx = ((i + .5) / count - .5) * width;
    const cover = i % 2 === 0 ? roof : linen;
    shell.add(new THREE.BoxGeometry(width / count + .013, .065, extension).rotateX(incline).translate(x + dx, 2.62, z + extension / 2), cover);
    shell.box(x + dx, 2.43, z + extension, width / count, .21, .053, cover);
  }
  for (const sign of [-1, 1]) {
    shell.solidBox(x + sign * (width / 2 - .09), 1.24, z + extension - .06, .14, 2.48, .14, timber);
  }
  crate(shell, x, .11, z + extension * .6, 1.16);
  flowerBox(shell, x + width * .25, .22, z + extension * .85, .53);
}

function dome(shell: Structure, x: number, z: number, base: number, magical: boolean): void {
  shell.column(x, base + .75, z, 1.43, 1.54, 1.9, paleStone, 12, true);
  shell.column(x, base + 1.65, z, 1.67, 1.66, .19, brass, 16);
  const top = new THREE.SphereGeometry(1.36, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  shell.add(top.scale(1, 1.08, 1).translate(x, base + 1.76, z), magical ? domeGlass : tiles[1]);
  for (let rib = 0; rib < 4; rib += 1) {
    shell.add(new THREE.TorusGeometry(1.37, .058, 6, 16, Math.PI).rotateY(rib * Math.PI / 4).translate(x, base + 1.76, z), brass);
  }
  shell.column(x, base + 3.36, z, .027, .126, .52, brass);
  if (magical) {
    shell.add(new THREE.TorusGeometry(1.77, .046, 6, 32).rotateX(Math.PI * .41).translate(x, base + 2.39, z), brass);
    crystal(shell, x, base + 1.77, z, 2.02);
  }
}

function crystal(shell: Structure, x: number, y: number, z: number, scale: number): void {
  shell.column(x, y + .27 * scale, z, .012, .164 * scale, .55 * scale, amethyst, 6);
  shell.column(x - .2 * scale, y + .151 * scale, z, .015, .115 * scale, .29 * scale, amethyst, 6);
}

function doorLeaf(group: THREE.Group, opening: THREE.Vector3, side: number): THREE.Group {
  const pivot = new THREE.Group();
  const width = doorwayWidth / 2;
  pivot.name = side < 0 ? 'Left door leaf' : 'Right door leaf';
  pivot.position.copy(opening).x = side * width;
  const body = new Structure();
  for (let i = 0; i < 6; i += 1) {
    const t = (i + .5) / 6;
    const height = 1.5 + Math.sqrt(1 - (1 - t) ** 2) * .985;
    body.box(-side * t * width, height / 2, 0, width / 6 - .008, height, .161, boards[i % 3]);
  }
  for (const y of [.35, 1.21, 1.59]) {
    body.box(-side * (.45 * width), y, .092, width * .85, .071, .044, iron);
    body.box(-side * (.45 * width), y, -.092, width * .85, .071, .044, iron);
  }
  for (const face of [-1, 1]) {
    body.add(new THREE.TorusGeometry(.079, .013, 5, 12).translate(-side * .78 * width, 1.035, face * .12), brass);
  }
  body.finish(pivot);
  group.add(pivot);
  return pivot;
}
