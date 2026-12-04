import RAPIER from '@dimforge/rapier3d-compat';
import './styles.css';
import { GameApp } from './GameApp';

async function bootstrap(): Promise<void> {
  const host = document.querySelector<HTMLElement>('#app');
  if (!host) throw new Error('Tyron could not find its application root.');
  await RAPIER.init();
  const app = new GameApp(host);
  await app.initialise();
  window.addEventListener('beforeunload', () => app.dispose(), { once: true });
}

void bootstrap();
