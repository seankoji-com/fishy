/**
 * Drawings for the fish breeding centre and the things in the yard that lead
 * to it: the bag that sends fish there and the two portals.
 */
import { COLOUR, LETTER_SIZE, sketch } from './art';
import { MAX_BOXES, type Farm } from '../game/farm';
import { CENTRE_PORTAL, YARD_BAG, YARD_PORTAL, boxSlot } from '../game/yard';

function paint(d: string, colour: string) {
  return sketch(
    { ink: `<path class="p" d="${d}"/>`, wash: `<path fill="${colour}" d="${d}"/>` },
    { filter: '', stroke: 2.2 },
  );
}

/** A flat spiral on the ground: the portal to the breeding centre. */
function spiral(turns: number, rx: number) {
  const points: string[] = [];
  const steps = turns * 24;
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / 24) * Math.PI * 2;
    const r = (i / steps) * rx;
    points.push(`${(Math.cos(angle) * r).toFixed(1)} ${(Math.sin(angle) * r * 0.42).toFixed(1)}`);
  }
  return `M${points.join('L')}`;
}

export function portalTo(x = YARD_PORTAL.x, y = YARD_PORTAL.y) {
  return `<g data-portal="to" transform="translate(${x} ${y})">
    ${paint('M-30 0a30 13 0 1 0 60 0a30 13 0 1 0 -60 0', '#d9c7ff')}
    <path d="${spiral(3, 26)}" stroke-width="2.4"/>
  </g>`;
}

/** Rings round a smiling face: the portal home from the centre. */
export function portalBack(x = CENTRE_PORTAL.x, y = CENTRE_PORTAL.y) {
  return `<g data-portal="back" transform="translate(${x} ${y})">
    ${paint('M-34 0a34 15 0 1 0 68 0a34 15 0 1 0 -68 0', '#d9c7ff')}
    <ellipse class="p" rx="24" ry="10.5"/><ellipse class="p" rx="14" ry="6"/>
    <circle class="k" cx="-4" cy="-1.5" r="1.3"/><circle class="k" cx="4" cy="-1.5" r="1.3"/>
    <path d="M-4 2q4 3 8 0" stroke-width="1.6"/>
  </g>`;
}

/** A paper bag with a fish tail poking out: fish put in it go to the centre. */
export function bag(x = YARD_BAG.x, y = YARD_BAG.y) {
  return `<g data-bag transform="translate(${x} ${y})">
    ${paint('M8 -14q8 -9 0 -18', COLOUR.minnow)}
    ${paint('M-14 0L-12 -26L10 -26L12 0Z', '#e9c79a')}
    ${paint('M12 0L10 -26L17 -31L19 -6Z', '#d8ae7a')}
    <path d="M-7 -26q0 -12 6 -12q6 0 6 12M-12 -26L-5 -31L17 -31" />
  </g>`;
}

/** One breeding box, a crate with a sloping lid. Bought boxes are blue with water. */
function box(index: number, bought: boolean) {
  const { x, y } = boxSlot(index);
  const front = 'M-26 0L-26 -38L24 -38L24 0Z';
  const side = 'M24 0L24 -38L32 -45L32 -7Z';
  const lid = 'M-26 -38L-14 -58L34 -48L24 -38Z';
  if (!bought)
    return `<g data-slot="${index}" transform="translate(${x} ${y})" stroke-dasharray="5 5" opacity=".75">
      <path d="${front}"/><path d="${side}"/><path d="${lid}"/>
    </g>`;
  return `<g data-box="${index}" transform="translate(${x} ${y})">
    ${paint(front, COLOUR.waterLight)}${paint(side, COLOUR.waterDark)}${paint(lid, '#ffe0a8')}
    <path d="M-20 -26q6 -3 12 0t12 0t12 0" stroke="#368495"/>
  </g>`;
}

export function centreScene(farm: Farm) {
  const boxes = Array.from({ length: MAX_BOXES }, (_, i) => box(i, i < farm.boxes.length)).join('');
  return `<g fill="none" class="ink" stroke-width="2.2">
    <path d="M-500 150Q120 132 320 142T1150 146V455H-500Z" fill="#cfeedd"/>
    <path d="M-500 196Q100 184 320 190T1150 194V455H-500Z" fill="#e6f6d5"/>
    <g data-sign>
      <path d="M232 44V138M408 44V138" stroke-width="4"/>
      ${paint('M190 12L452 8L456 74L194 78Z', '#fff4c9')}
      <text class="yard-letter" x="322" y="40" font-size="24" text-anchor="middle">Fish breeding</text>
      <text class="yard-letter" x="322" y="68" font-size="24" text-anchor="middle" letter-spacing="4">CENTRE</text>
      <circle class="k" cx="210" cy="56" r="2"/><circle class="k" cx="218" cy="56" r="2"/><path d="M208 63q6 5 12 0"/>
      <circle class="k" cx="426" cy="56" r="2"/><circle class="k" cx="434" cy="56" r="2"/><path d="M424 63q6 5 12 0"/>
    </g>
    ${boxes}
    ${portalBack()}
    <text class="yard-letter" x="${CENTRE_PORTAL.x}" y="${CENTRE_PORTAL.y + 36}" font-size="${LETTER_SIZE}" text-anchor="middle">Home</text>
  </g>`;
}
