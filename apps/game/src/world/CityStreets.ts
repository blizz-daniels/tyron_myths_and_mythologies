import * as THREE from 'three';
import { architecture, gable, Structure, type Landmark } from '../scenes/NexusLandmarks';
import { addShopPlaque, marketStall, streetLamp } from '../scenes/NexusStreets';
import { cityPlans, type CityId } from './CityPlans';

export type CityLandmark = Landmark & { animate?: (delta: number) => void };

const { stone, paleStone, darkStone, timber, brass, iron, glass } = architecture;
const finish = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: .85, flatShading: true });
const green = finish(0x4e764a);
const copper = finish(0x9b6541);
const water = new THREE.MeshStandardMaterial({ color: 0x338d9c, roughness: .32, metalness: .24 });
const fire = new THREE.MeshStandardMaterial({ color: 0xffaa39, emissive: 0xc74613, emissiveIntensity: 1.38 });

const wallColors = { vareth: 0xc1ab8e, melsor: 0xd6c2a2, eldran: 0xb1c6a8, tharun: 0x987d70 };
function palette(id: CityId) {
  const { color } = cityPlans[id];
  const pigment = new THREE.Color(color);
  const tint = (light: number) => finish(pigment.clone().multiplyScalar(light).getHex());
  return { roof: [tint(.8), tint(.95), tint(1.12)], banner: finish(color), wall: finish(wallColors[id]) };
}
export const cityPalettes = { vareth: palette('vareth'), melsor: palette('melsor'), eldran: palette('eldran'), tharun: palette('tharun') };

function complete(name: string, parts: Structure): Landmark {
  const group = new THREE.Group();
  group.name = name;
  parts.finish(group);
  return { group, colliders: parts.colliders };
}

export function citySign(name: string, color: THREE.Material): Landmark {
  const parts = new Structure();
  parts.solidBox(0, .17, 0, 2.6, .34, .65, stone);
  for (const x of [-1.05, 1.05]) parts.solidBox(x, 1.52, 0, .15, 2.95, .17, timber);
  parts.box(0, 2.15, 0, 2.4, .93, .22, color);
  parts.box(0, 2.76, 0, 2.68, .19, .39, paleStone);
  const result = complete(name, parts);
  addShopPlaque(result.group, name, 0, 2.16, .127, 2.33);
  const back = new THREE.Group();
  back.rotation.y = Math.PI;
  result.group.add(back);
  addShopPlaque(back, name, 0, 2.16, .127, 2.33);
  return result;
}

export function rowHouse(city: CityId, index: number): Landmark {
  const { roof, wall, banner } = cityPalettes[city];
  const parts = new Structure();
  const width = 7.15 + (index % 3) * .24, depth = 7.4;
  const eaves = 4.9 + index % 3 * 1.15;
  parts.solidBox(0, eaves / 2, 0, width, eaves, depth, wall);
  parts.gableFill(width, depth, eaves, eaves + 2.3, wall);
  gable(parts, width, depth, eaves, eaves + 2.3, roof);
  parts.box(0, .25, 0, width + .05, .5, depth + .09, stone);
  parts.box(0, 1.04, depth / 2 + .054, 1.37, 2.08, .11, timber);
  for (const side of [-1, 1]) {
    parts.box(side * (width / 2 - .2), eaves / 2, depth / 2 + .035, .18, eaves, .18, timber);
    parts.box(side * width * .28, 1.65, depth / 2 + .061, 1.1, 1.39, .115, darkStone);
    for (let y = 3.4; y < eaves - .5; y += 2.3) {
      parts.box(side * width * .23, y, depth / 2 + .08, 1.2, 1.38, .1, timber);
      parts.box(side * width * .23, y, depth / 2 + .143, .82, 1, .055, glass);
    }
    parts.box(side * width * .39, 2.6, depth / 2 + .12, .43, 1.17, .11, banner);
  }
  parts.box(width * -.32, eaves + .94, -1.57, .7, 2.72, .77, city === 'tharun' ? iron : stone);
  return complete(`${city} street house ${index + 1}`, parts);
}

export function charterMonument(): Landmark {
  const parts = new Structure();
  const { banner } = cityPalettes.vareth;
  parts.solidBox(0, .24, 0, 5.6, .48, 4.8, darkStone);
  parts.solidBox(0, .68, 0, 4.3, .44, 3.7, paleStone);
  parts.column(0, 3.15, 0, .66, 1.07, 4.66, stone, 6, true);
  parts.column(0, 5.55, 0, .94, .78, .39, paleStone);
  parts.add(new THREE.CylinderGeometry(0, .73, 1.7, 4).translate(0, 6.56, 0), brass);
  for (const x of [-2, 2]) {
    parts.column(x, 2.33, 0, .09, .14, 4.18, timber, 8, true);
    parts.box(x, 3.71, 0, 1.13, .08, .1, brass);
    parts.box(x, 2.98, .035, 1.02, 1.43, .055, banner);
    parts.box(x, 3.17, .075, .23, .46, .035, brass);
  }
  return complete('Charter Monument', parts);
}

export function marketFountain(): Landmark {
  const parts = new Structure();
  parts.column(0, .32, 0, 2.85, 3.05, .64, paleStone, 12, true);
  parts.column(0, .65, 0, 2.46, 2.49, .044, water, 16);
  parts.column(0, 1.26, 0, .64, 1.12, 1.23, stone, 8);
  parts.column(0, 1.94, 0, 1.08, .46, .23, brass, 12);
  parts.column(0, 2.12, 0, .88, .68, .17, water, 16);
  parts.column(0, 2.51, 0, .13, .21, .72, brass, 8);
  return complete('Caravan Fountain', parts);
}

export function marketCanopy(variant: number): Landmark {
  const model = marketStall(variant % 2);
  model.group.name = 'Melsor market stall';
  return model;
}

export function astralOrrery(): CityLandmark {
  const parts = new Structure();
  parts.column(0, .36, 0, 2.92, 3.25, .72, paleStone, 10, true);
  parts.column(0, 1.2, 0, .48, .84, 1.22, darkStone, 8, true);
  const orrery = complete('Garden Orrery', parts);
  const rings = new Structure();
  for (const tilt of [-.77, .81, 1.42]) rings.add(new THREE.TorusGeometry(2, .065, 6, 40).rotateX(tilt).rotateZ(tilt / 3), brass);
  rings.add(new THREE.IcosahedronGeometry(.67, 1), architecture.amethyst);
  rings.add(new THREE.SphereGeometry(.37, 8, 6).translate(1.51, .58, .81), paleStone);
  rings.add(new THREE.SphereGeometry(.22, 8, 6).translate(-1.64, -.57, -.81), copper);
  const gimbal = complete('Orrery gimbal', rings).group;
  gimbal.position.y = 4;
  orrery.group.add(gimbal);
  return { ...orrery, animate: (delta) => { gimbal.rotation.y += delta * .33; } };
}

export function herbBeds(): Landmark {
  const parts = new Structure();
  for (const x of [-2.3, 2.3]) {
    parts.solidBox(x, .28, 0, 2.56, .56, 5.2, stone);
    parts.box(x, .57, 0, 2.33, .05, 4.98, darkStone);
    for (let i = 0; i < 13; i += 1) {
      const z = (i % 7 - 3) * .65;
      const offset = i < 7 ? -.49 : .49;
      parts.add(new THREE.IcosahedronGeometry(.36, 0).scale(1, 1.21 + (i % 3) * .21, 1).translate(x + offset, .9, z), green);
      parts.column(x + offset, 1.12, z, .08, .18, .25, i % 2 ? cityPalettes.eldran.banner : glass, 5);
    }
  }
  return complete('Herbarium beds', parts);
}

export function furnace(): CityLandmark {
  const parts = new Structure();
  parts.solidBox(0, .24, 0, 5.6, .48, 4.9, darkStone);
  parts.solidBox(0, 1.71, -.52, 4.3, 2.46, 3.01, stone);
  parts.box(0, 1.45, 1.02, 1.86, 1.34, .09, iron);
  parts.box(0, 1.42, 1.08, 1.42, .91, .07, fire);
  for (let bar = -2; bar <= 2; bar += 1) parts.box(bar * .27, 1.4, 1.145, .065, 1.04, .1, iron);
  parts.column(0, 5.01, -.91, .61, .92, 4.4, stone, 10, true);
  parts.column(0, 7.25, -.91, .77, .77, .36, iron, 10);
  for (const x of [-1.55, 1.55]) {
    parts.column(x, 2.83, -.82, .24, .31, 2.41, copper, 8, true);
    parts.brace(x, 3.94, -.82, x * .39, 4.63, -.89, .22, copper);
  }
  parts.box(0, .5, 1.55, 2.81, .15, .91, iron);
  const landmark = complete('Furnace viewing yard', parts);
  const puffs = Array.from({ length: 7 }, () => {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({
      color: 0x948e87, transparent: true, opacity: 0, depthWrite: false,
    }));
    puff.userData.disposeMaterial = true;
    landmark.group.add(puff);
    return puff;
  });
  let time = 0;
  const animate = (delta: number) => {
    time = (time + delta * .25) % 1;
    for (const [i, puff] of puffs.entries()) {
      const phase = (time + i / puffs.length) % 1;
      puff.position.set(phase * phase * 3.5, 7.4 + phase * 8, -.91 + Math.sin(phase * Math.PI) * .44);
      puff.scale.set(.3 + phase * 1.45, .22 + phase, .29 + phase * 1.28);
      puff.material.opacity = Math.sin(phase * Math.PI) * .41;
    }
  };
  animate(0);
  return { ...landmark, animate };
}

export function crane(): Landmark {
  const parts = new Structure();
  parts.solidBox(0, .31, 0, 3.1, .62, 3.0, darkStone);
  parts.solidBox(0, 3.89, 0, .76, 6.65, .82, timber);
  parts.box(.86, 7.16, 0, 5.2, .49, .57, timber);
  parts.brace(0, 5.07, 0, 3.23, 6.92, 0, .26, iron);
  parts.column(2.89, 5.46, 0, .042, .042, 3.08, iron, 6);
  parts.add(new THREE.TorusGeometry(.23, .063, 6, 14).translate(2.89, 3.86, 0), iron);
  return complete('Tharun hoist', parts);
}

export function cityLamp(): Landmark { return streetLamp(); }
