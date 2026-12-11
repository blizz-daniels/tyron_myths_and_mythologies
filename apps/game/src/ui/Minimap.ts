import type { Point } from '../world/BlueprintData';
import { corners } from '../world/BlueprintLayout';
import { cityLots, cityOrder, cityPlans, mapCity } from '../world/CityPlans';
import { nexusOrigin, townLots } from '../scenes/NexusLayout';
import { tyronBlueprint } from '../world/TyronBlueprint';

const MAP_SIZE = 192;
const MAP_SPAN = 165;

export class Minimap {
  private readonly canvas = document.createElement('canvas');
  private readonly background = document.createElement('canvas');
  private readonly context: CanvasRenderingContext2D | null;
  private readonly worldScale: number;
  private last = { x: Infinity, z: Infinity, heading: Infinity };

  public constructor(private readonly button: HTMLButtonElement) {
    this.canvas.width = this.canvas.height = MAP_SIZE;
    this.canvas.setAttribute('aria-hidden', 'true');
    button.prepend(this.canvas);
    this.context = this.canvas.getContext('2d');
    this.background.width = this.background.height = 1200;
    const { width, length } = tyronBlueprint.map.world;
    this.worldScale = this.background.width / Math.max(width, length);
    this.paintTerrain();
  }

  public update({ x, z }: { x: number; z: number }, heading: number): void {
    if (!this.context || (Math.hypot(x - this.last.x, z - this.last.z) < .45
      && Math.abs(heading - this.last.heading) < .022)) return;
    this.last = { x, z, heading };
    const ctx = this.context;
    const half = MAP_SIZE / 2;
    const crop = MAP_SPAN * this.worldScale;
    const [px, pz] = this.mapPoint([x, z]);
    ctx.fillStyle = '#101b22';
    ctx.fillRect(0, 0, MAP_SIZE, MAP_SIZE);
    ctx.drawImage(this.background, px - crop / 2, pz - crop / 2, crop, crop, 0, 0, MAP_SIZE, MAP_SIZE);
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(-heading);
    ctx.beginPath();
    ctx.moveTo(0, 13);
    ctx.lineTo(8, -8);
    ctx.lineTo(0, -4);
    ctx.lineTo(-8, -8);
    ctx.closePath();
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = '#111923';
    ctx.stroke();
    ctx.fillStyle = '#dcfff4';
    ctx.fill();
    ctx.restore();
    this.button.title = `City map (M) · Position ${Math.round(x)}, ${Math.round(z)} m`;
  }

  private mapPoint([x, z]: Point): Point {
    const half = this.background.width / 2;
    return [half + x * this.worldScale, half + z * this.worldScale];
  }

  private paintTerrain(): void {
    const ctx = this.background.getContext('2d');
    if (!ctx) return;
    const { map, paths, plots } = tyronBlueprint;
    const trace = ([first, ...others]: Point[]) => {
      ctx.beginPath();
      ctx.moveTo(...this.mapPoint(first));
      for (const point of others) ctx.lineTo(...this.mapPoint(point));
    };
    ctx.fillStyle = '#101b22';
    ctx.fillRect(0, 0, this.background.width, this.background.height);
    trace(map.perimeter.vertices);
    ctx.closePath();
    ctx.fillStyle = '#263a32';
    ctx.fill();
    ctx.save();
    ctx.clip();
    for (const id of cityOrder) {
      const { bounds: [x0, z0, x1, z1] } = mapCity(id);
      ctx.fillStyle = `#${cityPlans[id].color.toString(16)}66`;
      ctx.fillRect(...this.mapPoint([x0, z0]), (x1 - x0) * this.worldScale, (z1 - z0) * this.worldScale);
    }
    ctx.strokeStyle = '#8c8a64';
    ctx.lineCap = 'round';
    for (const road of [...map.roads, ...paths]) {
      trace(road.points);
      ctx.lineWidth = Math.max(.85, road.width * this.worldScale);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(...this.mapPoint(map.centralPlaza.center), map.centralPlaza.radius * this.worldScale, 0, Math.PI * 2);
    ctx.fillStyle = '#626253';
    ctx.fill();
    ctx.fillStyle = '#c3b796';
    for (const { box } of plots) {
      trace(corners(box));
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#b89b75';
    for (const lot of [...townLots, ...cityOrder.flatMap(cityLots)]) {
      trace(corners({ center: [lot.x, lot.z], width: lot.width, depth: lot.depth, yaw: lot.yaw }));
      ctx.closePath();
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(...this.mapPoint([nexusOrigin.x, nexusOrigin.z]), 5 * this.worldScale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    trace(map.perimeter.vertices);
    ctx.closePath();
    ctx.strokeStyle = '#d0ae72';
    ctx.lineWidth = 4 * this.worldScale;
    ctx.stroke();
    for (const { center } of map.perimeter.gates) {
      const [x, z] = this.mapPoint(center);
      ctx.fillStyle = '#f2c983';
      ctx.fillRect(x - 4, z - 4, 8, 8);
    }
  }
}
