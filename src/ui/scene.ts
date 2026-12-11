/**
 * The dock scene: one SVG, drawn in layers from the sky down to the cat.
 * Each layer is redrawn only when what it shows has changed.
 */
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
  type Drawing,
} from './art';
import { FISH_NAME, type SceneView } from './view';

export const SCENE = { width: 400, height: 310 } as const;

const DECK_Y = 150;
const CAT_X = 142;
const WATER_Y = 178;

/** Centre and size of each fishing spot, in scene units. */
export const SPOTS: Readonly<Record<SpotId, { x: number; y: number; rx: number; ry: number }>> = {
  near: { x: 252, y: 222, rx: 30, ry: 11 },
  deep: { x: 346, y: 258, rx: 34, ry: 12 },
};

interface RodShape {
  readonly path: string;
  readonly tip: { x: number; y: number };
}

const ROD: Readonly<
  Record<'short' | 'long', { held: RodShape; bent: RodShape; propped: RodShape }>
> = {
  short: {
    held: { path: 'M170,108 Q204,74 228,54', tip: { x: 228, y: 54 } },
    bent: { path: 'M170,108 Q206,66 232,72', tip: { x: 232, y: 72 } },
    propped: { path: 'M193,150 L201,72', tip: { x: 201, y: 72 } },
  },
  long: {
    held: { path: 'M170,108 Q216,62 272,30', tip: { x: 272, y: 30 } },
    bent: { path: 'M170,108 Q224,48 276,56', tip: { x: 276, y: 56 } },
    propped: { path: 'M193,150 L212,52', tip: { x: 212, y: 52 } },
  },
};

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

function tackle(view: SceneView): string {
  const rod = ROD[view.hasRod ? 'long' : 'short'];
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
  const biting = view.line === 'biting';
  const shape = biting ? rod.bent : rod.held;
  const spot = SPOTS[view.spot];
  const tip = shape.tip;
  const line = biting
    ? `M${tip.x},${tip.y} L${spot.x},${spot.y - 4}`
    : `M${tip.x},${tip.y} Q${(tip.x + spot.x) / 2 - 8},${(tip.y + spot.y) / 2 + 16} ${spot.x},${spot.y - 10}`;
  const ink =
    `<path d="${shape.path}"/>` +
    `<circle class="p" cx="188" cy="95.5" r="3.6"/>` +
    `<path stroke-width="1.5" d="${line}"/>`;
  return sketch({ ink, wash: `<circle cx="188" cy="95.5" r="4" fill="${COLOUR.yellow}"/>` });
}

function bobberInWater(view: SceneView): string {
  if (view.line === 'none') return '';
  const spot = SPOTS[view.spot];
  const biting = view.line === 'biting';
  const ripples = biting
    ? `<g class="ink" stroke-width="1.8"><path d="M-14,7 q14,7 28,0 M-21,9 q21,11 42,0"/><path d="M-12,-9 l-5,-6 M12,-9 l5,-6"/></g>`
    : `<g class="ink" stroke-width="1.6"><path d="M-11,3 q11,5 22,0"/></g>`;
  return (
    `<g transform="translate(${spot.x} ${spot.y})">${ripples}` +
    `<g class="bob${biting ? ' bob--bite' : ''}">${sketch(bobber(), { filter: '' })}</g></g>`
  );
}

function effects(view: SceneView): string {
  if (view.pose === 'alert') {
    return (
      `<g class="ink alert" stroke-width="4.4"><path d="M170,17 L169,33"/><path stroke-width="5.4" d="M168.6,42 L168.6,42.2"/></g>` +
      `<g class="ink" stroke-width="1.8"><path d="M154,22 l-6,-5 M184,22 l6,-5 M186,36 l7,1"/></g>` +
      `<g class="wash" transform="translate(3 2)"><circle cx="169" cy="30" r="14" fill="${COLOUR.pinkSoft}"/></g>`
    );
  }
  if (view.pose === 'caught' && view.held) {
    const name = `${FISH_NAME[view.held]}!`;
    const width = name.length * 7.3 + 8;
    return (
      `<g class="wash" transform="translate(3 2)"><rect x="216" y="86" width="${width}" height="20" rx="4" fill="${COLOUR.yellow}"/></g>` +
      text(220, 102, name, { anchor: 'start' })
    );
  }
  return '';
}

export interface Scene {
  update(view: SceneView): void;
  /** Move the fish shadow towards the bobber. `approach` runs 0 to 1. */
  frame(view: SceneView, approach: number | null): void;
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
    `<g class="shadow" data-layer="approach" visibility="hidden"></g>` +
    sketch(deck()) +
    `<g data-layer="stall"></g>` +
    `<g data-layer="basket"></g>` +
    `<g data-layer="tackle"></g>` +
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

  const approachLayer = layers.get('approach');
  let approachKey = '';

  return {
    update(view) {
      const lineHere = view.line === 'none' ? 'none' : view.spot;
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
      draw('tackle', `${view.line}|${view.spot}|${view.hasRod}`, () => tackle(view));
      draw('bobber', `${view.line}|${view.spot}`, () => bobberInWater(view));
      draw('cat', `${view.pose}|${view.held ?? ''}`, () =>
        sketch(cat(view.pose, view.held), {
          at: `translate(${CAT_X} ${DECK_Y}) scale(${CAT_SCALE})`,
          scale: CAT_SCALE,
        }),
      );
      draw('effects', `${view.pose}|${view.held ?? ''}`, () => effects(view));
    },

    frame(view, approach) {
      if (!approachLayer) return;
      if (approach === null) {
        if (approachKey !== 'hidden') {
          approachLayer.setAttribute('visibility', 'hidden');
          approachKey = 'hidden';
        }
        return;
      }
      const spot = SPOTS[view.spot];
      const size = view.target === 'buttonfish' ? 0.36 : 0.62;
      // Ease in, so the fish drifts over and then closes on the bobber.
      const eased = approach * approach;
      const x = Math.round((spot.x + 46 - 40 * eased) * 2) / 2;
      const y = Math.round((spot.y + 15 - 8 * eased) * 2) / 2;
      const key = `${x}|${y}|${size}`;
      if (key === approachKey) return;
      approachLayer.setAttribute('visibility', 'visible');
      approachLayer.setAttribute('transform', `translate(${x} ${y}) scale(${-size} ${size})`);
      approachKey = key;
    },
  };
}
