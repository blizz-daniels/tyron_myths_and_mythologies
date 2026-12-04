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

export interface PlayerSnapshot {
  version: 1;
  position: Vec3Data;
  health: number;
  stamina: number;
  collectedItems: string[];
  savedAt: string;
}

export interface GameSettings {
  pixelScale: 1 | 2 | 3 | 4;
  renderDistance: 1 | 2 | 3;
  masterVolume: number;
  cameraSensitivity: number;
}

export const DEFAULT_SETTINGS: GameSettings = {
  pixelScale: 2,
  renderDistance: 1,
  masterVolume: 0.7,
  cameraSensitivity: 1,
};
