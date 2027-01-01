/**
 * Felt-tip and highlighter drawings, as SVG markup.
 *
 * Every drawing has two layers. `ink` is the black marker outline: shapes
 * with class "p" are filled with paper so they hide what is behind them, and
 * shapes with class "k" are filled solid. `wash` is the highlighter: flat
 * colour that is drawn offset from the outline and multiplied over it, so it
 * spills past the lines the way a real highlighter does.
 */
import type { FishId, OrderId, ThingId } from '../game/rules';
import { ORDERS } from '../game/rules';

/**
 * Size of every word in the scene, in scene units. On a tablet on its side
 * (1024 by 768) a unit is 1.6px, so the lettering is nearly 25px. On the
 * smallest screen the game supports, a phone on its side at 667 by 375, a
 * unit is under 1px and the lettering comes out a little over 14px. Do not
 * letter anything smaller.
 */
export const LETTER_SIZE = 15.5;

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
  /**
   * Draw the picture facing the other way. The highlighter still sits right
   * and down of the outline, as it does on everything else on the page.
   */
  readonly mirror?: boolean;
}

/** Lay a drawing down: wobbly ink first, highlighter multiplied on top. */
export function sketch(drawing: Drawing, options: SketchOptions = {}): string {
  const { at = '', scale = 1, filter = 'wob', stroke = STROKE, mirror = false } = options;
  const placed = mirror ? `${at} scale(-1 1)`.trim() : at;
  const transform = placed ? ` transform="${placed}"` : '';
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
 * - `caught`: the right arm lifts the catch, and carries it along the dock.
 * - `serve`: the right arm reaches out to hand a customer their fish.
 *
 * The two "u" marks on the chest are the cat's paws. An arm that is reaching
 * out has taken its paw with it, so only the other paw stays on the chest.
 *
 * Walking is not a pose: the cat walks standing, or carrying a catch. See
 * `CatMove`.
 */
export type CatPose = 'stand' | 'fish' | 'alert' | 'fight' | 'strain' | 'caught' | 'serve';

/** Every pose, for code and tests that must cover them all. */
export const CAT_POSES: readonly CatPose[] = [
  'stand',
  'fish',
  'alert',
  'fight',
  'strain',
  'caught',
  'serve',
];

/** What changes from moment to moment without changing the pose. */
export interface CatMove {
  /** The walk: 0 with both feet down, 1 and 2 with one foot or the other lifted. */
  readonly step?: 0 | 1 | 2;
  /** Eyes shut for a blink. Only the poses with dot eyes blink. */
  readonly blink?: boolean;
  /** The catch has just come out of the water: it pops up into the paw. */
  readonly lift?: boolean;
  /** Scuba gear: a tank on the back, a mask over the eyes and a snorkel. */
  readonly scuba?: boolean;
}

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
  blink: 'M-8.5,-97 h5 M3.5,-97 h5',
  sweat: 'M-24,-112 q-4,5 0,7 q4,-2 0,-7 Z',
  mouth: 'M-5,-86 q2.5,3 5,0 q2.5,3 5,0',
  pawLeft: 'M-16,-63 q5.5,11 11,0',
  pawRight: 'M5,-63 q5.5,11 11,0',
  rodArm: 'M21,-68 Q32,-71 42,-68 C50,-67 50,-58 42,-57 Q34,-56 26,-56',
  raisedArm: 'M12,-75 Q20,-92 27,-104 C32,-112 43,-106 39,-98 Q32,-82 24,-63',
} as const;

/** The scuba gear, in the cat's own coordinates. Neither arm is used, so the paws stay. */
const SCUBA = {
  tank:
    '<g data-part="tank"><rect class="p" x="-40" y="-82" width="15" height="42" rx="7.5"/>' +
    '<path d="M-33 -82 v-6 h6 M-33 -60 h-7 M-25 -74 q10 -2 14 4"/></g>',
  mask:
    '<g data-part="mask"><rect class="p" x="-15" y="-104" width="30" height="14" rx="6"/>' +
    '<path d="M-15 -99 L-17 -100 M15 -99 L17 -100"/>' +
    '<path class="p" data-part="snorkel" d="M16 -92 Q23 -92 23 -100 V-124 H27"/></g>',
  wash:
    '<rect x="-40" y="-82" width="15" height="42" rx="7.5" fill="#FFE94D"/>' +
    '<rect x="-15" y="-104" width="30" height="14" rx="6" fill="#80DBFF" fill-opacity=".55"/>' +
    '<path d="M20 -98 V-124 H27 V-120 H24 V-98 Z" fill="#FF8CC0"/>',
} as const;

/** The cat is drawn at this scale in the scene. */
export const CAT_SCALE = 0.85;

/** Where the rod sits in the cat's paw, in the cat's own coordinates. */
export const ROD_GRIP = { x: 44, y: -62 } as const;

/** Where a caught fish is held, in the cat's own coordinates. */
const SMALL_HOLD = { x: 43, y: -120, scale: 1 };
export const HELD: Readonly<Record<FishId, { x: number; y: number; scale: number }>> = {
  teal: { x: 42, y: -116, scale: 1 },
  royal: { x: 48, y: -125, scale: 1 },
  smiley: { x: 48, y: -130, scale: 1 },
  seal: { x: 44, y: -115, scale: 1 },
  mousefish: SMALL_HOLD,
  flying: SMALL_HOLD,
  parrot: SMALL_HOLD,
  eel: SMALL_HOLD,
  barracuda: SMALL_HOLD,
  jelly: { x: 48, y: -130, scale: 1 },
  squid: { x: 48, y: -130, scale: 1 },
  catty: { x: 48, y: -130, scale: 1 },
  chomper: { x: 48, y: -130, scale: 1 },
  angler: { x: 47, y: -129, scale: 1 },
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
export function cat(
  pose: CatPose,
  held: FishId | null = null,
  heldSize = 0.5,
  move: CatMove = {},
): Drawing {
  const alert = pose === 'alert' || pose === 'strain';
  const armOut = pose !== 'stand';
  const step = move.step ?? 0;
  // A lifted foot comes up and forward; the other one trails.
  const leftLeg = step === 1 ? 'translate(3 -4)' : step === 2 ? 'translate(-2 0)' : '';
  const rightLeg = step === 2 ? 'translate(3 -4)' : step === 1 ? 'translate(-2 0)' : '';
  const leg = (name: string, shift: string, path: string, footX: number): string =>
    `<g data-part="leg-${name}"${shift ? ` transform="${shift}"` : ''}>` +
    `<path class="p" d="${path}"/>` +
    `<ellipse class="p" cx="${footX}" cy="-2" rx="7" ry="3.2"/></g>`;
  const ink: string[] = [
    `<path class="p" data-part="tail" d="${CAT.tail}"/>`,
    leg('left', leftLeg, CAT.legLeft, -12),
    leg('right', rightLeg, CAT.legRight, 12),
    `<ellipse class="p" data-part="body" cx="0" cy="-50" rx="27" ry="28"/>`,
    `<path class="p" d="${alert ? CAT.earLeftAlert : CAT.earLeft}"/>`,
    `<path class="p" d="${alert ? CAT.earRightAlert : CAT.earRight}"/>`,
    `<circle class="p" data-part="head" cx="0" cy="-95" r="17"/>`,
    `<path stroke-width="1.8" d="M-13 -92 l-10 -2 M-12 -89 l-10 3 M13 -92 l10 -2 M12 -89 l10 3"/>`,
    `<path class="p" d="M-12 -80 Q0 -76 12 -80 L12 -74 Q0 -70 -12 -74 Z"/>`,
    `<circle class="p" cy="-71" r="3.4" stroke-width="1.8"/>`,
    `<path class="k" d="${CAT.nose}"/>`,
  ];
  if (pose === 'caught' || pose === 'serve') {
    ink.push(`<path d="${CAT.happyEyes}"/>`);
  } else if (pose === 'strain') {
    ink.push(`<path data-part="eyes-shut" d="${CAT.shutEyes}"/>`);
    ink.push(`<path class="p" d="${CAT.sweat}"/>`);
  } else {
    if (move.blink && !alert) {
      ink.push(`<path data-part="blink" d="${CAT.blink}"/>`);
    } else {
      const r = alert ? 2.8 : 1.9;
      ink.push(`<circle class="k" cx="-6" cy="-97" r="${r}"/>`);
      ink.push(`<circle class="k" cx="6" cy="-97" r="${r}"/>`);
    }
    if (pose === 'fight') ink.push(`<path data-part="brows" d="${CAT.brows}"/>`);
  }
  ink.push(`<path d="${CAT.mouth}"/>`);
  if (move.scuba) ink.push(SCUBA.mask);
  // One paw per arm: the paw of an arm that is out is not on the chest.
  ink.push(`<path data-part="paw-left" d="${CAT.pawLeft}"/>`);
  if (!armOut) ink.push(`<path data-part="paw-right" d="${CAT.pawRight}"/>`);

  const wash: string[] = [
    `<path d="M-12 -80 Q0 -76 12 -80 L12 -74 Q0 -70 -12 -74 Z" fill="${COLOUR.pink}"/>`,
    `<circle cy="-71" r="4" fill="${COLOUR.yellow}"/>`,
    `<path d="M-16 -95 h6 v4 h-6 Z M6 -95 h6 v4 h-6Z" fill="${COLOUR.pinkSoft}"/>`,
    `<path d="M-12,-108 L-14.5,-120 L-6,-112 Z" fill="${COLOUR.pinkSoft}"/>`,
    `<path d="M6,-112 L14.5,-120 L12,-108 Z" fill="${COLOUR.pinkSoft}"/>`,
  ];
  if (pose === 'strain') wash.push(`<path d="${CAT.sweat}" fill="${COLOUR.waterDark}"/>`);
  if (move.scuba) {
    // The tank goes on behind the body, so it is drawn first.
    ink.splice(1, 0, SCUBA.tank);
    wash.push(SCUBA.wash);
  }

  if (pose === 'caught') {
    if (held) {
      const spot = HELD[held];
      const size = Math.min(Math.max(heldSize, 0), 1);
      const scale = round(spot.scale * (1 - HELD_GROWTH / 2 + HELD_GROWTH * size));
      const place = `translate(${spot.x} ${spot.y}) scale(${scale})`;
      const fishDrawing = fish(held);
      const lift = (body: string) => (move.lift ? `<g data-lift>${body}</g>` : body);
      ink.push(
        lift(
          `<g data-part="held-fish" transform="${place}" stroke-width="${round(STROKE / CAT_SCALE / scale)}">${fishDrawing.ink}</g>`,
        ),
      );
      wash.push(lift(`<g transform="${place}">${fishDrawing.wash}</g>`));
    }
    ink.push(`<path class="p" data-part="arm-raised" d="${CAT.raisedArm}"/>`);
  } else if (armOut) {
    const part = pose === 'serve' ? 'arm-serve' : 'arm-rod';
    ink.push(`<path class="p" data-part="${part}" d="${CAT.rodArm}"/>`);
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

// Each outline doubles as the shadow. Keep the nose, wings and jaws legible without colour.
const CATCHES = {
  teal: {
    shape: 'M-13 -6L-24 -12L-25 12L-13 6Q-14 15 0 13Q8 12 10 7L24 0Q18 -7 9 -9Q-16 -22 -13 -6Z',
    colour: '#36b4b8',
    detail: 'M-13 -6Q-3 -10 10 -8M-13 6Q-1 11 10 7M-15 0Q-4 -6 9 0Q-4 6 -15 0M15 4Q19 5 19 1',
    eye: [15, -3],
  },
  royal: {
    shape:
      'M-13 -8Q-24 -11 -31 -20L-25 0Q-33 8 -32 20Q-20 10 -10 8Q-6 17 12 17L18 8Q31 7 31 -5L32 -14L28 -11L25 -17L22 -12L19 -18L15 -9L11 -9Q2 -17 -12 -16L-6 -8Z',
    colour: '#e3b0e3',
    detail: 'M15 -9L31 -5M-6 -8L11 -9M-10 8H18M23 4C9 6 9 -5 16 -3Q20 -1 16 1',
    eye: [25, -1],
  },
  smiley: {
    shape:
      'M12 -10C7 -24 -16 -20 -8 -10Q-18 -6 -28 -13C-41 -20 -37 -4 -27 0C-43 1 -43 17 -28 12Q-15 8 -9 10C-24 28 6 20 12 12Q30 14 31 1Q31 -12 12 -10Z',
    colour: '#24212b',
    detail: 'M13 2Q19 12 26 2',
    eye: [15, -3],
    secondEye: [24, -3],
  },
  seal: {
    shape:
      'M-18 -4Q-26 -17 -30 -11Q-32 -7 -26 -2Q-35 1 -29 5Q-25 7 -20 4C-11 17 8 16 18 10Q24 6 23 0Q31 -3 27 -7L24 -8Q21 -20 10 -18Q2 -17 1 -9Q-11 -11 -18 -4Z',
    colour: '#9BC3F8',
    detail:
      'M-3 1Q-9 10 -4 10Q3 10 7 3M12 -14L18 -11M24 -8L22 -6L20 -8ZM16 -4Q19 -1 23 -3L21 1L19 -2M15 -7L9 -9M14 -5L8 -5M14 -3L9 -1',
    eye: [15, -10],
  },
  mousefish: {
    shape:
      'M-15 -2Q-24 -9 -23 -2Q-24 6 -15 3Q-10 12 7 6L11 10L12 5L27 0L11 -2Q6 -11 -4 -8Q-10 -15 -11 -6Z',
    colour: '#c6a0ff',
    detail: 'M11 -2L12 4M-5 -6Q-1 -10 1 -5',
    eye: [5, -2],
  },
  flying: {
    shape:
      'M-14 -2L-23 -10Q-25 -4 -21 0Q-26 7 -22 11L-14 3Q-8 7 -6 6L-9 17L-3 15L0 17L8 6Q21 5 22 -2Q21 -6 8 -6L-5 -19L-5 -14L-10 -16L-7 -6Z',
    colour: COLOUR.waterDark,
    detail: 'M-6 6Q0 -2 8 0M-7 -6L6 -6M-3 8L-5 13',
    eye: [16, -2],
  },
  parrot: {
    shape:
      'M-9 -3Q-28 -21 -23 -9L-18 -2C-35 0 -21 20 -9 5Q-2 10 12 7Q20 13 21 8L16 3L23 5L18 -1L24 -2Q18 -15 2 -10Q-5 -9 -9 -3Z',
    colour: '#80e99b',
    detail: 'M5 -6Q-15 0 4 5M18 -1L18 -5',
    eye: [12, -4],
  },
  eel: {
    shape:
      'M-26 -1Q-17 -1 -10 -8Q-6 -10 4 -3Q8 -1 15 -4Q27 -9 26 1Q25 6 17 3Q7 9 -1 4L-9 -2Q-17 6 -26 3Z',
    colour: COLOUR.yellow,
    detail: 'M20 0q1 4 4 1',
    eye: [22, -2],
    bands: 'M-21 0l1 3M-12 -6l2 5M-3 -5l-2 5M6 -1L5 5M15 -3l1 6',
  },
  barracuda: {
    shape:
      'M-23 -3L-28 -6L-27 -1L-29 3L-23 2Q-17 6 -8 5L-11 10L-2 5Q18 7 26 4L18 1L27 -1Q17 -7 5 -5L-3 -4L-10 -11L-9 -4Z',
    colour: '#99c2ff',
    detail: 'M18 1L21 3L23 0M-19 0Q-10 -3 -2 0T9 -1M-10 3L5 3',
    eye: [14, -2],
  },
  jelly: {
    shape:
      'M-16 4Q-17 -13 -4 -20Q15 -17 16 3L13 2Q19 21 13 19L9 2L6 4Q11 20 5 18L1 1L-2 4Q1 20 -5 20L-6 1L-9 4Q-10 22 -15 20L-13 2Z',
    colour: '#c9acff',
    eye: [-6, -11],
    secondEye: [4, -11],
    detail: 'M-6 -6L5 -6L6 -1L-7 0Z M-13 2L-10 -1L-9 4M6 4L8 0L9 2',
  },
  squid: {
    shape: 'M-9 5Q-10 -13 3 -21Q10 -16 9 5Q18 27 11 18L4 8Q9 32 0 10Q-10 32 -5 9Q-20 28 -9 5Z',
    colour: '#ff99b3',
    eye: [-3, -9],
    secondEye: [4, -9],
    detail: 'M-5 -2Q0 -9 5 -3L3 2L0 0L-4 2Z',
  },
  catty: {
    // The inherited marker stroke fills the gaps between the ears, eyes and stripes.
    outlineWidth: 1.8,
    shape:
      'M-8 -15Q-7 -20 -4 -22Q-2 -21 -3 -15Q2 -15 6 -14Q9 -19 12 -20L11 -12Q17 -9 13 -7L12 -3Q20 -3 22 1L20 1L22 3L20 3L22 6Q16 3 10 1Q5 10 -2 12Q-3 22 -5 22L-5 17L-8 21L-6 11Q-11 9 -11 0Q-16 1 -21 7L-20 4L-23 5L-20 2L-23 2Q-18 -4 -11 -5L-11 -9Q-14 -12 -8 -15Z',
    colour: '#ffb36b',
    eye: [-5, -12],
    secondEye: [9, -10],
    detail:
      'M-11 -9Q-1 -7 13 -7M-11 -5L-11 0M12 -3L10 1M-6 11L-2 12M-6 -15L-5 -18L-4 -15M8 -13L10 -16L10 -12M0 -9L2 -11L3 -9ZM-3 -10L-1 -9M4 -10L6 -11M-9 -5l2 -1 2 2 3 -2 2 2 3 -1 2 2 3 -1M-9 -1l3 -1 2 2 3 -1 2 2 3 -1 2 1M-8 3l3 -1 2 2 3 -1 3 1',
  },
  chomper: {
    shape:
      'M-20 0L-28 7L-24 -2Q-22 -11 -7 -13L-5 -19L-2 -14L1 -18L3 -13Q18 -12 21 -6L28 -7L25 -4L29 -1L23 0Q19 16 1 16Q-16 15 -20 0Z',
    colour: '#98ecbd',
    eye: [-5, -2],
    secondEye: [4, -2],
    detail: 'M-20 0Q0 5 23 0M-14 1v4h3V2M0 2v4h3V2M13 1v4h3V1M-9 13V9h3v6M5 15v-5h3v4',
    bands: 'M-16 -5l0 .3M-10 -9v.3M-3 -7v.3M3 -10v.3M10 -6v.3M16 -4v.3',
  },
  angler: {
    shape:
      'M-13 -10Q-24 -20 -21 -10L-17 -5Q-27 -4 -23 2L-17 2Q-16 12 -7 13L-6 17L0 13Q20 17 20 4Q17 -9 7 -12Q0 -15 -5 -12Q8 -26 18 -14A3 3 0 1 0 20 -16Q11 -30 -10 -13Z',
    colour: COLOUR.pinkSoft,
    detail: 'M-1 7Q6 3 16 6Q12 15 -1 7L3 6L6 10L9 5L12 9L14 6M0 -5L5 -2M10 -2L14 -5',
    eye: [4, 1],
    secondEye: [12, 1],
  },
} as const;

export function fish(id: FishId): Drawing {
  if (id === 'buttonfish') return buttonfish();
  if (id === 'minnow') return minnow();
  const art = CATCHES[id];
  if (id === 'smiley')
    return {
      ink: `<path data-fish="smiley" fill="#211f26" d="${art.shape}"/><path stroke="white" stroke-width="3" d="M15 -3v.2M24 -3v.2${art.detail}"/>`,
      wash: '',
    };
  const outline = 'outlineWidth' in art ? ` stroke-width="${art.outlineWidth}"` : '';
  const eye = ([x, y]: readonly [number, number]) =>
    `<circle class="k" cx="${x}" cy="${y}" r="1.6"/>`;
  return {
    ink:
      `<path class="p" data-fish="${id}" d="${art.shape}"${outline}/><path d="${art.detail}" stroke-width="1.6"/>` +
      ('bands' in art ? `<path stroke-width="4" d="${art.bands}"/>` : '') +
      eye(art.eye) +
      ('secondEye' in art ? eye(art.secondEye) : ''),
    wash:
      `<path d="${art.shape}" fill="${art.colour}"/>` +
      (id === 'angler' ? `<circle cx="18" cy="-15" r="4" fill="${COLOUR.yellow}"/>` : ''),
  };
}

/** A fish seen through the water: a soft shape with no outline. */
export function fishShadow(id: FishId): string {
  if (id === 'buttonfish') {
    return `<ellipse cx="10" cy="0" rx="30" ry="24"/><path d="${BUTTONFISH.tail} Z"/>`;
  }
  if (id !== 'minnow') return `<path data-shadow="${id}" d="${CATCHES[id].shape}"/>`;
  return `<path d="${MINNOW.body}"/><path d="${MINNOW.tail}"/>`;
}

/* ------------------------------------------------------------------ */
/* Things that are not fish                                            */
/* ------------------------------------------------------------------ */

/**
 * What drifts into the circle and is not a fish: a leaf, an old boot, a
 * bottle and a crab. Each is an outlined drawing afloat on the water, where
 * a fish is only a shadow under it, so shape tells them apart and colour
 * does not have to. Each fits a box about 30 wide, centred on (0, 0).
 */
export function thing(id: ThingId): Drawing {
  if (id === 'leaf') {
    const blade = 'M-14,1 C-7,-9 6,-9 14,-1 C7,8 -6,9 -14,1 Z';
    return {
      ink:
        `<path class="p" data-part="leaf" d="${blade}"/>` +
        `<path d="M-17,2 L12,-1 M-5,1 l4,-4.5 M2,0 l4,-4 M-4,1 l3,4.5 M3,0 l3,4"/>`,
      wash: `<path d="${blade}" fill="${COLOUR.yellow}"/>`,
    };
  }
  if (id === 'boot') {
    const shape = 'M-10,-13 H0 V-1 H8 C14,-1 15,9 9,9 H-10 Z';
    return {
      ink:
        `<path class="p" data-part="boot" d="${shape}"/>` +
        `<path d="M-10,5 H13 M-10,-9 H0 M-5,-5 h3 M-5,-1.5 h3"/>`,
      wash: `<path d="${shape}" fill="${COLOUR.dock}"/>`,
    };
  }
  if (id === 'bottle') {
    return {
      ink:
        `<path class="p" d="M7,-3 H14 V3 H7"/>` +
        `<rect class="p" data-part="bottle" x="-14" y="-6.5" width="21" height="13" rx="4"/>` +
        `<path d="M-8,-6.5 V6.5 M1,-6.5 V6.5 M14,-4.5 V4.5"/>`,
      wash:
        `<rect x="-14" y="-6.5" width="21" height="13" rx="4" fill="${COLOUR.minnow}"/>` +
        `<rect x="-8" y="-6.5" width="9" height="13" fill="${COLOUR.yellow}"/>`,
    };
  }
  return {
    ink:
      `<path d="M-7,4 l-6,5 M-3,6 l-2,6 M3,6 l2,6 M7,4 l6,5"/>` +
      `<path d="M-8,-3 l-6,-5 M8,-3 l6,-5"/>` +
      `<circle class="p" cx="-15" cy="-10" r="4"/><path d="M-15,-13 v4"/>` +
      `<circle class="p" cx="15" cy="-10" r="4"/><path d="M15,-13 v4"/>` +
      `<path d="M-4,-5 v-6 M4,-5 v-6"/>` +
      `<circle class="k" cx="-4" cy="-12" r="1.7"/><circle class="k" cx="4" cy="-12" r="1.7"/>` +
      `<ellipse class="p" data-part="crab" cx="0" cy="0" rx="10" ry="6.5"/>` +
      `<path d="M-3,2 q3,2.5 6,0"/>`,
    wash:
      `<ellipse cx="0" cy="0" rx="10" ry="6.5" fill="${COLOUR.pinkSoft}"/>` +
      `<circle cx="-15" cy="-10" r="4" fill="${COLOUR.pinkSoft}"/>` +
      `<circle cx="15" cy="-10" r="4" fill="${COLOUR.pinkSoft}"/>`,
  };
}

/* ------------------------------------------------------------------ */
/* Customers                                                           */
/* ------------------------------------------------------------------ */

/**
 * - `calm`: waiting at the counter.
 * - `happy`: served.
 * - `sad`: gave up waiting.
 */
export type Mood = 'calm' | 'happy' | 'sad';

export const CUSTOMER_NAMES = [
  'duck',
  'frog',
  'rabbit',
  'cow',
  'octopus',
  'jellyfish',
  'Turtle Bub',
  'Disco Penguin',
] as const;

/** How tall each customer stands, for placing the order bubble over its head. */
export const CUSTOMER_HEIGHT: readonly number[] = [62, 60, 80, 69, 61, 62, 54, 64];

interface Face {
  readonly y: number;
  readonly gap: number;
  /** Where the mouth goes, or null for the duck, whose bill is in the way. */
  readonly mouthY: number | null;
}

function face({ y, gap, mouthY }: Face, mood: Mood): string {
  const eyes =
    mood === 'happy'
      ? `<path d="M${-gap - 3},${y + 1} q3,-4.5 6,0 M${gap - 3},${y + 1} q3,-4.5 6,0"/>`
      : `<circle class="k" cx="${-gap}" cy="${y}" r="1.8"/><circle class="k" cx="${gap}" cy="${y}" r="1.8"/>`;
  const brows =
    mood === 'sad'
      ? `<path data-part="brows" d="M${-gap - 4},${y - 7} l7,2.5 M${gap + 4},${y - 7} l-7,2.5"/>`
      : '';
  let mouth = '';
  if (mouthY !== null) {
    mouth =
      mood === 'sad'
        ? `<path d="M-4.5,${mouthY + 2} q4.5,-4 9,0"/>`
        : mood === 'happy'
          ? `<path d="M-6,${mouthY - 1} q6,6 12,0"/>`
          : `<path d="M-4,${mouthY} q4,3 8,0"/>`;
  }
  return eyes + brows + mouth;
}

/** A peppermint hook with a broad white stripe between each band. */
export function candyCane(): Drawing {
  const hook =
    'M-23 4H8C26 4 26 -16 12 -16Q2 -16 2 -8Q2 -2 9 -4Q13 -11 14 -5Q14 -3 9 -3H-23Q-30 0 -23 4Z';
  const bands =
    'M-21 -3L-16 4H-10L-15 -3ZM-9 -3L-4 4H2L-3 -3ZM3 -3L8 4L14 3L9 -3ZM14 -6L21 -5L20 -11L14 -12ZM10 -16L4 -13L9 -6L13 -9Z';
  return {
    ink: `<path class="p" data-cane d="${hook}"/>`,
    wash: `<path fill="${COLOUR.pink}" d="${bands}"/>`,
  };
}

/** The order a served customer walks off with, tucked under one arm. */
function carried(order: OrderId): Drawing {
  const { fish: id, count } = ORDERS[order];
  const drawing = id ? fish(id) : candyCane();
  const scale = id === 'buttonfish' ? 0.34 : 0.6;
  const ink: string[] = [];
  const wash: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const place = `translate(${15 - i * 2} ${-26 + i * 9}) rotate(-70) scale(${scale})`;
    ink.push(`<g transform="${place}" stroke-width="${round(STROKE / scale)}">${drawing.ink}</g>`);
    wash.push(`<g transform="${place}">${drawing.wash}</g>`);
  }
  return { ink: ink.join(''), wash: wash.join('') };
}

/**
 * A customer, with its feet at (0, 0), facing the stall on its right. `look`
 * picks the character. `holding` is the order it has been handed.
 */
export function customer(
  look: number,
  mood: Mood = 'calm',
  holding: OrderId | null = null,
): Drawing {
  const kind = CUSTOMER_NAMES[look % CUSTOMER_NAMES.length] ?? 'duck';
  let ink: string;
  let wash: string;
  if (kind === 'duck') {
    ink =
      `<path d="M-6,-7 V-1 h-5 M6,-7 V-1 h5"/>` +
      `<path class="p" d="M-13,-30 l-9,-5 l4,10"/>` +
      `<ellipse class="p" data-part="body" cx="0" cy="-22" rx="15" ry="17"/>` +
      `<path d="M-8,-27 q3,11 12,6"/>` +
      `<circle class="p" data-part="head" cx="0" cy="-49" r="12"/>` +
      `<path d="M-2,-61 q1,-5 5,-4"/>` +
      `<ellipse class="p" data-part="bill" cx="0" cy="-45" rx="7.5" ry="3.6"/>` +
      face({ y: -52, gap: 5, mouthY: null }, mood);
    wash =
      `<ellipse cx="0" cy="-22" rx="15" ry="17" fill="${COLOUR.yellow}"/>` +
      `<circle cx="0" cy="-49" r="12" fill="${COLOUR.yellow}"/>` +
      `<ellipse cx="0" cy="-45" rx="7.5" ry="3.6" fill="${COLOUR.orange}"/>`;
  } else if (kind === 'Turtle Bub') {
    const shell = 'M-20 -16Q-20 -40 -3 -41Q13 -41 17 -17Q2 -8 -20 -16Z';
    ink = `<path class="p" d="M-15 -16Q-27 -3 -17 -2Q-9 -4 -5 -14M8 -15Q3 3 16 -2L17 -17"/>
      <path class="p" data-part="body" d="${shell}"/>
      <path d="M-17 -30L-8 -27L-9 -18M-8 -27L-2 -35L7 -30L4 -21L-8 -20M4 -21L13 -17M-2 -35V-41"/>
      <path class="p" d="M9 -20Q21 -10 23 -24L23 -38H12Z"/>
      <ellipse data-part="head" class="p" cx="16" cy="-41" rx="13" ry="11"/>
      <g transform="translate(17 0)">${face({ y: -44, gap: 5, mouthY: -38 }, mood)}</g>`;
    wash = `<path fill="#79ce91" d="${shell}"/><path fill="#ffe94d" d="M-8 -27L-2 -35L7 -30L4 -21L-8 -20Z"/><ellipse cx="16" cy="-41" rx="13" ry="11" fill="#b3fabb"/>`;
  } else if (kind === 'Disco Penguin') {
    const feet = 'M-3 -7Q-20 -5 -13 -1H-3ZM4 -8V-1H16Q19 -6 4 -8Z';
    ink = `<path class="p" d="${feet}"/><path class="k" data-part="body" d="M-12 -39Q-29 -30 -22 -16L-16 -22Q-19 -3 3 -6Q21 -5 16 -24L24 -17Q29 -32 11 -41Z"/>
      <ellipse class="p" cy="-22" rx="11" ry="14"/>
      <path d="M-3 -56Q-8 -65 0 -62M1 -55Q3 -65 8 -61M5 -56Q9 -61 13 -58"/>
      <circle data-part="head" class="k" cy="-44" r="15"/>
      <path class="p" d="M0 -49C-15 -59 -17 -31 0 -32C17 -31 15 -59 0 -49Z"/>
      ${face({ y: -45, gap: 6, mouthY: null }, mood)}
      <path class="p" d="M-5 -41L1 -43L6 -40L1 -37Z"/>
      <path class="p" d="M-9 -34L0 -30L9 -34V-25L0 -29L-9 -25Z"/>`;
    wash = `<path fill="#ffb45c" d="${feet} M-5 -41L1 -43L6 -40L1 -37Z"/><path fill="#ff4fa0" d="M-9 -34L0 -30L9 -34V-25L0 -29L-9 -25Z"/>`;
  } else if (kind === 'frog') {
    ink =
      `<ellipse class="p" cx="-10" cy="-2" rx="8" ry="3.2"/>` +
      `<ellipse class="p" cx="10" cy="-2" rx="8" ry="3.2"/>` +
      `<ellipse class="p" data-part="body" cx="0" cy="-19" rx="17" ry="17"/>` +
      `<path d="M-7,-12 q7,6 14,0"/>` +
      `<circle class="p" cx="-9" cy="-52" r="6.5"/>` +
      `<circle class="p" cx="9" cy="-52" r="6.5"/>` +
      `<ellipse class="p" data-part="head" cx="0" cy="-42" rx="17" ry="11.5"/>` +
      face({ y: -51, gap: 9, mouthY: -39 }, mood);
    wash =
      `<ellipse cx="0" cy="-19" rx="17" ry="17" fill="${COLOUR.minnow}"/>` +
      `<ellipse cx="0" cy="-42" rx="17" ry="11.5" fill="${COLOUR.minnow}"/>` +
      `<circle cx="-9" cy="-52" r="6.5" fill="${COLOUR.minnow}"/>` +
      `<circle cx="9" cy="-52" r="6.5" fill="${COLOUR.minnow}"/>`;
  } else if (kind === 'cow') {
    ink = `<path d="M-14 -19v18 M-8 -17v15 M8 -17v15 M14 -19v18 M-17 -26q-8 0 -5 10"/>
    <path data-part="body" class="p" d="M-19 -24C-20 -42 18 -44 19 -25Q21 -12 -2 -12Q-20 -12 -19 -24Z"/>
    <path class="k" d="M-18 -30q8 -10 12 -5q-5 9 0 11q-2 6 -8 1Z M11 -35q-6 5 -3 10t-1 11q16 -4 9 -17Z"/>
    <g transform="translate(6 0)"><path class="p" d="M-9 -54q-13 -5 -8 2q3 4 8 2 M8 -52q11 -7 8 0q-2 4 -8 3"/>
    <path d="M-4 -57l-8 -9 M1 -58l-2 -10 M4 -58l6 -8"/>
    <ellipse data-part="head" class="p" cy="-47" rx="11" ry="14"/>
    ${face({ y: -51, gap: 4, mouthY: null }, mood)}
    <ellipse class="p" cy="-41" rx="8" ry="5"/><path d="M-3 -42v1 M3 -42v1"/></g>`;
    wash = `<ellipse cx="6" cy="-41" rx="8" ry="5" fill="${COLOUR.pinkSoft}"/>`;
  } else if (kind === 'octopus' || kind === 'jellyfish') {
    const octo = kind === 'octopus';
    const dome = octo
      ? 'M-14 -31C-19 -70 18 -71 14 -31Q0 -22 -14 -31Z'
      : 'M-18 -32C-22 -67 20 -69 18 -32Q14 -25 9 -31Q5 -37 1 -31Q-3 -25 -8 -31Q-12 -37 -15 -30Z';
    const arms = Array.from({ length: octo ? 8 : 4 }, (_, i) => {
      const x = (i - (octo ? 3.5 : 1.5)) * (octo ? 3.4 : 7);
      return `M${x} -33q${i % 2 ? 9 : -8} 8 0 15t${x * 0.5} ${i % 2 ? 14 : 17}`;
    }).join(' ');
    const color = octo ? COLOUR.pinkSoft : COLOUR.waterDark;
    ink = `<path data-part="body" d="${arms}"/><path data-part="head" class="p" d="${dome}"/>
      ${face({ y: -45, gap: 6, mouthY: octo ? -38 : -40 }, mood)}
      ${octo ? '<path stroke-width="3" d="M-4 -53h.1M2 -55h.1M10 -40h.1M-10 -39h.1M-7 -33h.1M6 -32h.1M0 -30h.1"/>' : ''}`;
    wash = `<path fill="${color}" d="${dome}"/><path fill="none" stroke="${color}" stroke-width="3" d="${arms}"/>`;
  } else {
    ink =
      `<circle class="p" cx="-14" cy="-11" r="5"/>` +
      `<ellipse class="p" cx="-8" cy="-2" rx="7" ry="3.2"/>` +
      `<ellipse class="p" cx="8" cy="-2" rx="7" ry="3.2"/>` +
      `<ellipse class="p" data-part="body" cx="0" cy="-21" rx="14" ry="18"/>` +
      `<path class="p" d="M-9,-55 C-15,-78 -4,-82 -3,-58"/>` +
      `<path class="p" d="M3,-58 C4,-82 15,-78 9,-55"/>` +
      `<circle class="p" data-part="head" cx="0" cy="-47" r="12.5"/>` +
      `<path class="k" d="M-1.8,-45 h3.6 l-1.8,2.6 Z"/>` +
      face({ y: -50, gap: 5.5, mouthY: -40 }, mood);
    wash =
      `<path d="M-8,-58 C-11,-72 -6,-76 -5,-60 Z" fill="${COLOUR.pinkSoft}"/>` +
      `<path d="M5,-60 C6,-76 11,-72 8,-58 Z" fill="${COLOUR.pinkSoft}"/>` +
      `<rect x="-11" y="-37" width="22" height="7" rx="3" fill="${COLOUR.waterDark}"/>`;
  }
  if (holding) {
    const fishes = carried(holding);
    ink += `<g data-part="bought">${fishes.ink}</g>`;
    wash += fishes.wash;
  }
  return { ink, wash };
}

/** Size of the order bubble, which sits with its point at (0, 0). */
export const BUBBLE = { width: 38, height: 37, point: 6, bar: 26 } as const;

/** Picture-only orders stay visible until served. */
export function orderBubble(order: OrderId): Drawing {
  const { fish: id, count } = ORDERS[order];
  const drawing = id ? fish(id) : candyCane();
  const scale = id === 'buttonfish' ? 0.3 : 0.5;
  const top = -BUBBLE.point - BUBBLE.height;
  const ink: string[] = [
    `<rect class="p" x="${-BUBBLE.width / 2}" y="${top}" width="${BUBBLE.width}" height="${BUBBLE.height}" rx="8"/>`,
    `<path class="p" stroke-linejoin="round" d="M-5,${-BUBBLE.point - 1.3} L0,0 L5,${-BUBBLE.point - 1.3}"/>`,
  ];
  const wash: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const y = count === 1 ? top + 14 : top + 8 + i * 11;
    const place = id
      ? `translate(${id === 'buttonfish' ? -3 : 1.5} ${y}) scale(${scale})`
      : `translate(3 ${top + 17}) rotate(-60) scale(${scale})`;
    ink.push(
      `<g data-part="wanted" transform="${place}" stroke-width="${round(2 / scale)}">${drawing.ink}</g>`,
    );
    wash.push(`<g transform="${place}">${drawing.wash}</g>`);
  }
  return { ink: ink.join(''), wash: wash.join('') };
}

/* ------------------------------------------------------------------ */
/* Small things                                                        */
/* ------------------------------------------------------------------ */

/** Where each fish pokes out of the bucket, left to right. */
export const BUCKET_SLOTS: readonly number[] = [-10, -3.5, 3.5, 10];

/** Where the water stands in the bucket, and where the fish come up out of it. */
export const BUCKET_WATER_Y = -25;

/**
 * The bucket, with the middle of its base at (0, 0), open at the top with
 * water in it. Up to four fish come up out of the water: turn about, a head
 * with an eye and a gulp, then a tail. `data-flop` marks each so the scene
 * can bob it, wag it and make it leap; `data-splash` is the spray it throws.
 */
export function bucket(fishes: readonly FishId[]): Drawing {
  const shown = fishes.slice(0, BUCKET_SLOTS.length);
  const w = BUCKET_WATER_Y;
  const head =
    `<path class="p" d="M-3.6,${w} C-3.6,${w - 8} -1.6,${w - 11} 0,${w - 11} C1.6,${w - 11} 3.6,${w - 8} 3.6,${w}"/>` +
    `<circle class="k" cx="1.3" cy="${w - 6.5}" r="0.9"/>` +
    `<circle cx="0" cy="${w - 12.8}" r="0.9" stroke-width="0.9"/>`;
  const tail = `<path class="p" d="M0,${w + 1} c-1,-5 -4,-8 -4,-11 c3,1 5,1 7,-1 c0,4 -1,8 -1,12"/>`;
  const fishInk = shown
    .map((_, i) => {
      const x = BUCKET_SLOTS[i] ?? 0;
      return `<g data-flop="${i}" transform="translate(${x} 0)">${i % 2 ? tail : head}</g>`;
    })
    .join('');
  const fishWash = shown
    .map((id, i) => {
      const x = BUCKET_SLOTS[i] ?? 0;
      const colour =
        id === 'buttonfish' ? COLOUR.orange : id === 'minnow' ? COLOUR.minnow : CATCHES[id].colour;
      return `<g data-flop="${i}" transform="translate(${x} 0)"><circle cx="-0.5" cy="${w - 6}" r="4.6" fill="${colour}"/></g>`;
    })
    .join('');
  // Spray thrown up when the fish splash: hidden until the scene shows it.
  const drops = [-15, -6, 6, 15]
    .map((x, i) => {
      const y = w - 9 - (i % 2) * 5;
      return `M${x},${y} q-2,3 0,4.2 q2,-1.2 0,-4.2 Z`;
    })
    .join(' ');
  const body = 'M-20,-26 L-15.5,0 H15.5 L20,-26 Z';
  const mouth = `<ellipse class="p" data-part="water" cx="0" cy="-26" rx="20" ry="3.6"/>`;
  return {
    // The band across an empty bucket makes way for the count on a full one.
    ink:
      `<path class="p" data-part="bucket" d="${body}"/>` +
      mouth +
      (fishes.length ? `<path data-slosh d="M-13,${w} q3,-1.6 6.5,0 t6.5,0 t6.5,0 t6.5,0"/>` : '') +
      fishInk +
      `<g data-splash opacity="0"><path class="p" d="${drops}" stroke-width="1.4"/></g>` +
      (fishes.length === 0 ? `<path d="M-18.5,-17 H18.5"/>` : ''),
    wash:
      `<path d="${body}" fill="${COLOUR.dockLight}"/>` +
      `<ellipse cx="0" cy="-26" rx="18" ry="3" fill="${COLOUR.waterDark}"/>` +
      fishWash +
      `<g data-splash opacity="0"><path d="${drops}" fill="${COLOUR.waterLight}"/></g>`,
  };
}

/** An arrow for a walk button, pointing right. Fits a -12..12 box. */
export function arrow(): Drawing {
  return {
    ink: `<path class="p" d="M-7,-9 L9,0 L-7,9 Z"/>`,
    wash: '',
  };
}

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

/**
 * A phone held upright, and the same phone on its side, with an arrow from
 * one to the other: turn it. Fits a -48..48 by -34..34 box.
 */
export function turnIcon(): Drawing {
  return {
    ink:
      `<rect class="p" x="-42" y="-24" width="24" height="46" rx="4"/>` +
      `<path d="M-33,17 h6"/>` +
      `<path d="M-26,-30 q22,-10 40,10"/>` +
      `<path d="M14,-20 l-10,-2 M14,-20 l2,-10"/>` +
      `<rect class="p" x="0" y="-6" width="46" height="24" rx="4"/>` +
      `<path d="M41,3 v6"/>`,
    wash:
      `<rect x="3" y="-3" width="34" height="18" fill="${COLOUR.waterLight}"/>` +
      `<rect x="-39" y="-21" width="18" height="34" fill="${COLOUR.pinkSoft}"/>`,
  };
}

/** A stand-alone icon for use in the page, outside the scene. */
export function icon(
  drawing: Drawing,
  viewBox: string,
  className = 'icon',
  mirror = false,
): string {
  const body = sketch(drawing, { filter: 'wob-icon', stroke: 2.2, mirror });
  return `<svg class="${className}" viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;
}
