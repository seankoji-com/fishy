import { drop, shower } from './hannah';
import { cat, sketch, CAT_SCALE, COLOUR, LETTER_SIZE } from './art';
import { rainbowArt } from './barn-art';
import { ANIMAL_IDS } from '../game/barn';
import { rainy, capacity, ROW_SIZE, type Crop, type Farm, type Plot, type Pet } from '../game/farm';

function paint(d: string, colour: string) {
  return sketch(
    { ink: `<path class="p" d="${d}"/>`, wash: `<path fill="${colour}" d="${d}"/>` },
    { filter: '', stroke: 2.2 },
  );
}

function apple(x: number, y: number, scale: number) {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
   ${paint('M0 -9 C-24 -18 -17 15 0 13 C18 16 22 -18 0 -9Z', COLOUR.pinkSoft)}
   <path d="M0 -8q-4 -8 2 -12"/>${paint('M0 -13q2 -14 14 -10q0 7 -14 10Z', COLOUR.minnow)}
  </g>`;
}

function cushion() {
  return `<g data-cushion transform="translate(181 190) rotate(-4)">
 ${paint('M-41 -9Q-50 -25 -33 -16Q-4 -23 31 -15Q49 -24 41 -7Q51 11 38 14Q-1 19 -38 12Q-52 11 -41 -9Z', COLOUR.pinkSoft)}
 <path d="M-41 -1Q-12 9 42 0M-33 -8q31 9 64 1" stroke-dasharray="4 4"/>
 <path d="M-6 -9q5 -8 11 0q2 5 -6 4q-8 0 -5 -4Z" fill="#fff"/>
 <path d="M-9 -14v-1m7 -1v-1m7 3v-1" stroke-linecap="round" stroke-width="3"/>
 </g>`;
}
function cottage() {
  return `<g transform="translate(110 201)">
    ${paint('M2 0L0 -74L115 -76L117 -2Z', '#ffe9b0')}
    ${
      paint('M0 -74L-1 -107L116 -109L115 -76Z', COLOUR.yellow) +
      `<text class="yard-letter" x="58" y="-82" font-size="26" text-anchor="middle" letter-spacing="8">FISH</text>
    <path d="M111 -108 Q121 -194 154 -128 L184 -66 Q154 -135 129 -146 Q119 -123 117 -107 M184 -66v40q0 12 -9 5"/>
    ${paint('M177 -66a7 7 0 1 0 14 0a7 7 0 1 0 -14 0', COLOUR.pink)}`
    }
    ${paint('M67 -1L66 -35Q82 -60 99 -35L100 -2Z', '#ab745a')}
    <circle cx="91" cy="-20" r="2" fill="#18181b"/>
    ${paint('M15 -43 A16 16 0 1 0 47 -43 A16 16 0 1 0 15 -43', COLOUR.yellow)}
    <path d="M31 -59v32M15 -43h32"/>
    <path fill="#18181b" d="M71 -60l-2 -10 9 6q6 -2 12 0l8 -7 -2 12q-2 13 -14 10q-13 -2 -11 -11Z"/>
    <path stroke="#fff" d="M78 -58v1 M89 -58v1"/>
    </g>`;
}

const QUEEN = [
  'M-7 0C-27 -21 -37 0 -28 5C-34 20 -14 13 -7 0Z',
  'M-8 0A13 12 0 1 0 18 0A13 12 0 1 0 -8 0',
  'M-1 -12L-3 -24L3 -18L7 -26L9 -17L15 -21L12 -10Z',
] as const;
const COMET = [
  'M-9 0Q-26 -18 -36 -14L-24 -2L-40 13Q-25 17 -9 0Z',
  'M-13 0Q9 -21 24 0Q11 18 -13 0Z',
  'M-3 -7L-15 -19L9 -10Z',
] as const;
const MOON = [
  'M0 1Q-12 -5 -36 6Q-17 1 0 6Z',
  'M-10 0Q-13 -19 6 -23Q1 -12 21 -4Q26 0 21 5Q4 9 8 23Q-10 21 -10 0Z',
] as const;
// Keep the lopsided dome, curved fins and two lobes of the pencil sketch.
const WHISKERFIN = [
  'M-5 0Q-10 -24 -4 -27Q2 -30 6 -30Q2 -24 4 -17Z',
  'M-7 13Q-8 25 4 30Q8 28 3 21L-2 14Z',
  'M18 5C32 -6 46 2 28 7Q37 10 37 14L19 10Z',
  'M-30 4C-27 -13 -10 -20 1 -19C16 -18 24 -3 22 10Q19 20 1 17Q-20 14 -30 4Z',
] as const;

function whiskerfin(shadow: boolean) {
  if (shadow)
    return `<g data-whiskerfin-shadow transform="scale(-1.55 1.55)">${WHISKERFIN.map((d) => `<path d="${d}"/>`).join('')}</g>`;
  return `${paint(WHISKERFIN[0], COLOUR.orange)}
    ${paint(WHISKERFIN[1], COLOUR.orange)}
    ${paint(WHISKERFIN[2], COLOUR.orange)}
    ${paint(WHISKERFIN[3], COLOUR.minnow)}
    <path class="p" d="M-15 -10C-13 -17 -2 -13 -4 -6C-5 -1 -16 -4 -15 -10Z
      M-19 6C-19 -6 -5 -4 -6 8Q-6 13 -13 12Q-19 11 -19 6Z"/>
    <path stroke-width="1.7" d="M-15 -10L-11 -8C-10 -12 -5 -10 -6 -7Q-10 -6 -11 -8Z
      M-15 8C-15 1 -8 1 -9 6Q-10 10 -15 8Z
      M-26 -1L-31 -2M-29 3L-36 -3M-29 4L-33 10M-28 2L-32 6"/>
    <path fill="${COLOUR.yellow}" d="M-1 0L1 -1L3 2L0 5L-1 4Z
      M8 2L11 -3Q18 -1 16 6Q15 13 9 7Z"/>`;
}

const KING = [
  'M-15 0Q-28 -10 -31 -4Q-32 0 -23 2Q-34 7 -30 10L-13 5Z',
  'M-20 3Q-7 -25 13 -13Q21 -9 25 -4L7 -3Q2 4 15 5L27 2Q32 10 21 11L-12 9Z',
  'M0 -17L-2 -30L4 -24L9 -35L13 -24L18 -29L16 -16Z',
] as const;
const OCTOPUS =
  'M3 6Q-5 25 -9 22Q-12 21 -3 5Q-20 21 -23 16Q-25 12 -7 1Q-31 4 -30 -2Q-30 -7 -7 -5Q-28 -16 -22 -20Q-19 -22 -3 -9Q-15 -29 -9 -29Q-5 -30 2 -13C0 -33 25 -32 19 -8Q31 -2 28 3Q26 6 17 2Q29 18 24 20Q20 24 13 6Q17 26 11 27Q7 28 8 7Z';

function royalArt(id: 'king' | 'octopus', shadow: boolean) {
  if (shadow)
    return `<g data-${id}-shadow transform="scale(1.2)">${(id === 'king' ? KING : [OCTOPUS]).map((d) => `<path d="${d}"/>`).join('')}</g>`;
  if (id === 'king')
    return (
      paint(KING[0], COLOUR.orange) +
      paint(KING[1], '#b595ff') +
      paint(KING[2], COLOUR.yellow) +
      `<path class="p" d="M11 -3L13 2L15 -3M18 -4L20 0L22 -4M16 5L18 1L20 5"/>
    <circle class="p" cx="10" cy="-9" r="3.5"/><path d="M11 -11v4M3 -4Q-9 -8 -12 4L1 2M-8 6q3 -4 5 0M0 6q2 -3 4 0"/>
    <circle class="k" cx="-2" cy="-30" r="1.6"/><circle class="k" cx="9" cy="-35" r="1.6"/><circle class="k" cx="18" cy="-29" r="1.6"/>`
    );
  return (
    paint(OCTOPUS, '#ff9879') +
    `<ellipse class="p" cx="8" cy="-19" rx="4" ry="5"/><circle class="p" cx="16" cy="-18" r="3"/>
    <circle class="k" cx="10" cy="-18" r="1.6"/><circle class="k" cx="17" cy="-18" r="1.3"/>
    <path class="k" d="M4 -4Q8 -10 14 -5L14 1L4 1Z"/><path class="p" d="M8 2L9 -3L12 -3L12 2Z"/>`
  );
}

export function petArt(pet: Pet, shadow = false) {
  if (pet === 'king' || pet === 'octopus') return royalArt(pet, shadow);
  if (pet === 'whiskerfin') return whiskerfin(shadow);
  const paths = pet === 'queen' ? QUEEN : pet === 'comet' ? COMET : MOON;
  if (shadow)
    return `<g data-${pet}-shadow transform="scale(1.55)">${paths.map((d) => '<path d="' + d + '"/>').join('')}</g>`;
  if (pet === 'comet')
    return (
      paint(COMET[0], '#ff9275') +
      paint(COMET[2], COLOUR.yellow) +
      paint(COMET[1], COLOUR.yellow) +
      '<circle class="k" cx="13" cy="-2" r="2.5"/><path d="M1 -6l-3 10m8 -8L4 4"/>'
    );
  if (pet === 'moon')
    return (
      paint(MOON[0], '#8ea0ff') +
      paint(MOON[1], '#b9a1ff') +
      '<circle class="k" cx="13" cy="-4" r="2.3"/><circle class="k" cx="13" cy="4" r="2.3"/><path d="M-3 -10q-5 10 0 20" stroke="white"/>'
    );

  return `     ${paint(QUEEN[0], COLOUR.pinkSoft)}
     ${paint(QUEEN[1], COLOUR.orange)}
     <circle cx="10" cy="-2" r="2.7" class="k"/><path d="M13 4h4"/>
     ${paint(QUEEN[2], COLOUR.yellow)}
     <path d="M-44 -5q-7 -7 -8 1q0 3 7 6q9 -9 1 -7Z" fill="#ff8cc0"/>
`;
}
// The eye above the open bill and the backwards 3 on the wing follow the pencil drawing.
function chicken(at: string, scale: number, mirror: boolean) {
  return `${sketch(
    {
      ink: `<path class="p" d="M10 5Q11 0 12 3Q13 -1 14 1Q16 -1 15 5Z"/>
        <path class="p" d="M5 8Q14 0 20 9Q31 7 31 16C31 24 21 24 18 21Q14 18 13 15L9 12Q5 15 1 16Q2 13 7 11L0 12Q1 9 5 8Z"/>
        <path class="p" d="M5 8C3 5 9 0 10 4Q12 7 5 8Z"/>
        <circle class="k" cx="7.6" cy="5.3" r=".55"/>
        <path d="M20 13Q25 13 23 15Q26 15 23 17Q26 19 19 16
          M20 22L19 27L16 31M19 27L20 32M19 27L22 30
          M29 21L29.5 25L27 30M29.5 25L30 30M29.5 25L32 29"/>`,
      wash: `<path fill="${COLOUR.pinkSoft}" d="M10 5Q11 0 12 3Q13 -1 14 1Q16 -1 15 5Z"/>
        <path fill="${COLOUR.yellow}" d="M0 12L5 8L9 12L1 16L7 11Z"/>`,
    },
    { at, scale, mirror, stroke: 1.35, filter: '' },
  )}`;
}

/** How big each hen is drawn, and where along the barn floor she potters about. */
const HENS = [
  { home: 46, size: 1 },
  { home: 78, size: 0.82 },
  { home: 100, size: 0.88 },
] as const;
/** The barn floor, in the barn's own units: the hens' feet stay on it. */
const HEN_FLOOR = 118;

/**
 * One hen, drawn facing both ways so she can turn without redrawing. The
 * "bok!" over her head shows while she clucks.
 */
export function hen(index: number) {
  const { home, size } = HENS[index] ?? HENS[0];
  return `<g data-chicken="${index}" transform="translate(${home - 16 * size} ${HEN_FLOOR - 31 * size}) scale(${size})">
    <g data-face="right">${chicken('', size, false)}</g>
    <g data-face="left" display="none">${chicken('translate(32 0)', size, true)}</g>
  </g>
  <text data-cluck="${index}" class="yard-letter" font-size="${LETTER_SIZE}" text-anchor="middle" x="${home}" y="${HEN_FLOOR - 40}" opacity="0">bok!</text>`;
}

function barn(count: number) {
  // Keep the uneven roof lettering and the eight narrowing loops of the fence.
  return `<g data-barn transform="translate(403 43)">
    <path data-eave fill="#fff1cf" stroke="none" d="M0 47C44 36 96 33 121 35Z"/>
    ${paint('M0 47L121 35Q125 88 134 137Q65 136 9 140Z', '#fff1cf')}
    ${paint('M0 47Q15 26 33 9L103 0Q108 4 121 35C96 33 44 36 0 47Z', '#ff9b93')}
    <g stroke-width="1.45">
      <path class="p" transform="translate(0 4)" fill-rule="evenodd" d="M35 16C35 13 46 13 41 19L36 21Q45 21 36 29Z
        M49 27Q53 12 56 9Q61 14 64 23L61 25L58 18L55 19L52 26Z M54 16L56 13L58 16Z
        M70 22L69 7Q69 3 77 5Q81 10 76 10L81 19L78 20L75 15L74 22Z M72 7L73 10Q77 7 72 7Z
        M88 19L87 4L94 11L95 3L97 3L97 18L95 18L91 11L91 18Z"/>
      ${
        count
          ? `<text class="yard-letter" x="103" y="73" text-anchor="middle" font-size="${LETTER_SIZE}">eggs</text>
      ${paint('M103 84L111 81L114 86L115 97L108 98L104 94Z', COLOUR.dockLight)}
      <path class="p" d="M106 88Q104 79 109 84Q111 88 106 88Z"/>
      <path d="M103 84L107 88L114 87M107 88L108 98"/>`
          : ''
      }
      ${Array.from({ length: Math.min(count, HENS.length) }, (_, i) => hen(i)).join('')}
      <path stroke-width="2" d="M8 130C42 112 89 125 133 122M9 138Q69 126 134 128
        M23 140Q19 86 29 139M40 138Q37 87 46 138M60 136Q54 90 64 138
        M73 137Q69 94 77 135M87 135Q84 100 91 137M99 137Q95 101 103 136
        M111 136Q107 99 115 137M120 135Q117 100 124 137"/>
    </g>
  </g>`;
}

/**
 * The path to the pier: it leaves the path from the door and runs along the
 * bottom of the yard, where the cat walks, off the right-hand edge. The sign
 * stands beside it near the edge.
 */
const PIER_PATH = 'M232 318Q440 334 700 314';
export const PIER_SIGN = { x: 566, y: 346 } as const;

export function landscape(farm: Farm, night: boolean) {
  const room = capacity(farm);
  const stars = Array.from(
    { length: 19 },
    (_, i) =>
      `<path transform="translate(${(i * 97) % 630} ${10 + ((i * 27) % 67)})" d="M0 -3v6M-3 0h6"/>`,
  ).join('');
  const fence = Array.from(
    { length: 10 },
    (_, i) =>
      `<path class="p" transform="translate(${294 + i * 38} 185)" d="M0 0v-32l6 -7 6 7v32Z"/>`,
  ).join('');
  const grass = Array.from({ length: 21 }, (_, i) =>
    i >= 2 && i <= 4
      ? ''
      : `<path transform="translate(${(29 * i + 12) % 640} ${i < 7 ? 313 + (i % 3) * 6 : 296 + ((i * 47) % 31)})" d="M0 0l-3 -5m4 5 2 -8m-1 8 6 -4"/>`,
  ).join('');
  return `<g fill="none" class="ink" stroke-width="2.2">
   ${night ? `<g stroke="#fff8c3" data-stars>${stars}</g>` : ''}
   <g data-sky>
   ${!night && rainy(farm.day) ? `<g transform="translate(343 78) scale(.74)">${shower}</g>` : night ? paint('M306 54C259 65 291 106 317 87Q283 82 306 54Z', COLOUR.yellow) : paint('M283 72a18 18 0 1 0 36 0a18 18 0 1 0 -36 0', COLOUR.yellow)}
   </g>
   <path d="M-500 166Q-30 147 21 120T139 133T303 139T437 119T622 140T1150 149V450H-500Z" fill="${night ? '#acb7cf' : '#bddfcd'}"/>
   <path d="M-500 209Q-20 172 188 183T600 171L1150 190V455H-500Z" fill="${night ? '#b7d5c8' : '#dcf5c7'}"/>
   <path d="M195 192Q267 220 221 251T275 412" stroke="#fff0c2" stroke-width="34"/>
   <path data-pier-path d="${PIER_PATH}" stroke="#fff0c2" stroke-width="30"/>
   <path d="M284 164H660v9H284Z" fill="#ffdc9a"/>${fence}
   ${
     // All six home: their rainbow comes out from behind the barn, clear of the sun.
     !night && farm.animals.length === ANIMAL_IDS.length
       ? `<g data-yard-rainbow transform="translate(322 54) scale(.66)">${rainbowArt(6)}</g>`
       : ''
   }
   ${farm.owned.includes('barn') ? barn(farm.chickens) : ''}
   ${farm.house ? cottage() : cushion()}
   ${
     farm.owned.includes('tree')
       ? `
   ${paint('M40 201L44 130L59 127L63 201Z', '#f1b579')}
   <g data-tree>
   ${paint('M34 151C-16 154 -13 101 17 100C7 57 62 55 72 78C109 65 127 114 100 126Q103 163 60 154Z', '#8bdeb5')}
   ${farm.apples > 0 ? apple(34, 102, 0.62) : ''}${farm.apples > 1 ? apple(73, 120, 0.69) : ''}${farm.apples > 2 ? apple(60, 89, 0.55) : ''}
   </g>`
       : ''
   }
   ${
     room === 1
       ? `<g data-bowl>
     <path class="p" d="M66 228Q37 260 67 285H117Q147 259 118 228Z"/>
     ${paint('M58 245Q79 240 93 245T126 245Q133 268 115 284H69Q52 267 58 245Z', COLOUR.waterLight)}
     <path class="p" d="M62 226Q92 223 122 226L121 232H62Z"/>
     <path d="M64 251q-4 8 0 14" stroke="white" stroke-width="4"/>
     <circle cx="109" cy="243" r="3"/><circle cx="102" cy="238" r="1.5"/>
   </g>`
       : `<g data-pond="${room}" transform="${room === 2 ? 'translate(19 26) scale(.8 .9)' : ''}">
    ${paint('M8 264Q18 227 94 232C165 220 215 274 162 295C94 319 -9 302 8 264Z', COLOUR.waterLight)}
    <path d="M22 264h18m82 18h19m-105 6h21m69 -37h10" stroke="#368495"/>
   </g>`
   }
   <g data-royal>
${farm.pets.map((id) => `<g data-pet="${id}">${petArt(id)}</g>`).join('')}   </g>
   <g data-food opacity="0" fill="${COLOUR.orange}" stroke-width="1.4">
     <circle cx="-6" cy="-2" r="2.4"/><circle cx="3" cy="-5" r="2.1"/><circle cx="8" cy="1" r="2.4"/>
     <circle cx="-1" cy="4" r="2.1"/><circle cx="-11" cy="3" r="1.9"/>
   </g>
   ${grass}
   ${
     farm.plots.length
       ? farm.plots.length === ROW_SIZE
         ? `<path data-patch d="M300 222Q470 213 631 221L636 272Q463 279 298 272Z" fill="#e1af7a"/>`
         : `<path data-patch d="M300 193Q470 178 631 192L638 293Q463 309 298 293Z" fill="#e1af7a"/>
   <path d="M311 244H625" stroke="#b57955" stroke-dasharray="8 9"/>`
       : ''
   }
   <g data-pier-sign transform="translate(${PIER_SIGN.x} ${PIER_SIGN.y})"><path d="M0 2v-32" stroke-width="6"/>${paint('M-38 -32H26L44 -19L26 -6H-38Z', '#ffe09c')}
   <text class="yard-letter" font-size="${LETTER_SIZE}" text-anchor="middle" x="-2" y="-13">${night ? 'Westont' : 'Pier →'}</text></g>
   <text class="yard-letter" x="91" y="${room === 1 ? 302 : farm.pets.length > 3 ? 318 : 296}" font-size="${LETTER_SIZE}" text-anchor="middle">${room === 1 ? 'Fishbowl' : 'Pond'} · ${farm.pets.length}/${room}</text>
   <text class="yard-letter" x="164" y="222" font-size="${LETTER_SIZE}" text-anchor="middle">${farm.house ? 'House' : 'Cushion'}</text>
 </g>`;
}

/** An egg on the barn floor, as the picture inside its button. */
export function eggArt() {
  return `<svg aria-hidden="true" viewBox="-12 -15 26 28"><path fill="${COLOUR.yellow}" transform="translate(3 2)" d="M0 -12C8 -12 11 10 0 10S-8 -12 0 -12Z"/><path fill="none" stroke="currentColor" stroke-width="2" d="M0 -12C8 -12 11 10 0 10S-8 -12 0 -12Z"/></svg>`;
}

/** Each ripe crop as it sits in its bed. Leaves are drawn separately. */
function ripe(crop: Crop, leaves: string) {
  switch (crop) {
    case 'carrot':
      return `${paint('M-13 -8Q0 -15 13 -8Q10 7 -1 21Q-9 13 -13 -8Z', COLOUR.orange)}<path d="M-10 0h8M3 7h4"/><g transform="translate(0 -10)">${leaves}</g>`;
    case 'melon':
      return `${paint('M-20 0a20 18 0 1 0 40 0a20 18 0 1 0 -40 0', '#90df9a')}<path d="M0 -18Q-17 3 -1 18M9 -16Q-1 0 9 16M0 -18q-5 -9 4 -10"/>`;
    // A long cucumber lying on its side, with the stalk at one end.
    case 'cucumber':
      return `${paint('M-24 4Q-22 -8 0 -8Q22 -8 24 4Q20 13 0 12Q-20 13 -24 4Z', '#7fd38c')}<circle class="p" cx="-27" cy="1" r="3"/><path d="M-12 1h5M2 -2h6M10 5h5"/>`;
    // A round capsicum with three ribs and a square stalk.
    case 'capsicum':
      return `${paint('M0 -12C16 -13 18 6 11 13Q0 19 -11 13C-18 6 -16 -13 0 -12Z', '#ff6b5f')}<path d="M-6 -6Q-9 3 -6 11M0 -7v18M6 -6Q9 3 6 11"/>${paint('M-3 -12V-20H3V-12', COLOUR.minnow)}`;
    // A bunch of curved bananas tied at the stalk.
    case 'banana':
      return `${paint('M-22 -6Q-6 18 20 -2Q14 12 -2 12Q-18 10 -22 -6Z', COLOUR.yellow)}${paint('M-18 -12Q-2 10 22 -10Q16 4 0 5Q-14 4 -18 -12Z', COLOUR.yellow)}<path d="M-10 4l2 -2M0 6l1 -3M8 4l1 -3"/>${paint('M18 -12l8 -4 2 4 -7 4Z', COLOUR.minnow)}`;
  }
}

export function plantArt(plot: Plot, watered = false) {
  const leaves = paint('M0 1Q-27 -6 -18 -16Q-8 -19 0 1Q12 -21 22 -12Q24 -2 0 1Z', COLOUR.minnow);
  const crop = !plot
    ? '<path d="M-7 0h14M0 -7V7"/>'
    : plot.nights
      ? `<path d="M0 9v-12"/>${leaves}`
      : ripe(plot.crop, leaves);
  return `<svg aria-hidden="true" viewBox="-34 -31 68 56"><g class="ink" stroke-width="2.2"><ellipse cy="5" rx="30" ry="16" fill="#c5875f"/>${crop}${watered ? `<g transform="translate(26 -18) scale(1.25)">${drop}</g>` : ''}</g></svg>`;
}

/** The cat in the yard, standing or walking, at a point with its feet on the grass. */
export interface KittyView {
  readonly x: number;
  readonly y: number;
  readonly facing: -1 | 1;
  /** 0 standing, 1 and 2 for the two steps. */
  readonly step: 0 | 1 | 2;
  readonly blink: boolean;
  /** Smaller while the cat is still in the doorway. */
  readonly size: number;
  /** Seconds, for breathing. */
  readonly t: number;
  /** In scuba gear, ready to dive at the pier. */
  readonly scuba?: boolean;
  readonly serving?: boolean;
}

/** The cat at home is smaller than on the dock. */
const YARD_CAT_SCALE = 0.62;

export function drawKitty(kitty: SVGGElement, view: KittyView) {
  const key = `${view.step}-${view.blink}-${view.facing}-${!!view.scuba}-${!!view.serving}`;
  if (kitty.dataset.pose !== key) {
    kitty.dataset.pose = key;
    // Drawn as on the dock, then shrunk whole, so the marker line and the
    // highlighter keep the same size against the cat as they have there.
    const drawn = sketch(
      cat(view.serving ? 'serve' : 'stand', null, 0.5, {
        step: view.step,
        blink: view.blink,
        scuba: view.scuba,
      }),
      {
        scale: CAT_SCALE,
        at: `scale(${CAT_SCALE})`,
        mirror: view.facing < 0,
        filter: '',
      },
    );
    kitty.innerHTML = `<g transform="scale(${round(YARD_CAT_SCALE / CAT_SCALE)})">${drawn}</g>`;
  }
  const { size } = view;
  const breath = 1 + 0.012 * Math.sin(view.t * 4);
  kitty.setAttribute(
    'transform',
    `translate(${round(view.x)} ${round(view.y)}) scale(${round(size)} ${round(size * breath)})`,
  );
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

/** Where the hens are, how far through a cluck each is, and fish food in the pond. */
export interface YardExtras {
  /** For each hen, seconds since she began to cluck, or null while she is quiet. */
  readonly clucks?: readonly (number | null)[];
  /** Food scattered on the pond: where, and seconds since. */
  readonly feed?: { readonly x: number; readonly y: number; readonly age: number } | null;
}

/** How long food stays on the pond, in seconds. */
export const FEED_SECONDS = 3.5;

export function animateHens(
  svg: SVGSVGElement,
  t: number,
  calm: boolean,
  clucks: YardExtras['clucks'],
) {
  svg.querySelectorAll<SVGGElement>('[data-chicken]').forEach((hen) => {
    const i = Number(hen.dataset.chicken);
    const { home, size } = HENS[i] ?? HENS[0];
    // Each hen potters back and forth round her own patch, at her own pace.
    const pace = calm ? 0.12 : 0.45;
    const phase = t * pace + i * 2.3;
    const x = home + 16 * Math.sin(phase) + 6 * Math.sin(phase * 2.7 + i);
    const heading = Math.cos(phase) * 16 + Math.cos(phase * 2.7 + i) * 6 * 2.7;
    const right = heading >= 0;
    // Now and then she stops to peck, tipping forward.
    const peck = !calm && Math.sin(t * 2.2 + i * 1.7) > 0.86 ? (right ? 14 : -14) : 0;
    hen.setAttribute(
      'transform',
      `translate(${round(x - 16 * size)} ${round(HEN_FLOOR - 31 * size)}) rotate(${peck} ${16 * size} ${31 * size}) scale(${size})`,
    );
    const faces = hen.querySelectorAll<SVGGElement>('[data-face]');
    for (const face of faces) {
      const show = (face.dataset.face === 'right') === right;
      const display = show ? 'inline' : 'none';
      if (face.getAttribute('display') !== display) face.setAttribute('display', display);
    }
    const word = svg.querySelector<SVGTextElement>(`[data-cluck="${i}"]`);
    if (!word) return;
    const age = clucks?.[i] ?? null;
    const shown = age !== null && age < 0.8;
    word.setAttribute('opacity', shown ? '1' : '0');
    if (shown) {
      word.setAttribute('x', String(round(x)));
      word.setAttribute('y', String(round(HEN_FLOOR - 36 * size - (calm ? 0 : age * 8))));
    }
  });
}

export function animateYard(
  svg: SVGSVGElement,
  ms: number,
  calm: boolean,
  extras: YardExtras = {},
) {
  const t = ms / 1000;
  animateHens(svg, t, calm, extras.clucks);
  const feed = extras.feed && extras.feed.age < FEED_SECONDS ? extras.feed : null;
  const food = svg.querySelector('[data-food]');
  if (food) {
    food.setAttribute('opacity', feed ? String(Math.min(1, (FEED_SECONDS - feed.age) * 2)) : '0');
    if (feed) food.setAttribute('transform', `translate(${feed.x} ${feed.y})`);
  }
  const wave = calm ? 0 : Math.sin(t * 1.5);
  const residents = svg.querySelectorAll('[data-pet]');
  const bowl = !!svg.querySelector('[data-bowl]');
  // Keep larger collections in two rows. Pose follows the velocity of the swim,
  // not the side of the pond. Whiskerfin's original artwork looks left.
  const rows = residents.length > 3 ? 2 : 1;
  const columns = Math.ceil(residents.length / rows);
  residents.forEach((pet, i) => {
    const row = Math.floor(i / columns);
    const count = Math.min(columns, residents.length - row * columns);
    const centre = 94 + ((i % columns) - (count - 1) / 2) * (count === 2 ? 65 : 51);
    const phase = t * (calm ? 0.32 : 1.3) + i * 2;
    const drift = bowl ? 6 : count === 1 ? 24 : count === 2 ? 9 : 6;
    const roam = centre + Math.sin(phase) * drift;
    const swimY =
      (rows === 2 ? 249 + row * 33 : 264) + (calm ? 0 : Math.sin(phase * 2) * (rows === 2 ? 1 : 3));
    // Fed fish crowd towards the food, then drift back.
    const pull = feed
      ? Math.min(1, feed.age / 0.7) * Math.min(1, Math.max(0, FEED_SECONDS - feed.age) / 0.8)
      : 0;
    const spread = ((i % columns) - (count - 1) / 2) * 14;
    const x = roam + ((feed ? feed.x - 18 + spread : roam) - roam) * pull * 0.85;
    const y = swimY + ((feed ? feed.y + row * 10 : swimY) - swimY) * pull * 0.6;
    const size = bowl ? 0.52 : rows === 2 ? 0.44 : count === 1 ? 0.78 : count === 2 ? 0.62 : 0.52;
    const direction = pull > 0.3 ? 1 : Math.cos(phase);
    const flipped = direction < 0 !== (pet.getAttribute('data-pet') === 'whiskerfin');
    const turn = calm ? 1 : Math.min(1, 0.42 + Math.abs(direction) * 3);
    if (pet.getAttribute('data-mirrored') !== String(flipped)) {
      pet.setAttribute('data-mirrored', String(flipped));
      // Counter the reflection so the highlighter stays to the right of the ink.
      for (const wash of pet.querySelectorAll('.wash'))
        wash.setAttribute('transform', `translate(${flipped ? -3 : 3} 2)`);
    }
    pet.setAttribute(
      'transform',
      `translate(${x} ${y}) scale(${size * turn * (flipped ? -1 : 1)} ${size})`,
    );
  });
  svg.querySelector('[data-tree]')?.setAttribute('transform', `rotate(${wave * 1.6} 50 150)`);
  svg.querySelector('[data-stars]')?.setAttribute('opacity', String(0.85 + wave * 0.15));
}
