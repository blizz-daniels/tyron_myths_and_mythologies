import world from '../../../../world_ref/world.tryonmap?raw';
import buildingRegistry from '../../../../world_ref/buildings.json';
import vegetationRegistry from '../../../../world_ref/vegetation.json';
import { nexusPoint } from '../scenes/NexusLayout';
import { validateBlueprint, type Buildings } from './BlueprintData';
import { BlueprintLayout } from './BlueprintLayout';
import { compactCapital } from './CapitalSpacing';
export { TYRON_WORLD_ID } from './CapitalSpacing';

const buildings = buildingRegistry as unknown as Buildings;
const source = validateBlueprint(JSON.parse(world), buildings, vegetationRegistry);
const map = validateBlueprint(compactCapital(source, buildings), buildings, vegetationRegistry);

const junction = nexusPoint(-14, 8.1);
export const tyronBlueprint = new BlueprintLayout(map, buildings, vegetationRegistry, [{
  id: 'lantern_lane_approach', width: 5, points: [[0, junction.z], [junction.x, junction.z]],
}]);
