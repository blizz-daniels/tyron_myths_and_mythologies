export type EntityId = number;

export interface Vec3Data {
  x: number;
  y: number;
  z: number;
}

export type CanonStatus = 'confirmed' | 'provisional' | 'placeholder' | 'developer_test';

export interface ContentDefinition {
  id: string;
  displayName: string;
  description: string;
  version: number;
  canonStatus: CanonStatus;
  asset?: string;
}

export type ShipmentStage = 'manifest' | 'courier' | 'recover' | 'deliver' | 'complete';

export interface QuestProgress {
  firstSteps?: 0 | 1 | 2;
  shipment?: ShipmentStage;
  revealedEchoes?: string[];
  readEchoes?: string[];
}

export interface SkiffSnapshot {
  x: number;
  z: number;
  yaw: number;
  mounted: boolean;
}

export interface PlayerSnapshot {
  version: 1;
  world?: 'tyron-blueprint-v1' | 'tyron-capital-v2' | 'tyron-capital-v3' | 'tyron-capital-v4';
  position: Vec3Data;
  health: number;
  stamina: number;
  collectedItems: string[];
  questProgress?: QuestProgress;
  worldTime?: number;
  skiff?: SkiffSnapshot;
  savedAt: string;
}

export interface GameSettings {
  pixelScale: 1 | 2 | 3 | 4;
  renderDistance: 1 | 2 | 3;
  masterVolume: number;
  cameraSensitivity: number;
}

export const DEFAULT_SETTINGS: GameSettings = {
  pixelScale: 1,
  renderDistance: 1,
  masterVolume: 0.7,
  cameraSensitivity: 1,
};
