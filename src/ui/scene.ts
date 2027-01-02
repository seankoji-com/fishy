/**
 * The dock scene: one SVG, drawn in layers from the sky down to the cat.
 *
 * `update` redraws a layer only when what it shows has changed. `frame`
 * moves what moves, by attribute: the cat along the dock, the customers, the
 * line and the fish, and the weather. The things that only make the picture
 * feel alive (the wobble of the marker line, the water, the clouds, the tail)
 * move a dozen times a second, like drawings flipped by hand; a frame in
 * between writes nothing.
 */
import { shower, prawn, curl } from './hannah';
import {
  basketCount,
  DOCK_LENGTH,
  FIGHT_ESCAPE,
  FIGHT_START,
  FOLLOW_MS,
  ORDERS,
  PLACE_X,
} from '../game/rules';
import type { FishId, SpotId, ThingId } from '../game/rules';
import { DAY_MS, petNames, type Pet } from '../game/farm';
import { petArt } from './homestead';
import { animateReef, reefArt } from './reef';
import {
  LETTER_SIZE,
  BUCKET_SLOTS,
  BUCKET_WATER_Y,
  CAT_SCALE,
  HELD,
  COLOUR,
  CUSTOMER_HEIGHT,
  PAPER,
  bobber,
  bucket,
  candyCane,
  cat,
  coin,
  customer,
  fish,
  fishShadow,
  minnow,
  orderBubble,
  padlock,
  sketch,
  thing,
  type CatPose,
  type Drawing,
} from './art';
import {
  BAIT_SPOT,
  HANDOVER_MS,
  STOW_MS,
  catchLabel,
  type CustomerView,
  type FightView,
  type SceneView,
  type VisitorView,
} from './view';

/**
 * The drawing is wide, for a tablet on its side or a desktop: a long dock
 * from the shore on the left to the water on the right, under a big sky.
 */
export const SCENE = { width: 640, height: 400 } as const;

/**
 * How many CSS pixels one scene unit takes in a viewport. The drawing is as
 * big as fits: all of the width or all of the height, whichever comes first.
 */
export function sceneScale(viewportWidth: number, viewportHeight: number): number {
  return Math.min(viewportWidth / SCENE.width, viewportHeight / SCENE.height);
}

/**
 * How far past each side of the drawing the dock and the water carry on, and
 * how far the water carries on below it. A screen that is not the shape of
 * the drawing shows that much more of them instead of an empty band.
 */
const BLEED = { side: 320, below: 320 } as const;

const DECK_Y = 222;
export const WATER_Y = 250;
/** Shapes drawn for a deck at 150 are moved down by this much. */
const RISE = DECK_Y - 150;

/** Where the cat stands at the shore end of the dock, and how long a dock unit is drawn. */
const DOCK_FROM = 206;
const DOCK_SCALE = 1.6;

/** Scene x for a place along the dock. */
export function dockX(x: number): number {
  return DOCK_FROM + Math.min(Math.max(x, 0), DOCK_LENGTH) * DOCK_SCALE;
}

/** The cat fishes from here. The rod and the line are drawn for this spot. */
const EDGE_X = dockX(PLACE_X.edge);
/** The end of the planks. */
export const DECK_END = EDGE_X + 62;
/** Left edge of the stall, and of the crate that stands there before it. */
const STALL_X = 100;
/** The middle of the bucket, just past where the cat stops for it. */
export const BUCKET_X = Math.round(dockX(PLACE_X.bucket)) + 11;
/** Where customers wait, first in line first, and where they come from. */
export const QUEUE_X: readonly number[] = [78, 32];
/** Customers come from behind the bank on the shore, and go back there. */
const ENTRY_X = -70;
const EXIT_X = -70;
/** How fast customers walk, in scene units a second. */
const CUSTOMER_SPEED = 95;
/** Where coins land on the counter. */
const COUNTER = { x: STALL_X + 42, y: 112 + RISE } as const;

interface Point {
  readonly x: number;
  readonly y: number;
}

/** Centre and size of each fishing spot, in scene units. */
export const SPOTS: Readonly<Record<SpotId, { x: number; y: number; rx: number; ry: number }>> = {
  near: { x: 492, y: 278, rx: 30, ry: 11 },
  ocean: { x: 595, y: 271, rx: 34, ry: 12 },
  deep: { x: 578, y: 292, rx: 34, ry: 12 },
};

/** Where a fish is landed: in the water just off the end of the dock. */
const LANDING: Point = { x: DECK_END + 10, y: WATER_Y + 16 };
/** How far past its spot a fish is drawn when it is about to get away. */
const RUN_OUT: Point = { x: 16, y: 6 };

/** Where a hooked fish is drawn for its distance from the dock. */
export function fishPoint(spot: SpotId, distance: number): Point {
  const from = SPOTS[spot];
  if (distance <= FIGHT_START) {
    const share = Math.max(distance, 0) / FIGHT_START;
    return {
      x: LANDING.x + (from.x - LANDING.x) * share,
      y: LANDING.y + (from.y - LANDING.y) * share,
    };
  }
  const share = Math.min((distance - FIGHT_START) / (FIGHT_ESCAPE - FIGHT_START), 1);
  return { x: from.x + RUN_OUT.x * share, y: from.y + RUN_OUT.y * share };
}

/** A rod is a curve from the cat's paw through `ctrl` to `tip`. */
interface RodShape {
  readonly ctrl: Point;
  readonly tip: Point;
}

/** A point of the tackle, given for the cat at x 0 on a deck at 150. */
function fromEdge(x: number, y: number): Point {
  return { x: EDGE_X + x, y: y + RISE };
}

/** Where the rod leaves the paw and where the reel sits, with the cat upright. */
const GRIP = fromEdge(28, 108);
const REEL = fromEdge(46, 95.5);

const ROD: Readonly<
  Record<'short' | 'long', { held: RodShape; bent: RodShape; propped: { foot: Point; tip: Point } }>
> = {
  short: {
    held: { ctrl: fromEdge(62, 74), tip: fromEdge(86, 54) },
    bent: { ctrl: fromEdge(64, 66), tip: fromEdge(90, 72) },
    propped: { foot: fromEdge(51, 150), tip: fromEdge(59, 72) },
  },
  long: {
    held: { ctrl: fromEdge(74, 62), tip: fromEdge(130, 30) },
    bent: { ctrl: fromEdge(82, 48), tip: fromEdge(134, 56) },
    propped: { foot: fromEdge(51, 150), tip: fromEdge(70, 52) },
  },
};

function half(value: number): number {
  return Math.round(value * 2) / 2;
}

function tenth(value: number): number {
  return Math.round(value * 10) / 10;
}

function mix(a: Point, b: Point, share: number): Point {
  return { x: half(a.x + (b.x - a.x) * share), y: half(a.y + (b.y - a.y) * share) };
}

/** The rod at a bend from 0 (held easy) through 1 (bent) and a little beyond. */
function rodAt(size: 'short' | 'long', bend: number): RodShape {
  const { held, bent } = ROD[size];
  return { ctrl: mix(held.ctrl, bent.ctrl, bend), tip: mix(held.tip, bent.tip, bend) };
}

function rodPath(grip: Point, shape: RodShape): string {
  return `M${grip.x},${grip.y} Q${shape.ctrl.x},${shape.ctrl.y} ${shape.tip.x},${shape.tip.y}`;
}

/**
 * How far the cat leans back, in degrees. It digs in while a fish is on the
 * line and leans right back when the fish pulls.
 */
const LEAN: Readonly<Partial<Record<CatPose, number>>> = { fight: -2, strain: -6 };

/** Turn a point about the cat's feet, so the rod stays in a leaning paw. */
function lean(point: Point, degrees: number): Point {
  if (degrees === 0) return point;
  const angle = (degrees * Math.PI) / 180;
  const dx = point.x - EDGE_X;
  const dy = point.y - DECK_Y;
  return {
    x: half(EDGE_X + dx * Math.cos(angle) - dy * Math.sin(angle)),
    y: half(DECK_Y + dx * Math.sin(angle) + dy * Math.cos(angle)),
  };
}

function waves(fromX: number, y: number, count: number): string {
  return `M${fromX},${y} q10,-5 20,0` + ' t20,0'.repeat(count - 1);
}

export { LETTER_SIZE };
/** About how wide one letter is, for sizing the swipe of highlighter behind a word. */
const LETTER_WIDTH = LETTER_SIZE * 0.43;

/**
 * Hand lettering. `halo` puts a paper-coloured edge round the letters, for
 * words that sit on the striped water.
 */
function text(
  x: number,
  y: number,
  content: string,
  { anchor = 'middle', halo = false }: { anchor?: 'start' | 'middle'; halo?: boolean } = {},
): string {
  const cls = halo ? 'hand hand--halo' : 'hand';
  return `<text class="${cls}" x="${x}" y="${y}" font-size="${LETTER_SIZE}" text-anchor="${anchor}">${content}</text>`;
}

/** The marker line is redrawn with one of these in turn, so it boils. */
export const BOIL_SEEDS: readonly number[] = [4, 11, 23];
/** How long each drawing of the line stays up. */
const BOIL_MS = 130;
/** The slow things move this often: a dozen drawings a second. */
const AMBIENT_MS = 80;

function defs(): string {
  return `<defs>
<pattern id="coil" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(35)"><rect width="8" height="8" fill="#19191c"/><rect width="8" height="5" fill="#439bad"/></pattern>
    <filter id="wob" filterUnits="userSpaceOnUse" x="-20" y="-20" width="${SCENE.width + 40}" height="${SCENE.height + 40}">
      <feTurbulence data-boil type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="${BOIL_SEEDS[0]}" result="noise"/>
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.4" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="wob-wide" filterUnits="userSpaceOnUse" x="${-BLEED.side - 20}" y="-20" width="${SCENE.width + 2 * BLEED.side + 40}" height="${SCENE.height + BLEED.below + 40}">
      <feTurbulence data-boil type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="${BOIL_SEEDS[0]}" result="noise"/>
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.4" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="wob-m" x="-25%" y="-25%" width="150%" height="150%">
      <feTurbulence data-boil type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="${BOIL_SEEDS[0]}" result="noise"/>
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.4" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="wob-icon" x="-15%" y="-15%" width="130%" height="130%">
      <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="9" result="noise"/>
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.8" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="wob-ui" x="-5%" y="-15%" width="110%" height="130%">
      <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="2" result="noise"/>
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="3" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <pattern id="water" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
      <rect width="16" height="16" fill="${COLOUR.waterLight}"/>
      <rect width="16" height="7" opacity=".24" fill="${COLOUR.waterDark}"/>
    </pattern>
    <pattern id="planks" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(12)">
      <rect width="18" height="18" fill="${COLOUR.dockLight}"/>
      <rect width="9" height="18" fill="${COLOUR.dockDark}"/>
    </pattern>
  </defs>`;
}

/** Rise clear of the stall, reach the centre at noon and set by the lighthouse. */
function sunPosition(daylight: number): Point {
  const hour = 1 - (2 * daylight) / DAY_MS;
  return { x: 320 + hour * (195 + 83 * hour), y: 105 + hour * hour * (hour < 0 ? 20 : 65) };
}

function homeSign(): string {
  const board = 'M5 237 L19 225 L94 226 L93 248 L19 247 Z';
  return (
    sketch({
      ink: `<path class="p" d="${board}"/>`,
      wash: `<path d="${board}" fill="${COLOUR.minnow}"/>`,
    }) + text(53, 242, 'Walk home')
  );
}

function nightSky(): string {
  const moon = 'M8 -22 C-11 -13 -4 15 20 12 A23 23 0 1 1 8 -22Z';
  const star = 'M0 -7 Q1 -1 6 0 Q1 1 0 7 Q-1 1 -6 0 Q-1 -1 0 -7Z';
  const stars = [
    [24, 115],
    [64, 88],
    [86, 151],
    [197, 93],
    [231, 121],
    [270, 84],
    [301, 114],
    [338, 90],
    [375, 95],
    [416, 92],
    [457, 134],
    [491, 84],
    [520, 156],
    [549, 107],
    [580, 177],
    [619, 86],
    [630, 157],
  ];
  return (
    `<g data-night-sky>` +
    sketch(
      {
        ink: `<path class="p" d="${moon}"/>`,
        wash: `<path d="${moon}" fill="${COLOUR.yellow}"/>`,
      },
      { at: 'translate(589 118)' },
    ) +
    stars
      .map(([x, y], i) =>
        sketch(
          {
            ink: `<path class="p" d="${star}"/>`,
            wash: `<path d="${star}" fill="${i % 3 ? COLOUR.yellow : COLOUR.pinkSoft}"/>`,
          },
          { at: `translate(${x} ${y})`, stroke: 1.6 },
        ),
      )
      .join('') +
    '</g>'
  );
}

/** A yellow pool of light and a little hanging lamp, even over the starter crate. */
function lantern(): string {
  return (
    `<g data-lantern><path transform="translate(3 2)" d="M-5 8 L-27 34 Q0 38 27 34 L5 8Z" fill="${COLOUR.yellow}" opacity=".65"/>` +
    sketch(
      {
        ink: '<path d="M0 -4 V3 M-6 7 L0 2 L6 7 M-13 9 H-9 M13 9 H9 M-9 16 L-6 14 M9 16 L6 14"/><circle class="p" cy="9" r="5"/>',
        wash: `<circle cy="9" r="6" fill="${COLOUR.yellow}"/>`,
      },
      { filter: 'wob-m', stroke: 1.9 },
    ) +
    '</g>'
  );
}

function horizon(): string {
  const hill = 'M-74 6 Q-48 -12 -35 -7 Q-26 -20 -6 -9 Q6 -17 27 -7 L40 6Z';
  const tower = 'M-7 -13 L-4 -42 H7 L11 -11Z';
  return `<g transform="translate(${SCENE.width - 32} ${WATER_Y})" opacity=".65">${sketch(
    {
      ink: `<path class="p" d="${tower}"/><path class="p" d="M-6 -43 V-51 L1 -57 L9 -51 V-43Z"/><path d="M-8 -42 H11 M-6 -51 H9 M1 -48 V-46 M0 -20 V-23"/><path class="p" d="${hill}"/>`,
      wash: `<path d="M-5 -39 L8 -34 L9 -27 L-6 -32Z M-6 -51 L1 -57 L9 -51Z" fill="${COLOUR.pinkSoft}"/><path d="${hill}" fill="${COLOUR.minnow}"/>`,
    },
    { stroke: 1.6, filter: 'wob-m' },
  )}</g>
  <g data-gulls class="ink" stroke-width="1.9"><path d="M-13 -3 Q-8 -4 -6 0 Q-4 -5 2 -5 M5 6 Q9 6 10 9 Q12 5 16 5"/></g>`;
}

function sun(): string {
  const rays = [0, 45, 90, 135, 180, 225, 270, 315]
    .map((angle) => `<path d="M0,-21 V-27" transform="rotate(${angle})"/>`)
    .join('');
  return (
    `<g data-move="sun">` +
    `<g class="ink" filter="url(#wob-m)" stroke-width="2.6"><g data-move="rays">${rays}</g><circle class="p" r="16"/></g>` +
    `<g class="wash" transform="translate(3 2)"><circle r="17" fill="${COLOUR.yellow}"/></g>` +
    `</g>`
  );
}

/** A cloud, with its middle at (0, 0). */
function cloud(): Drawing {
  return {
    ink: `<path class="p" d="M-18,11 c-10,1 -13,-10 -4,-13 c0,-9 12,-12 17,-5 c6,-8 20,-5 19,5 c10,-1 12,12 2,13 Z"/>`,
    wash: '',
  };
}

/** Where each cloud starts, how high it floats and how fast it drifts. */
const CLOUDS: ReadonlyArray<{ x: number; y: number; speed: number; scale: number }> = [
  { x: 300, y: 90, speed: 3.2, scale: 1 },
  { x: 40, y: 62, speed: 1.9, scale: 0.75 },
  { x: 520, y: 46, speed: 2.4, scale: 0.85 },
];
/** A cloud that drifts off one side, past the bleed, comes back on the other. */
const CLOUD_FROM = -BLEED.side - 40;
const CLOUD_LAP = SCENE.width + 2 * BLEED.side + 80;

function posts(): Drawing {
  const xs: number[] = [];
  for (let x = 28 - 78 * 4; x < DECK_END - 60; x += 78) xs.push(x);
  xs.push(DECK_END - 18);
  const top = DECK_Y + 8;
  return {
    ink: xs
      .map((x) => `<path class="p" d="M${x},${top} V${top + 48} H${x + 11} V${top}"/>`)
      .join(''),
    wash: xs
      .map(
        (x) => `<rect x="${x}" y="${top + 2}" width="11" height="46" fill="${COLOUR.dockDark}"/>`,
      )
      .join(''),
  };
}

/** The water and its top edge sway together, so both are drawn a little too wide. */
function water(): string {
  const from = -BLEED.side - 20;
  const crests = Math.ceil((SCENE.width + 2 * BLEED.side + 40) / 20);
  const top = waves(from, WATER_Y, crests);
  const shape = `${top} V${SCENE.height + BLEED.below} H${from} Z`;
  return (
    `<g data-move="surface">` +
    `<g class="wash" transform="translate(3 2)"><path d="${shape}" fill="url(#water)"/></g>` +
    sketch({ ink: `<path d="${top}"/>`, wash: '' }, { stroke: 2.2, filter: 'wob-wide' }) +
    `</g>`
  );
}

function wavelets(): string {
  // Clear of the two fishing spots and their names. Some are past the edges
  // of the drawing, for screens that show more water.
  const marks = [
    [440, 268],
    [612, 264],
    [436, 322],
    [520, 336],
    [606, 352],
    [40, 300],
    [150, 332],
    [262, 294],
    [338, 346],
    [92, 372],
    [420, 378],
    [-70, 318],
    [-190, 366],
    [690, 300],
    [760, 362],
    [300, 452],
    [524, 430],
    [120, 444],
    [-120, 470],
    [700, 470],
  ]
    .map(([x, y]) => `M${x},${y} q5,-4 10,0 t10,0`)
    .join(' ');
  return `<g data-move="wavelets">${sketch({ ink: `<path d="${marks}"/>`, wash: '' }, { stroke: 2.2, filter: 'wob-wide' })}</g>`;
}

function deck(): Drawing {
  const from = -BLEED.side - 10;
  const width = DECK_END - from;
  const gaps: string[] = [];
  for (let x = 34 - 34 * 9; x < DECK_END - 10; x += 34) gaps.push(`M${x},${DECK_Y} v12`);
  return {
    ink:
      `<rect class="p" x="${from}" y="${DECK_Y}" width="${width}" height="12" rx="2"/>` +
      `<path d="${gaps.join(' ')}"/>`,
    wash: `<rect x="${from}" y="${DECK_Y}" width="${width}" height="12" fill="url(#planks)"/>`,
  };
}

/**
 * The bank on the shore, just past the left edge of the drawing. Customers
 * come out from behind it. Only a screen wider than the drawing shows it.
 */
function shore(): Drawing {
  const d = DECK_Y;
  const bank =
    `M${-BLEED.side - 10},${d + 14} V${d - 110} C-250,${d - 160} -110,${d - 158} -74,${d - 104} ` +
    `C-62,${d - 84} -54,${d - 32} -52,${d + 14} Z`;
  return {
    ink:
      `<path class="p" d="${bank}"/>` +
      `<path d="M-150,${d - 96} l4,-12 l4,12 M-210,${d - 70} l4,-12 l4,12 M-104,${d - 54} l4,-12 l4,12 M-250,${d - 22} l4,-12 l4,12 M-140,${d - 14} l4,-12 l4,12"/>`,
    wash: `<path d="${bank}" fill="${COLOUR.minnow}"/>`,
  };
}

/** The market crate that stands on the dock until the stall is bought. */
function crate(): Drawing {
  return {
    ink:
      `<path d="M42,122 V110"/>` +
      `<rect class="p" x="16" y="85" width="52" height="25" rx="2"/>` +
      `<rect class="p" x="20" y="122" width="44" height="28" rx="1.5"/>` +
      `<path d="M20,131.5 H64 M20,141 H64"/>`,
    wash:
      `<rect x="16" y="85" width="52" height="25" fill="${COLOUR.yellow}"/>` +
      `<rect x="20" y="122" width="44" height="28" fill="${COLOUR.dock}"/>`,
  };
}

/** The hand-lettered Fish Stall. */
function stall(): Drawing {
  const stripes = [0, 1, 2, 3, 4, 5]
    .map(
      (index) =>
        `<rect x="${index * 14}" y="60" width="14" height="17" fill="${index % 2 === 0 ? COLOUR.pinkSoft : COLOUR.yellow}"/>`,
    )
    .join('');
  return {
    ink:
      `<path d="M8,114 V74 M76,114 V74"/>` +
      `<path d="M24,55 V60 M60,55 V60"/>` +
      `<rect class="p" x="12" y="13" width="60" height="42" rx="2"/>` +
      `<path class="p" d="M0,60 H84 V72 q-7,8 -14,0 q-7,8 -14,0 q-7,8 -14,0 q-7,8 -14,0 q-7,8 -14,0 q-7,8 -14,0 Z"/>` +
      `<path d="M14,60 V72 M28,60 V72 M42,60 V72 M56,60 V72 M70,60 V72"/>` +
      `<rect class="p" x="5" y="119" width="74" height="31" rx="1.5"/>` +
      `<rect class="p" x="2" y="114" width="80" height="6" rx="1.5"/>`,
    wash:
      stripes +
      `<rect x="12" y="13" width="60" height="42" fill="${COLOUR.yellow}"/>` +
      `<rect x="2" y="114" width="80" height="36" fill="${COLOUR.dock}"/>`,
  };
}

function spotLabel(id: SpotId, view: SceneView): string {
  const spot = SPOTS[id];
  const open = id !== 'deep' || view.hasRod;
  const selected = view.spot === id;
  if (!open) {
    return (
      sketch(padlock(), { at: `translate(${spot.x} ${spot.y - 13})`, stroke: 2.2 }) +
      text(spot.x - 6, spot.y + 19, 'Longer Rod', { halo: true }) +
      text(spot.x - 6, spot.y + 36, 'opens this', { halo: true })
    );
  }
  if (id === 'ocean') return text(514, 263, 'The Deep Sea', { halo: true });
  const label = id;
  const y = spot.y + spot.ry + 17;
  const underline = selected
    ? `<path d="M${spot.x - 17} ${y + 5}l35 -2" stroke="${COLOUR.yellow}" stroke-width="7"/>`
    : '';
  return underline + text(spot.x, y, label, { halo: true });
}

// Each school crosses the bay in loose formation. Its leader, speed,
// depth, count and opacity stay independent of where the player casts.
const schools = [
  [135, 26, 282, 5, 0.23, 'minnow'],
  [500, -28, 292, 5, 0.22, 'minnow'],
  [266, -15, 312, 4, 0.16, 'buttonfish'],
  [409, 19, 342, 5, 0.21, 'minnow'],
  [610, -22, 328, 4, 0.19, 'buttonfish'],
  [24, 15, 354, 4, 0.16, 'minnow'],
] as const;
function shoalArt() {
  return schools
    .map(
      ([, , , count, opacity, fish], i) =>
        `<g data-school="${fish}" fill="#17495d" opacity="${opacity}">${Array.from({ length: count }, (_, j) => `<g data-swimmer="${i}-${j}">${fishShadow(fish)}</g>`).join('')}</g>`,
    )
    .join('');
}

const REEL_INK = `<circle class="p" cx="${REEL.x}" cy="${REEL.y}" r="3.6"/>`;
const REEL_WASH = `<circle cx="${REEL.x}" cy="${REEL.y}" r="4" fill="${COLOUR.yellow}"/>`;
/** The bolt on the lightning rod, just up the rod from the reel. */
const BOLT = `M${REEL.x + 2} ${REEL.y - 26}l-7 11h6l-6 12l12 -15h-6l5 -8Z`;
const LIGHTNING: Drawing = {
  ink: `<path class="p" data-part="lightning" d="${BOLT}"/>`,
  wash: `<path d="${BOLT}" fill="${COLOUR.yellow}"/>`,
};

/** The rod and line while nothing moves by the frame. A fight draws its own. */
function tackle(view: SceneView): string {
  const size = view.hasRod ? 'long' : 'short';
  const rod = ROD[size];
  const finish = view.seaRod ? 'stroke="url(#coil)" stroke-width="6"' : '';
  if (view.line === 'fighting') return '';
  if (view.line === 'none') {
    // No line out: the rod waits in its holder at the edge, wherever the cat is.
    const { foot, tip } = rod.propped;
    const end = { x: tip.x + 3, y: tip.y + 21 };
    const ink =
      (view.seaRod
        ? `<path d="M${foot.x},${foot.y} Q${tip.x - 22},${tip.y - 17} ${tip.x},${tip.y}" stroke-width="7"/><path d="M${foot.x},${foot.y} Q${tip.x - 22},${tip.y - 17} ${tip.x},${tip.y}" stroke="#a5eafa" stroke-width="4" stroke-dasharray="5 2"/><ellipse class="p" cx="${tip.x}" cy="${tip.y}" rx="10" ry="3"/>`
        : `<path d="M${foot.x},${foot.y} L${tip.x},${tip.y}"/>`) +
      `<path d="M${foot.x - 3.5},${foot.y} v-7 h7 v7"/>` +
      `<path stroke-width="1.5" d="M${tip.x},${tip.y} q7,9 3,16"/>`;
    return (
      sketch({ ink, wash: '' }) +
      sketch(bobber(), { at: `translate(${end.x} ${end.y}) scale(0.8)`, scale: 0.8 })
    );
  }
  if (view.line === 'snapped') {
    // The rod springs back up and what is left of the line curls from its tip.
    const shape = rod.held;
    const ink =
      `<path ${finish} d="${rodPath(GRIP, shape)}"/>` +
      REEL_INK +
      `<path data-part="broken-line" stroke-width="1.5" d="M${shape.tip.x},${shape.tip.y} q9,7 3,15 q-7,7 2,12 q6,3 2,8"/>`;
    return sketch({ ink, wash: REEL_WASH });
  }
  if (view.line === 'snagged' || view.line === 'released') {
    // The rod is up with a short line. A snag hangs from it and swings.
    const { tip } = rod.held;
    const rodInk =
      `<path ${finish} d="${rodPath(GRIP, rod.held)}"/>` +
      REEL_INK +
      `<path data-part="short-line" stroke-width="1.5" d="M${tip.x},${tip.y} v${HANG}"/>`;
    const hung = view.snag
      ? `<g transform="translate(${tip.x} ${tip.y})"><g class="swing" data-part="snag" data-thing="${view.snag}">` +
        sketch(thing(view.snag), { at: `translate(0 ${HANG + 12}) rotate(-70)`, filter: 'wob-m' }) +
        `</g></g>`
      : '';
    return sketch({ ink: rodInk, wash: REEL_WASH }) + hung;
  }
  // A tiddler pulls the bobber under just as a bite does, and the rod dips the same.
  const biting = view.line === 'biting' || view.line === 'dunk';
  const shape = biting ? rod.bent : rod.held;
  const rodInk = `<path ${finish} d="${rodPath(GRIP, shape)}"/>` + REEL_INK;
  // While the cast is in the air the frame draws the line.
  if (view.line === 'casting' || view.line === 'returning')
    return sketch({ ink: rodInk, wash: REEL_WASH });
  const spot = SPOTS[view.spot];
  const tip = shape.tip;
  const line = biting
    ? `M${tip.x},${tip.y} L${spot.x},${spot.y - 2}`
    : `M${tip.x},${tip.y} Q${(tip.x + spot.x) / 2 - 8},${(tip.y + spot.y) / 2 + 16} ${spot.x},${spot.y - 10}`;
  return sketch({ ink: rodInk + `<path stroke-width="1.5" d="${line}"/>`, wash: REEL_WASH });
}

/** How far below the tip of the rod a snag hangs. */
const HANG = 20;

/** True while the bobber sits in the water for the player to read. */
function bobberIsOut(line: SceneView['line']): boolean {
  return (
    line === 'waiting' ||
    line === 'bump' ||
    line === 'nibble' ||
    line === 'dunk' ||
    line === 'biting'
  );
}

/**
 * The bobber says that something is at the bait: it rocks while nothing
 * happens, wobbles when a thing bumps it, twitches at a nibble, and goes
 * right under with a splash. A tiddler pulls it under just as a proper fish
 * does, so the player has to look at what is in the circle as well.
 */
function bobberInWater(view: SceneView): string {
  const line = view.line;
  if (!bobberIsOut(line)) return '';
  const spot = SPOTS[view.spot];
  const at = `<g data-bobber="${line}" transform="translate(${spot.x} ${spot.y})">`;
  if (line === 'biting' || line === 'dunk') {
    return (
      at +
      // Under the water the bobber is only a shape.
      `<g class="bob bob--under">${sketch(bobber(), { filter: '' })}</g>` +
      `<g class="ink" stroke-width="1.8"><path d="M-14,5 q14,7 28,0 M-22,7 q22,12 44,0"/></g>` +
      `<g class="ink splash" stroke-width="1.8"><path d="M-9,-4 l-6,-9 M9,-4 l6,-9 M0,-6 v-10 M-17,0 l-8,-4 M17,0 l8,-4"/></g>` +
      `</g>`
    );
  }
  // The ripple spreads once each time the bobber lands or is tugged.
  const ripples = `<g class="ink ripple" stroke-width="1.6"><path d="${line === 'waiting' ? 'M-11,3 q11,5 22,0' : 'M-12,3 q12,6 24,0'}"/></g>`;
  const bob = line === 'nibble' ? 'bob bob--nibble' : line === 'bump' ? 'bob bob--bump' : 'bob';
  return `${at}${ripples}<g class="${bob}">${sketch(bobber(), { filter: '' })}</g></g>`;
}

/** A word with a swipe of highlighter behind it. */
function shout(x: number, y: number, words: string, colour: string): string {
  const width = words.length * LETTER_WIDTH + 8;
  return (
    `<g class="wash" transform="translate(3 2)"><rect x="${x - 4}" y="${y - LETTER_SIZE + 1.5}" width="${width}" height="${LETTER_SIZE + 3.5}" rx="4" fill="${colour}"/></g>` +
    text(x, y, words, { anchor: 'start' })
  );
}

/** Where the size of a catch is lettered: in the sky, clear of the cat and the rod. */
const CATCH_LABEL: Point = { x: EDGE_X + 82, y: 96 + RISE };

/** The name of each thing as it is lettered when it comes up on the hook. */
const THING_SHOUT: Readonly<Record<ThingId, string>> = {
  leaf: 'A leaf!',
  boot: 'A boot!',
  bottle: 'A bottle!',
  crab: 'A crab!',
};

/** Where the words for a snag or a tiddler go: in the sky by the rod, clear of the water. */
function byTheRod(view: SceneView, words: string, colour: string): string {
  const tip = ROD[view.hasRod ? 'long' : 'short'].held.tip;
  const width = words.length * LETTER_WIDTH + 8;
  return shout(Math.min(tip.x - 14, SCENE.width - width - 2), tip.y + 80, words, colour);
}

function effects(view: SceneView): string {
  const bonus = view.caneShown
    ? sketch(candyCane(), {
        at: 'translate(583 190) rotate(-60) scale(1.5)',
        scale: 1.5,
        filter: 'wob-m',
      })
    : '';
  if (view.royal !== null && view.landedPet)
    return (
      bonus +
      `<g data-legend class="ink" stroke-width="2">${petArt(view.landedPet)}</g>` +
      shout(433, 107, petNames[view.landedPet] + '!', COLOUR.yellow) +
      shout(
        480,
        130,
        ['queen', 'king', 'octopus'].includes(view.landedPet) ? 'Legendary' : 'Rare pet!',
        COLOUR.pinkSoft,
      )
    );

  if (view.line === 'snagged' && view.snag) {
    return `<g class="pop">${byTheRod(view, THING_SHOUT[view.snag], COLOUR.pinkSoft)}</g>`;
  }
  if (view.line === 'released' && view.thrownBack?.what === 'tiddler') {
    return `<g class="pop">${byTheRod(view, 'Too small!', COLOUR.waterDark)}</g>`;
  }
  // The cat jumps at a tiddler's tug just as it does at a bite.
  if (view.line === 'biting' || view.line === 'dunk') {
    const x = EDGE_X + 28;
    return (
      `<g transform="translate(0 ${RISE})">` +
      `<g class="ink alert" stroke-width="4.4"><path d="M${x},17 L${x - 1},33"/><path stroke-width="5.4" d="M${x - 1.4},42 L${x - 1.4},42.2"/></g>` +
      `<g class="ink" stroke-width="1.8"><path d="M${x - 16},22 l-6,-5 M${x + 14},22 l6,-5 M${x + 16},36 l7,1"/></g>` +
      `<g class="wash" transform="translate(3 2)"><circle cx="${x - 1}" cy="30" r="14" fill="${COLOUR.pinkSoft}"/></g>` +
      `</g>`
    );
  }
  if (view.line === 'snapped') {
    const tip = ROD[view.hasRod ? 'long' : 'short'].held.tip;
    return shout(Math.min(tip.x + 16, SCENE.width - 62), tip.y + 38, 'Snap!', COLOUR.pinkSoft);
  }
  if (view.catchShown && view.held) {
    const [name, size] = catchLabel(view.held, view.heldCm);
    const { x, y } = CATCH_LABEL;
    const lines =
      view.held === 'chomper'
        ? ['Spotty Moonlight', 'Chomper']
        : name.length > 15
          ? name.split(' ')
          : [name];
    return (
      bonus +
      // Water flies where the fish came out.
      `<g transform="translate(${LANDING.x} ${LANDING.y})"><g class="ink splash splash--once" stroke-width="1.8"><path d="M-9,-4 l-6,-9 M9,-4 l6,-9 M0,-6 v-10 M-17,0 l-8,-4 M17,0 l8,-4"/></g></g>` +
      `<g class="pop">` +
      lines
        .map((line, i) => shout(x, y + (i - lines.length + 1) * 22, line, COLOUR.yellow))
        .join('') +
      shout(x, y + 22, size, COLOUR.yellow) +
      (view.newBest ? shout(x, y + 44, 'New best!', COLOUR.pinkSoft) : '') +
      `</g>`
    );
  }
  return '';
}

/** The parts of a fight that move every frame. They are made once and then moved. */
function fightParts(): string {
  return (
    `<g class="ink" stroke-width="2.6">` +
    `<path data-fight="rod"/>` +
    `<circle class="p" data-fight="reel" r="3.6"/>` +
    `<path data-fight="line" stroke-width="1.5"/>` +
    `</g>` +
    `<g class="wash" transform="translate(3 2)"><circle data-fight="reel-wash" r="4" fill="${COLOUR.yellow}"/></g>` +
    `<g data-fight="water">` +
    `<path class="ink" data-fight="wake" stroke-width="1.8" d="M-46,0 Q-33,5 -16,4 M-38,12 Q-28,10 -18,11 M-45,19 Q-29,19 -13,16"/>` +
    `<g class="ink" stroke-width="1.8"><path d="M-13,5 q13,6 26,0"/></g>` +
    `<g class="ink splash" data-fight="burst" stroke-width="1.8"><path d="M-20,8 q20,11 40,0"/><path d="M-9,-4 l-6,-9 M9,-4 l6,-9 M0,-6 v-10 M-17,0 l-8,-4 M17,0 l8,-4"/></g>` +
    `</g>` +
    `<text class="hand hand--halo" data-fight="shout" font-size="${LETTER_SIZE}" text-anchor="middle"></text>`
  );
}

/**
 * How big a fish in the circle is drawn, as a scale of its shadow. A tiddler
 * is the minnow's shape at well under half the size of either proper fish.
 */
export const FISH_SIZE: Readonly<Record<FishId, number>> = {
  minnow: 0.9,
  buttonfish: 0.5,
  teal: 0.76,
  royal: 0.85,
  smiley: 0.96,
  seal: 0.82,
  mousefish: 0.9,
  flying: 0.9,
  parrot: 0.9,
  angler: 0.85,
  jelly: 0.85,
  squid: 0.85,
  catty: 0.85,
  chomper: 0.85,
  eel: 0.9,
  barracuda: 0.9,
};
export const TIDDLER_SIZE = 0.38;

/** The line and the bobber while a cast is in the air. */
function castParts(): string {
  return (
    `<g class="ink"><path data-cast="line" stroke-width="1.5"/></g>` +
    `<g data-cast="bobber">${sketch(bobber(), { filter: '' })}</g>`
  );
}

/** What changes between two frames. */
export interface Motion {
  /** What is in the circle round the bobber, and where. Null while the water is empty. */
  readonly visitor: VisitorView | null;
  readonly daylight: number;
  /** How far the bobber has flown, 0 to 1. Null unless a cast is in the air. */
  readonly cast: number | null;
  /** The fight, or null when no fish is on the line. */
  readonly fight: FightView | null;
  /** Game time. Everything that moves is worked out from it. */
  readonly now: number;
  /**
   * Reduced motion: the line does not boil and nothing shakes, bobs, wags or
   * flies. The cat still walks, breathes and blinks, the customers still come
   * and go, and the clouds and the water drift slowly.
   */
  readonly calm: boolean;
}

export interface Scene {
  update(view: SceneView): void;
  /** Move what moves. Call after `update`, once a frame. */
  frame(view: SceneView, motion: Motion): void;
  /** The bucket was tapped: the fish in it splash. */
  poke(): void;
}

/** Something thrown through the air: a fish to a customer, coins to the counter. */
interface Flyer {
  readonly element: SVGGElement;
  readonly from: Point;
  readonly to: Point;
  /** How high the throw arcs. */
  readonly arc: number;
  readonly start: number;
  readonly lasts: number;
}

/** A customer's drawing, and where it has walked to so far. */
interface Walker {
  readonly group: SVGGElement;
  readonly body: SVGGElement;
  readonly bubble: SVGGElement;
  bodyKey: string;
  bubbleKey: string;
  x: number;
  seen: number;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

export function createScene(svg: SVGSVGElement): Scene {
  svg.setAttribute('viewBox', `0 0 ${SCENE.width} ${SCENE.height}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.innerHTML =
    defs() +
    `<rect x="${-BLEED.side}" width="${SCENE.width + 2 * BLEED.side}" height="${SCENE.height + BLEED.below}" fill="${PAPER}"/>` +
    CLOUDS.map(
      (each, index) =>
        `<g data-move="cloud${index}" transform="translate(${each.x} ${each.y})">${sketch(cloud(), { at: `scale(${each.scale})`, scale: each.scale, filter: 'wob-m' })}</g>`,
    ).join('') +
    sun() +
    '<g data-move="shower" display="none">' +
    shower +
    '</g>' +
    nightSky() +
    horizon() +
    sketch(posts(), { filter: 'wob-wide' }) +
    water() +
    wavelets() +
    `<g data-layer="shadows">${shoalArt()}</g>` +
    reefArt() +
    `<g class="shadow shadow--line" data-layer="approach" visibility="hidden"></g>` +
    `<g data-layer="spots"></g>` +
    `<g data-layer="follower" display="none">` +
    `<g class="shadow shadow--line" filter="url(#wob-m)">
      <g data-following>${fishShadow('minnow')}</g>
      <g data-following>${fishShadow('buttonfish')}</g>
    </g></g>` +
    `<g data-layer="escape" visibility="hidden"></g>` +
    `<g data-layer="drift" visibility="hidden"></g>` +
    sketch(deck(), { filter: 'wob-wide' }) +
    homeSign() +
    `<g data-layer="stall"></g>` +
    `<g data-move="light">${lantern()}</g>` +
    `<g data-layer="tackle"></g>` +
    `<g data-layer="fight" display="none">${fightParts()}</g>` +
    `<g data-layer="lightning"></g>` +
    `<g data-layer="cast" display="none">${castParts()}</g>` +
    `<g data-layer="bobber"></g>` +
    `<g data-layer="cat"></g>` +
    `<g data-layer="bucket"></g>` +
    `<g data-layer="crowd"></g>` +
    sketch(shore(), { filter: 'wob-wide' }) +
    `<g data-layer="flyers"></g>` +
    `<g data-layer="effects"></g>`;

  const layers = new Map<string, SVGGElement>();
  const drawn = new Map<string, string>();
  for (const element of svg.querySelectorAll<SVGGElement>('[data-layer]')) {
    layers.set(element.dataset.layer ?? '', element);
  }

  /** Redraw a layer if its key has changed. Returns true if it was redrawn. */
  function draw(name: string, key: string, render: () => string): boolean {
    if (drawn.get(name) === key) return false;
    const layer = layers.get(name);
    if (!layer) return false;
    layer.innerHTML = render();
    drawn.set(name, key);
    return true;
  }

  // Attributes written by the frame, remembered so that a frame which moves
  // nothing writes nothing.
  const moved = new WeakMap<Element, Map<string, string>>();
  function move(element: Element | null | undefined, name: string, value: string): void {
    if (!element) return;
    let written = moved.get(element);
    if (!written) {
      written = new Map();
      moved.set(element, written);
    }
    if (written.get(name) === value) return;
    written.set(name, value);
    element.setAttribute(name, value);
  }

  function group(parent: Element, attribute: string, value: string): SVGGElement {
    const element = svg.ownerDocument.createElementNS(SVG_NS, 'g');
    element.setAttribute(attribute, value);
    parent.append(element);
    return element;
  }

  const escape = layers.get('escape')!;
  let splashAt: Point = SPOTS.near;
  let lastFish: (Point & { fish: FishId }) | null = null;
  let escapedFish: FishId = 'minnow';
  let lastLift = 0;
  let escapeLift = 0;
  let lastPet: Pet | null = null;
  let departing: SVGElement | null = null;
  let airborneFish: SVGElement | null = null;
  let swimmingFish: SVGElement | null = null;
  let ripple: SVGElement | null = null;
  // Preserve the fish's last position, including a snap close to the dock.
  function frameMiss(view: SceneView, now: number, calm: boolean) {
    const miss = view.miss;
    move(escape, 'visibility', miss ? 'visible' : 'hidden');
    if (!miss) return;
    if (
      draw('escape', String(miss.at), () => {
        splashAt = lastFish ?? SPOTS[view.spot];
        escapedFish = lastFish?.fish ?? view.target;
        escapeLift = lastFish ? lastLift : 0;
        const swimmer =
          lastFish && miss.why !== 'nothing'
            ? lastPet
              ? petArt(lastPet, true)
              : fishShadow(escapedFish)
            : '';
        const jumper =
          escapeLift > 0
            ? `<g data-airborne>${sketch(fish(escapedFish), { filter: 'wob-m' })}</g>`
            : '';
        return `<g data-skip>${jumper}<g data-swimming class="shadow shadow--line">${swimmer}</g></g>
        <g class="ink" data-ripple stroke-width="1.8"><ellipse rx="19" ry="6" stroke="#fff"/>
        <path d="M-15 2q17 6 31 -1M-9 -4l-7 -9M0 -7l2 -13M10 -4l8 -9"/>
        <circle r="2" cx="-21" cy="-17" class="p"/><circle r="1.8" cx="20" cy="-18" class="p"/></g>`;
      })
    ) {
      departing = escape.querySelector('[data-skip]');
      airborneFish = escape.querySelector('[data-airborne]');
      swimmingFish = escape.querySelector('[data-swimming]');
      ripple = escape.querySelector('[data-ripple]');
      move(escape, 'transform', `translate(${splashAt.x} ${splashAt.y})`);
    }
    const p = (now - miss.at) / 900;
    const leap = calm || escapeLift > 0 ? 0 : Math.sin(Math.PI * p);
    const y = 7 - 31 * leap + 18 * p * p - escapeLift * (1 - p);
    const aboveWater = escapeLift > 0 && splashAt.y + y < WATER_Y;
    move(airborneFish, 'display', aboveWater ? 'inline' : 'none');
    move(swimmingFish, 'display', aboveWater ? 'none' : 'inline');
    const size = FISH_SIZE[escapedFish] * (1 - 0.35 * p);
    move(
      departing,
      'transform',
      `translate(${calm ? 0 : 90 * p} ${y}) rotate(${calm ? 0 : p * 74 - 38}) scale(${size})`,
    );
    move(ripple, 'transform', `scale(${calm ? 1 : 0.55 + p * 1.7} ${calm ? 1 : 0.5 + leap})`);
    move(escape, 'opacity', String(Math.min(1, 2 * (1 - p))));
  }
  const moving = (name: string) => svg.querySelector(`[data-move="${name}"]`);
  const weather = {
    boil: [...svg.querySelectorAll('[data-boil]')],
    pattern: svg.querySelector('#water'),
    surface: moving('surface'),
    wavelets: moving('wavelets'),
    light: moving('light'),
    sun: moving('sun'),
    rays: moving('rays'),
    shower: moving('shower'),
    clouds: CLOUDS.map((_, index) => moving(`cloud${index}`)),
  };

  const approachLayer = layers.get('approach');
  const follower = layers.get('follower');
  const following = follower?.querySelectorAll('[data-following]');
  const driftLayer = layers.get('drift');
  const fightLayer = layers.get('fight');
  const castLayer = layers.get('cast');
  const catLayer = layers.get('cat');
  const bucketLayer = layers.get('bucket');
  const crowdLayer = layers.get('crowd');
  const flyerLayer = layers.get('flyers');
  const part = (name: string) => fightLayer?.querySelector(`[data-fight="${name}"]`) ?? null;
  const parts = {
    rod: part('rod'),
    reel: part('reel'),
    reelWash: part('reel-wash'),
    line: part('line'),
    water: part('water'),
    burst: part('burst'),
    wake: part('wake'),
    shout: part('shout'),
    castLine: castLayer?.querySelector('[data-cast="line"]') ?? null,
    castBobber: castLayer?.querySelector('[data-cast="bobber"]') ?? null,
  };

  let tail: Element | null = null;
  let flops: Element[] = [];
  let splashes: Element[] = [];
  /** How many fish the bucket held at the last update, or null before the first. */
  let bucketTotal: number | null = null;
  /** A splash waiting for the next frame's time, and when the last one began. */
  let bucketSplashDue = false;
  let bucketSplashAt = -Infinity;
  const walkers = new Map<number, Walker>();
  let flyers: Flyer[] = [];
  /** Sales and bucket drops that have had their throw, so each flies once. */
  const thrown = new Set<string>();
  let primed = false;

  /* ---------------------------------------------------------------- */
  /* Weather                                                           */
  /* ---------------------------------------------------------------- */

  const gulls = svg.querySelector('[data-gulls]');
  const frameReef = animateReef(svg, SCENE.height, SCENE.height - WATER_Y);
  const swimmers = svg.querySelectorAll('[data-swimmer]');
  const deepSchools = svg.querySelectorAll('[data-school="buttonfish"]');
  let lastSwim = -1;
  let swimSeconds = 0;
  function swim(now: number, calm: boolean) {
    const n = Math.floor(now / AMBIENT_MS);
    if (lastSwim === n) return;
    // A motion preference change only affects the distance travelled from here.
    const steps = n - Math.max(0, lastSwim);
    swimSeconds += ((steps * AMBIENT_MS) / 1000) * (calm ? 0.3 : 1);
    lastSwim = n;
    let index = 0;
    const time = swimSeconds;
    schools.forEach(([cx, speed, depth, count, , fish], i) => {
      for (let j = 0; j < count; j++) {
        const lag = Math.ceil(j / 2);
        const turn = Math.sign(speed);
        const phase = time * 0.86 + i * 1.9 - j * 0.36;
        const spacing = lag * 23 + (j % 2) * 5;
        const x =
          ((((cx + speed * time - turn * spacing + 100) % 840) + 840) % 840) -
          100 +
          3 * Math.sin(phase * 2);
        // Curve below the bait before reaching either spot. The visitor's
        // shadow must be readable even when a whole school swims past.
        const bend = Math.min(1, Math.max(0, (x - (SPOTS.near.x - 150)) / 105));
        const deepBend = Math.min(1, Math.max(0, (x - (SPOTS.deep.x - 116)) / 72));
        const lane =
          depth +
          Math.max(0, 321 - depth) * bend * bend * (3 - 2 * bend) +
          (depth < 330 ? 24 * deepBend * deepBend * (3 - 2 * deepBend) : 0);
        const y =
          lane +
          lag * (j % 2 ? 7 : -7) +
          (calm ? 0 : 4 * Math.sin(phase) + 1.5 * Math.sin(time * 3 + j));
        const inBay = Math.min(1, Math.max(0, (x + 74) / 60), Math.max(0, (714 - x) / 60));
        move(swimmers[index], 'opacity', String(inBay));
        const scale =
          (fish === 'buttonfish' ? 0.28 : 0.62) *
          (1 - 0.07 * lag) *
          (calm ? 1 : 1 + 0.055 * Math.sin(phase * 7));
        move(
          swimmers[index++],
          'transform',
          `translate(${half(x)} ${half(y)}) scale(${(turn * scale).toFixed(2)} ${scale.toFixed(2)})`,
        );
      }
    });
  }
  function frameWeather(now: number, calm: boolean): void {
    // The slow things step along a dozen times a second.
    const time = Math.floor(now / AMBIENT_MS) * AMBIENT_MS;
    const seconds = time / 1000;
    const pace = calm ? 0.3 : 1;
    const flight = calm ? 0 : seconds;
    move(
      gulls,
      'transform',
      `translate(${tenth(SCENE.width - 77 + Math.sin(flight / 5) * 19)} ${tenth(WATER_Y - 100 + Math.sin(flight) * 4)}) scale(1 ${tenth(0.85 + 0.3 * Math.sin(flight * 4))})`,
    );

    const seed = calm ? BOIL_SEEDS[0] : BOIL_SEEDS[Math.floor(now / BOIL_MS) % BOIL_SEEDS.length];
    for (const noise of weather.boil) move(noise, 'seed', String(seed));

    // The stripes of the water slide along; the pattern repeats every 16.
    const slide = tenth((seconds * 5 * pace) % 16);
    move(weather.pattern, 'patternTransform', `rotate(-38) translate(${slide} 0)`);
    const swayX = calm ? 0 : tenth(Math.sin(seconds / 0.9) * 3);
    const swayY = calm ? 0 : tenth(Math.cos(seconds / 1.3) * 1);
    move(weather.surface, 'transform', `translate(${swayX} ${swayY})`);
    move(weather.wavelets, 'transform', `translate(${calm ? 0 : tenth(-swayX * 1.4)} 0)`);

    move(weather.rays, 'transform', `rotate(${calm ? 0 : tenth((seconds * 12) % 360)})`);
    CLOUDS.forEach((each, index) => {
      const x = ((each.x - CLOUD_FROM + seconds * each.speed * pace) % CLOUD_LAP) + CLOUD_FROM;
      move(weather.clouds[index], 'transform', `translate(${tenth(x)} ${each.y})`);
    });
  }

  /* ---------------------------------------------------------------- */
  /* The cat and the bucket                                            */
  /* ---------------------------------------------------------------- */

  function frameCat(view: SceneView, now: number, calm: boolean): void {
    const x = half(dockX(view.x));
    const time = Math.floor(now / AMBIENT_MS) * AMBIENT_MS;
    const busy = view.line !== 'none';
    let y = 0;
    if (!calm && view.walking) {
      // A step lifts the cat a little.
      y = view.step === 1 ? -1.5 : 0;
    } else if (!busy) {
      // Breathing. It stays in reduced motion, where it is the one sign of life.
      y = Math.sin(time / (calm ? 1100 : 700)) > 0.4 ? -1 : 0;
    }
    move(catLayer, 'transform', `translate(${x} ${DECK_Y + y})`);
    move(catLayer, 'data-x', String(x));
    if (view.lift && view.held && catLayer) {
      const paw = HELD[view.held];
      const p = calm ? 1 : view.liftProgress;
      const dx = (((LANDING.x - x) * view.facing) / CAT_SCALE - paw.x) * (1 - p);
      const dy =
        ((LANDING.y - DECK_Y - y) / CAT_SCALE - paw.y) * (1 - p) ** 2 - 23 * Math.sin(Math.PI * p);
      for (const layer of catLayer.querySelectorAll('[data-lift]'))
        move(
          layer,
          'transform',
          `translate(${dx} ${dy}) rotate(${-50 * (1 - p)} ${paw.x} ${paw.y})`,
        );
      move(
        catLayer.querySelector('[data-part="arm-raised"]'),
        'transform',
        `rotate(${68 * (1 - p) ** 2} 18 -68)`,
      );
    }

    if (tail) {
      const swing = calm ? 0 : Math.sin(time / (view.walking ? 160 : 520)) * (busy ? 3 : 6);
      move(tail, 'transform', `rotate(${tenth(swing)} -20 -40)`);
    }
  }

  /**
   * The fish in the bucket bob in the water and take turns to leap and wag.
   * With the cat beside the bucket they crowd up and leap more often, as if
   * waiting to be fed. A fish dropped in, or a tap on the bucket, makes them
   * all jump at once and throw up spray. Calm: they lie still.
   */
  function frameBucket(view: SceneView, now: number, calm: boolean): void {
    if (bucketSplashDue) {
      bucketSplashDue = false;
      if (!calm) bucketSplashAt = now;
    }
    const time = Math.floor(now / AMBIENT_MS) * AMBIENT_MS;
    const near = view.place === 'bucket';
    const since = time - bucketSplashAt;
    for (const element of flops) {
      const index = Number(element.getAttribute('data-flop'));
      const x = BUCKET_SLOTS[index] ?? 0;
      if (calm) {
        move(element, 'transform', `translate(${x} 0)`);
        continue;
      }
      // Everyone jumps for a splash, one just after another.
      const jump = (since - index * 70) / 650;
      let hop = jump > 0 && jump < 1 ? Math.sin(jump * Math.PI) * (9 + (index % 2) * 4) : 0;
      // Otherwise each fish has a go in turn, then lies still for a while.
      const turn = (time / 1000 + index * 1.7) % (near ? 2.2 : 5);
      const going = turn < 1.1;
      if (!hop && going && turn < 0.55) hop = Math.sin((turn / 0.55) * Math.PI) * (near ? 7 : 4);
      // A gentle bob, never down into the bucket's side.
      const bob = (1 + Math.sin(time / 420 + index * 1.3)) * (near ? 1.4 : 0.7);
      const wag = hop || going || near ? Math.sin(time / 55 + index) * (near ? 18 : 14) : 0;
      move(
        element,
        'transform',
        `translate(${x} ${tenth(-hop - bob)}) rotate(${tenth(wag)} 0 ${BUCKET_WATER_Y})`,
      );
    }
    const spray = !calm && since >= 0 && since < 560 ? since / 560 : null;
    for (const element of splashes) {
      move(element, 'opacity', spray === null ? '0' : String(tenth(1 - spray * spray)));
      move(
        element,
        'transform',
        spray === null ? '' : `translate(0 ${tenth(-9 * Math.sin(spray * Math.PI))})`,
      );
    }
  }

  /* ---------------------------------------------------------------- */
  /* Customers                                                         */
  /* ---------------------------------------------------------------- */

  function walker(each: CustomerView): Walker {
    const known = walkers.get(each.id);
    if (known) return known;
    if (!crowdLayer) throw new Error('Fishy: the scene has no crowd layer');
    const made = group(crowdLayer, 'data-customer', String(each.id));
    const fresh: Walker = {
      group: made,
      body: group(made, 'data-role', 'body'),
      bubble: group(made, 'data-role', 'bubble'),
      bodyKey: '',
      bubbleKey: '',
      // A newcomer steps on at the shore end. One who is already at the
      // counter when the scene first sees them is drawn there.
      x: each.slot !== null && !each.ready ? ENTRY_X : (QUEUE_X[each.slot ?? 0] ?? QUEUE_X[0] ?? 0),
      seen: Number.NaN,
    };
    walkers.set(each.id, fresh);
    return fresh;
  }

  function updateCrowd(view: SceneView): void {
    const here = new Set(view.customers.map((each) => each.id));
    for (const [id, each] of walkers) {
      if (here.has(id)) continue;
      each.group.remove();
      walkers.delete(id);
    }
    for (const each of view.customers) {
      const drawing = walker(each);
      // A customer faces the stall, and turns round to leave.
      const leaving = each.slot === null && (!each.served || each.holding);
      const bodyKey = `${each.look}|${each.mood}|${each.holding}|${leaving}`;
      if (drawing.bodyKey !== bodyKey) {
        drawing.bodyKey = bodyKey;
        drawing.body.innerHTML = sketch(
          customer(each.look, each.mood, each.holding ? each.order : null),
          { filter: 'wob-m', mirror: leaving, stroke: 2.4 },
        );
      }
      const asking = each.slot !== null && each.ready;
      const bubbleKey = asking ? each.order : '';
      if (drawing.bubbleKey !== bubbleKey) {
        drawing.bubbleKey = bubbleKey;
        const height = CUSTOMER_HEIGHT[each.look % CUSTOMER_HEIGHT.length] ?? 62;
        drawing.bubble.innerHTML = asking
          ? `<g transform="translate(0 ${-height - 3})"><g class="pop">` +
            sketch(orderBubble(each.order), { filter: 'wob-m', stroke: 2.2 }) +
            `</g></g>`
          : '';
      }
      move(drawing.group, 'data-order', each.order);
      move(
        drawing.group,
        'data-state',
        each.slot === null ? (each.served ? 'served' : 'gone') : each.ready ? 'waiting' : 'coming',
      );
    }
  }

  function frameCrowd(view: SceneView, now: number, calm: boolean): void {
    // A served customer waits at the counter for the fish to land before
    // turning to go. Until then the queue behind keeps its distance.
    const catching = (each: CustomerView): boolean =>
      each.slot === null && each.served && !each.holding;
    // IDs increase on arrival. A handover behind a customer never displaces them.
    const handovers = view.customers.filter(catching);
    const last = QUEUE_X.length - 1;
    for (const each of view.customers) {
      const drawing = walkers.get(each.id);
      if (!drawing) continue;
      const staying = catching(each);
      const held = handovers.filter((buyer) => buyer.id < each.id).length;
      const target = staying
        ? drawing.x
        : each.slot === null
          ? EXIT_X
          : (QUEUE_X[Math.min(each.slot + held, last)] ?? 0);
      const elapsed = Number.isNaN(drawing.seen) ? 0 : Math.max(now - drawing.seen, 0);
      drawing.seen = now;
      const reach = (CUSTOMER_SPEED * elapsed) / 1000;
      const gap = target - drawing.x;
      const walking = Math.abs(gap) > 0.01;
      drawing.x = Math.abs(gap) <= reach ? target : drawing.x + Math.sign(gap) * reach;

      move(drawing.group, 'transform', `translate(${half(drawing.x)} ${DECK_Y})`);
      // Walking is a bob. Waiting is a slow breath, each customer in its own time.
      const time = Math.floor(now / AMBIENT_MS) * AMBIENT_MS;
      const bob = calm
        ? 0
        : walking
          ? -Math.abs(Math.sin(now / 95)) * 3
          : Math.sin(time / 650 + each.id * 2) > 0.5
            ? -1
            : 0;
      const tilt = !calm && walking ? Math.sin(now / 95) * 4 : 0;
      move(drawing.body, 'transform', `translate(0 ${tenth(bob)}) rotate(${tenth(tilt)})`);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Things thrown through the air                                     */
  /* ---------------------------------------------------------------- */

  function fly(
    drawing: Drawing,
    scale: number,
    from: Point,
    to: Point,
    flight: Pick<Flyer, 'arc' | 'start' | 'lasts'>,
  ): void {
    if (!flyerLayer) return;
    const element = group(flyerLayer, 'data-flyer', '');
    element.setAttribute('visibility', 'hidden');
    element.innerHTML = sketch(drawing, { at: `scale(${scale})`, scale, filter: '', stroke: 2.2 });
    flyers.push({ element, from, to, ...flight });
  }

  function throwThings(view: SceneView, now: number, calm: boolean): void {
    const news: Array<() => void> = [];
    for (const each of view.customers) {
      if (each.slot !== null || !each.served) continue;
      const at = now - each.leftFor;
      const key = `sale:${each.id}:${Math.round(at)}`;
      if (thrown.has(key)) continue;
      thrown.add(key);
      const order = ORDERS[each.order];
      const theirX = walkers.get(each.id)?.x ?? QUEUE_X[0] ?? 0;
      const catAt = dockX(view.x);
      news.push(() => {
        // The fish go over the counter to the customer, the coins come back.
        for (let i = 0; i < order.count; i += 1) {
          fly(
            order.fish ? fish(order.fish) : candyCane(),
            order.fish === 'buttonfish' ? 0.34 : 0.6,
            { x: catAt - 22, y: DECK_Y - 56 },
            { x: theirX + 12, y: DECK_Y - 28 },
            { arc: 52, start: at + i * 90, lasts: HANDOVER_MS - 60 },
          );
        }
        const coins = Math.min(order.pays, 4);
        for (let i = 0; i < coins; i += 1) {
          fly(
            coin(),
            0.62,
            { x: theirX + 8, y: DECK_Y - 34 },
            { x: COUNTER.x - 14 + i * 9, y: COUNTER.y - 4 },
            { arc: 38, start: at + 180 + i * 90, lasts: 420 },
          );
        }
      });
    }
    if (view.thrownBack) {
      const key = `back:${view.thrownBack.at}`;
      if (!thrown.has(key)) {
        thrown.add(key);
        const { what, at } = view.thrownBack;
        const tip = ROD[view.hasRod ? 'long' : 'short'].held.tip;
        const spot = SPOTS[view.spot];
        news.push(() =>
          fly(
            what === 'tiddler' ? (view.thrownBack?.prawn ? prawn : minnow()) : thing(what),
            what === 'tiddler' ? 0.42 : 0.9,
            { x: tip.x, y: tip.y + HANG },
            { x: spot.x, y: spot.y - 4 },
            { arc: 34, start: at, lasts: 480 },
          ),
        );
      }
    }
    if (view.stowing) {
      const key = `stow:${view.stowing.at}`;
      if (!thrown.has(key)) {
        thrown.add(key);
        const { fish: id, at } = view.stowing;
        const catAt = dockX(view.x);
        news.push(() =>
          fly(
            fish(id),
            id === 'buttonfish' ? 0.5 : 0.85,
            { x: catAt + view.facing * 32, y: DECK_Y - 96 },
            { x: BUCKET_X, y: DECK_Y - 26 },
            { arc: 8, start: at, lasts: STOW_MS },
          ),
        );
      }
    }
    // What had already happened when the scene first looked is not replayed,
    // and in reduced motion nothing is thrown.
    if (primed && !calm) for (const launch of news) launch();
    primed = true;

    flyers = flyers.filter((each) => {
      const through = (now - each.start) / each.lasts;
      if (through >= 1 || calm) {
        each.element.remove();
        return false;
      }
      if (through < 0) return true;
      const x = each.from.x + (each.to.x - each.from.x) * through;
      const y =
        each.from.y + (each.to.y - each.from.y) * through - each.arc * 4 * through * (1 - through);
      each.element.setAttribute('visibility', 'visible');
      each.element.setAttribute(
        'transform',
        `translate(${half(x)} ${half(y)}) rotate(${Math.round(through * 220)})`,
      );
      return true;
    });
  }

  /* ---------------------------------------------------------------- */
  /* The cast and the fight                                            */
  /* ---------------------------------------------------------------- */

  function frameCast(view: SceneView, through: number): void {
    const tip = ROD[view.hasRod ? 'long' : 'short'].held.tip;
    const spot = SPOTS[view.spot];
    // Fast off the rod, slowing as it comes down on the water.
    const eased = 1 - (1 - through) * (1 - through);
    const rise = 46 * 4 * eased * (1 - eased);
    const x = half(tip.x + (spot.x - tip.x) * eased);
    const y = half(tip.y + (spot.y - 6 - tip.y) * eased - rise);
    move(parts.castBobber, 'transform', `translate(${x} ${y}) rotate(${Math.round(eased * 300)})`);
    const middle = { x: half((tip.x + x) / 2), y: half((tip.y + y) / 2 - 14 * (1 - eased)) };
    move(parts.castLine, 'd', `M${tip.x},${tip.y} Q${middle.x},${middle.y} ${x},${y}`);
  }

  /**
   * Whatever is in the circle: a fish or a tiddler as a shadow under the
   * water, or a thing afloat on it. A tiddler is the minnow's shape at well
   * under half the size, and it darts where a proper fish glides.
   */
  function frameVisitor(
    view: SceneView,
    visitor: VisitorView | null,
    now: number,
    calm: boolean,
  ): void {
    const swims = visitor?.kind === 'fish' || visitor?.kind === 'tiddler';
    move(approachLayer, 'visibility', swims ? 'visible' : 'hidden');
    move(driftLayer, 'visibility', visitor && !swims ? 'visible' : 'hidden');
    if (!visitor) return;

    const spot = SPOTS[view.spot];
    const x = spot.x + visitor.x * (spot.rx + 4) + (visitor.pet ? 9 : 0);
    if (swims) move(approachLayer, 'opacity', String(visitor.visibility ?? 1));
    if (visitor.kind === 'fish')
      lastFish = { x, y: spot.y + visitor.y * (spot.ry + 6), fish: view.target };
    if (visitor.kind === 'fish' || visitor.kind === 'tiddler') {
      const shape = visitor.kind === 'tiddler' ? 'minnow' : view.target;
      lastPet = visitor.pet ?? null;
      draw('approach', visitor.prawn ? 'prawn' : (lastPet ?? shape), () =>
        visitor.prawn ? `<path d="${curl}"/>` : lastPet ? petArt(lastPet, true) : fishShadow(shape),
      );
      const size = visitor.kind === 'tiddler' ? TIDDLER_SIZE : FISH_SIZE[view.target];
      // A tiddler at the bait shivers.
      const atBait = Math.abs(visitor.x - BAIT_SPOT.tiddler.x) < 0.02;
      const shiver = !calm && visitor.kind === 'tiddler' && atBait ? Math.sin(now / 30) : 0;
      const y = spot.y + 7 + visitor.y * (spot.ry + 6);
      move(
        approachLayer,
        'transform',
        `translate(${half(x + shiver)} ${half(y)}) scale(${visitor.facing * size} ${size})`,
      );
      return;
    }
    const afloat = visitor.kind;
    draw('drift', afloat, () => sketch(thing(afloat), { filter: 'wob-m', stroke: 2.2 }));
    // It rides the water: up and down a little, tipping as it goes.
    const time = Math.floor(now / AMBIENT_MS) * AMBIENT_MS;
    const rise = calm ? 0 : Math.sin(time / 260) * 1.2;
    const tip = calm ? 0 : Math.sin(time / 340) * 9;
    const y = spot.y - 3 + visitor.y * (spot.ry + 6) + rise;
    move(driftLayer, 'transform', `translate(${half(x)} ${half(y)}) rotate(${tenth(tip)})`);
  }

  function frameFight(view: SceneView, fight: FightView, now: number, calm: boolean): void {
    const degrees = LEAN[view.pose] ?? 0;
    const grip = lean(GRIP, degrees);
    const reel = lean(REEL, degrees);
    // The rod bends with the load on the line, and eases when the button is up.
    const bend = fight.holding ? 0.55 + fight.tension * 0.95 : 0.2 + fight.tension * 0.6;
    const rod = rodAt(view.hasRod ? 'long' : 'short', bend);
    move(parts.rod, 'stroke', view.seaRod ? 'url(#coil)' : 'inherit');
    move(parts.rod, 'stroke-width', view.seaRod ? '6' : 'inherit');
    move(parts.rod, 'd', rodPath(grip, rod));
    move(parts.reel, 'cx', String(reel.x));
    move(parts.reel, 'cy', String(reel.y));
    move(parts.reelWash, 'cx', String(reel.x));
    move(parts.reelWash, 'cy', String(reel.y));

    // The fish thrashes when it pulls and sways when it does not.
    const at = fishPoint(view.spot, fight.distance);
    const sway =
      calm || fight.rest ? 0 : fight.pulling ? Math.sin(now / 45) * 3 : Math.sin(now / 170) * 1.2;
    const run = fight.move?.style === 'runner';
    const jump = fight.move?.style === 'leaper';
    const bolt = fight.move?.style === 'sulker';
    const feint = fight.rest === 'feint';
    const progress = fight.move?.progress ?? 0;
    const winding = progress < 0;
    const wind = winding ? (calm ? 1 : 1 + progress) : 0;
    const arc = jump && fight.pulling && !calm ? 4 * progress * (1 - progress) : 0;
    const lunge = run && !calm ? (winding ? -6 * wind : 22 * Math.sin(Math.PI * progress)) : 0;
    // A fish jumping near the pier arcs out past the planks.
    const lift = 70 * arc;
    const clearance = Math.max(0, DECK_END + 26 - at.x - sway);
    const burst = bolt && fight.pulling && !calm ? Math.sin(Math.PI * progress) : 0;
    const x = half(at.x + sway + lunge + 22 * burst + clearance * Math.min(1, lift / 34));
    // The angler hangs nose down, then darts up and away from the planks.
    const depth =
      fight.rest === 'heavy' ? 16 : bolt && !calm ? 16 * (1 - progress) - 22 * burst : 0;
    const y = half(
      at.y +
        depth +
        (jump && !calm ? 10 * wind - lift : calm || !fight.pulling ? 0 : Math.cos(now / 38) * 1.5),
    );

    // A held line is tight. A loose one sags. A pull makes a tight line shake.
    const tip = rod.tip;
    const shake = !calm && fight.pulling && fight.holding ? Math.sin(now / 24) * 3.5 : 0;
    const sag = winding
      ? (run || bolt ? -12 : 22) * wind
      : feint
        ? 30
        : run || fight.holding
          ? shake
          : 12;
    const middle = { x: half((tip.x + x) / 2 - sag * 0.4), y: half((tip.y + y) / 2 + sag) };
    move(
      parts.line,
      'd',
      sag === 0
        ? `M${tip.x},${tip.y} L${x},${y - 2}`
        : `M${tip.x},${tip.y} Q${middle.x},${middle.y} ${x},${y - 2}`,
    );

    move(parts.water, 'transform', `translate(${x} ${jump ? at.y : y})`);
    move(parts.wake, 'visibility', run && fight.pulling ? 'visible' : 'hidden');
    const clearOfWater = !jump || calm || lift > 39;
    move(parts.burst, 'visibility', !run && fight.pulling && clearOfWater ? 'visible' : 'hidden');
    move(parts.shout, 'visibility', fight.cue ? 'visible' : 'hidden');
    if (parts.shout && parts.shout.textContent !== (fight.cue ?? ''))
      parts.shout.textContent = fight.cue ?? '';
    // Keep the word on the paper, clear of the cat and the right-hand edge.
    move(parts.shout, 'x', String(Math.min(Math.max(x, DECK_END + 44), SCENE.width - 42)));
    move(parts.shout, 'y', String(Math.min(y - 24, WATER_Y - 12)));

    // The fish itself, seen through the water: it faces out to sea when it
    // pulls, and comes round to the dock when it is being reeled in.
    const size = view.target === 'buttonfish' ? 0.55 : 0.95;
    const facing = fight.pulling || (winding && !feint && fight.rest !== 'heavy') ? 1 : -1;
    lastLift = lift;
    lastFish = { x: x + facing * 4, y: y + 2 + lift, fish: view.target };
    let angle = 0;
    if (jump) angle = winding ? 45 * wind : calm ? -45 : 110 * (progress - 0.5);
    if (fight.rest === 'heavy') angle = -65 + 20 * wind;
    if (feint) angle = 155 + 170 * wind;
    move(approachLayer, 'visibility', 'visible');
    move(
      approachLayer,
      'transform',
      `translate(${x + facing * 4} ${y + 9}) rotate(${tenth(angle)}) scale(${facing * size} ${size})`,
    );
  }

  return {
    poke() {
      bucketSplashDue = true;
    },
    update(view) {
      for (const group of deepSchools)
        move(group, 'visibility', view.hasRod ? 'visible' : 'hidden');
      draw(
        'spots',
        `${view.spot}|${view.hasRod}`,
        () =>
          spotLabel('near', view) +
          spotLabel('deep', view) +
          (view.spot === 'ocean' ? spotLabel('ocean', view) : ''),
      );
      draw('stall', String(view.hasStall), () =>
        view.hasStall
          ? sketch(stall(), { at: `translate(${STALL_X} ${RISE})` }) +
            text(STALL_X + 42, 31 + RISE, 'FISH') +
            text(STALL_X + 42, 49 + RISE, 'STALL')
          : sketch(crate(), { at: `translate(${STALL_X} ${RISE})` }) +
            text(STALL_X + 42, 103 + RISE, 'SELL'),
      );
      const total = basketCount(view.basket);
      if (
        draw('bucket', `${view.bucket.join(',')}|${total}`, () => {
          const count = total > 0 ? text(BUCKET_X, DECK_Y - 5, `×${total}`) : '';
          const fishes: readonly FishId[] = view.bucket;
          return (
            sketch(bucket(fishes), { at: `translate(${BUCKET_X} ${DECK_Y})`, filter: 'wob-m' }) +
            count
          );
        })
      ) {
        flops = [...(bucketLayer?.querySelectorAll('[data-flop]') ?? [])];
        splashes = [...(bucketLayer?.querySelectorAll('[data-splash]') ?? [])];
      }
      // A fish put in the bucket lands with a splash.
      if (bucketTotal !== null && total > bucketTotal) bucketSplashDue = true;
      bucketTotal = total;
      // A nibble moves the bobber, not the rod.
      const rodLine = view.line === 'nibble' || view.line === 'bump' ? 'waiting' : view.line;
      draw(
        'tackle',
        `${rodLine}|${view.seaRod}|${view.spot}|${view.hasRod}|${view.snag ?? ''}`,
        () => tackle(view),
      );
      draw('bobber', `${view.line}|${view.spot}`, () => bobberInWater(view));
      // The lightning rod wears a yellow bolt by the reel while it is in the cat's paw.
      const charged = view.lightning && view.line !== 'none';
      draw('lightning', String(charged), () => (charged ? sketch(LIGHTNING) : ''));
      const scuba = view.spot === 'ocean';
      const catKey = `${view.pose}|${view.held ?? ''}|${view.heldCm}|${view.step}|${view.blink}|${view.facing}|${view.lift}|${scuba}`;
      if (
        draw('cat', catKey, () => {
          const degrees = LEAN[view.pose] ?? 0;
          const turn = degrees === 0 ? '' : `rotate(${degrees}) `;
          return sketch(
            cat(view.pose, view.held, view.heldSize, {
              step: view.step,
              blink: view.blink,
              lift: view.lift,
              scuba,
            }),
            {
              at: `${turn}scale(${CAT_SCALE})`,
              scale: CAT_SCALE,
              filter: 'wob-m',
              mirror: view.facing < 0,
            },
          );
        })
      ) {
        tail = catLayer?.querySelector('[data-part="tail"]') ?? null;
      }
      draw(
        'effects',
        `${view.royal !== null}|${view.line}|${view.catchShown}|${view.caneShown}|${view.held ?? ''}|${view.heldCm}|${view.newBest}|${view.hasRod}|${view.snag ?? ''}|${view.thrownBack?.what ?? ''}`,
        () => effects(view),
      );
      updateCrowd(view);
      // Taken out of the drawing, not hidden: its parts set their own visibility.
      move(fightLayer, 'display', view.line === 'fighting' ? 'inline' : 'none');
      move(
        castLayer,
        'display',
        view.line === 'casting' || view.line === 'returning' ? 'inline' : 'none',
      );
    },

    frame(view, motion) {
      const { now, calm } = motion;
      move(weather.shower, 'display', view.raining ? 'inline' : 'none');
      if (view.raining)
        move(
          weather.shower,
          'transform',
          `translate(${583 + (calm ? 0 : Math.round(9 * Math.sin((Math.floor(now / AMBIENT_MS) * AMBIENT_MS) / 4400)))} 117) scale(.8)`,
        );
      const arrived = view.x > PLACE_X.bucket - 10 ? view.follower : null;
      move(follower, 'display', arrived === null ? 'none' : 'inline');
      if (arrived !== null) {
        const remaining = Math.max(0, Math.min(motion.daylight, arrived + FOLLOW_MS - now) / 400);
        const leaving = 1 + (view.x - PLACE_X.bucket) / 10;
        move(follower, 'opacity', String(Math.min(1 - (motion.cast ?? 0), remaining, leaving)));
        const elapsed = Math.floor((now - arrived) / AMBIENT_MS) * AMBIENT_MS;
        const spot = SPOTS[view.spot];
        following?.forEach((fish, i) => {
          const swimIn = calm ? 0 : Math.max(0, 1 - elapsed / (900 + i * 220));
          const sway = calm ? 0 : Math.sin(elapsed / 590 + i);
          const side = i === 0 ? -1 : 1;
          const x = half(spot.x + side * (26 + 3 * sway + (i === 0 ? 8 : 14) * swimIn ** 2));
          const y = half(Math.max(278, spot.y) - (i === 0 ? 1 : 11) + 2 * sway);
          const size = i === 0 ? 1 : 0.44;
          move(fish, 'transform', `translate(${x} ${y}) scale(${-side * size} ${size})`);
        });
      }
      if (view.royal !== null) {
        const p = view.royal;
        const rise = calm ? 1 : Math.min(1, p * 4);
        const queen = svg.querySelector('[data-legend]');
        move(
          queen,
          'transform',
          `translate(${LANDING.x + 40 * rise} ${LANDING.y - 78 * rise - (calm ? 0 : 12 * Math.sin(p * Math.PI * 3))}) scale(1.3)`,
        );
        move(queen, 'opacity', String(Math.min(1, (1 - p) * 6)));
      }
      frameMiss(view, now, calm);
      if (!motion.fight) lastLift = 0;
      if (!motion.fight && motion.visitor?.kind !== 'fish') lastFish = null;
      swim(now, calm);
      move(weather.light, 'transform', view.hasStall ? 'translate(142 150)' : 'translate(142 126)');
      const sun = sunPosition(motion.daylight);
      move(weather.sun, 'transform', `translate(${tenth(sun.x)} ${tenth(sun.y)})`);
      frameWeather(now, calm);
      frameReef(now, calm, view.reefLevel);
      frameCat(view, now, calm);
      frameBucket(view, now, calm);
      frameCrowd(view, now, calm);
      throwThings(view, now, calm);
      if (motion.cast !== null) frameCast(view, motion.cast);
      if (view.line === 'returning' && view.miss)
        frameCast(view, calm ? 0 : 1 - (now - view.miss.at) / 600);

      const airborne = motion.fight?.move?.style === 'leaper' && motion.fight.pulling && !calm;
      move(layers.get('spots'), 'visibility', motion.fight?.styled ? 'hidden' : 'visible');
      move(approachLayer, 'class', airborne ? '' : 'shadow shadow--line');
      if (motion.fight) {
        move(approachLayer, 'opacity', '1');
        lastPet = view.fightingPet;
        draw('approach', airborne ? 'jump:' + view.target : (lastPet ?? view.target), () =>
          airborne
            ? sketch(fish(view.target), { filter: 'wob-m' })
            : lastPet
              ? petArt(lastPet, true)
              : fishShadow(view.target),
        );
        move(driftLayer, 'visibility', 'hidden');
        frameFight(view, motion.fight, now, calm);
        return;
      }
      frameVisitor(view, view.line === 'casting' ? null : motion.visitor, now, calm);
    },
  };
}
