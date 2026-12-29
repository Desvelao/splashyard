import type * as pc from 'playcanvas';
import { CelShadedStyle } from './celShaded';
import { SoftToyStyle } from './softToy';
import type { StyleId, VisualStyle } from './VisualStyle';

const STYLES: Record<StyleId, new (device: pc.GraphicsDevice) => VisualStyle> = {
  toy: SoftToyStyle,
  cel: CelShadedStyle,
};

export function createStyle(id: StyleId, device: pc.GraphicsDevice): VisualStyle {
  return new STYLES[id](device);
}
