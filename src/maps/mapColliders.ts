import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { quatFromEuler } from '../utils/MathUtils';
import type { MapConfig } from './MapConfig';

/** Kept apart from MapManager so that maps can be tested without a renderer. */
export function addMapColliders(map: MapConfig, physics: PhysicsWorld): void {
  for (const piece of map.pieces) {
    if (piece.solid === false) continue;
    if (piece.solid === 'shots') {
      if (piece.shape === 'box') physics.addShotBox(piece.size, piece.position);
      continue;
    }
    const rotation = quatFromEuler(piece.rotation ?? [0, 0, 0]);
    if (piece.shape === 'box') physics.addBox(piece.size, piece.position, rotation);
    else if (piece.shape === 'sphere') physics.addSphere(piece.radius, piece.position);
    else if (piece.shape === 'cylinder') physics.addCylinder(piece.radius, piece.height, piece.position, rotation);
    else physics.addCone(piece.radius, piece.height, piece.position, rotation);
  }
  for (const { size, position } of map.barriers) physics.addBarrier(size, position);
}
