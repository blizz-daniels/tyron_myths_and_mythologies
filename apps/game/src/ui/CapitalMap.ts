import { cityAt, cityOrder, cityPlans, mapCity, type CityId, type Destination } from '../world/CityPlans';
import type { Point } from '../world/BlueprintData';
import { tyronBlueprint } from '../world/TyronBlueprint';

export interface CapitalMapState {
  position: { x: number; z: number };
  completed: readonly CityId[];
}

export class CapitalMap {
  private readonly dialog = document.createElement('dialog');
  private readonly canvas: HTMLCanvasElement;
  private readonly progress: HTMLElement;

  public constructor(host: HTMLElement, travel: (destination: Destination) => void, close: () => void) {
    this.dialog.className = 'capital-map';
    this.dialog.setAttribute('aria-labelledby', 'capital-map-title');
    this.dialog.innerHTML = `
      <header class="capital-map-header">
        <h2 id="capital-map-title">Capital map</h2>
        <button type="button" class="capital-map-close">Back to game <kbd>Esc</kbd></button>
      </header>
      <div class="capital-map-content">
        <div class="capital-map-art">
          <canvas width="560" height="560" aria-label="Four cities and Central Nexus inside the eight-gate wall"></canvas>
          <span>◆ Gates <span class="capital-map-you">● Your position</span></span>
        </div>
        <nav class="capital-destinations" aria-label="Travel destinations">
          <p class="capital-progress"></p>
          ${cityOrder.map((id) => {
            const city = cityPlans[id];
            return `<button type="button" data-city="${id}" aria-label="Travel to ${city.name}" style="--city-color:#${city.color.toString(16)}">
              <strong>${city.name}</strong><span class="capital-visit"></span><small>${city.description}</small>
            </button>`;
          }).join('')}
          <button type="button" data-city="nexus" aria-label="Travel to Central Nexus">
            <strong>Central Nexus</strong><span class="capital-visit"></span><small>Shared plaza and the road to Lantern Lane</small>
          </button>
        </nav>
      </div>`;
    this.canvas = this.dialog.querySelector('canvas')!;
    this.progress = this.dialog.querySelector('.capital-progress')!;
    this.dialog.addEventListener('click', (event) => {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest('.capital-map-close')) close();
      const button = event.target.closest<HTMLButtonElement>('button[data-city]');
      if (button) travel(button.dataset.city as Destination);
    });
    this.dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
    host.append(this.dialog);
  }

  public get isOpen(): boolean { return this.dialog.open; }

  public show(state: CapitalMapState): void {
    const here = cityAt(state.position.x, state.position.z);
    const { center: [x, z], radius } = tyronBlueprint.map.centralPlaza;
    this.progress.textContent = `Capital Ledger · ${state.completed.length} of 4 city stamps`;
    for (const button of this.dialog.querySelectorAll<HTMLButtonElement>('button[data-city]')) {
      const id = button.dataset.city as Destination;
      const current = id === 'nexus' ? Math.hypot(state.position.x - x, state.position.z - z) < radius : here === id;
      const stamped = id !== 'nexus' && state.completed.includes(id);
      button.classList.toggle('current', current);
      button.querySelector('.capital-visit')!.textContent = current ? 'You are here' : stamped ? 'Stamped' : 'Travel';
    }
    this.draw(state.position);
    if (!this.dialog.open) this.dialog.showModal();
  }

  public close(): void { if (this.dialog.open) this.dialog.close(); }
  public dispose(): void { this.dialog.remove(); }

  private draw(position: CapitalMapState['position']): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const { perimeter, centralPlaza, roads, world } = tyronBlueprint.map;
    const size = this.canvas.width, half = size / 2, scale = size / Math.max(world.width, world.length);
    const xy = ([x, z]: Point): Point => [half + x * scale, half + z * scale];
    const trace = (points: Point[]) => {
      ctx.beginPath();
      const [first, ...rest] = points.map(xy);
      ctx.moveTo(...first);
      for (const point of rest) ctx.lineTo(...point);
    };
    ctx.fillStyle = '#111b27';
    ctx.fillRect(0, 0, size, size);
    trace(perimeter.vertices);
    ctx.closePath();
    ctx.fillStyle = '#24372e';
    ctx.fill();
    ctx.strokeStyle = '#c6a36b';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.save();
    ctx.clip();
    for (const id of cityOrder) {
      const { bounds: [x0, z0, x1, z1] } = mapCity(id);
      ctx.fillStyle = `#${cityPlans[id].color.toString(16)}99`;
      ctx.fillRect(...xy([x0, z0]), (x1 - x0) * scale, (z1 - z0) * scale);
    }
    for (const road of roads) {
      trace(road.points);
      ctx.lineWidth = road.width >= 8 ? (road.width === 12 ? 2 : 1.55) : .55;
      ctx.strokeStyle = road.width >= 8 ? '#c8b888' : '#c8b88855';
      ctx.stroke();
    }
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const id of cityOrder) {
      const [x, y] = xy(mapCity(id).center);
      ctx.fillStyle = '#17212b';
      ctx.fillRect(x - 39, y - 13, 78, 26);
      ctx.fillStyle = '#f8e7c7';
      ctx.font = 'bold 17px Georgia, serif';
      ctx.fillText(cityPlans[id].name, x, y);
    }
    const [nx, ny] = xy(centralPlaza.center);
    ctx.beginPath();
    ctx.arc(nx, ny, Math.max(21, centralPlaza.radius * scale), 0, Math.PI * 2);
    ctx.fillStyle = '#302744';
    ctx.fill();
    ctx.strokeStyle = '#d9b780';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = 'bold 11px system-ui';
    ctx.fillStyle = '#f6e3be';
    ctx.fillText('Nexus', nx, ny);
    for (const { center } of perimeter.gates) {
      const [x, y] = xy(center);
      ctx.beginPath();
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x + 6, y);
      ctx.lineTo(x, y + 6);
      ctx.lineTo(x - 6, y);
      ctx.closePath();
      ctx.fillStyle = '#f0c478';
      ctx.fill();
    }
    const [px, pz] = xy([position.x, position.z]);
    ctx.beginPath();
    ctx.arc(Math.max(8, Math.min(size - 8, px)), Math.max(8, Math.min(size - 8, pz)), 6, 0, Math.PI * 2);
    ctx.fillStyle = '#b8f4e1';
    ctx.fill();
    ctx.strokeStyle = '#102228';
    ctx.stroke();
    ctx.font = '600 16px system-ui';
    ctx.fillStyle = '#d9b780';
    ctx.fillText('N ↑', size - 34, 25);
  }
}
