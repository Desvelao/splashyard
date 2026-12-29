import type * as pc from 'playcanvas';
import type { LiquidShape } from './liquidGeometry';

export const STYLE_IDS = ['toy', 'cel'] as const;
export type StyleId = (typeof STYLE_IDS)[number];

export const STYLE_NAMES: Record<StyleId, string> = { toy: 'Soft toy', cel: 'Cartoon' };

export function isStyleId(value: unknown): value is StyleId {
  return STYLE_IDS.some((id) => id === value);
}

/** Semantic colour names. Each style decides how they actually look. */
export type ColorName =
  | 'grass'
  | 'sand'
  | 'wood'
  | 'toyRed'
  | 'toyBlue'
  | 'toyYellow'
  | 'toyGreen'
  | 'toyOrange'
  | 'toyPurple'
  | 'pink'
  | 'grey'
  | 'white'
  | 'black'
  | 'water'
  | 'bubble'
  | 'chocolate'
  | 'mint';

export type Size = readonly [x: number, y: number, z: number];

export interface ShapeOptions {
  /** Set to false for large surfaces such as the ground, where edges look wrong. */
  outline?: boolean;
  /** Keeps edges sharp in every style, for slabs that join into one surface. */
  sharp?: boolean;
  /** Held in front of the camera: needs finer edges and casts no shadow. */
  held?: boolean;
  /** A small part of a model, which needs thinner edges. */
  detail?: boolean;
  /** One of many small round things: fewer corners, and thinner edges like `detail`. */
  small?: boolean;
  /** Small and short-lived, like a droplet: thin edges and no shadow. */
  effect?: boolean;
  /** Base rests on a surface, so edge effects must stay above it. */
  grounded?: boolean;
  /** Shows only the far wall from within, like a clear container that one looks into. */
  inside?: boolean;
}

/** The contents of a clear container. */
export interface Liquid {
  readonly entity: pc.Entity;
  /** The share of the container's height, from 0 to 1. Cheap to call for every picture. */
  setFill(fill: number): void;
}

/** Time of day, or a room without a sky. Each style decides what it looks like. */
export type SkyMood = 'noon' | 'evening' | 'indoor' | 'space';

/** CSS colours of the sky. */
export interface SkyColors {
  top: string;
  horizon: string;
  sun: string;
}

export interface SceneLighting {
  mood: SkyMood;
  /** Direction of the sun as Euler angles in degrees. */
  sunAngles: Size;
}

/**
 * Everything that decides how the game looks. Scene code asks for shapes and
 * semantic colours only, so a look can be swapped without touching gameplay.
 */
export interface VisualStyle {
  readonly id: StyleId;
  /** Lights, fog and camera settings. Lights become children of `root`. Returns the sun. Call once per scene. */
  setupScene(app: pc.AppBase, root: pc.Entity, camera: pc.Entity, lighting: SceneLighting): pc.LightComponent;
  sky(mood: SkyMood): SkyColors;
  /** The colour for use in the user interface. */
  css(color: ColorName): string;
  material(color: ColorName): pc.StandardMaterial;
  box(size: Size, color: ColorName, options?: ShapeOptions): pc.Entity;
  sphere(radius: number, color: ColorName, options?: ShapeOptions): pc.Entity;
  cylinder(radius: number, height: number, color: ColorName, options?: ShapeOptions): pc.Entity;
  cone(radius: number, height: number, color: ColorName, options?: ShapeOptions): pc.Entity;
  /** Full at first. */
  liquid(shape: LiquidShape, color: ColorName, options?: ShapeOptions): Liquid;
}
