import { COLOUR, sketch, WASH_OFFSET } from './art';

// A shallow shelf under the pier. Keep all wildlife clear of both casting rings.
function paint(shape: string, color: string, details = '', at = '') {
  return sketch(
    {
      ink: `<path class="p" d="${shape}"/>${details}`,
      wash: `<path fill="${color}" d="${shape}"/>`,
    },
    { stroke: 1.65, filter: 'wob-m', at },
  );
}

export function reefArt() {
  const kelp =
    'M0 0 Q-16 -13 -13 -28 Q-5 -26 -3 -15 Q-8 -37 3 -43 Q8 -31 4 -17 Q10 -30 15 -26 Q11 -7 4 0Z';
  const coral =
    'M-5 0 Q-4 -15 -12 -15 Q-26 -18 -23 -31 Q-21 -35 -18 -31 Q-17 -21 -7 -22 L-8 -43 Q-4 -48 -2 -43 L0 -33 Q7 -34 6 -46 Q10 -51 12 -46 Q15 -30 1 -27 L3 -16 Q14 -17 16 -31 Q22 -36 22 -28 Q21 -14 7 -10 L6 0Z';
  const horse =
    'M-7 -10 Q-12 -19 -4 -23 L-6 -30 L1 -26 L6 -30 L7 -24 Q14 -22 12 -15 L21 -14 L20 -9 L9 -10 Q2 -8 7 0 Q14 13 0 17 Q-11 20 -10 11 Q-9 5 -3 9 Q-7 15 1 12 Q5 9 -2 4 Q-8 1 -7 -5 L-14 -2 L-13 -12Z';
  const sand = 'M-26 6 Q30 -26 84 -12 T180 -15 Q235 -31 289 6 Q305 30 116 28 Q-15 29 -26 6Z';
  return `<g data-reef>
 ${[12, 78, 218].map((x, i) => `<g transform="translate(${x} -10) scale(${[1.15, 0.55, 0.76][i]})"><g data-current>${paint(kelp, COLOUR.minnow, '<path d="M0 -3 Q2 -17 1 -31"/>')}</g></g>`).join('')}
 <g data-unlock="1">${paint(coral, COLOUR.pinkSoft, '', 'translate(47 -12)')}${paint(coral, COLOUR.orange, '', 'translate(246 -11) scale(.65)')}</g>
 ${paint(sand, '#ffe4a8', '<path d="M22 -8 l4 -1 M66 -4 l2 1 M97 -8 h5 M175 -7 l3 -1 M229 -12 l2 1"/>')}
 ${paint('M0 -7 L3 -2 L9 -1 L4 3 L6 9 L0 5 L-7 8 L-5 2 L-10 -2 L-3 -2Z', COLOUR.orange, '', 'translate(91 -12) rotate(19)')}
 <g data-unlock="2"><g data-horse>${paint(horse, COLOUR.yellow, '<circle class="k" cx="6" cy="-18" r="1.4"/><path d="M-2 -6 l4 -1 M0 -1 l4 -1"/>')}</g></g>
 <g data-unlock="3"><g data-turtle>
 ${paint('M-20 0 Q-32 12 -15 6 Q4 12 13 6 Q34 9 31 -2 Q30 -12 18 -6 L12 -3Z', COLOUR.minnow, '<circle class="k" cx="25" cy="-2" r="1.3"/>')}
 ${paint('M-21 1 Q-18 -17 -3 -16 Q13 -16 16 1 Q0 6 -21 1Z', '#44ce9b', '<path d="M-12 1 L-9 -8 L1 -9 L7 2 M1 -9 L3 -15 M-9 -8 L-14 -11"/>')}
 <g data-fin>${paint('M1 3 Q-5 4 -9 14 Q-6 19 6 6', COLOUR.minnow)}</g>
 <g data-unlock="5">${paint('M16 -8 L13 -18 L20 -14 L23 -21 L26 -14 L32 -17 L30 -8 Z', COLOUR.yellow)}</g></g></g>
 <g data-unlock="4" transform="translate(167 -16)">
 ${paint('M-12 3 Q-24 -12 -13 -14 Q-10 -22 -3 -18 Q3 -24 8 -17 Q18 -18 15 -10 Q23 -5 10 3Z', COLOUR.pinkSoft, '<path d="M-13 -13 L-4 1 M8 -16 L3 1"/>')}
 <circle class="p" r="7" cy="-4" stroke="#18181b" fill="white" stroke-width="1.7"/>
 ${paint('M-16 -2 Q0 2 16 -2 Q11 13 -6 9Z', COLOUR.pinkSoft)}
 </g>
 ${[0, 1, 2, 3, 4, 5].map((i) => `<circle data-bubble r="${1.5 + (i % 3)}" fill="none" stroke="white" stroke-width="1.4"/>`).join('')}
 </g>`;
}

export function animateReef(svg: SVGSVGElement, base: number, depth: number) {
  const root = svg.querySelector('[data-reef]')!;
  root.setAttribute(
    'transform',
    `translate(192 ${base - 94}) scale(${Math.min(0.58, depth / 220)})`,
  );
  const unlocks = root.querySelectorAll('[data-unlock]');
  const kelp = root.querySelectorAll('[data-current]');
  const bubbles = root.querySelectorAll('[data-bubble]');
  const horse = root.querySelector('[data-horse]')!;
  const turtle = root.querySelector('[data-turtle]')!;
  const washes = turtle.querySelectorAll('.wash');
  const fin = root.querySelector('[data-fin]')!;
  let last = -1,
    level = -1;
  return (now: number, calm: boolean, next: number) => {
    if (level !== next) {
      level = next;
      unlocks.forEach((el) =>
        el.setAttribute(
          'display',
          Number(el.getAttribute('data-unlock')) <= level ? 'inline' : 'none',
        ),
      );
    }
    const t = calm ? 0 : Math.floor(now / 80) * 0.08;
    if (t === last) return;
    last = t;
    kelp.forEach((el, i) => el.setAttribute('transform', `rotate(${7 * Math.sin(t * 1.7 + i)})`));
    horse.setAttribute(
      'transform',
      `translate(97 ${-51 + 5 * Math.sin(t * 2)}) rotate(${6 * Math.sin(t)}) scale(.78)`,
    );
    const x = 197 + 19 * Math.sin(t * 0.42);
    const turn = Math.max(-1, Math.min(1, Math.cos(t * 0.42) * 6));
    turtle.setAttribute(
      'transform',
      `translate(${x} ${-66 + 5 * Math.cos(t * 2)}) scale(${turn} 1)`,
    );
    for (const wash of washes) {
      wash.setAttribute(
        'transform',
        `translate(${Math.sign(turn) * WASH_OFFSET.x} ${WASH_OFFSET.y})`,
      );
    }
    fin.setAttribute('transform', `rotate(${32 * Math.sin(t * 4)} 1 3)`);
    bubbles.forEach((el, i) => {
      const u = (t * 0.24 + i * 0.37) % 1;
      el.setAttribute(
        'transform',
        `translate(${(i % 2 ? 55 : 238) + Math.sin(t * 2 + i) * 5} ${-21 - u * 78}) scale(${Math.sin(u * Math.PI)})`,
      );
    });
  };
}
