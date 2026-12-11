import type { NexusRole } from '../gameplay/NexusCharacter';
import { nexusDistrictContains, type LotKind, type TownLot } from '../scenes/NexusLayout';
import type { Point } from './BlueprintData';
import { tyronBlueprint } from './TyronBlueprint';

export type CityId = 'vareth' | 'melsor' | 'eldran' | 'tharun';
export type Destination = CityId | 'nexus';

interface CityPlan {
  name: string;
  district: string;
  description: string;
  color: number;
  hall: { name: string; kind: LotKind; keeper: string; role: NexusRole; action: string };
  second: { name: string; kind: LotKind; keeper: string; role: NexusRole; line: string };
  resident: { name: string; role: NexusRole; line: string };
  reward: string;
  success: string;
  reminder: string;
}

export const cityPlans: Record<CityId, CityPlan> = {
  vareth: {
    name: 'Vareth', district: 'Charter Square', description: 'Council Hall and the capital watch',
    color: 0xa84732,
    hall: { name: 'Council Hall', kind: 'guildhouse', keeper: 'Magistrate Leila', role: 'elder', action: 'Register the capital charter' },
    second: { name: 'Watch House', kind: 'goods', keeper: 'Captain Idris', role: 'guard',
      line: 'Our watch keeps all eight gates open. From this square, the diagonal road runs straight to the Central Nexus.' },
    resident: { name: 'Clerk Nadia', role: 'villager', line: 'Magistrate Leila can register your charter in Council Hall. Look for the red standards.' },
    reward: 'capital:vareth-charter',
    success: 'Charter registered. Take the sealed papers to Daria in the Melsor Exchange.',
    reminder: 'Your charter is registered. Daria at the Melsor Exchange will honor the seal.',
  },
  melsor: {
    name: 'Melsor', district: 'Caravan Market', description: 'Market stalls, an exchange, and a caravan inn',
    color: 0x376ca1,
    hall: { name: 'Melsor Exchange', kind: 'trading', keeper: 'Factor Daria', role: 'merchant', action: 'Redeem the charter for supplies' },
    second: { name: 'Caravan Inn', kind: 'guildhouse', keeper: 'Innkeeper Samira', role: 'villager',
      line: 'The room upstairs is ready. Use the bed to restore your vitality and stamina.' },
    resident: { name: 'Broker Omar', role: 'merchant', line: 'Daria handles city business at the Exchange. The Caravan Inn has a bed for weary travelers.' },
    reward: 'capital:melsor-supplies',
    success: 'Daria packs fresh lamp oil and vellum. Bring them to Archivist Hana in Eldran.',
    reminder: 'The archive supplies are yours. Take them to Archivist Hana in Eldran.',
  },
  eldran: {
    name: 'Eldran', district: 'Observatory Gardens', description: 'A public archive, an orrery, and a herbarium',
    color: 0x397d69,
    hall: { name: 'Astral Archive', kind: 'atelier', keeper: 'Archivist Hana', role: 'elder', action: 'Exchange supplies for the lens plans' },
    second: { name: 'The Herbarium', kind: 'provisioner', keeper: 'Herbalist Rima', role: 'villager',
      line: 'The garden grows moonleaf for the reading lamps. You can examine the brass orrery outside the archive.' },
    resident: { name: 'Scholar Yusef', role: 'worker', line: 'The orrery marks the Astral Archive. Hana has been waiting for a delivery from Melsor.' },
    reward: 'capital:eldran-lens-plans',
    success: 'Hana gives you the restored lens drawings. Show the plans to Foreman Nadir at the Tharun Foundry.',
    reminder: 'You have the lens drawings. Foreman Nadir at the Tharun Foundry can cast the missing frame.',
  },
  tharun: {
    name: 'Tharun', district: 'Furnace Yard', description: 'A working foundry and an artificers’ hall',
    color: 0x8d5047,
    hall: { name: 'Tharun Foundry', kind: 'goods', keeper: 'Foreman Nadir', role: 'mechanic', action: 'Commission the Nexus lens frame' },
    second: { name: 'Artificers’ Hall', kind: 'atelier', keeper: 'Engineer Sana', role: 'worker',
      line: 'The foundry takes commissions; we draw and check the patterns here. The viewing yard is open to visitors.' },
    resident: { name: 'Smith Jalil', role: 'worker', line: 'The copper pipes lead to the foundry. Nadir finishes work orders at the front counter.' },
    reward: 'capital:tharun-lens-frame',
    success: 'Nadir casts the lens frame and stamps the ledger. You completed the Capital Ledger.',
    reminder: 'The cast frame is yours. The Capital Ledger is complete.',
  },
};

export const cityOrder = ['vareth', 'melsor', 'eldran', 'tharun'] as const;

export function cityAt(x: number, z: number): CityId | undefined {
  if (nexusDistrictContains(x, z)) return undefined;
  return cityOrder.find((id) => {
    const { bounds: [left, top, right, bottom] } = mapCity(id);
    return x >= left && x <= right && z >= top && z <= bottom;
  });
}

export function cityCoreContains(x: number, z: number): boolean {
  return cityOrder.some((id) => {
    const [cx, cz] = mapCity(id).center;
    return Math.abs(x - cx) < 42 && Math.abs(z - cz) < 42;
  });
}

export function mapCity(id: CityId) {
  return tyronBlueprint.map.cities.find((city) => city.id === id)!;
}

export function cityPoint(id: CityId, east: number, south: number): Point {
  const [x, z] = mapCity(id).center;
  return [x + east * Math.sign(x), z + south * Math.sign(z)];
}

export function arrival(id: Destination): { position: Point; yaw: number } {
  if (id === 'nexus') {
    const { center: [x, z], radius } = tyronBlueprint.map.centralPlaza;
    return { position: [x + radius * .25, z + radius * .67], yaw: Math.atan2(.25, .67) };
  }
  const position = cityPoint(id, -27, -27);
  const [x, z] = cityPoint(id, -24, 3);
  return { position, yaw: Math.atan2(position[0] - x, position[1] - z) };
}

export function cityLots(id: CityId): TownLot[] {
  const [, z] = mapCity(id).center;
  const plan = cityPlans[id];
  return ([[-21, 13, plan.hall, 13, 11], [21, -13, plan.second, 12, 10]] as const).map(([east, south, plan, width, depth], index) => {
    const [x, lotZ] = cityPoint(id, east, south);
    const yaw = south * Math.sign(z) > 0 ? Math.PI : 0;
    return { id: `${id}:${index === 0 ? 'hall' : 'second'}`, name: plan.name, kind: plan.kind, x, z: lotZ, yaw, width, depth };
  });
}

export function nextCity(items: readonly string[]): CityId | undefined {
  return cityOrder.find((id) => !items.includes(cityPlans[id].reward));
}

export function cityService(id: CityId, items: string[]): string {
  const plan = cityPlans[id];
  if (items.includes(plan.reward)) return plan.reminder;
  const required = nextCity(items);
  if (required && required !== id) {
    return `First visit ${cityPlans[required].hall.name} in ${cityPlans[required].name}. Use the city map to travel there.`;
  }
  items.push(plan.reward);
  return plan.success;
}
