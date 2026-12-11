/**
 * Felt-tip and highlighter drawings, as SVG markup.
 *
 * Every drawing has two layers. `ink` is the black marker outline: shapes
 * with class "p" are filled with paper so they hide what is behind them, and
 * shapes with class "k" are filled solid. `wash` is the highlighter: flat
 * colour that is drawn offset from the outline and multiplied over it, so it
 * spills past the lines the way a real highlighter does.
 */
import type { FishId } from '../game/rules';

export const INK = '#18181B';
export const PAPER = '#FCFCFA';

export const COLOUR = {
  waterLight: '#BDEBFA',
  waterDark: '#8FDBF3',
  yellow: '#FFE94D',
  pink: '#FF4FA0',
  pinkSoft: '#FF8CC0',
  orange: '#FFB45C',
  dock: '#FFC772',
  dockLight: '#FFD48F',
  dockDark: '#FFC060',
  minnow: '#A8EBC8',
} as const;

export interface Drawing {
  readonly ink: string;
  readonly wash: string;
}

/** Marker line width in screen units. */
export const STROKE = 2.6;
/** How far the highlighter sits from the outline: right and down. */
export const WASH_OFFSET = { x: 3, y: 2 } as const;

export interface SketchOptions {
  /** SVG transform that places the drawing. */
  readonly at?: string;
  /** Scale used in `at`, so the marker line keeps its width. */
  readonly scale?: number;
  readonly filter?: string;
  readonly stroke?: number;
}

/** Lay a drawing down: wobbly ink first, highlighter multiplied on top. */
export function sketch(drawing: Drawing, options: SketchOptions = {}): string {
  const { at = '', scale = 1, filter = 'wob', stroke = STROKE } = options;
  const transform = at ? ` transform="${at}"` : '';
  const width = round(stroke / scale);
  // An empty filter name leaves the line steady, for things that move.
  const wobble = filter ? ` filter="url(#${filter})"` : '';
  const ink = `<g class="ink"${wobble}><g${transform} stroke-width="${width}">${drawing.ink}</g></g>`;
  if (!drawing.wash) return ink;
  const wash = `<g class="wash" transform="translate(${WASH_OFFSET.x} ${WASH_OFFSET.y})"><g${transform}>${drawing.wash}</g></g>`;
  return ink + wash;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/* ------------------------------------------------------------------ */
/* The cat                                                             */
/* ------------------------------------------------------------------ */

/**
 * - `stand`: both paws rest on the chest.
 * - `fish`: the right arm holds the rod.
 * - `alert`: as `fish`, with ears up and wide eyes for a bite.
 * - `fight`: as `fish`, with a set brow: a fish is on the line.
 * - `strain`: as `fight`, ears up and eyes screwed shut while the fish pulls.
 * - `caught`: the right arm lifts the catch.
 *
 * The two "u" marks on the chest are the cat's paws. An arm that is reaching
 * out has taken its paw with it, so only the other paw stays on the chest.
 */
export type CatPose = 'stand' | 'fish' | 'alert' | 'fight' | 'strain' | 'caught';

/** Every pose, for code and tests that must cover them all. */
export const CAT_POSES: readonly CatPose[] = [
  'stand',
  'fish',
  'alert',
  'fight',
  'strain',
  'caught',
];

export const CAT = {
  tail: 'M-22,-36 C-46,-34 -50,-72 -40,-96 C-38,-102 -30,-102 -31,-94 C-38,-74 -36,-48 -18,-44',
  legLeft: 'M-16,-27 V-3 H-7 V-23',
  legRight: 'M7,-23 V-3 H16 V-27',
  earLeft: 'M-13,-105 L-16,-124 L-4,-111',
  earRight: 'M4,-111 L16,-124 L13,-105',
  earLeftAlert: 'M-13,-105 L-17,-131 L-4,-111',
  earRightAlert: 'M4,-111 L17,-131 L13,-105',
  nose: 'M-2,-91 L2,-91 L0,-88 Z',
  happyEyes: 'M-10,-96 q3.5,-5 7,0 M3,-96 q3.5,-5 7,0',
  brows: 'M-11,-103.5 l7,2.5 M11,-103.5 l-7,2.5',
  shutEyes: 'M-10,-100 l6,3 l-6,3 M10,-100 l-6,3 l6,3',
  sweat: 'M-24,-112 q-4,5 0,7 q4,-2 0,-7 Z',
  mouth: 'M-5,-86 q2.5,3 5,0 q2.5,3 5,0',
  pawLeft: 'M-16,-63 q5.5,11 11,0',
  pawRight: 'M5,-63 q5.5,11 11,0',
  rodArm: 'M21,-68 Q32,-71 42,-68 C50,-67 50,-58 42,-57 Q34,-56 26,-56',
  raisedArm: 'M12,-75 Q20,-92 27,-104 C32,-112 43,-106 39,-98 Q32,-82 24,-63',
} as const;

/** The cat is drawn at this scale in the scene. */
export const CAT_SCALE = 0.85;

/** Where the rod sits in the cat's paw, in the cat's own coordinates. */
export const ROD_GRIP = { x: 44, y: -62 } as const;

/** Where a caught fish is held, in the cat's own coordinates. */
const HELD: Readonly<Record<FishId, { x: number; y: number; scale: number }>> = {
  minnow: { x: 41, y: -117, scale: 1.05 },
  buttonfish: { x: 50, y: -135, scale: 0.72 },
};

/** How much bigger the biggest fish of a kind is drawn than the smallest. */
const HELD_GROWTH = 0.4;

/**
 * The cat, with its feet at (0, 0) and the centre of its head at (0, -95).
 * `heldSize` runs from 0 for the smallest fish of its kind to 1 for the
 * biggest, and makes the fish in the raised paw a little smaller or bigger.
 */
export function cat(pose: CatPose, held: FishId | null = null, heldSize = 0.5): Drawing {
  const alert = pose === 'alert' || pose === 'strain';
  const armOut = pose !== 'stand';
  const ink: string[] = [
    `<path class="p" data-part="tail" d="${CAT.tail}"/>`,
    `<path class="p" d="${CAT.legLeft}"/>`,
    `<path class="p" d="${CAT.legRight}"/>`,
    `<ellipse class="p" cx="-12" cy="-2" rx="7" ry="3.2"/>`,
    `<ellipse class="p" cx="12" cy="-2" rx="7" ry="3.2"/>`,
    `<ellipse class="p" data-part="body" cx="0" cy="-50" rx="27" ry="28"/>`,
    `<path class="p" d="${alert ? CAT.earLeftAlert : CAT.earLeft}"/>`,
    `<path class="p" d="${alert ? CAT.earRightAlert : CAT.earRight}"/>`,
    `<circle class="p" data-part="head" cx="0" cy="-95" r="17"/>`,
    `<path class="k" d="${CAT.nose}"/>`,
  ];
  if (pose === 'caught') {
    ink.push(`<path d="${CAT.happyEyes}"/>`);
  } else if (pose === 'strain') {
    ink.push(`<path data-part="eyes-shut" d="${CAT.shutEyes}"/>`);
    ink.push(`<path class="p" d="${CAT.sweat}"/>`);
  } else {
    const r = alert ? 2.8 : 1.9;
    ink.push(`<circle class="k" cx="-6" cy="-97" r="${r}"/>`);
    ink.push(`<circle class="k" cx="6" cy="-97" r="${r}"/>`);
    if (pose === 'fight') ink.push(`<path data-part="brows" d="${CAT.brows}"/>`);
  }
  ink.push(`<path d="${CAT.mouth}"/>`);
  // One paw per arm: the paw of an arm that is out is not on the chest.
  ink.push(`<path data-part="paw-left" d="${CAT.pawLeft}"/>`);
  if (!armOut) ink.push(`<path data-part="paw-right" d="${CAT.pawRight}"/>`);

  const wash: string[] = [
    `<path d="M-12,-108 L-14.5,-120 L-6,-112 Z" fill="${COLOUR.pinkSoft}"/>`,
    `<path d="M6,-112 L14.5,-120 L12,-108 Z" fill="${COLOUR.pinkSoft}"/>`,
  ];
  if (pose === 'strain') wash.push(`<path d="${CAT.sweat}" fill="${COLOUR.waterDark}"/>`);

  if (pose === 'caught') {
    if (held) {
      const spot = HELD[held];
      const size = Math.min(Math.max(heldSize, 0), 1);
      const scale = round(spot.scale * (1 - HELD_GROWTH / 2 + HELD_GROWTH * size));
      const place = `translate(${spot.x} ${spot.y}) scale(${scale})`;
      const fishDrawing = fish(held);
      ink.push(
        `<g data-part="held-fish" transform="${place}" stroke-width="${round(STROKE / CAT_SCALE / scale)}">${fishDrawing.ink}</g>`,
      );
      wash.push(`<g transform="${place}">${fishDrawing.wash}</g>`);
    }
    ink.push(`<path class="p" data-part="arm-raised" d="${CAT.raisedArm}"/>`);
  } else if (armOut) {
    ink.push(`<path class="p" data-part="arm-rod" d="${CAT.rodArm}"/>`);
  }

  return { ink: ink.join(''), wash: wash.join('') };
}

/* ------------------------------------------------------------------ */
/* Fish                                                                */
/* ------------------------------------------------------------------ */

export const BUTTONFISH = {
  tail: 'M-18,-6 C-26,-22 -36,-26 -42,-20 C-35,-14 -43,-8 -37,-2 C-43,4 -35,10 -42,18 C-35,24 -25,18 -18,6',
  fin: 'M2,22 C0,32 -6,38 -14,38 C-8,32 -7,28 -6,21',
  scales: [
    [-6, -10],
    [-6, 2],
    [2, -15],
    [2, -4],
    [2, 7],
    [10, -11],
    [10, 0],
    [10, 11],
    [18, -7],
    [18, 4],
  ],
} as const;

export const MINNOW = {
  body: 'M-16,0 C-8,-8 12,-8 18,0 C12,7 -8,7 -16,0 Z',
  tail: 'M-15,0 L-25,-7 L-24,7 Z',
} as const;

/** The first Buttonfish: round body, dot eye, c-shaped scales, wavy tail. */
export function buttonfish(): Drawing {
  const scales = BUTTONFISH.scales.map(([x, y]) => `M${x},${y} q-4,3 0,6`).join(' ');
  return {
    ink:
      `<path class="p" d="${BUTTONFISH.tail}"/>` +
      `<path class="p" d="${BUTTONFISH.fin}"/>` +
      `<ellipse class="p" cx="10" cy="0" rx="30" ry="24"/>` +
      `<path d="${scales}"/>` +
      `<circle class="k" cx="30" cy="-4" r="3.4"/>`,
    wash:
      `<ellipse cx="10" cy="0" rx="30" ry="24" fill="${COLOUR.orange}"/>` +
      `<path d="${BUTTONFISH.tail} Z" fill="${COLOUR.orange}"/>`,
  };
}

export function minnow(): Drawing {
  return {
    ink:
      `<path class="p" d="${MINNOW.tail}"/>` +
      `<path class="p" d="${MINNOW.body}"/>` +
      `<circle class="k" cx="12" cy="-1" r="1.6"/>`,
    wash: `<path d="${MINNOW.body}" fill="${COLOUR.minnow}"/>`,
  };
}

export function fish(id: FishId): Drawing {
  return id === 'buttonfish' ? buttonfish() : minnow();
}

/** A fish seen through the water: a soft shape with no outline. */
export function fishShadow(id: FishId): string {
  if (id === 'buttonfish') {
    return `<ellipse cx="10" cy="0" rx="30" ry="24"/><path d="${BUTTONFISH.tail} Z"/>`;
  }
  return `<path d="${MINNOW.body}"/><path d="${MINNOW.tail}"/>`;
}

/* ------------------------------------------------------------------ */
/* Small things                                                        */
/* ------------------------------------------------------------------ */

export function coin(): Drawing {
  return {
    ink: `<circle class="p" cx="0" cy="0" r="9"/><path d="M3,-3.5 A4.6,4.6 0 1 0 3,3.5"/>`,
    wash: `<circle cx="0" cy="0" r="9.5" fill="${COLOUR.yellow}"/>`,
  };
}

export function padlock(): Drawing {
  return {
    ink:
      `<path d="M-4.5,-2 v-4 a4.5,4.5 0 0 1 9,0 v4"/>` +
      `<rect class="p" x="-8" y="-2" width="16" height="12" rx="2"/>` +
      `<circle class="k" cx="0" cy="4" r="1.5"/>`,
    wash: `<rect x="-8" y="-2" width="16" height="12" rx="2" fill="${COLOUR.yellow}"/>`,
  };
}

/** The bobber, centred on the waterline, with a pink top half. */
export function bobber(): Drawing {
  return {
    ink: `<path d="M0,-10 V-5"/><circle class="p" cx="0" cy="0" r="5.5"/><path d="M-5.5,0 H5.5"/>`,
    wash: `<path d="M-5.5,0 A5.5,5.5 0 0 1 5.5,0 Z" fill="${COLOUR.pink}"/>`,
  };
}

/** A little picture of the stall, for the shop. Fits a -22..22 box. */
export function stallIcon(): Drawing {
  return {
    ink:
      `<path d="M-15,-6 V18 M15,-6 V18"/>` +
      `<path class="p" d="M-20,-18 H20 V-8 q-5,6 -10,0 q-5,6 -10,0 q-5,6 -10,0 q-5,6 -10,0 Z"/>` +
      `<path d="M-10,-18 V-8 M0,-18 V-8 M10,-18 V-8"/>` +
      `<rect class="p" x="-18" y="6" width="36" height="13" rx="1.5"/>`,
    wash:
      `<rect x="-20" y="-18" width="10" height="13" fill="${COLOUR.pinkSoft}"/>` +
      `<rect x="-10" y="-18" width="10" height="13" fill="${COLOUR.yellow}"/>` +
      `<rect x="0" y="-18" width="10" height="13" fill="${COLOUR.pinkSoft}"/>` +
      `<rect x="10" y="-18" width="10" height="13" fill="${COLOUR.yellow}"/>` +
      `<rect x="-18" y="6" width="36" height="13" fill="${COLOUR.dock}"/>`,
  };
}

/** A little picture of the longer rod, for the shop. Fits a -22..22 box. */
export function rodIcon(): Drawing {
  return {
    ink:
      `<path d="M-19,17 Q0,2 19,-17"/>` +
      `<circle class="p" cx="-9" cy="11" r="4"/>` +
      `<path d="M19,-17 q3,12 -3,22"/>` +
      `<circle class="p" cx="15.5" cy="9" r="3.6"/>`,
    wash:
      `<circle cx="-9" cy="11" r="4.4" fill="${COLOUR.yellow}"/>` +
      `<path d="M11.9,9 A3.6,3.6 0 0 1 19.1,9 Z" fill="${COLOUR.pink}"/>`,
  };
}

/** A stand-alone icon for use in the page, outside the scene. */
export function icon(drawing: Drawing, viewBox: string, className = 'icon'): string {
  const body = sketch(drawing, { filter: 'wob-icon', stroke: 2.2 });
  return `<svg class="${className}" viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;
}
