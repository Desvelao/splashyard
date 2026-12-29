import * as pc from 'playcanvas';
import type { AudioManager } from '../audio/AudioManager';
import type { ParticleBurst, ParticleManager } from '../effects/ParticleManager';
import type { VisualStyle } from '../style/VisualStyle';
import type { Vec3 } from '../utils/MathUtils';
import { beyondRing, type Ring } from './SafeRing';

const SIDES = 72;
const BOTTOM = -3;
const TOP = 16;
const OPACITY = 0.38;
const DOWN: Vec3 = { x: 0, y: -1, z: 0 };
const RAIN: ParticleBurst = { colors: ['water', 'white'], count: 2, speed: 5, size: 0.03, lifetime: 0.8, gravity: 12 };
/** Drops fall around the player, in metres to each side and above the feet. */
const RAIN_REACH = 4;
const RAIN_HEIGHT = 4.5;
/** Seconds between two sounds of drops. */
const DRIP_TIME = 0.7;

/** An open tube around the origin with a radius of 1, seen from both sides. */
function createWall(device: pc.GraphicsDevice): pc.Mesh {
  const geometry = new pc.Geometry();
  const [positions, normals, indices]: [number[], number[], number[]] = [[], [], []];
  for (let i = 0; i <= SIDES; i++) {
    const angle = (i / SIDES) * Math.PI * 2;
    const [x, z] = [Math.cos(angle), Math.sin(angle)];
    positions.push(x, BOTTOM, z, x, TOP, z);
    normals.push(x, 0, z, x, 0, z);
    const at = i * 2;
    if (i < SIDES) indices.push(at, at + 1, at + 2, at + 2, at + 1, at + 3);
  }
  Object.assign(geometry, { positions, normals, indices });
  return pc.Mesh.fromGeometry(device, geometry);
}

/** Shows the edge of the dry circle as a curtain of water, and rain around a player outside. */
export class RingView {
  private readonly wall = new pc.Entity('ring');
  private readonly material = new pc.StandardMaterial();
  private untilDrip = 0;

  constructor(
    device: pc.GraphicsDevice,
    parent: pc.Entity,
    style: VisualStyle,
    private readonly ring: Ring,
    private readonly particles: ParticleManager,
    private readonly audio: AudioManager,
  ) {
    const { material } = this;
    material.useLighting = false;
    material.diffuse = new pc.Color(0, 0, 0);
    material.emissive = new pc.Color().fromString(style.css('toyBlue'));
    material.opacity = OPACITY;
    material.blendType = pc.BLEND_NORMAL;
    material.depthWrite = false;
    material.cull = pc.CULLFACE_NONE;
    material.update();
    this.wall.addComponent('render', {
      meshInstances: [new pc.MeshInstance(createWall(device), material)],
      castShadows: false,
    });
    parent.addChild(this.wall);
  }

  /** `player` is null for somebody who does not get wet any more. */
  step(player: Readonly<Vec3> | null, dt: number): void {
    this.untilDrip -= dt;
    if (!player || beyondRing(this.ring, player) <= 0) return;
    const side = (): number => (Math.random() * 2 - 1) * RAIN_REACH;
    this.particles.splash({ x: player.x + side(), y: player.y + RAIN_HEIGHT, z: player.z + side() }, DOWN, RAIN);
    if (this.untilDrip > 0) return;
    this.untilDrip = DRIP_TIME;
    this.audio.play('drip');
  }

  render(visible: boolean): void {
    const { x, z, radius } = this.ring;
    // Infinite until the server has told where it is.
    this.wall.enabled = visible && radius > 0.05 && Number.isFinite(radius);
    if (!this.wall.enabled) return;
    this.wall.setLocalPosition(x, 0, z);
    this.wall.setLocalScale(radius, 1, radius);
  }

  /** The mesh is destroyed with its entity. */
  dispose(): void {
    this.material.destroy();
  }
}
