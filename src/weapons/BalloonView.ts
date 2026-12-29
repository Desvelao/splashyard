import type * as pc from 'playcanvas';
import type { ColorName, VisualStyle } from '../style/VisualStyle';
import { NEXT_BALLOON, roundColor } from './balloonMotion';
import { BALLOON_FETCHED, type ReloadMotion } from './reloadMotion';
import type { Weapon } from './Weapon';

/** Parts shrink to this size instead of being switched off with every throw. */
const HIDDEN = 0.0001;
/** Colours in the model. Shapes are named after them. */
const SKIN: ColorName = 'toyRed';
const DOTS: ColorName = 'toyYellow';

/** Shows the balloon that is thrown next, and the spare ones. */
export class BalloonView {
  private readonly balloon: pc.Entity;
  private readonly skin: readonly pc.Entity[];
  private readonly dots: readonly pc.Entity[];
  /** The first is thrown last. */
  private readonly spares: ReadonlyArray<{ entity: pc.Entity; skin: readonly pc.Entity[] }>;
  private shown: ColorName = SKIN;

  constructor(
    model: pc.Entity,
    private readonly style: VisualStyle,
  ) {
    this.balloon = model.findByName('balloon') as pc.Entity;
    this.skin = shapes(this.balloon, SKIN);
    this.dots = shapes(this.balloon, DOTS);
    const spares = model.find((node) => node.name.startsWith('bunch-')) as pc.Entity[];
    this.spares = spares.map((entity) => ({ entity, skin: shapes(entity, SKIN) }));
  }

  /** Call after the parts have been placed for the refill. */
  render({ ammo, config, isReloading, reloadProgress }: Weapon, sinceShot: number, { filled }: ReloadMotion): void {
    const fetched = isReloading && reloadProgress >= BALLOON_FETCHED;
    const thrown = sinceShot < NEXT_BALLOON;
    if (thrown || (ammo === 0 && !fetched)) this.balloon.setLocalScale(HIDDEN, HIDDEN, HIDDEN);
    this.paint(roundColor(config, fetched ? config.ammoCapacity : Math.max(1, ammo)) ?? SKIN);

    // The next one is taken from the bunch while the hand is out of view.
    const left = ammo - (thrown ? 0 : 1);
    this.spares.forEach(({ entity, skin }, i) => {
      const size = Math.max(HIDDEN, i < left ? 1 : isReloading ? (filled[entity.name] ?? 0) : 0);
      entity.setLocalScale(size, size, size);
      recolor(skin, this.style, roundColor(config, i + 1) ?? SKIN);
    });
  }

  private paint(color: ColorName): void {
    if (color === this.shown) return;
    this.shown = color;
    recolor(this.skin, this.style, color);
    recolor(this.dots, this.style, color === DOTS ? SKIN : DOTS);
  }
}

function shapes(part: pc.Entity, color: ColorName): pc.Entity[] {
  return part.find((node) => node.name === color) as pc.Entity[];
}

function recolor(entities: readonly pc.Entity[], style: VisualStyle, color: ColorName): void {
  const material = style.material(color);
  for (const { render } of entities) {
    const [instance] = render!.meshInstances;
    if (instance!.material !== material) instance!.material = material;
  }
}
