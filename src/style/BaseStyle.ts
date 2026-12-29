import * as pc from 'playcanvas';
import { liquidGeometry, type LiquidShape } from './liquidGeometry';
import type {
  ColorName,
  Liquid,
  SceneLighting,
  ShapeOptions,
  Size,
  SkyColors,
  SkyMood,
  StyleId,
  VisualStyle,
} from './VisualStyle';

const FOG_START = 50;
const FOG_END = 190;
/** Heights at which liquids are drawn. Each needs a mesh of its own. */
const LIQUID_STEPS = 32;

/** Small parts need fewer corners to look round. */
const segments = (options?: ShapeOptions): number => (options?.small ? 10 : options?.detail ? 16 : 24);

export function sharpBox(size: Size): pc.Geometry {
  return new pc.BoxGeometry({ halfExtents: new pc.Vec3(size[0] / 2, size[1] / 2, size[2] / 2) });
}

/** Shared mesh and material handling; subclasses supply the look. */
export abstract class BaseStyle implements VisualStyle {
  abstract readonly id: StyleId;

  private readonly materials = new Map<ColorName, pc.StandardMaterial>();
  private readonly insideMaterials = new Map<ColorName, pc.StandardMaterial>();
  private readonly meshes = new Map<string, pc.Mesh>();

  constructor(protected readonly device: pc.GraphicsDevice) {}

  abstract setupScene(app: pc.AppBase, root: pc.Entity, camera: pc.Entity, lighting: SceneLighting): pc.LightComponent;
  abstract sky(mood: SkyMood): SkyColors;
  abstract css(color: ColorName): string;
  protected abstract createMaterial(color: ColorName): pc.StandardMaterial;
  protected abstract boxGeometry(size: Size): pc.Geometry;

  material(color: ColorName): pc.StandardMaterial {
    let material = this.materials.get(color);
    if (!material) {
      material = this.createMaterial(color);
      material.update();
      this.materials.set(color, material);
    }
    return material;
  }

  box(size: Size, color: ColorName, options?: ShapeOptions): pc.Entity {
    const mesh = options?.sharp
      ? this.mesh(`sharp:${size.join(',')}`, () => sharpBox(size))
      : this.mesh(`box:${size.join(',')}`, () => this.boxGeometry(size));
    return this.shape(mesh, size, color, options);
  }

  sphere(radius: number, color: ColorName, options?: ShapeOptions): pc.Entity {
    const mesh = this.mesh(
      `sphere:${radius}:${segments(options)}`,
      () => new pc.SphereGeometry({ radius, latitudeBands: segments(options), longitudeBands: segments(options) }),
    );
    return this.shape(mesh, [radius * 2, radius * 2, radius * 2], color, options);
  }

  cylinder(radius: number, height: number, color: ColorName, options?: ShapeOptions): pc.Entity {
    const mesh = this.mesh(
      `cylinder:${radius},${height}:${segments(options)}`,
      () => new pc.CylinderGeometry({ radius, height, capSegments: segments(options) }),
    );
    return this.shape(mesh, [radius * 2, height, radius * 2], color, options);
  }

  cone(radius: number, height: number, color: ColorName, options?: ShapeOptions): pc.Entity {
    const mesh = this.mesh(
      `cone:${radius},${height}:${segments(options)}`,
      () => new pc.ConeGeometry({ baseRadius: radius, peakRadius: 0, height, capSegments: segments(options) }),
    );
    return this.shape(mesh, [radius * 2, height, radius * 2], color, options);
  }

  liquid(shape: LiquidShape, color: ColorName, options?: ShapeOptions): Liquid {
    const meshAt = (step: number): pc.Mesh =>
      this.mesh(`liquid:${Object.values(shape).join(',')}:${step}`, () => {
        const geometry = new pc.Geometry();
        return Object.assign(geometry, liquidGeometry(shape, step / LIQUID_STEPS));
      });
    let shown = LIQUID_STEPS;
    // An edge around it would fill the clear container with darkness.
    const entity = this.shape(meshAt(shown), [1, 1, 1], color, { ...options, outline: false });
    return {
      entity,
      setFill: (fill) => {
        // Rounded up, so that the last drop can be seen.
        const step = Math.ceil(Math.min(1, fill) * LIQUID_STEPS);
        if (step === shown) return;
        shown = step;
        entity.enabled = step > 0;
        if (step > 0) entity.render!.meshInstances[0]!.mesh = meshAt(step);
      },
    };
  }

  /** Distant ground fades into the horizon. Camera and sky share its colour. */
  protected setupHorizon(app: pc.AppBase, camera: pc.Entity, mood: SkyMood): void {
    const color = new pc.Color().fromString(this.sky(mood).horizon);
    camera.camera!.clearColor = color;
    const { fog } = app.scene;
    fog.type = pc.FOG_LINEAR;
    fog.color.copy(color);
    fog.start = FOG_START;
    fog.end = FOG_END;
  }

  /** Hook for styles that add extra geometry around a shape. */
  protected decorate(_entity: pc.Entity, _mesh: pc.Mesh, _size: Size, _options: ShapeOptions): void {}

  protected meshEntity(name: string, mesh: pc.Mesh, material: pc.Material): pc.Entity {
    const entity = new pc.Entity(name);
    entity.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, material)] });
    return entity;
  }

  /** The far wall of a clear container. It is opaque, so nothing has to be sorted by distance. */
  private insideMaterial(color: ColorName): pc.StandardMaterial {
    let material = this.insideMaterials.get(color);
    if (!material) {
      material = this.createMaterial(color);
      material.cull = pc.CULLFACE_FRONT;
      material.twoSidedLighting = true;
      material.opacity = 1;
      material.blendType = pc.BLEND_NONE;
      material.depthWrite = true;
      material.update();
      this.insideMaterials.set(color, material);
    }
    return material;
  }

  private mesh(key: string, create: () => pc.Geometry): pc.Mesh {
    let mesh = this.meshes.get(key);
    if (!mesh) {
      mesh = pc.Mesh.fromGeometry(this.device, create());
      // Without this, the engine destroys the mesh together with its last user,
      // and the next map would get a broken one from the cache.
      mesh.incRefCount();
      this.meshes.set(key, mesh);
    }
    return mesh;
  }

  private shape(mesh: pc.Mesh, size: Size, color: ColorName, options: ShapeOptions = {}): pc.Entity {
    const entity = this.meshEntity(color, mesh, options.inside ? this.insideMaterial(color) : this.material(color));
    if (options.held || options.effect) entity.render!.castShadows = false;
    if (options.outline !== false) this.decorate(entity, mesh, size, options);
    return entity;
  }
}
