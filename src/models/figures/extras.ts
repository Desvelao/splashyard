import type { BackpackId, ExtraId, HatId } from '../../characters/CharacterLook';
import type { ShapeOptions } from '../../style/VisualStyle';
import type { Figure } from './Figure';

const PLAIN: ShapeOptions = { outline: false };

type Builder = (figure: Figure) => void;

/** Hats that go with any costume. */
export const HAT_MODELS: Record<Exclude<HatId, 'costume'>, Builder> = {
  none() {},
  party(figure) {
    const { style } = figure;
    figure.onHead(style.cone(0.2, 0.4, 'toyPurple'), [0, 0.44, 0]);
    for (const [x, y, z] of [[0, 0.33, -0.17], [0.1, 0.43, -0.09], [-0.09, 0.48, -0.07]] as const) {
      figure.onHead(style.sphere(0.03, 'toyYellow', PLAIN), [x, y, z]);
    }
    figure.onHead(style.sphere(0.06, 'white'), [0, 0.65, 0]);
  },
  crown(figure) {
    const { style } = figure;
    figure.onHead(style.cylinder(0.22, 0.13, 'toyYellow'), [0, 0.31, 0]);
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3;
      const [x, z] = [Math.sin(angle) * 0.18, -Math.cos(angle) * 0.18];
      figure.onHead(style.cone(0.06, 0.14, 'toyYellow'), [x, 0.43, z]);
      figure.onHead(style.sphere(0.03, i % 2 === 0 ? 'toyRed' : 'toyBlue', PLAIN), [x * 1.24, 0.31, z * 1.24]);
    }
  },
  propeller(figure) {
    const { style } = figure;
    figure.onHead(style.sphere(0.32, 'toyRed'), [0, 0.09, 0.02], { scale: [1, 0.95, 1] });
    figure.onHead(style.cylinder(0.2, 0.03, 'toyBlue'), [0, 0.15, -0.26], { scale: [1.1, 1, 0.9] });
    figure.onHead(style.cylinder(0.018, 0.12, 'grey'), [0, 0.44, 0.02]);
    for (const side of [-1, 1]) {
      const blade = style.box([0.26, 0.025, 0.09], side < 0 ? 'toyYellow' : 'toyGreen');
      figure.onHead(blade, [side * 0.14, 0.5, 0.02], { turn: [side * 14, 0, 0] });
    }
  },
  flower(figure) {
    const { style } = figure;
    figure.onHead(style.cylinder(0.018, 0.2, 'toyGreen'), [0, 0.38, 0]);
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3;
      figure.onHead(style.sphere(0.075, 'pink'), [Math.sin(angle) * 0.1, 0.52 + Math.cos(angle) * 0.1, 0], {
        scale: [1, 1, 0.5],
      });
    }
    figure.onHead(style.sphere(0.065, 'toyYellow'), [0, 0.52, -0.02]);
  },
  beanie(figure) {
    const { style } = figure;
    figure.onHead(style.sphere(0.32, 'toyBlue'), [0, 0.09, 0.03], { scale: [1, 1, 1] });
    figure.onHead(style.cylinder(0.315, 0.09, 'white'), [0, 0.15, 0.02]);
    figure.onHead(style.sphere(0.09, 'white'), [0, 0.44, 0.03]);
  },
  headphones(figure) {
    const { style } = figure;
    // The band is a row of short pieces over the top of the head.
    for (let i = -3; i <= 3; i++) {
      const angle = (i * Math.PI) / 7;
      figure.onHead(style.box([0.17, 0.04, 0.08], 'toyPurple'), [Math.sin(angle) * 0.34, Math.cos(angle) * 0.34, 0], {
        turn: [0, 0, (-angle * 180) / Math.PI],
      });
    }
    for (const side of [-1, 1]) {
      figure.onHead(style.cylinder(0.12, 0.09, 'toyYellow'), [side * 0.32, 0, 0], { turn: [0, 0, 90] });
    }
  },
  wizard(figure) {
    const { style } = figure;
    figure.onHead(style.cylinder(0.43, 0.04, 'toyPurple'), [0, 0.2, 0.02]);
    figure.onHead(style.cone(0.27, 0.6, 'toyPurple'), [0, 0.5, 0.02]);
    figure.onHead(style.cylinder(0.275, 0.07, 'toyYellow'), [0, 0.25, 0.02]);
    for (const [x, y, z] of [[0.05, 0.42, -0.17], [-0.06, 0.55, -0.11]] as const) {
      figure.onHead(style.sphere(0.035, 'toyYellow', PLAIN), [x, y, z]);
    }
  },
  chef(figure) {
    const { style } = figure;
    figure.onHead(style.cylinder(0.25, 0.24, 'white'), [0, 0.32, 0]);
    for (let i = 0; i < 5; i++) {
      const angle = (i * Math.PI * 2) / 5;
      figure.onHead(style.sphere(0.15, 'white'), [Math.sin(angle) * 0.16, 0.5, -Math.cos(angle) * 0.16]);
    }
  },
  star(figure) {
    const { style } = figure;
    figure.onHead(style.cylinder(0.018, 0.16, 'grey'), [0, 0.36, 0]);
    figure.onHead(style.sphere(0.1, 'toyYellow'), [0, 0.6, 0], { scale: [1, 1, 0.6] });
    for (let i = 0; i < 5; i++) {
      const angle = (i * Math.PI * 2) / 5;
      figure.onHead(style.cone(0.07, 0.17, 'toyYellow'), [Math.sin(angle) * 0.13, 0.6 + Math.cos(angle) * 0.13, 0], {
        scale: [1, 1, 0.6],
        turn: [0, 0, (-angle * 180) / Math.PI],
      });
    }
  },
};

/** Things to wear on the back, with any costume. */
export const BACKPACK_MODELS: Record<Exclude<BackpackId, 'costume'>, Builder> = {
  none() {},
  tank(figure) {
    const { style } = figure;
    for (const side of [-1, 1]) {
      figure.onBody(style.cylinder(0.12, 0.4, 'water'), [side * 0.13, 0.72, 0.4]);
      figure.onBody(style.sphere(0.12, 'toyYellow'), [side * 0.13, 0.93, 0.4], { scale: [1, 0.6, 1] });
    }
    figure.onBody(style.box([0.5, 0.07, 0.28], 'toyYellow'), [0, 0.52, 0.38]);
  },
  wings(figure) {
    const { style } = figure;
    figure.hangTailAt([0, 0.78, 0.36], 'wings');
    for (const side of [-1, 1]) {
      figure.onTail(style.sphere(0.24, 'pink'), [side * 0.28, 0.14, 0], { scale: [1.15, 0.85, 0.12], turn: [0, 0, side * 30] });
      figure.onTail(style.sphere(0.17, 'toyPurple'), [side * 0.22, -0.17, 0], { scale: [1.1, 0.85, 0.14], turn: [0, 0, side * -25] });
      figure.onTail(style.sphere(0.08, 'toyYellow', PLAIN), [side * 0.32, 0.17, 0], { scale: [1, 1, 0.45] });
    }
  },
  balloon(figure) {
    const { style } = figure;
    figure.onBody(style.box([0.12, 0.12, 0.08], 'wood'), [0, 0.76, 0.33]);
    figure.onBody(style.cylinder(0.01, 0.95, 'white', PLAIN), [0, 1.26, 0.36]);
    figure.onBody(style.sphere(0.2, 'toyRed'), [0, 1.9, 0.36], { scale: [1, 1.2, 1] });
    figure.onBody(style.cone(0.05, 0.08, 'toyRed'), [0, 1.65, 0.36]);
  },
  kite(figure) {
    const { style } = figure;
    // A square standing on its corner, in two colours.
    figure.onBody(style.box([0.5, 0.5, 0.03], 'toyRed'), [0, 0.95, 0.38], { turn: [0, 0, 45] });
    figure.onBody(style.box([0.26, 0.26, 0.05], 'toyYellow'), [0, 0.95, 0.39], { turn: [0, 0, 45] });
    (['toyBlue', 'toyGreen', 'toyBlue'] as const).forEach((color, i) =>
      figure.onBody(style.box([0.16, 0.05, 0.03], color), [i % 2 ? 0.04 : -0.04, 0.52 - i * 0.11, 0.42], {
        turn: [0, 0, i % 2 ? 20 : -20],
      }),
    );
  },
  rocket(figure) {
    const { style } = figure;
    figure.onBody(style.cylinder(0.14, 0.5, 'white'), [0, 0.76, 0.42]);
    figure.onBody(style.cone(0.15, 0.22, 'toyRed'), [0, 1.12, 0.42]);
    figure.onBody(style.sphere(0.06, 'toyBlue'), [0, 0.86, 0.55], { scale: [1, 1, 0.4] });
    for (const side of [-1, 1]) {
      figure.onBody(style.box([0.14, 0.18, 0.04], 'toyRed'), [side * 0.18, 0.56, 0.42], { turn: [0, 0, side * 20] });
    }
    figure.onBody(style.cone(0.1, 0.2, 'toyOrange'), [0, 0.42, 0.42], { turn: [180, 0, 0] });
  },
  shell(figure) {
    const { style } = figure;
    figure.onBody(style.sphere(0.36, 'toyGreen'), [0, 0.7, 0.26], { scale: [1, 1.1, 0.7] });
    for (const [x, y] of [[0, 0.7], [-0.17, 0.85], [0.17, 0.85], [-0.17, 0.55], [0.17, 0.55]] as const) {
      const depth = x === 0 ? 0.5 : 0.44;
      figure.onBody(style.sphere(0.085, 'toyYellow', PLAIN), [x, y, depth], { scale: [1, 1, 0.4] });
    }
  },
  brush(figure) {
    const { style } = figure;
    // Carried across the back, like a sword in a tale.
    const turn = [0, 0, -35] as const;
    const along = (distance: number): [number, number, number] => [distance * 0.574, 0.72 + distance * 0.819, 0.38];
    figure.onBody(style.cylinder(0.035, 0.75, 'wood'), along(-0.05), { turn });
    figure.onBody(style.cylinder(0.07, 0.12, 'grey'), along(0.38), { turn });
    figure.onBody(style.sphere(0.1, 'toyPurple'), along(0.52), { scale: [0.8, 1.4, 0.8], turn });
  },
};

/** Small things that go with every costume and hat. */
export const EXTRA_MODELS: Record<ExtraId, Builder> = {
  none() {},
  glasses(figure) {
    const { style } = figure;
    for (const side of [-1, 1]) {
      figure.onHead(style.cylinder(0.095, 0.025, 'toyYellow'), [side * 0.115, 0.05, -0.325], { turn: [90, 0, 0] });
      figure.onHead(style.cylinder(0.072, 0.03, 'black', PLAIN), [side * 0.115, 0.05, -0.33], { turn: [90, 0, 0] });
      figure.onHead(style.box([0.02, 0.025, 0.3], 'toyYellow', PLAIN), [side * 0.25, 0.06, -0.19], { turn: [0, side * -14, 0] });
    }
    figure.onHead(style.box([0.06, 0.025, 0.025], 'toyYellow', PLAIN), [0, 0.06, -0.33]);
  },
  scarf(figure) {
    const { style } = figure;
    figure.onBody(style.cylinder(0.27, 0.1, 'toyRed'), [0, 0.93, 0]);
    figure.onBody(style.box([0.12, 0.3, 0.05], 'toyRed'), [0.13, 0.76, -0.33], { turn: [8, 0, 8] });
    figure.onBody(style.box([0.125, 0.06, 0.055], 'white', PLAIN), [0.11, 0.66, -0.345], { turn: [8, 0, 8] });
  },
  bowtie(figure) {
    const { style } = figure;
    for (const side of [-1, 1]) {
      figure.onBody(style.cone(0.085, 0.14, 'toyPurple'), [side * 0.075, 0.87, -0.33], {
        scale: [1, 1, 0.5],
        turn: [0, 0, side * 90],
      });
    }
    figure.onBody(style.sphere(0.045, 'toyYellow'), [0, 0.87, -0.345]);
  },
};
