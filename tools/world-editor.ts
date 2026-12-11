import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateBlueprint, type Blueprint, type Buildings, type Point, type Vegetation } from '../apps/game/src/world/BlueprintData';
import { BlueprintLayout, corners } from '../apps/game/src/world/BlueprintLayout';
import { compactCapital } from '../apps/game/src/world/CapitalSpacing';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = resolve(root, 'world_ref');
const mapPath = resolve(source, 'world.tryonmap');
const svgPath = resolve(source, 'world_blueprint.svg');
const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const buildings = readJson(resolve(source, 'buildings.json')) as Buildings;
const vegetation = readJson(resolve(source, 'vegetation.json')) as Vegetation;

type Collection = 'plots' | 'roads' | 'vegetationZones';
const editable = {
  plots: ['position', 'rotationY', 'scale', 'plot'],
  roads: ['points', 'width'],
  vegetationZones: ['polygon', 'density'],
} satisfies Record<Collection, string[]>;

function applyEdits(map: Blueprint, input: unknown): void {
  if (!Array.isArray(input) || input.length === 0) throw new Error('Provide a JSON array of edits.');
  for (const edit of input) {
    if (!edit || typeof edit !== 'object' || !Object.hasOwn(editable, edit.collection)) throw new Error('Unknown edit collection.');
    const collection = edit.collection as Collection;
    const item = map[collection].find(({ id }) => id === edit.id);
    if (!item) throw new Error(`Unknown ${collection} ID: ${edit.id}.`);
    const changes = edit.changes;
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)
      || Object.keys(changes).some((key) => !editable[collection].includes(key))) {
      throw new Error(`Invalid edit fields for ${item.id}.`);
    }
    if ('plot' in item && changes.position && !changes.plot) {
      const dx = changes.position[0] - item.position[0], dz = changes.position[2] - item.position[2];
      changes.plot = item.plot.map((value, index) => value + (index % 2 ? dz : dx));
    }
    Object.assign(item, changes);
  }
}

function svg(layout: BlueprintLayout): string {
  const { map } = layout;
  const { width, length } = map.world;
  const labelScale = width / 6000;
  const [px, pz] = map.centralPlaza.center;
  const points = (values: Point[]) => values.map((point) => point.map((n) => +n.toFixed(3)).join(',')).join(' ');
  const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  const colors: Record<string, string> = {
    vareth: '#d27661', melsor: '#7da3d0', eldran: '#65ad99', tharun: '#c191b6', shared: '#f0c25d',
  };
  const polygon = (outline: Point[], color: string) => `<polygon points="${points(outline)}" fill="${color}"/>`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-width / 2} ${-length / 2} ${width} ${length}" role="img" aria-labelledby="title">`,
    '<title id="title">Tyron capital blueprint</title>',
    `<rect x="${-width / 2}" y="${-length / 2}" width="${width}" height="${length}" fill="#17251e"/>`,
    polygon(map.perimeter.vertices, '#344538'),
    ...map.vegetationZones.map(({ polygon: outline }) => polygon(outline, '#587d46')),
    `<circle cx="${px}" cy="${pz}" r="${map.centralPlaza.radius}" fill="#d2bb95"/>`,
    ...[...map.roads, ...layout.paths].map((road) => `<polyline points="${points(road.points)}" stroke="#d2bb95" stroke-linecap="round" stroke-linejoin="round" stroke-width="${road.width}" fill="none"/>`),
    ...layout.plots.map(({ box, city }) => polygon(corners(box), colors[city] ?? colors.shared)),
    ...layout.walls.filter((piece) => piece.kind !== 'gate').map((piece) => polygon(corners(piece), '#bcb4a4')),
    ...map.perimeter.gates.map(({ center: [x, z] }) => `<circle cx="${x}" cy="${z}" r="${19 * labelScale}" fill="#f0c25d"/>`),
    ...map.cities.map(({ id, center: [x], bounds: [, z] }) => `<text x="${x}" y="${z - 65 * labelScale}" fill="#fbf4e7" font-size="${85 * labelScale}" text-anchor="middle">${escape(id.toUpperCase())}</text>`),
    `<text x="0" y="${-length / 2 + 145 * labelScale}" fill="#fbf4e7" font-size="${120 * labelScale}" text-anchor="middle">TYRON · WORLD BLUEPRINT · NORTH UP</text>`,
    '</svg>',
    '',
  ].join('\n');
}

function writeAtomic(path: string, contents: string): void {
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, contents, { flag: 'wx' });
  renameSync(temp, path);
}

function main(): void {
  const [command = 'check', file] = process.argv.slice(2);
  if (command !== 'check' && command !== 'svg' && (command !== 'apply' || !file)) {
    throw new Error('Usage: world:check [edits.json], world:edit -- svg [output.svg], or world:edit -- apply <edits.json>.');
  }
  const map = validateBlueprint(readJson(mapPath), buildings, vegetation);
  if (file && command !== 'svg') applyEdits(map, readJson(resolve(file)));
  const compact = compactCapital(validateBlueprint(map, buildings, vegetation), buildings);
  const layout = new BlueprintLayout(validateBlueprint(compact, buildings, vegetation), buildings, vegetation);
  if (layout.issues.length) throw new Error(layout.issues.join('\n'));
  if (command === 'apply') {
    const preview = svg(layout);
    writeAtomic(mapPath, JSON.stringify(map, null, 2) + '\n');
    writeAtomic(svgPath, preview);
  } else if (command === 'svg') {
    writeAtomic(file ? resolve(file) : svgPath, svg(layout));
  }
  console.log(`Validated ${compact.cities.length} cities, ${compact.perimeter.gates.length} gates, ${compact.roads.length} roads, ${compact.plots.length} plots, and ${compact.vegetationZones.length} vegetation zones.`);
  const assetPaths = [...Object.values(buildings), ...vegetation.assets].map(({ model }) => model);
  for (const path of new Set(assetPaths)) {
    if (!existsSync(resolve(root, 'public', path))) console.warn(`Missing ${path}. The game will use a procedural placeholder.`);
  }
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
