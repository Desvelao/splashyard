import * as pc from 'playcanvas';
import { InstancedBlobs } from '../effects/InstancedBlobs';
import type { SceneLighting, VisualStyle } from '../style/VisualStyle';

const DOME_RADIUS = 220;
const SUN_DISTANCE = 200;
const SUN_RADIUS = 11;
const BANDS = 24;
const CLOUD_HEIGHT = 48;
/** Degrees per second. */
const CLOUD_SPEED = 0.35;
const UP = { x: 0, y: 1, z: 0 };

/** Angle in degrees, distance and size of each cloud. */
const CLOUDS: ReadonlyArray<readonly [angle: number, distance: number, size: number]> = [
  [10, 105, 1], [62, 130, 1.3], [108, 95, 0.8], [150, 125, 1.2], [205, 110, 1], [250, 135, 1.4], [292, 98, 0.8], [335, 128, 1.1],
];
/** Balls that make up a cloud: offset along and up, and radius. */
const PUFFS: ReadonlyArray<readonly [along: number, up: number, radius: number]> = [
  [0, 0, 7], [-8, -1.5, 5], [8.5, -1, 5.5], [-14, -2.5, 3], [15, -2.5, 3.2], [3, 3.5, 5],
];

/** Stars are spread evenly over the sky, but start above the horizon. */
const STARS = 130;
const STAR_DISTANCE = 210;
const GOLDEN_ANGLE = 2.4;

/** Unlit material that shows its colour as it is. */
function glowing(color?: string): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.useLighting = false;
  material.useFog = false;
  material.useTonemap = false;
  material.diffuse = new pc.Color(0, 0, 0);
  material.emissive = color ? new pc.Color().fromString(color) : new pc.Color(1, 1, 1);
  return material;
}

/** Colour gradient, outdoors also the sun and drifting clouds, and in space stars. Follows the camera, so it always seems far away. */
export class SkyView {
  private readonly root = new pc.Entity('sky');
  private readonly clouds = new pc.Entity('clouds');
  /** Only under a sky with clouds. */
  private readonly puffs: InstancedBlobs | null = null;
  private readonly owned: Array<{ destroy(): void }> = [];

  constructor(app: pc.AppBase, parent: pc.Entity, style: VisualStyle, { mood, sunAngles }: SceneLighting) {
    const device = app.graphicsDevice;
    const colors = style.sky(mood);
    parent.addChild(this.root);

    const dome = glowing();
    dome.emissiveVertexColor = true;
    dome.cull = pc.CULLFACE_FRONT;
    dome.depthWrite = false;
    dome.update();
    this.addMesh(createDome(device, colors.top, colors.horizon), dome);

    if (mood === 'indoor') return;
    if (mood === 'space') {
      const light = glowing(colors.sun);
      light.cull = pc.CULLFACE_NONE;
      light.update();
      this.addMesh(createStars(device), light);
      return;
    }
    const sun = glowing(colors.sun);
    sun.update();
    const disc = this.addMesh(pc.Mesh.fromGeometry(device, new pc.SphereGeometry({ radius: SUN_RADIUS })), sun);
    // Light shines along the negative y axis of the sun entity.
    const direction = new pc.Quat().setFromEulerAngles(...sunAngles).transformVector(pc.Vec3.UP);
    disc.setLocalPosition(direction.mulScalar(SUN_DISTANCE));

    this.root.addChild(this.clouds);
    const puffs = new InstancedBlobs(device, this.clouds, style, 'white', 'ball', 6);
    this.puffs = puffs;
    puffs.begin();
    for (const [degrees, distance, size] of CLOUDS) {
      const angle = degrees * pc.math.DEG_TO_RAD;
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      for (const [along, up, radius] of PUFFS) {
        const position = {
          x: sin * distance + cos * along * size,
          y: CLOUD_HEIGHT + up * size,
          z: cos * distance - sin * along * size,
        };
        puffs.add(position, UP, radius * size, 1);
      }
    }
    puffs.end();
  }

  setClouds(visible: boolean): void {
    this.clouds.enabled = visible;
  }

  render(camera: pc.Entity, frameTime: number): void {
    const { x, y, z } = camera.getPosition();
    this.root.setPosition(x, Math.max(0, y - 2), z);
    this.clouds.rotateLocal(0, CLOUD_SPEED * frameTime, 0);
  }

  dispose(): void {
    this.puffs?.dispose();
    for (const material of this.owned) material.destroy();
  }

  private addMesh(mesh: pc.Mesh, material: pc.StandardMaterial): pc.Entity {
    const entity = new pc.Entity('sky-part');
    entity.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, material)] });
    entity.render!.castShadows = false;
    entity.render!.receiveShadows = false;
    this.owned.push(material);
    this.root.addChild(entity);
    return entity;
  }
}

/** Small diamonds that face the middle, all in one mesh. */
function createStars(device: pc.GraphicsDevice): pc.Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < STARS; i++) {
    const height = 0.12 + (0.86 * (i + 0.5)) / STARS;
    const angle = i * GOLDEN_ANGLE;
    const flat = Math.sqrt(1 - height * height);
    const out = new pc.Vec3(Math.sin(angle) * flat, height, Math.cos(angle) * flat);
    const right = new pc.Vec3().cross(pc.Vec3.UP, out).normalize();
    const up = new pc.Vec3().cross(out, right);
    const size = 0.45 + ((i * 7) % 10) * 0.08;
    const first = positions.length / 3;
    for (const [axis, sign] of [[right, 1], [up, 1], [right, -1], [up, -1]] as const) {
      const corner = out.clone().mulScalar(STAR_DISTANCE).add(axis.clone().mulScalar(size * sign));
      positions.push(corner.x, corner.y, corner.z);
    }
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const mesh = new pc.Mesh(device);
  mesh.setPositions(positions);
  mesh.setIndices(indices);
  mesh.update();
  return mesh;
}

function createDome(device: pc.GraphicsDevice, topColor: string, horizonColor: string): pc.Mesh {
  const top = new pc.Color().fromString(topColor);
  const horizon = new pc.Color().fromString(horizonColor);
  const geometry = new pc.SphereGeometry({ radius: DOME_RADIUS, latitudeBands: BANDS * 2, longitudeBands: BANDS });
  const positions = geometry.positions as number[];
  const colors: number[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    const height = Math.max(0, positions[i + 1]! / DOME_RADIUS);
    const mix = Math.min(1, height * 1.5) ** 0.7;
    for (const channel of ['r', 'g', 'b'] as const) {
      colors.push(Math.round(255 * (horizon[channel] + (top[channel] - horizon[channel]) * mix)));
    }
    colors.push(255);
  }
  const mesh = new pc.Mesh(device);
  mesh.setPositions(positions);
  mesh.setColors32(colors);
  mesh.setIndices(geometry.indices as number[]);
  mesh.update();
  return mesh;
}
