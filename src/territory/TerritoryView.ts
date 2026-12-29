import * as pc from 'playcanvas';
import { InstancedBlobs } from '../effects/InstancedBlobs';
import { TEAMS, type TeamId } from '../game/Competitor';
import { place } from '../models/toys';
import type { ColorName, VisualStyle } from '../style/VisualStyle';
import type { Territory } from './Territory';

/** Half the width of a tile; the gaps show the grid. */
const TILE_RADIUS = 0.46;
const MARKER_HEIGHT = 3.4;
const UP = { x: 0, y: 1, z: 0 };

const colorOf = (owner: TeamId | null): ColorName => TEAMS.find(({ id }) => id === owner)?.color ?? 'white';
const OWNERS: ReadonlyArray<TeamId | null> = [null, ...TEAMS.map(({ id }) => id)];

/** Like the symbols of the teams: a ball for blue, a triangle for orange. An arrow points at a free area. */
function markerShape(style: VisualStyle, owner: TeamId | null): pc.Entity {
  if (owner === 'blue') return style.sphere(0.38, colorOf(owner));
  const cone = style.cone(0.35, 0.7, colorOf(owner));
  if (owner === null) cone.setLocalEulerAngles(180, 0, 0);
  return cone;
}

/** Shows the painted tiles, and a marker with the holder's colour and shape above each zone. */
export class TerritoryView {
  private readonly tiles = new Map<TeamId | null, InstancedBlobs>();
  private readonly markers: ReadonlyArray<{ root: pc.Entity; shapes: ReadonlyMap<TeamId | null, pc.Entity> }>;
  private shownVersion = -1;
  private time = 0;

  constructor(
    device: pc.GraphicsDevice,
    root: pc.Entity,
    style: VisualStyle,
    private readonly territory: Territory,
  ) {
    for (const owner of OWNERS) {
      this.tiles.set(owner, new InstancedBlobs(device, root, style, colorOf(owner), 'tile', TILE_RADIUS));
    }
    this.markers = territory.zones.map(({ centre: [x, z] }) => {
      const marker = new pc.Entity('zone-marker');
      place(root, marker, x, MARKER_HEIGHT, z);
      const shapes = new Map(
        OWNERS.map((owner) => {
          const shape = markerShape(style, owner);
          marker.addChild(shape);
          return [owner, shape] as const;
        }),
      );
      return { root: marker, shapes };
    });
  }

  render(frameTime: number): void {
    this.time += frameTime;
    this.markers.forEach(({ root }, i) => {
      const { x, z } = root.getLocalPosition();
      root.setLocalPosition(x, MARKER_HEIGHT + Math.sin(this.time * 2 + i) * 0.15, z);
    });
    if (this.shownVersion === this.territory.version) return;
    this.shownVersion = this.territory.version;

    for (const blobs of this.tiles.values()) blobs.begin();
    for (const { position, owner } of this.territory.tiles) {
      this.tiles.get(owner)!.add({ x: position.x, y: position.y + 0.01, z: position.z }, UP, TILE_RADIUS, 1);
    }
    for (const blobs of this.tiles.values()) blobs.end();
    this.markers.forEach(({ shapes }, zone) => {
      const holder = this.territory.holder(zone);
      for (const [owner, shape] of shapes) shape.enabled = owner === holder;
    });
  }

  dispose(): void {
    for (const blobs of this.tiles.values()) blobs.dispose();
  }
}
