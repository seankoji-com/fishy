/**
 * The dock scene: one SVG, drawn in layers from the sky down to the cat.
 * Each layer is redrawn only when what it shows has changed. The parts that
 * move every frame (the fish shadow, and the rod, line and fish in a fight)
 * are moved by attribute, not redrawn.
 */
import { FIGHT_ESCAPE, FIGHT_START } from '../game/rules';
import type { Basket, FishId, SpotId } from '../game/rules';
import {
  CAT_SCALE,
  COLOUR,
  PAPER,
  bobber,
  cat,
  coin,
  fishShadow,
  minnow,
  padlock,
  sketch,
  type CatPose,
  type Drawing,
} from './art';
import { catchLabel, type FightView, type SceneView } from './view';

export const SCENE = { width: 400, height: 310 } as const;

const DECK_Y = 150;
const CAT_X = 142;
const WATER_Y = 178;

interface Point {
  readonly x: number;
  readonly y: number;
}

/** Centre and size of each fishing spot, in scene units. */
export const SPOTS: Readonly<Record<SpotId, { x: number; y: number; rx: number; ry: number }>> = {
  near: { x: 252, y: 222, rx: 30, ry: 11 },
  deep: { x: 346, y: 258, rx: 34, ry: 12 },
};

/** Where a fish is landed: in the water just off the end of the dock. */
const LANDING: Point = { x: 214, y: 194 };
/** How far past its spot a fish is drawn when it is about to get away. */
const RUN_OUT: Point = { x: 30, y: 7 };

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

/** Where the rod leaves the paw and where the reel sits, with the cat upright. */
const GRIP: Point = { x: 170, y: 108 };
const REEL: Point = { x: 188, y: 95.5 };

const ROD: Readonly<
  Record<
    'short' | 'long',
    { held: RodShape; bent: RodShape; propped: { path: string; tip: Point } }
  >
> = {
  short: {
    held: { ctrl: { x: 204, y: 74 }, tip: { x: 228, y: 54 } },
    bent: { ctrl: { x: 206, y: 66 }, tip: { x: 232, y: 72 } },
    propped: { path: 'M193,150 L201,72', tip: { x: 201, y: 72 } },
  },
  long: {
    held: { ctrl: { x: 216, y: 62 }, tip: { x: 272, y: 30 } },
    bent: { ctrl: { x: 224, y: 48 }, tip: { x: 276, y: 56 } },
    propped: { path: 'M193,150 L212,52', tip: { x: 212, y: 52 } },
  },
};

function half(value: number): number {
  return Math.round(value * 2) / 2;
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
  const dx = point.x - CAT_X;
  const dy = point.y - DECK_Y;
  return {
    x: half(CAT_X + dx * Math.cos(angle) - dy * Math.sin(angle)),
    y: half(DECK_Y + dx * Math.sin(angle) + dy * Math.cos(angle)),
  };
}

function waves(fromX: number, y: number, count: number): string {
  return `M${fromX},${y} q10,-5 20,0` + ' t20,0'.repeat(count - 1);
}

/**
 * Size of every word in the scene, in scene units. On a phone 360px wide the
 * scene is drawn at 0.84 of its size, so this comes out a little over 14px.
 * Do not letter anything smaller.
 */
export const LETTER_SIZE = 17;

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

function defs(): string {
  return `<defs>
    <filter id="wob" filterUnits="userSpaceOnUse" x="-10" y="-10" width="${SCENE.width + 20}" height="${SCENE.height + 20}">
      <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="4" result="noise"/>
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
      <rect width="16" height="7" fill="${COLOUR.waterDark}"/>
    </pattern>
    <pattern id="planks" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(12)">
      <rect width="18" height="18" fill="${COLOUR.dockLight}"/>
      <rect width="9" height="18" fill="${COLOUR.dockDark}"/>
    </pattern>
  </defs>`;
}

function sky(): Drawing {
  const rays = [0, 45, 90, 135, 180, 225, 270, 315]
    .map((angle) => `<path d="M0,-21 V-27" transform="rotate(${angle} 356 40) translate(356 40)"/>`)
    .join('');
  return {
    ink:
      `<circle class="p" cx="356" cy="40" r="16"/>${rays}` +
      `<path class="p" d="M236,48 c-10,1 -13,-10 -4,-13 c0,-9 12,-12 17,-5 c6,-8 20,-5 19,5 c10,-1 12,12 2,13 Z"/>`,
    wash: `<circle cx="356" cy="40" r="17" fill="${COLOUR.yellow}"/>`,
  };
}

function posts(): Drawing {
  const xs = [28, 100, 172];
  return {
    ink: xs.map((x) => `<path class="p" d="M${x},158 V206 H${x + 11} V158"/>`).join(''),
    wash: xs
      .map((x) => `<rect x="${x}" y="160" width="11" height="46" fill="${COLOUR.dockDark}"/>`)
      .join(''),
  };
}

function water(): string {
  const shape = `${waves(-20, WATER_Y, 22)} V${SCENE.height + 10} H-20 Z`;
  return `<g class="wash" transform="translate(3 2)"><path d="${shape}" fill="url(#water)"/></g>`;
}

function waterline(): Drawing {
  return {
    ink:
      `<path d="${waves(0, WATER_Y, 20)}"/>` +
      `<path d="M212,200 q5,-4 10,0 t10,0 M300,214 q5,-4 10,0 t10,0 M206,262 q5,-4 10,0 t10,0 M258,290 q5,-4 10,0 t10,0 M40,236 q5,-4 10,0 t10,0 M120,278 q5,-4 10,0 t10,0"/>`,
    wash: '',
  };
}

function deck(): Drawing {
  return {
    ink:
      `<rect class="p" x="-6" y="${DECK_Y}" width="210" height="12" rx="2"/>` +
      `<path d="M34,${DECK_Y} v12 M70,${DECK_Y} v12 M104,${DECK_Y} v12 M138,${DECK_Y} v12 M170,${DECK_Y} v12"/>`,
    wash: `<rect x="-6" y="${DECK_Y}" width="210" height="12" fill="url(#planks)"/>`,
  };
}

/** The market crate that stands on the dock until the stall is bought. */
function crate(): Drawing {
  return {
    ink:
      `<path d="M45,122 V110"/>` +
      `<rect class="p" x="20" y="87" width="50" height="23" rx="2"/>` +
      `<rect class="p" x="23" y="122" width="44" height="28" rx="1.5"/>` +
      `<path d="M23,131.5 H67 M23,141 H67"/>`,
    wash:
      `<rect x="20" y="87" width="50" height="23" fill="${COLOUR.yellow}"/>` +
      `<rect x="23" y="122" width="44" height="28" fill="${COLOUR.dock}"/>`,
  };
}

/** The hand-lettered Fish Stall, with its standing order on the counter. */
function stall(): Drawing {
  const stripes = [0, 1, 2, 3, 4, 5]
    .map(
      (index) =>
        `<rect x="${index * 14}" y="60" width="14" height="17" fill="${index % 2 === 0 ? COLOUR.pinkSoft : COLOUR.yellow}"/>`,
    )
    .join('');
  const fishOnCounter = [26, 54]
    .map((x) => `<g transform="translate(${x} 128) scale(0.52)">${minnow().ink}</g>`)
    .join('');
  const fishWash = [26, 54]
    .map((x) => `<g transform="translate(${x} 128) scale(0.52)">${minnow().wash}</g>`)
    .join('');
  return {
    ink:
      `<path d="M8,114 V74 M76,114 V74"/>` +
      `<path d="M24,56 V60 M60,56 V60"/>` +
      `<rect class="p" x="15" y="17" width="54" height="39" rx="2"/>` +
      `<path class="p" d="M0,60 H84 V72 q-7,8 -14,0 q-7,8 -14,0 q-7,8 -14,0 q-7,8 -14,0 q-7,8 -14,0 q-7,8 -14,0 Z"/>` +
      `<path d="M14,60 V72 M28,60 V72 M42,60 V72 M56,60 V72 M70,60 V72"/>` +
      `<rect class="p" x="5" y="119" width="74" height="31" rx="1.5"/>` +
      `<rect class="p" x="2" y="114" width="80" height="6" rx="1.5"/>` +
      `<g stroke-width="1.7">${fishOnCounter}</g>` +
      `<g transform="translate(62 142) scale(0.5)" stroke-width="3.4">${coin().ink}</g>`,
    wash:
      stripes +
      `<rect x="15" y="17" width="54" height="39" fill="${COLOUR.yellow}"/>` +
      `<rect x="2" y="114" width="80" height="36" fill="${COLOUR.dock}"/>` +
      fishWash +
      `<g transform="translate(62 142) scale(0.5)">${coin().wash}</g>`,
  };
}

function basketDrawing(contents: Basket): Drawing {
  const total = contents.minnow + contents.buttonfish;
  const showing: FishId[] = [];
  for (let i = 0; i < Math.min(total, 3); i += 1) {
    showing.push(i < contents.buttonfish ? 'buttonfish' : 'minnow');
  }
  const xs = [91, 97, 103];
  const tails = showing
    .map((_, i) => {
      const x = xs[i] ?? 97;
      return `<path class="p" d="M${x},134 c-1,-5 -4,-8 -4,-11 c3,1 5,1 7,-1 c0,4 -1,8 -1,12"/>`;
    })
    .join('');
  const tailWash = showing
    .map((id, i) => {
      const x = xs[i] ?? 97;
      const colour = id === 'buttonfish' ? COLOUR.orange : COLOUR.minnow;
      return `<circle cx="${x - 0.5}" cy="127" r="5" fill="${colour}"/>`;
    })
    .join('');
  return {
    // The band across an empty basket makes way for the count on a full one.
    ink:
      tails +
      `<path class="p" d="M84,133 L88,150 H106 L110,133 Z"/>` +
      (total === 0 ? `<path d="M86,139 H108"/>` : ''),
    wash: tailWash + `<path d="M84,133 L88,150 H106 L110,133 Z" fill="${COLOUR.dockLight}"/>`,
  };
}

function spotRing(id: SpotId, view: SceneView): string {
  const spot = SPOTS[id];
  const open = id === 'near' || view.hasRod;
  const selected = view.spot === id;
  const ring = selected
    ? `<ellipse class="ring ring--on" cx="${spot.x}" cy="${spot.y}" rx="${spot.rx}" ry="${spot.ry}"/>`
    : `<ellipse class="ring" cx="${spot.x}" cy="${spot.y}" rx="${spot.rx}" ry="${spot.ry}"/>`;
  const glow = selected
    ? `<g class="wash" transform="translate(3 2)"><ellipse cx="${spot.x}" cy="${spot.y}" rx="${spot.rx}" ry="${spot.ry}" fill="none" stroke="${COLOUR.pinkSoft}" stroke-width="6"/></g>`
    : '';
  if (!open) {
    return (
      ring +
      sketch(padlock(), { at: `translate(${spot.x} ${spot.y - 3})`, stroke: 2.2 }) +
      text(spot.x - 4, spot.y + 28, 'Longer Rod', { halo: true }) +
      text(spot.x - 4, spot.y + 44, 'opens this', { halo: true })
    );
  }
  const label = id === 'near' ? 'near' : 'deep';
  return glow + ring + text(spot.x, spot.y + spot.ry + 18, label, { halo: true });
}

/** Fish idling near a spot while no line is in the water there. */
function restingShadows(id: SpotId, view: SceneView): string {
  const spot = SPOTS[id];
  if (id === 'deep') {
    if (!view.hasRod) return '';
    return `<g class="shadow drift"><g transform="translate(${spot.x + 4} ${spot.y + 3}) scale(0.36)">${fishShadow('buttonfish')}</g></g>`;
  }
  return (
    `<g class="shadow drift"><g transform="translate(${spot.x - 12} ${spot.y + 3}) scale(0.62)">${fishShadow('minnow')}</g></g>` +
    `<g class="shadow drift drift--late"><g transform="translate(${spot.x + 14} ${spot.y - 3}) scale(-0.55 0.55)">${fishShadow('minnow')}</g></g>`
  );
}

const REEL_INK = `<circle class="p" cx="${REEL.x}" cy="${REEL.y}" r="3.6"/>`;
const REEL_WASH = `<circle cx="${REEL.x}" cy="${REEL.y}" r="4" fill="${COLOUR.yellow}"/>`;

/** The rod and line while nothing moves by the frame. A fight draws its own. */
function tackle(view: SceneView): string {
  const size = view.hasRod ? 'long' : 'short';
  const rod = ROD[size];
  if (view.line === 'fighting') return '';
  if (view.line === 'none') {
    const shape = rod.propped;
    const end = { x: shape.tip.x + 3, y: shape.tip.y + 21 };
    const ink =
      `<path d="${shape.path}"/>` +
      `<path d="M189.5,150 v-7 h7 v7"/>` +
      `<path stroke-width="1.5" d="M${shape.tip.x},${shape.tip.y} q7,9 3,16"/>`;
    return (
      sketch({ ink, wash: '' }) +
      sketch(bobber(), { at: `translate(${end.x} ${end.y}) scale(0.8)`, scale: 0.8 })
    );
  }
  if (view.line === 'snapped') {
    // The rod springs back up and what is left of the line curls from its tip.
    const shape = rod.held;
    const ink =
      `<path d="${rodPath(GRIP, shape)}"/>` +
      REEL_INK +
      `<path data-part="broken-line" stroke-width="1.5" d="M${shape.tip.x},${shape.tip.y} q9,7 3,15 q-7,7 2,12 q6,3 2,8"/>`;
    return sketch({ ink, wash: REEL_WASH });
  }
  const biting = view.line === 'biting';
  const shape = biting ? rod.bent : rod.held;
  const spot = SPOTS[view.spot];
  const tip = shape.tip;
  const line = biting
    ? `M${tip.x},${tip.y} L${spot.x},${spot.y - 2}`
    : `M${tip.x},${tip.y} Q${(tip.x + spot.x) / 2 - 8},${(tip.y + spot.y) / 2 + 16} ${spot.x},${spot.y - 10}`;
  const ink =
    `<path d="${rodPath(GRIP, shape)}"/>` + REEL_INK + `<path stroke-width="1.5" d="${line}"/>`;
  return sketch({ ink, wash: REEL_WASH });
}

/**
 * The bobber says what the fish is doing, and reading it is the game:
 * it rocks while nothing happens, twitches at a nibble, and goes right under
 * with a splash at the real bite.
 */
function bobberInWater(view: SceneView): string {
  const line = view.line;
  if (line !== 'waiting' && line !== 'nibble' && line !== 'biting') return '';
  const spot = SPOTS[view.spot];
  const at = `<g data-bobber="${line}" transform="translate(${spot.x} ${spot.y})">`;
  if (line === 'biting') {
    return (
      at +
      // Under the water the bobber is only a shape.
      `<g class="bob bob--under">${sketch(bobber(), { filter: '' })}</g>` +
      `<g class="ink" stroke-width="1.8"><path d="M-14,5 q14,7 28,0 M-22,7 q22,12 44,0"/></g>` +
      `<g class="ink splash" stroke-width="1.8"><path d="M-9,-4 l-6,-9 M9,-4 l6,-9 M0,-6 v-10 M-17,0 l-8,-4 M17,0 l8,-4"/></g>` +
      `</g>`
    );
  }
  const ripples =
    line === 'nibble'
      ? `<g class="ink ripple" stroke-width="1.6"><path d="M-12,3 q12,6 24,0"/></g>`
      : `<g class="ink" stroke-width="1.6"><path d="M-11,3 q11,5 22,0"/></g>`;
  const bob = line === 'nibble' ? 'bob bob--nibble' : 'bob';
  return `${at}${ripples}<g class="${bob}">${sketch(bobber(), { filter: '' })}</g></g>`;
}

/** A word with a swipe of highlighter behind it. */
function shout(x: number, y: number, words: string, colour: string): string {
  const width = words.length * 7.3 + 8;
  return (
    `<g class="wash" transform="translate(3 2)"><rect x="${x - 4}" y="${y - 16}" width="${width}" height="20" rx="4" fill="${colour}"/></g>` +
    text(x, y, words, { anchor: 'start' })
  );
}

function effects(view: SceneView): string {
  if (view.line === 'biting') {
    return (
      `<g class="ink alert" stroke-width="4.4"><path d="M170,17 L169,33"/><path stroke-width="5.4" d="M168.6,42 L168.6,42.2"/></g>` +
      `<g class="ink" stroke-width="1.8"><path d="M154,22 l-6,-5 M184,22 l6,-5 M186,36 l7,1"/></g>` +
      `<g class="wash" transform="translate(3 2)"><circle cx="169" cy="30" r="14" fill="${COLOUR.pinkSoft}"/></g>`
    );
  }
  if (view.line === 'snapped') {
    const tip = ROD[view.hasRod ? 'long' : 'short'].held.tip;
    return shout(tip.x + 16, tip.y + 34, 'Snap!', COLOUR.pinkSoft);
  }
  if (view.pose === 'caught' && view.held) {
    const label = shout(220, 102, catchLabel(view.held, view.heldCm), COLOUR.yellow);
    return view.newBest ? label + shout(220, 126, 'New best!', COLOUR.pinkSoft) : label;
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
    `<g class="ink" stroke-width="1.8"><path d="M-13,5 q13,6 26,0"/></g>` +
    `<g class="ink splash" data-fight="burst" stroke-width="1.8"><path d="M-20,8 q20,11 40,0"/><path d="M-9,-4 l-6,-9 M9,-4 l6,-9 M0,-6 v-10 M-17,0 l-8,-4 M17,0 l8,-4"/></g>` +
    `</g>` +
    `<text class="hand hand--halo" data-fight="shout" font-size="${LETTER_SIZE}" text-anchor="middle">Pulling!</text>`
  );
}

/** What changes between two frames. */
export interface Motion {
  /** How close the fish shadow is to the bobber, 0 to 1. Null with no line waiting. */
  readonly approach: number | null;
  /** The fight, or null when no fish is on the line. */
  readonly fight: FightView | null;
  /** Game time, for the shake of the line and the thrash of the fish. */
  readonly now: number;
  /** Reduced motion: nothing shakes or thrashes. */
  readonly calm: boolean;
}

export interface Scene {
  update(view: SceneView): void;
  /** Move what moves: the fish shadow, and the rod, line and fish in a fight. */
  frame(view: SceneView, motion: Motion): void;
}

export function createScene(svg: SVGSVGElement): Scene {
  svg.setAttribute('viewBox', `0 0 ${SCENE.width} ${SCENE.height}`);
  svg.innerHTML =
    defs() +
    `<rect width="${SCENE.width}" height="${SCENE.height}" fill="${PAPER}"/>` +
    sketch(sky()) +
    sketch(posts()) +
    water() +
    sketch(waterline(), { stroke: 2.2 }) +
    `<g data-layer="spots"></g>` +
    `<g data-layer="shadows"></g>` +
    `<g class="shadow shadow--line" data-layer="approach" visibility="hidden"></g>` +
    sketch(deck()) +
    `<g data-layer="stall"></g>` +
    `<g data-layer="basket"></g>` +
    `<g data-layer="tackle"></g>` +
    `<g data-layer="fight" display="none">${fightParts()}</g>` +
    `<g data-layer="bobber"></g>` +
    `<g data-layer="cat"></g>` +
    `<g data-layer="effects"></g>`;

  const layers = new Map<string, SVGGElement>();
  const drawn = new Map<string, string>();
  for (const element of svg.querySelectorAll<SVGGElement>('[data-layer]')) {
    layers.set(element.dataset.layer ?? '', element);
  }

  function draw(name: string, key: string, render: () => string): void {
    if (drawn.get(name) === key) return;
    const layer = layers.get(name);
    if (!layer) return;
    layer.innerHTML = render();
    drawn.set(name, key);
  }

  // Attributes written by the frame, remembered so that a frame which moves
  // nothing writes nothing.
  const moved = new Map<Element, Map<string, string>>();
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

  const approachLayer = layers.get('approach');
  const fightLayer = layers.get('fight');
  const part = (name: string) => fightLayer?.querySelector(`[data-fight="${name}"]`) ?? null;
  const parts = {
    rod: part('rod'),
    reel: part('reel'),
    reelWash: part('reel-wash'),
    line: part('line'),
    water: part('water'),
    burst: part('burst'),
    shout: part('shout'),
  };

  function frameFight(view: SceneView, fight: FightView, now: number, calm: boolean): void {
    const degrees = LEAN[view.pose] ?? 0;
    const grip = lean(GRIP, degrees);
    const reel = lean(REEL, degrees);
    // The rod bends with the load on the line, and eases when the button is up.
    const bend = fight.holding ? 0.55 + fight.tension * 0.95 : 0.2 + fight.tension * 0.6;
    const rod = rodAt(view.hasRod ? 'long' : 'short', bend);
    move(parts.rod, 'd', rodPath(grip, rod));
    move(parts.reel, 'cx', String(reel.x));
    move(parts.reel, 'cy', String(reel.y));
    move(parts.reelWash, 'cx', String(reel.x));
    move(parts.reelWash, 'cy', String(reel.y));

    // The fish thrashes when it pulls and sways when it does not.
    const at = fishPoint(view.spot, fight.distance);
    const sway = calm ? 0 : fight.pulling ? Math.sin(now / 45) * 3 : Math.sin(now / 170) * 1.2;
    const x = half(at.x + sway);
    const y = half(at.y + (calm || !fight.pulling ? 0 : Math.cos(now / 38) * 1.5));

    // A held line is tight. A loose one sags. A pull makes a tight line shake.
    const tip = rod.tip;
    const shake = !calm && fight.pulling && fight.holding ? Math.sin(now / 24) * 3.5 : 0;
    const sag = fight.holding ? shake : 12;
    const middle = { x: half((tip.x + x) / 2 - sag * 0.4), y: half((tip.y + y) / 2 + sag) };
    move(
      parts.line,
      'd',
      sag === 0
        ? `M${tip.x},${tip.y} L${x},${y - 2}`
        : `M${tip.x},${tip.y} Q${middle.x},${middle.y} ${x},${y - 2}`,
    );

    move(parts.water, 'transform', `translate(${x} ${y})`);
    move(parts.burst, 'visibility', fight.pulling ? 'visible' : 'hidden');
    move(parts.shout, 'visibility', fight.pulling ? 'visible' : 'hidden');
    // Keep the word on the paper, clear of the cat and the right-hand edge.
    move(parts.shout, 'x', String(Math.min(Math.max(x, 244), 362)));
    move(parts.shout, 'y', String(y - 24));

    // The fish itself, seen through the water: it faces out to sea when it
    // pulls, and comes round to the dock when it is being reeled in.
    const size = view.target === 'buttonfish' ? 0.55 : 0.95;
    const facing = fight.pulling ? 1 : -1;
    move(approachLayer, 'visibility', 'visible');
    move(
      approachLayer,
      'transform',
      `translate(${x + facing * 4} ${y + 9}) scale(${facing * size} ${size})`,
    );
  }

  return {
    update(view) {
      const waiting = view.line === 'waiting' || view.line === 'nibble' || view.line === 'biting';
      const lineHere = waiting || view.line === 'fighting' ? view.spot : 'none';
      draw(
        'spots',
        `${view.spot}|${view.hasRod}`,
        () => spotRing('near', view) + spotRing('deep', view),
      );
      draw('shadows', `${lineHere}|${view.hasRod}`, () =>
        (['near', 'deep'] as const)
          .filter((id) => id !== lineHere)
          .map((id) => restingShadows(id, view))
          .join(''),
      );
      draw('approach', view.target, () => fishShadow(view.target));
      draw('stall', String(view.hasStall), () =>
        view.hasStall
          ? sketch(stall()) + text(42, 34, 'FISH') + text(42, 51, 'STALL') + text(33, 148, '= 6')
          : sketch(crate()) + text(45, 105, 'SELL'),
      );
      const total = view.basket.minnow + view.basket.buttonfish;
      draw('basket', `${view.basket.minnow}|${view.basket.buttonfish}`, () => {
        const count = total > 0 ? text(97, 148.5, `×${total}`) : '';
        return sketch(basketDrawing(view.basket)) + count;
      });
      // A nibble moves the bobber, not the rod.
      const rodLine = view.line === 'nibble' ? 'waiting' : view.line;
      draw('tackle', `${rodLine}|${view.spot}|${view.hasRod}`, () => tackle(view));
      draw('bobber', `${view.line}|${view.spot}`, () => bobberInWater(view));
      draw('cat', `${view.pose}|${view.held ?? ''}|${view.heldCm}`, () => {
        const degrees = LEAN[view.pose] ?? 0;
        const turn = degrees === 0 ? '' : ` rotate(${degrees})`;
        return sketch(cat(view.pose, view.held, view.heldSize), {
          at: `translate(${CAT_X} ${DECK_Y})${turn} scale(${CAT_SCALE})`,
          scale: CAT_SCALE,
        });
      });
      draw(
        'effects',
        `${view.pose}|${view.line}|${view.held ?? ''}|${view.heldCm}|${view.newBest}|${view.hasRod}`,
        () => effects(view),
      );
      // Taken out of the drawing, not hidden: its parts set their own visibility.
      move(fightLayer, 'display', view.line === 'fighting' ? 'inline' : 'none');
    },

    frame(view, motion) {
      if (motion.fight) {
        frameFight(view, motion.fight, motion.now, motion.calm);
        return;
      }
      if (motion.approach === null) {
        move(approachLayer, 'visibility', 'hidden');
        return;
      }
      const spot = SPOTS[view.spot];
      const size = view.target === 'buttonfish' ? 0.42 : 0.75;
      // Ease in, so the fish drifts over and then closes on the bobber.
      const eased = motion.approach * motion.approach;
      const x = half(spot.x + 46 - 40 * eased);
      const y = half(spot.y + 15 - 8 * eased);
      move(approachLayer, 'visibility', 'visible');
      move(approachLayer, 'transform', `translate(${x} ${y}) scale(${-size} ${size})`);
    },
  };
}
