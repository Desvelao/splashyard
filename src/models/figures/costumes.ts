import type { CostumeId } from '../../characters/CharacterLook';
import type { ColorName, ShapeOptions } from '../../style/VisualStyle';
import { attach, type Figure } from './Figure';

const PLAIN: ShapeOptions = { outline: false };

/**
 * The parts of a costume. The body always has the character's main colour, so
 * that teams stay easy to tell apart. All designs are original.
 */
interface Costume {
  body(figure: Figure): void;
  /** Left out when another hat is chosen. */
  hat(figure: Figure): void;
  /** Left out when another backpack is chosen. */
  back(figure: Figure): void;
}

/** A contrasting colour for details. */
function contrast(main: ColorName, wanted: ColorName, other: ColorName): ColorName {
  return main === wanted ? other : wanted;
}

function belt(figure: Figure, color: ColorName, buckle: ColorName): void {
  const { style } = figure;
  figure.onBody(style.cylinder(0.335, 0.07, color), [0, 0.5, 0], { scale: [1, 1, 0.94] });
  figure.onBody(style.box([0.12, 0.1, 0.04], buckle), [0, 0.5, -0.32]);
}

const astronaut: Costume = {
  body(figure) {
    const { style } = figure;
    figure.buildBody();
    figure.buildLimbs('white', 'grey', 'white', 'grey');
    figure.buildHead();
    figure.onBody(style.cylinder(0.24, 0.08, 'grey'), [0, 0.95, 0]);
    figure.onBody(style.box([0.26, 0.17, 0.08], 'white'), [0, 0.68, -0.31], { turn: [6, 0, 0] });
    (['toyRed', 'toyYellow', 'toyBlue'] as const).forEach((color, i) =>
      figure.onBody(style.sphere(0.028, color, PLAIN), [-0.07 + i * 0.07, 0.7, -0.355]),
    );
  },
  hat(figure) {
    const { style, main } = figure;
    // An open helmet: the face looks out at the front.
    figure.onHead(style.sphere(0.36, 'white'), [0, 0.03, 0.1]);
    for (const side of [-1, 1]) {
      figure.onHead(style.cylinder(0.09, 0.07, main), [side * 0.34, 0.02, 0.08], { turn: [0, 0, 90] });
    }
    figure.onHead(style.cylinder(0.014, 0.18, 'grey', PLAIN), [0.24, 0.38, 0.1], { turn: [0, 0, -18] });
    figure.onHead(style.sphere(0.045, main), [0.27, 0.48, 0.1]);
  },
  back(figure) {
    const { style } = figure;
    figure.onBody(style.box([0.4, 0.44, 0.18], 'white'), [0, 0.72, 0.36]);
    for (const side of [-1, 1]) {
      figure.onBody(style.cylinder(0.07, 0.3, 'grey'), [side * 0.11, 0.7, 0.48]);
      figure.onBody(style.cone(0.06, 0.12, 'toyOrange'), [side * 0.11, 0.5, 0.48]);
    }
  },
};

const pirate: Costume = {
  body(figure) {
    const { style } = figure;
    figure.buildBody();
    figure.buildLimbs('white', 'sand', 'black', 'wood');
    figure.buildHead();
    for (const [y, radius] of [[0.62, 0.352], [0.76, 0.336]] as const) {
      figure.onBody(style.cylinder(radius, 0.055, 'white', PLAIN), [0, y, 0], { scale: [1, 1, 0.93] });
    }
    belt(figure, 'black', 'toyYellow');
    // An eye patch, worn just for fun.
    figure.onHead(style.sphere(0.085, 'black'), [0.115, 0.055, -0.262], { scale: [1, 1, 0.4] });
  },
  hat(figure) {
    const { style, main } = figure;
    const scarf = contrast(main, 'toyRed', 'toyYellow');
    figure.onHead(style.sphere(0.31, scarf), [0, 0.12, 0.09]);
    figure.onHead(style.cylinder(0.42, 0.05, 'black'), [0, 0.24, 0.02], { scale: [1, 1, 0.75] });
    figure.onHead(style.sphere(0.27, 'black'), [0, 0.27, 0.02], { scale: [1.15, 0.75, 0.8] });
    figure.onHead(style.sphere(0.07, 'white'), [0, 0.36, -0.17], { scale: [1, 1, 0.5] });
    figure.onHead(style.sphere(0.06, 'white', PLAIN), [0, 0.29, -0.195], { scale: [0.7, 0.6, 0.4] });
  },
  back() {},
};

const dinosaur: Costume = {
  body(figure) {
    const { style, main } = figure;
    figure.buildBody();
    figure.buildLimbs(main, main, main, main);
    figure.buildHead();
    figure.onBody(style.sphere(0.27, 'sand', PLAIN), [0, 0.61, -0.12], { scale: [0.9, 1.1, 0.85] });
    for (const leg of figure.legs) {
      for (const x of [-0.06, 0, 0.06]) attach(leg, style.cone(0.03, 0.07, 'white', PLAIN), [x, -0.3, -0.21], { turn: [-90, 0, 0] });
    }
    figure.hangTailAt([0, 0.5, 0.22], 'tail');
    figure.onTail(style.cone(0.17, 0.6, main), [0, -0.02, 0.24], { turn: [80, 0, 0] });
  },
  hat(figure) {
    const { style, main } = figure;
    const spikes = contrast(main, 'toyYellow', 'toyOrange');
    // A hood with a snout above the face.
    figure.onHead(style.sphere(0.35, main), [0, 0.04, 0.09]);
    figure.onHead(style.sphere(0.2, main), [0, 0.27, -0.2], { scale: [1.15, 0.65, 1.2] });
    for (const side of [-1, 1]) {
      figure.onHead(style.sphere(0.022, 'black', PLAIN), [side * 0.07, 0.32, -0.42]);
      figure.onHead(style.cone(0.025, 0.06, 'white', PLAIN), [side * 0.11, 0.15, -0.36], { turn: [180, 0, 0] });
      figure.onHead(style.sphere(0.075, 'white'), [side * 0.14, 0.39, -0.05]);
      figure.onHead(style.sphere(0.035, 'black', PLAIN), [side * 0.145, 0.4, -0.115]);
    }
    for (const [y, z, tilt] of [[0.42, 0.14, 15], [0.29, 0.36, 60], [0.08, 0.46, 90]] as const) {
      figure.onHead(style.cone(0.085, 0.17, spikes), [0, y, z], { turn: [tilt, 0, 0] });
    }
  },
  back(figure) {
    const { style, main } = figure;
    const spikes = contrast(main, 'toyYellow', 'toyOrange');
    for (const y of [0.84, 0.66]) figure.onBody(style.cone(0.085, 0.17, spikes), [0, y, 0.36], { turn: [90, 0, 0] });
  },
};

const robot: Costume = {
  body(figure) {
    const { style, main } = figure;
    figure.onBody(style.box([0.58, 0.54, 0.46], main), [0, 0.66, 0]);
    figure.buildLimbs('grey', main, 'grey', main);
    figure.onBody(style.cylinder(0.12, 0.1, 'grey'), [0, 0.96, 0]);
    figure.onBody(style.box([0.36, 0.28, 0.04], 'grey'), [0, 0.68, -0.235]);
    (['toyRed', 'toyYellow', 'toyGreen'] as const).forEach((color, i) =>
      figure.onBody(style.cylinder(0.035, 0.03, color, PLAIN), [-0.1 + i * 0.1, 0.75, -0.26], { turn: [90, 0, 0] }),
    );
    figure.onBody(style.box([0.26, 0.05, 0.02], 'water', PLAIN), [0, 0.62, -0.262]);
    // A square head with a screen for a face.
    figure.onHead(style.box([0.58, 0.48, 0.46], 'grey'), [0, 0.01, 0]);
    figure.onHead(style.box([0.48, 0.34, 0.03], 'black', PLAIN), [0, 0, -0.235]);
    figure.buildFace('water');
    for (const side of [-1, 1]) {
      figure.onHead(style.cylinder(0.09, 0.08, main), [side * 0.32, 0, 0], { turn: [0, 0, 90] });
    }
  },
  hat(figure) {
    const { style } = figure;
    figure.onHead(style.cylinder(0.02, 0.2, 'grey'), [0, 0.34, 0]);
    figure.onHead(style.sphere(0.07, 'toyRed'), [0, 0.47, 0]);
  },
  back(figure) {
    const { style } = figure;
    // A big wind-up key.
    figure.onBody(style.cylinder(0.035, 0.18, 'toyYellow'), [0, 0.7, 0.3], { turn: [90, 0, 0] });
    for (const side of [-1, 1]) {
      figure.onBody(style.cylinder(0.1, 0.05, 'toyYellow'), [side * 0.1, 0.7, 0.4], { turn: [90, 0, 0] });
    }
  },
};

const superhero: Costume = {
  body(figure) {
    const { style, main } = figure;
    const accent = contrast(main, 'toyYellow', 'toyRed');
    figure.buildBody();
    figure.buildLimbs(main, accent, main, accent);
    figure.buildHead();
    belt(figure, accent, 'white');
    // A drop of water as the emblem.
    figure.onBody(style.cylinder(0.12, 0.03, 'white'), [0, 0.74, -0.3], { turn: [82, 0, 0] });
    figure.onBody(style.sphere(0.055, 'water', PLAIN), [0, 0.725, -0.32], { scale: [1, 1, 0.5] });
    figure.onBody(style.cone(0.045, 0.09, 'water', PLAIN), [0, 0.785, -0.312], { scale: [1, 1, 0.5] });
    for (const side of [-1, 1]) {
      figure.onHead(style.sphere(0.1, accent), [side * 0.11, 0.05, -0.215], { scale: [1.2, 0.95, 0.6] });
    }
  },
  hat(figure) {
    const { style } = figure;
    // Hair with a bold curl.
    figure.onHead(style.sphere(0.315, 'wood'), [0, 0.07, 0.06]);
    figure.onHead(style.sphere(0.11, 'wood'), [0.07, 0.29, -0.17], { scale: [1.4, 0.8, 1] });
    figure.onHead(style.sphere(0.07, 'wood'), [-0.1, 0.28, -0.18]);
  },
  back(figure) {
    const { style, main } = figure;
    const cape = contrast(main, 'toyRed', 'toyBlue');
    figure.hangTailAt([0, 0.92, 0.24], 'cape');
    figure.onTail(style.box([0.5, 0.36, 0.035], cape), [0, -0.17, 0.02]);
    figure.onTail(style.box([0.62, 0.34, 0.035], cape), [0, -0.46, 0.05], { turn: [-6, 0, 0] });
  },
};

const explorer: Costume = {
  body(figure) {
    const { style, main } = figure;
    figure.buildBody();
    figure.buildLimbs(main, 'sand', 'wood', 'black');
    figure.buildHead();
    belt(figure, 'wood', 'toyYellow');
    figure.onBody(style.cylinder(0.25, 0.09, contrast(main, 'toyRed', 'toyYellow')), [0, 0.93, 0]);
    for (const side of [-1, 1]) {
      figure.onBody(style.box([0.14, 0.13, 0.04], 'sand'), [side * 0.15, 0.74, -0.275], { turn: [6, side * -22, 0] });
      figure.onBody(style.cylinder(0.05, 0.12, 'black'), [side * 0.055, 0.62, -0.36], { turn: [90, 0, 0] });
    }
  },
  hat(figure) {
    const { style, main } = figure;
    figure.onHead(style.cylinder(0.46, 0.04, 'sand'), [0, 0.17, 0.02], { turn: [-4, 0, 0] });
    figure.onHead(style.sphere(0.29, 'sand'), [0, 0.2, 0.02], { scale: [1, 0.85, 1] });
    figure.onHead(style.cylinder(0.293, 0.06, main), [0, 0.22, 0.02]);
  },
  back(figure) {
    const { style } = figure;
    figure.onBody(style.box([0.44, 0.44, 0.24], 'wood'), [0, 0.68, 0.4]);
    figure.onBody(style.box([0.3, 0.18, 0.08], 'sand'), [0, 0.6, 0.54]);
    figure.onBody(style.cylinder(0.09, 0.56, 'toyBlue'), [0, 0.98, 0.4], { turn: [0, 0, 90] });
  },
};

const cat: Costume = {
  body(figure) {
    const { style, main } = figure;
    const paws = contrast(main, 'white', 'grey');
    figure.buildBody();
    figure.buildLimbs(main, paws, main, paws);
    figure.buildHead();
    figure.onBody(style.sphere(0.24, paws, PLAIN), [0, 0.62, -0.13], { scale: [0.9, 1.1, 0.85] });
    figure.onBody(style.cylinder(0.24, 0.06, contrast(main, 'toyRed', 'toyBlue')), [0, 0.94, 0]);
    figure.onBody(style.sphere(0.055, 'toyYellow'), [0, 0.88, -0.27]);
    figure.onHead(style.sphere(0.035, 'pink'), [0, -0.015, -0.3], { scale: [1.2, 0.8, 0.8] });
    for (const side of [-1, 1]) {
      for (const tilt of [-10, 12]) {
        const whisker = style.box([0.17, 0.012, 0.012], 'black', PLAIN);
        figure.onHead(whisker, [side * 0.24, -0.03 - tilt * 0.0015, -0.235], { turn: [0, side * 25, side * tilt] });
      }
    }
    // A curled tail.
    figure.hangTailAt([0, 0.46, 0.28], 'tail');
    for (const [y, z, size] of [[0, 0.06, 0.07], [0.04, 0.17, 0.07], [0.13, 0.25, 0.07], [0.24, 0.27, 0.075]] as const) {
      figure.onTail(style.sphere(size, main), [0, y, z]);
    }
    figure.onTail(style.sphere(0.08, paws), [0, 0.35, 0.24]);
  },
  hat(figure) {
    const { style, main } = figure;
    figure.onHead(style.sphere(0.335, main), [0, 0.05, 0.07]);
    for (const side of [-1, 1]) {
      figure.onHead(style.cone(0.12, 0.24, main), [side * 0.2, 0.36, 0.04], { turn: [0, 0, side * -22] });
      figure.onHead(style.cone(0.07, 0.15, 'pink', PLAIN), [side * 0.197, 0.35, -0.035], { turn: [0, 0, side * -22] });
    }
  },
  back() {},
};

export const COSTUME_MODELS: Record<CostumeId, Costume> = {
  astronaut,
  pirate,
  dinosaur,
  robot,
  superhero,
  explorer,
  cat,
};
