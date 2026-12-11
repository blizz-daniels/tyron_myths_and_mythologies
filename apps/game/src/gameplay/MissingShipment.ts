import type { ShipmentStage } from '@tyron/shared/types';

export const SHIPMENT_TITLE = 'The Missing Shipment';
export const SHIPMENT_CRATE = 'nexus:atelier-shipment';
export const CHRONO_COMPASS = 'nexus:chrono-compass';

interface ShipmentObjective {
  description: string;
  target?: string;
  building?: 'trading' | 'atelier';
}

const objectives: Record<ShipmentStage, ShipmentObjective> = {
  manifest: { description: 'Read the cargo manifest inside the Nexus Trading Post.', target: 'trading:stock', building: 'trading' },
  courier: { description: 'Ask Tariq by the east road about the missing Atelier crate.', target: 'east-courier' },
  recover: { description: 'At the east-road lift, wait for the green lamp. Press E to freeze the lift, then F to recover the crate.', target: 'cargo-lift' },
  deliver: { description: 'Bring the crate to Amin inside the Arcane Atelier.', target: 'atelier-keeper', building: 'atelier' },
  complete: { description: 'Shipment delivered. Press C to search for nearby time echoes.' },
};

export type LiftPickup = 'moving' | 'out-of-line' | 'ready';

export class MissingShipment {
  private current: ShipmentStage;

  public constructor(stage?: ShipmentStage, collectedItems: readonly string[] = []) {
    if (collectedItems.includes(CHRONO_COMPASS)) this.current = 'complete';
    else if (stage && Object.hasOwn(objectives, stage)) this.current = stage;
    else this.current = collectedItems.includes(SHIPMENT_CRATE) ? 'deliver' : 'manifest';
  }

  public get stage(): ShipmentStage { return this.current; }
  public get objective() { return objectives[this.current]; }
  public get hasCompass(): boolean { return this.current === 'complete'; }
  public get crateRecovered(): boolean { return this.current === 'deliver' || this.hasCompass; }

  public interact(id: string, liftPickup: LiftPickup): string | undefined {
    if (id === 'trading:stock' && this.current === 'manifest') {
      this.current = 'courier';
      return 'The last crate for the Atelier never arrived. The manifest lists Tariq as the courier. Look for him by the east road.';
    }
    if (id === 'east-courier' && this.current === 'courier') {
      this.current = 'recover';
      return 'Tariq: My crate is on the old lift, east of the market. Freeze it when the lamp goes green, then pull the crate onto the landing.';
    }
    if (id === 'cargo-lift') {
      if (this.crateRecovered) return 'The lift is empty. The Atelier shipment has been recovered.';
      if (this.current !== 'recover') return 'A sealed crate rides the lift. The cargo mark belongs to the Nexus Trading Post.';
      if (liftPickup === 'moving') return 'Wait for the green lamp, then press E to stop the carriage level with the landing.';
      if (liftPickup === 'out-of-line') return 'The frozen carriage is out of reach. Let it move again and time the next cast with the green lamp.';
      this.current = 'deliver';
      return 'Atelier shipment recovered. Return it to Amin at the Arcane Atelier.';
    }
    if (id === 'atelier-keeper' && this.current === 'deliver') {
      this.current = 'complete';
      return 'Amin: You found my missing lens! Take this Chrono Compass. Press C and watch for violet echoes left by time magic.';
    }
    return undefined;
  }
}
