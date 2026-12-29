import * as pc from 'playcanvas';
import type { VisualStyle } from '../style/VisualStyle';
import { quatFromEuler } from '../utils/MathUtils';
import type { MapConfig, MapPiece } from './MapConfig';

/** Builds a map's visuals from its data. Its colliders come from mapColliders.ts. */
export class MapManager {
  private readonly groupId: number;

  constructor(
    private readonly app: pc.AppBase,
    private readonly style: VisualStyle,
    parent: pc.Entity,
    map: MapConfig,
  ) {
    const root = new pc.Entity(`map:${map.id}`);
    for (const piece of map.pieces) {
      const entity = this.createShape(piece);
      const { x, y, z, w } = quatFromEuler(piece.rotation ?? [0, 0, 0]);
      entity.setLocalPosition(...piece.position);
      entity.setLocalRotation(x, y, z, w);
      root.addChild(entity);
    }

    // Static pieces that share a material are merged, which saves many draw calls.
    this.groupId = app.batcher.addGroup(root.name, false, 60).id;
    for (const render of root.findComponents('render') as pc.RenderComponent[]) render.batchGroupId = this.groupId;
    parent.addChild(root);
  }

  /** Removes the merged meshes. Call this before destroying the parent entity. */
  dispose(): void {
    this.app.batcher.removeGroup(this.groupId);
  }

  private createShape(piece: MapPiece): pc.Entity {
    const { style } = this;
    switch (piece.shape) {
      case 'box':
        return style.box(piece.size, piece.color, piece);
      case 'cylinder':
        return style.cylinder(piece.radius, piece.height, piece.color, piece);
      case 'cone':
        return style.cone(piece.radius, piece.height, piece.color, piece);
      case 'sphere':
        return style.sphere(piece.radius, piece.color, piece);
    }
  }
}
