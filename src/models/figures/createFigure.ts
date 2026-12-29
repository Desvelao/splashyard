import type { CharacterLook } from '../../characters/CharacterLook';
import type { ColorName, VisualStyle } from '../../style/VisualStyle';
import { COSTUME_MODELS } from './costumes';
import { BACKPACK_MODELS, EXTRA_MODELS, HAT_MODELS } from './extras';
import { Figure } from './Figure';

/** Builds a character. `mainColor` replaces the chosen colour, e.g. by a team colour. */
export function createFigure(style: VisualStyle, look: CharacterLook, mainColor: ColorName = look.color): Figure {
  const figure = new Figure(style, mainColor);
  const costume = COSTUME_MODELS[look.costume];
  costume.body(figure);
  if (look.hat === 'costume') costume.hat(figure);
  else HAT_MODELS[look.hat](figure);
  if (look.backpack === 'costume') costume.back(figure);
  else BACKPACK_MODELS[look.backpack](figure);
  EXTRA_MODELS[look.extra](figure);
  return figure;
}
