import * as pc from 'playcanvas';
import type { ColorName, VisualStyle } from '../style/VisualStyle';
import type { Vec3 } from '../utils/MathUtils';

const CAPACITY = 448;
const FLOATS_PER_MATRIX = 16;

interface Layer {
  meshInstance: pc.MeshInstance;
  buffer: pc.VertexBuffer;
  data: Float32Array;
  /** Size relative to the blob; larger than 1 for an outline. */
  scale: pc.Vec3;
}

export type BlobShape = 'ball' | 'tube' | 'disc' | 'tile';

/** Height of a disc compared to its radius. */
const DISC_HEIGHT = 0.08;
const TILE_HEIGHT = 0.04;

function createShape(style: VisualStyle, color: ColorName, shape: BlobShape, radius: number): pc.Entity {
  const flat = { effect: true, outline: false };
  switch (shape) {
    case 'ball':
      return style.sphere(radius, color, { effect: true });
    case 'tube':
      return style.cylinder(radius, radius * 2, color, { effect: true });
    case 'disc':
      return style.cylinder(radius, radius * DISC_HEIGHT, color, flat);
    case 'tile':
      return style.box([radius * 2, TILE_HEIGHT, radius * 2], color, flat);
  }
}

/** Draws up to CAPACITY blobs of one colour in one draw call per layer. */
export class InstancedBlobs {
  private readonly layers: Layer[];
  private count = 0;
  private readonly matrix = new pc.Mat4();
  private readonly position = new pc.Vec3();
  private readonly direction = new pc.Vec3();
  private readonly rotation = new pc.Quat();
  private readonly scale = new pc.Vec3();

  constructor(
    device: pc.GraphicsDevice,
    root: pc.Entity,
    style: VisualStyle,
    color: ColorName,
    private readonly shape: BlobShape,
    /** Radius of the mesh. Other sizes are scaled from it, outlines included. */
    private readonly baseRadius: number,
  ) {
    // The style decides what a blob consists of, e.g. a body and an outline.
    const entity = createShape(style, color, shape, baseRadius);
    const format = pc.VertexFormat.getDefaultInstancingFormat(device);
    this.layers = (entity.findComponents('render') as pc.RenderComponent[]).flatMap((render) =>
      render.meshInstances.map((meshInstance) => {
        const data = new Float32Array(CAPACITY * FLOATS_PER_MATRIX);
        const buffer = new pc.VertexBuffer(device, format, CAPACITY, { usage: pc.BUFFER_DYNAMIC, data: data.buffer });
        meshInstance.setInstancing(buffer);
        meshInstance.visible = false;
        const scale = render.entity.getLocalScale().clone();
        // The engine also applies the entity's own transform to every instance,
        // which would move them. The scale goes into the instances instead.
        render.entity.setLocalScale(1, 1, 1);
        return { meshInstance, buffer, data, scale };
      }),
    );
    root.addChild(entity);
  }

  /** Frees the buffers. The entity is destroyed with its parent. */
  dispose(): void {
    for (const { buffer } of this.layers) buffer.destroy();
  }

  begin(): void {
    this.count = 0;
  }

  /** Balls and tubes are `stretch` times as long along `direction` as they are wide. Discs and tiles face `direction`. */
  add(position: Vec3, direction: Vec3, radius: number, stretch: number): void {
    if (this.count >= CAPACITY) return;
    this.position.set(position.x, position.y, position.z);
    this.direction.set(direction.x, direction.y, direction.z).normalize();
    this.rotation.setFromDirections(this.shape === 'ball' ? pc.Vec3.BACK : pc.Vec3.UP, this.direction);
    const size = radius / this.baseRadius;
    for (const layer of this.layers) {
      this.scale.copy(layer.scale).mulScalar(size);
      if (this.shape === 'ball') this.scale.z *= stretch;
      // Keeps the outline at the ends of a tube as thin as along its side.
      else if (this.shape === 'tube') this.scale.y = (stretch + layer.scale.y - 1) * size;
      this.matrix.setTRS(this.position, this.rotation, this.scale);
      layer.data.set(this.matrix.data, this.count * FLOATS_PER_MATRIX);
    }
    this.count++;
  }

  end(): void {
    for (const { meshInstance, buffer } of this.layers) {
      meshInstance.visible = this.count > 0;
      if (this.count === 0) continue;
      // Only what is drawn: the buffer is mostly empty, and there is one for every colour.
      buffer.unlock(0, this.count * FLOATS_PER_MATRIX * Float32Array.BYTES_PER_ELEMENT);
      meshInstance.instancingCount = this.count;
    }
  }
}
