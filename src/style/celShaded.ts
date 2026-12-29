import * as pc from 'playcanvas';
import { BaseStyle, sharpBox } from './BaseStyle';
import type { ColorName, SceneLighting, ShapeOptions, Size, SkyColors, SkyMood } from './VisualStyle';

const PALETTE: Record<ColorName, string> = {
  grass: '#7ed348',
  sand: '#ffd978',
  wood: '#e09a4f',
  toyRed: '#ff4d4d',
  toyBlue: '#2f8cff',
  toyYellow: '#ffd91a',
  toyGreen: '#1fc47c',
  toyOrange: '#ff8a1f',
  toyPurple: '#9b6bff',
  pink: '#ff8fc0',
  grey: '#a9b3c6',
  white: '#ffffff',
  black: '#1c1a2e',
  water: '#38cfff',
  bubble: '#d3f4ff',
  chocolate: '#8a4f2d',
  mint: '#a4ecca',
};

const SKIES: Record<SkyMood, SkyColors> = {
  noon: { top: '#3fa9f5', horizon: '#bdeaff', sun: '#fff6c9' },
  evening: { top: '#5b9df2', horizon: '#ffd3c9', sun: '#fff0a8' },
  indoor: { top: '#ffe9c4', horizon: '#ffefd4', sun: '#ffffff' },
  space: { top: '#2a1f6b', horizon: '#7a5fd0', sun: '#ffffff' },
};

type Rgb = readonly [r: number, g: number, b: number];
const LIGHTS: Record<SkyMood, { ambient: Rgb; sun: Rgb; intensity: number }> = {
  noon: { ambient: [0.62, 0.62, 0.74], sun: [1, 0.97, 0.9], intensity: 0.75 },
  evening: { ambient: [0.6, 0.56, 0.72], sun: [1, 0.9, 0.7], intensity: 0.75 },
  indoor: { ambient: [0.74, 0.71, 0.74], sun: [1, 0.97, 0.92], intensity: 0.55 },
  space: { ambient: [0.66, 0.64, 0.82], sun: [1, 0.98, 1], intensity: 0.7 },
};

/** Replaces smooth lighting with two hard bands. */
const BANDED_DIFFUSE = /* glsl */ `
float getLightDiffuse(vec3 worldNormal, vec3 viewDir, vec3 lightDirNorm) {
  float d = dot(worldNormal, -lightDirNorm);
  return 0.7 * smoothstep(0.0, 0.03, d) + 0.3 * smoothstep(0.55, 0.58, d);
}
`;

const OUTLINE_WIDTH = 0.025;
const HELD_OUTLINE_WIDTH = 0.004;
const DETAIL_OUTLINE_WIDTH = 0.015;
const EFFECT_OUTLINE_WIDTH = 0.014;
/** Keeps a grounded outline just clear of the surface, avoiding z-fighting. */
const GROUND_GAP = 0.005;

function outlineWidth({ held, effect, detail, small }: ShapeOptions): number {
  if (held) return HELD_OUTLINE_WIDTH;
  if (effect) return EFFECT_OUTLINE_WIDTH;
  return detail || small ? DETAIL_OUTLINE_WIDTH : OUTLINE_WIDTH;
}

/** Cartoon look: flat colour bands, hard shadows and dark outlines. */
export class CelShadedStyle extends BaseStyle {
  readonly id = 'cel';

  private outlineMaterial?: pc.StandardMaterial;

  setupScene(app: pc.AppBase, root: pc.Entity, camera: pc.Entity, lighting: SceneLighting): pc.LightComponent {
    const light = LIGHTS[lighting.mood];
    this.setupHorizon(app, camera, lighting.mood);
    camera.camera!.toneMapping = pc.TONEMAP_LINEAR;
    app.scene.ambientLight = new pc.Color(...light.ambient);

    const sun = new pc.Entity('sun');
    sun.addComponent('light', {
      type: 'directional',
      color: new pc.Color(...light.sun),
      intensity: light.intensity,
      castShadows: true,
      shadowType: pc.SHADOW_PCF3_32F,
      shadowResolution: 4096,
      shadowDistance: 30,
      shadowBias: 0.2,
      normalOffsetBias: 0.05,
    });
    sun.setEulerAngles(...lighting.sunAngles);
    root.addChild(sun);
    return sun.light!;
  }

  sky(mood: SkyMood): SkyColors {
    return SKIES[mood];
  }

  css(color: ColorName): string {
    return PALETTE[color];
  }

  protected createMaterial(color: ColorName): pc.StandardMaterial {
    const material = new pc.StandardMaterial();
    material.diffuse = new pc.Color().fromString(PALETTE[color]);
    material.specular = new pc.Color(0, 0, 0);
    material.gloss = 0;
    material.shaderChunks.glsl.set('lightDiffuseLambertPS', BANDED_DIFFUSE);
    material.shaderChunksVersion = pc.CHUNKAPI_2_8;
    return material;
  }

  protected boxGeometry(size: Size): pc.Geometry {
    return sharpBox(size);
  }

  /** Inverted hull: a slightly larger dark copy showing only its back faces. */
  protected override decorate(entity: pc.Entity, mesh: pc.Mesh, size: Size, options: ShapeOptions): void {
    const width = outlineWidth(options);
    const outline = this.meshEntity('outline', mesh, this.outline());
    outline.render!.castShadows = false;
    // A grounded hull stops at the surface; its underside then shows as a rim around the base.
    const below = options.grounded ? -GROUND_GAP : width;
    outline.setLocalPosition(0, (width - below) / 2, 0);
    outline.setLocalScale(
      (size[0] + width * 2) / size[0],
      (size[1] + width + below) / size[1],
      (size[2] + width * 2) / size[2],
    );
    entity.addChild(outline);
  }

  private outline(): pc.StandardMaterial {
    if (!this.outlineMaterial) {
      const material = new pc.StandardMaterial();
      material.useLighting = false;
      material.diffuse = new pc.Color(0, 0, 0);
      material.emissive = new pc.Color().fromString(PALETTE.black);
      material.cull = pc.CULLFACE_FRONT;
      material.update();
      this.outlineMaterial = material;
    }
    return this.outlineMaterial;
  }
}
