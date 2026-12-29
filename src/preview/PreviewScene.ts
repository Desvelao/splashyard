import * as pc from 'playcanvas';
import { createBalloon, createDuck, createSlide } from '../models/toys';
import { createWeapon } from '../models/weapons';
import { STYLE_IDS, type VisualStyle } from '../style/VisualStyle';

const LABELS = { toy: 'Soft toy / plastic', cel: 'Cel-shaded' } as const;

/** Small static scene for comparing visual styles. Drag to look around. */
export function buildPreviewScene(app: pc.Application, style: VisualStyle): void {
  const camera = new pc.Entity('camera');
  camera.addComponent('camera', { fov: 70, nearClip: 0.05, farClip: 200 });
  camera.setPosition(0, 1.7, 5);
  camera.setEulerAngles(-6, 0, 0);
  app.root.addChild(camera);
  style.setupScene(app, app.root as pc.Entity, camera, { mood: 'noon', sunAngles: [45, 35, 0] });

  const add = (entity: pc.Entity, x: number, y: number, z: number, yaw = 0): void => {
    entity.setPosition(x, y, z);
    entity.setEulerAngles(0, yaw, 0);
    app.root.addChild(entity);
  };

  add(style.box([60, 1, 60], 'grass', { outline: false }), 0, -0.5, 0);
  add(style.box([3, 0.12, 3], 'sand', { grounded: true }), 2.6, 0.06, 0.2);
  add(createSlide(style), -1.8, 0, -2.2);
  add(createDuck(style), -0.3, 0, 1.1, 15);
  add(createBalloon(style, 'toyRed'), 1.3, 2.1, -1.5);
  add(createBalloon(style, 'toyPurple'), 3, 2.6, -2.5);
  add(style.box([0.9, 0.9, 0.9], 'wood', { grounded: true }), 4, 0.45, -2.2, 20);
  add(style.box([0.6, 0.6, 0.6], 'toyBlue', { grounded: true }), 3.9, 1.2, -2.2, -10);
  for (let x = -10; x <= 10; x += 1.2) {
    add(style.box([0.3, 1.3, 0.12], 'white', { grounded: true }), x, 0.65, -7);
  }
  add(style.box([21, 0.14, 0.08], 'white'), 0, 0.9, -7.08);

  const gun = createWeapon(style, 'water-gun', { held: true });
  camera.addChild(gun);
  gun.setLocalScale(0.7, 0.7, 0.7);
  gun.setLocalPosition(0.3, -0.24, -0.62);
  gun.setLocalEulerAngles(2, 6, 0);

  enableLookAround(app, camera);
  showStyleSwitcher(style);
}

function enableLookAround(app: pc.Application, camera: pc.Entity): void {
  let yaw = 0;
  let pitch = -6;
  const canvas = app.graphicsDevice.canvas as HTMLCanvasElement;
  canvas.addEventListener('pointerdown', (event) => canvas.setPointerCapture(event.pointerId));
  canvas.addEventListener('pointermove', (event) => {
    if (!canvas.hasPointerCapture(event.pointerId)) return;
    yaw -= event.movementX * 0.2;
    pitch = pc.math.clamp(pitch - event.movementY * 0.2, -60, 60);
    camera.setEulerAngles(pitch, yaw, 0);
  });
}

function showStyleSwitcher(active: VisualStyle): void {
  const bar = document.createElement('nav');
  bar.className = 'style-switcher';
  for (const id of STYLE_IDS) {
    const link = document.createElement('a');
    link.href = `?preview&style=${id}`;
    link.textContent = LABELS[id];
    if (id === active.id) link.setAttribute('aria-current', 'page');
    bar.append(link);
  }
  document.body.append(bar);
}
