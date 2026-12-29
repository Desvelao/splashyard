import * as pc from 'playcanvas';
import { BaseStyle } from './BaseStyle';
import { roundedBox } from './roundedBox';
import type { ColorName, SceneLighting, Size, SkyColors, SkyMood } from './VisualStyle';

const PALETTE: Record<ColorName, string> = {
  grass: '#6fcf5a',
  sand: '#f6d58e',
  wood: '#d99a5b',
  toyRed: '#ff5a5f',
  toyBlue: '#3d9bff',
  toyYellow: '#ffd23f',
  toyGreen: '#35c98a',
  toyOrange: '#ff9440',
  toyPurple: '#a77bff',
  pink: '#ff9dc9',
  grey: '#b6c0d0',
  white: '#ffffff',
  black: '#2a2a3a',
  water: '#4fd6ff',
  bubble: '#c4efff',
  chocolate: '#7d4a2e',
  mint: '#a8e8cb',
};

const SKIES: Record<SkyMood, SkyColors> = {
  noon: { top: '#6cbcf7', horizon: '#d3f0ff', sun: '#fff8dc' },
  evening: { top: '#82b0f2', horizon: '#ffdcd6', sun: '#fff1c4' },
  indoor: { top: '#fdebd0', horizon: '#fff1dc', sun: '#ffffff' },
  space: { top: '#33277a', horizon: '#8a72d8', sun: '#ffffff' },
};

type Rgb = readonly [r: number, g: number, b: number];
const LIGHTS: Record<SkyMood, { ambient: Rgb; sun: Rgb; intensity: number }> = {
  noon: { ambient: [0.55, 0.58, 0.68], sun: [1, 0.95, 0.86], intensity: 1.1 },
  evening: { ambient: [0.55, 0.52, 0.64], sun: [1, 0.84, 0.62], intensity: 1.1 },
  indoor: { ambient: [0.68, 0.65, 0.67], sun: [1, 0.96, 0.9], intensity: 0.75 },
  space: { ambient: [0.6, 0.58, 0.76], sun: [1, 0.97, 1], intensity: 1 },
};

const MATTE: ReadonlySet<ColorName> = new Set(['grass', 'sand', 'wood', 'mint']);

/** Glossy moulded plastic: rounded edges, soft shadows, highlights. */
export class SoftToyStyle extends BaseStyle {
  readonly id = 'toy';

  setupScene(app: pc.AppBase, root: pc.Entity, camera: pc.Entity, lighting: SceneLighting): pc.LightComponent {
    const light = LIGHTS[lighting.mood];
    this.setupHorizon(app, camera, lighting.mood);
    camera.camera!.toneMapping = pc.TONEMAP_NEUTRAL;
    app.scene.ambientLight = new pc.Color(...light.ambient);

    const sun = new pc.Entity('sun');
    sun.addComponent('light', {
      type: 'directional',
      color: new pc.Color(...light.sun),
      intensity: light.intensity,
      castShadows: true,
      shadowType: pc.SHADOW_PCF5_32F,
      shadowResolution: 2048,
      shadowDistance: 40,
      shadowBias: 0.2,
      normalOffsetBias: 0.05,
    });
    sun.setEulerAngles(...lighting.sunAngles);
    root.addChild(sun);

    // A weak light from the other side keeps shaded faces colourful.
    const fill = new pc.Entity('fill');
    fill.addComponent('light', {
      type: 'directional',
      color: new pc.Color(0.7, 0.8, 1),
      intensity: 0.35,
    });
    fill.setEulerAngles(35, -140, 0);
    root.addChild(fill);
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
    material.useMetalness = true;
    material.metalness = 0;
    material.gloss = MATTE.has(color) ? 0.2 : 0.72;
    if (color === 'bubble') {
      material.opacity = 0.45;
      material.blendType = pc.BLEND_NORMAL;
      material.depthWrite = false;
    }
    return material;
  }

  protected boxGeometry(size: Size): pc.Geometry {
    const data = roundedBox(size, Math.min(0.12, Math.min(...size) * 0.3));
    const geometry = new pc.Geometry();
    geometry.positions = data.positions;
    geometry.normals = data.normals;
    geometry.indices = data.indices;
    return geometry;
  }
}
