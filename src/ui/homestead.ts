import { cat, sketch, COLOUR } from './art';
import { HOUSE_GOAL, type Farm, type Plot } from '../game/farm';
import { LETTER_SIZE } from './scene';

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

function cottage(upgraded: boolean) {
  return `<g transform="translate(110 201)">
    ${paint('M2 0L0 -74L115 -76L117 -2Z', '#ffe9b0')}
    ${
      upgraded
        ? paint('M0 -74L-1 -107L116 -109L115 -76Z', COLOUR.yellow) +
          `<text class="yard-letter" x="58" y="-82" font-size="26" text-anchor="middle" letter-spacing="8">FISH</text>
    <path d="M111 -108 Q121 -194 154 -128 L184 -66 Q154 -135 129 -146 Q119 -123 117 -107 M184 -66v40q0 12 -9 5"/>
    ${paint('M177 -66a7 7 0 1 0 14 0a7 7 0 1 0 -14 0', COLOUR.pink)}`
        : paint('M-9 -73 L58 -128L126 -75Z', COLOUR.pinkSoft)
    }
    ${paint('M67 -1L66 -35Q82 -60 99 -35L100 -2Z', '#ab745a')}
    <circle cx="91" cy="-20" r="2" fill="#18181b"/>
    ${paint('M15 -43 A16 16 0 1 0 47 -43 A16 16 0 1 0 15 -43', COLOUR.yellow)}
    <path d="M31 -59v32M15 -43h32"/>
    <path fill="#18181b" d="M71 -60l-2 -10 9 6q6 -2 12 0l8 -7 -2 12q-2 13 -14 10q-13 -2 -11 -11Z"/>
    <path stroke="#fff" d="M78 -58v1 M89 -58v1"/>
    </g>`;
}

function barn() {
  return `<g transform="translate(430 180)">
   ${paint('M0 0L-2 -72L122 -71L123 0Z', '#ffb799')}
   ${paint('M-13 -70L12 -105L56 -119L98 -108L133 -72Z', '#ff889b')}
   ${apple(58, -111, 1.08)}
   ${paint('M33 0L32 -49L87 -50L89 0Z', '#ffd383')}
   <path d="M60 -49V0M33 -47L88 -2M86 -48L34 -1M7 -59h15v16H7ZM99 -59h15v16H99Z"/>
   </g>`;
}

export function landscape(farm: Farm, night: boolean) {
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
  const grass = Array.from(
    { length: 21 },
    (_, i) =>
      `<path transform="translate(${(29 * i + 12) % 640} ${i < 7 ? 313 + (i % 3) * 6 : 296 + ((i * 47) % 31)})" d="M0 0l-3 -5m4 5 2 -8m-1 8 6 -4"/>`,
  ).join('');
  return `<g fill="none" class="ink" stroke-width="2.2">
   ${night ? `<g stroke="#fff8c3" data-stars>${stars}</g>` : ''}
   <g data-sky>
   ${night ? paint('M306 54C259 65 291 106 317 87Q283 82 306 54Z', COLOUR.yellow) : paint('M283 72a18 18 0 1 0 36 0a18 18 0 1 0 -36 0', COLOUR.yellow)}
   </g>
   <path d="M-500 166Q-30 147 21 120T139 133T303 139T437 119T622 140T1150 149V450H-500Z" fill="${night ? '#acb7cf' : '#bddfcd'}"/>
   <path d="M-500 209Q-20 172 188 183T600 171L1150 190V455H-500Z" fill="${night ? '#b7d5c8' : '#dcf5c7'}"/>
   <path d="M195 192Q267 220 221 251T275 412" stroke="#fff0c2" stroke-width="34"/>
   <path d="M284 164H660v9H284Z" fill="#ffdc9a"/>${fence}
   ${barn()}
   ${cottage(farm.harvested >= HOUSE_GOAL)}
   ${paint('M40 201L44 130L59 127L63 201Z', '#f1b579')}
   <g data-tree>
   ${paint('M34 151C-16 154 -13 101 17 100C7 57 62 55 72 78C109 65 127 114 100 126Q103 163 60 154Z', '#8bdeb5')}
   ${apple(34, 102, 0.62)}${apple(73, 120, 0.69)}${apple(60, 89, 0.55)}
   </g>
   ${paint('M8 264Q18 227 94 232C165 220 215 274 162 295C94 319 -9 302 8 264Z', COLOUR.waterLight)}
   <path d="M22 264h18m82 18h19m-105 6h21m69 -37h10" stroke="#368495"/>
   <g data-royal>
     ${paint('M-7 0C-27 -21 -37 0 -28 5C-34 20 -14 13 -7 0Z', COLOUR.pinkSoft)}
     ${paint('M-8 0A13 12 0 1 0 18 0A13 12 0 1 0 -8 0', COLOUR.orange)}
     <circle cx="10" cy="-2" r="2.7" class="k"/><path d="M13 4h4"/>
     ${paint('M-1 -12L-3 -24L3 -18L7 -26L9 -17L15 -21L12 -10Z', COLOUR.yellow)}
     <path d="M-44 -5q-7 -7 -8 1q0 3 7 6q9 -9 1 -7Z" fill="#ff8cc0"/>
   </g>
   ${grass}
   <g data-kitty></g>
   <path d="M301 220Q320 192 453 197T632 216L638 276Q614 295 461 291T299 270Z" fill="#e1af7a"/>
   <path d="M314 222Q421 202 615 218M317 271Q420 283 616 273" stroke="#b57955" stroke-dasharray="8 9"/>
   <text class="yard-letter" x="164" y="222" font-size="${LETTER_SIZE}" text-anchor="middle">${farm.harvested >= HOUSE_GOAL ? 'Level 2' : 'Level 1'}</text>
 </g>`;
}

export function plantArt(plot: Plot) {
  const leaves = paint('M0 1Q-27 -6 -18 -16Q-8 -19 0 1Q12 -21 22 -12Q24 -2 0 1Z', COLOUR.minnow);
  const crop = !plot
    ? '<path d="M-7 0h14M0 -7V7"/>'
    : plot.nights
      ? `<path d="M0 9v-12"/>${leaves}`
      : plot.crop === 'carrot'
        ? `${paint('M-13 -8Q0 -15 13 -8Q10 7 -1 21Q-9 13 -13 -8Z', COLOUR.orange)}<path d="M-10 0h8M3 7h4"/><g transform="translate(0 -10)">${leaves}</g>`
        : `${paint('M-20 0a20 18 0 1 0 40 0a20 18 0 1 0 -40 0', '#90df9a')}<path d="M0 -18Q-17 3 -1 18M9 -16Q-1 0 9 16M0 -18q-5 -9 4 -10"/>`;
  return `<svg aria-hidden="true" viewBox="-34 -31 68 56"><g class="ink" stroke-width="2.2"><ellipse cy="5" rx="30" ry="16" fill="#c5875f"/>${crop}</g></svg>`;
}

export function animateYard(svg: SVGSVGElement, ms: number, night: boolean, calm: boolean) {
  const t = ms / 1000;
  const walk = calm ? 1 : Math.min(1, t / 1.55);
  const x = night ? 268 - 75 * walk : 193 + 75 * walk;
  const inside = night ? walk : 1 - walk;
  const size = 1 - 0.58 * inside ** 5;
  const kitty = svg.querySelector<SVGGElement>('[data-kitty]')!;
  const step = walk === 1 ? 0 : Math.floor(t * 7) % 2 ? 1 : 2;
  const blink = (night && walk === 1) || t % 4 > 3.75;
  const key = step + '-' + blink;
  if (kitty.dataset.pose !== key) {
    kitty.dataset.pose = key;
    kitty.innerHTML = sketch(cat('stand', null, 0.5, { step, blink }), {
      scale: 0.62,
      at: 'scale(.62)',
      mirror: night,
      filter: '',
    });
  }
  kitty.setAttribute(
    'transform',
    `translate(${x} ${229 - 29 * inside}) scale(${size} ${size * (1 + 0.012 * Math.sin(t * 4))})`,
  );
  const wave = calm ? 0 : Math.sin(t * 1.5);
  svg
    .querySelector('[data-royal]')!
    .setAttribute('transform', `translate(${95 + wave * 30} ${267 + wave * 5})`);
  svg.querySelector('[data-tree]')!.setAttribute('transform', `rotate(${wave * 1.6} 50 150)`);
  svg.querySelector('[data-stars]')?.setAttribute('opacity', String(0.85 + wave * 0.15));
}
