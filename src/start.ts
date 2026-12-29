import * as pc from 'playcanvas';
import { resolveStyleId } from './game/GameConfig';
import { Game } from './game/Game';
import { resolveGameOptions } from './game/GameOptions';
import { loadPhysics } from './physics/PhysicsWorld';
import { registerWorker } from './pwa/install';
import { DEFAULT_SETTINGS, Settings } from './settings/Settings';
import { createStyle } from './style/createStyle';
import { watchGraphics } from './ui/ErrorScreen';
import { hideLoading, showProgress } from './ui/loading';

declare global {
  interface Window {
    /** Development only: lets browser tests read and set game state. */
    __game?: Game;
  }
}

/** Everything after the first small script. */
export async function start(): Promise<void> {
  showProgress(0.7);
  const canvas = document.querySelector<HTMLCanvasElement>('#game');
  if (!canvas) throw new Error('Missing #game canvas');
  watchGraphics(canvas);

  const app = new pc.Application(canvas);
  app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
  app.setCanvasResolution(pc.RESOLUTION_AUTO);
  window.addEventListener('resize', () => app.resizeCanvas());

  const { search } = window.location;
  // Phones and tablets begin with simple graphics. This can be changed in the settings.
  const isTouch = window.matchMedia('(pointer: coarse)').matches;
  const settings = new Settings(isTouch ? { ...DEFAULT_SETTINGS, quality: 'low' } : DEFAULT_SETTINGS);
  // The address of the page comes first, then the player's choice, then the default.
  const style = resolveStyleId(search, settings.data.style);
  if (new URLSearchParams(search).has('preview')) {
    app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio, 2);
    // Style comparison scene, loaded only when asked for.
    const { buildPreviewScene } = await import('./preview/PreviewScene');
    buildPreviewScene(app, createStyle(style, app.graphicsDevice));
    hideLoading();
  } else {
    // Together with the map. A problem is reported where the map is opened.
    loadPhysics().catch(() => {});
    const game = new Game(app, style, resolveGameOptions(search), settings);
    // The menu is there now. The map appears behind it as soon as it is ready.
    hideLoading();
    await game.start();
    if (import.meta.env.DEV) window.__game = game;
  }
  app.start();
  // Last, so that it does not slow down the first start.
  registerWorker();

  // Lets browser tests wait until something has actually been drawn.
  let frames = 0;
  app.on('frameend', () => {
    if (++frames === 5) document.body.dataset.ready = 'true';
  });
}
