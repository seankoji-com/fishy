import { COLOUR, LETTER_SIZE, customer, sketch } from './art';

function paint(d: string, fill: string) {
  return sketch(
    { ink: `<path class="p" d="${d}"/>`, wash: `<path d="${d}" fill="${fill}"/>` },
    { filter: '', stroke: 2.3 },
  );
}

function line(d: string) {
  return `<path class="ink" stroke-width="2.2" d="${d}"/>`;
}

export function lettering(x: number, y: number, word: string) {
  return `<text class="yard-letter" text-anchor="middle" font-size="${LETTER_SIZE}" x="${x}" y="${y}">${word}</text>`;
}

export function guest(
  look: number,
  x: number,
  y: number,
  size = 0.8,
  happy = false,
  mirror = false,
) {
  return sketch(customer(look, happy ? 'happy' : 'calm'), {
    at: `translate(${x} ${y}) scale(${size})`,
    scale: size,
    filter: 'wob-m',
    mirror,
    stroke: 2,
  });
}

function pine(x: number, y: number, s: number) {
  return `<g transform="translate(${x} ${y}) scale(${s})">
  ${paint('M-6 -66L5 -65L7 0H-7Z', '#db996a')}
  ${paint('M0 -123L-32 -68L-19 -70L-46 -30Q-7 -14 43 -29L18 -68L31 -66Z', '#80c7ad')}
  ${line('M-8 -90l7 7 7 -7M-19 -54l7 7 8 -7M10 -42l6 6 7 -8')}</g>`;
}

export function outside(queue: readonly number[]) {
  const stars = Array.from(
    { length: 32 },
    (_, i) => `M${((i * 101) % 830) - 90} ${((i * 47) % 166) + 4}v7m-3.5 -3.5h7`,
  ).join(' ');
  return `<g filter="url(#wob-wide)">
  <path fill="#8998cc" d="M-600 -300H1260V220H-600Z"/>
  <path stroke="#fffac3" stroke-width="2" stroke-linecap="round" d="${stars}"/>
  ${paint('M89 51C31 62 75 126 111 86Q75 92 89 51Z', '#fff883')}
  ${paint('M-600 206Q-11 140 97 194T360 165T710 188L1260 130V720H-600Z', '#b5d7cc')}
  ${pine(22, 229, 0.9)}${pine(80, 237, 1.15)}${pine(578, 225, 1.3)}${pine(632, 241, 0.95)}
  ${paint('M-600 293Q26 275 215 290L220 249H274V287Q490 292 727 279L1260 280V355Q660 338 290 343L-600 355Z', '#ffe6ae')}
  ${line('M4 310l15 -4M123 324l9 2m20 -25h12m330 24 16 2m35 -18 9 -4M30 265l-6 -10m6 10 7 -12M578 263l-4 -9m4 9 6 -7')}
  </g>
  <g filter="url(#wob)">
  ${paint('M153 132L491 128L498 260Q360 266 146 260Z', '#ffddb4')}
  ${paint('M186 261V213Q189 167 226 168Q264 166 265 211L268 261Z', '#ff8aaa')}
  ${paint('M199 204Q206 177 225 180Q246 178 252 204Z', '#fff176')}
  ${line('M225 182L226 204M203 213V249M252 222a4 4 0 1 0 .1 0')}
  ${paint('M308 203C309 152 459 145 461 198S308 253 308 203Z', '#fff18a')}
  ${line('M385 162V239M309 202L460 198M343 175l-13 12M359 175l-17 15')}
  ${paint('M273 60H373L478 71L520 141Q311 148 122 141L167 74Z', '#ff7c89')}
  ${Array.from({ length: 10 }, (_, i) => paint(`M${123 + i * 39.5} 137h40v7q-19 28 -40 0Z`, i % 2 ? '#fff5d0' : '#ff7589')).join('')}
  ${line('M171 85l-17 41m39 -34 -14 33M461 87l24 39m-42 -24 11 22')}
  ${paint('M208 41Q320 33 426 41L431 109Q319 115 205 109Z', '#fff6bc')}
  ${paint('M221 76Q239 58 250 76Q239 96 221 76L215 85V68Z', COLOUR.minnow)}
  <text x="332" y="89" text-anchor="middle" class="hand" font-size="41">Westont</text>
  ${line('M263 98Q356 103 400 96M478 151v18M168 151v18')}
  ${[168, 478].map((x) => `<g transform="translate(${x} 170)">${paint('M-7 0Q-18 11 -7 24H7Q18 11 7 0Z', '#ffb953')}${line('M-8 0H8M-8 24H8M0 24v7')}</g>`).join('')}
  </g>
  ${queue.map((look, i) => guest(look, 320 + i * 61, 285, 0.91, false, true)).join('')}`;
}

function plate(x: number, y: number) {
  return `<g transform="translate(${x} ${y})">${paint('M-12 0C-12 -10 12 -10 12 0S-12 10 -12 0Z', '#fff')}${line('M-6 0q5 4 11 0')}</g>`;
}

export function table(x: number, y: number) {
  return `<g transform="translate(${x} ${y})">
    ${[-1, 1].map((side) => `<g transform="translate(${46 * side} 0)">${paint('M-16 9L-17 -21Q0 -30 17 -21V8Z', '#92cef4')}${line('M-14 7v14M13 7v14M-15 2h31')}</g>`).join('')}
    ${line('M-21 -3v27M22 -2v26')}
    ${paint('M-32 -14Q-34 -32 0 -32Q33 -32 32 -13L35 8Q25 16 15 10Q6 18 -5 11Q-18 17 -23 9Q-29 15 -35 8Z', '#ff9da8')}
    ${paint('M-32 -13C-32 -38 32 -38 32 -13S-32 8 -32 -13Z', '#fff3da')}
    ${plate(-16, -13)}${plate(16, -13)}
    ${line('M1 -20l-4 -13M1 -20l6 -11')}
    ${paint('M-4 -22H5L4 -15H-3Z', COLOUR.minnow)}
    ${paint('M-3 -31q-10 -3 -3 -9q5 -3 7 3q6 -7 8 0q1 5 -12 6Z', COLOUR.pink)}
  </g>`;
}

export function interior() {
  return `<g filter="url(#wob-wide)">
  <path fill="#fff6dd" d="M-600 -300H1260V690H-600Z"/>
  <path fill="#d7eee4" d="M-600 -300H1260V94H-600Z"/>
  ${line('M-600 92H1260')}
  <path d="${Array.from({ length: 17 }, (_, i) => `M-600 ${100 + 40 * i}h1860`).join(' ')}" stroke="#f3dfbe" fill="none" stroke-width="2"/>
  </g><g filter="url(#wob)">
  <path d="M151 123Q373 116 589 125L593 322Q380 333 145 318Z" fill="#ffe7cd"/>
  <path d="M160 131Q373 124 581 133L583 313Q380 322 155 310Z" fill="none" stroke="#eeaf80" stroke-width="2.5" stroke-dasharray="8 6"/>
  ${paint('M179 16L520 14V85H180Z', '#fffdf2')}
  ${paint('M601 260Q583 240 594 234Q601 232 606 245Q604 215 615 219Q621 222 613 244Q633 220 633 235Q634 246 615 261Z', '#80cd92')}
  ${paint('M590 255H628L621 282L596 283Z', '#ec9668')}
  ${line('M593 264H625M601 270l4 5 5 -5 5 5 4 -5')}
  ${paint('M110 51Q129 23 152 51L160 39V63L152 53Q132 74 110 51Z', '#ff8dbd')}
  ${line('M120 50v1m12 -6q-5 6 0 11m6 -10q-5 6 0 10')}
  ${line('M191 44H508M206 16v16q4 12 9 0V16M230 16v17a6 6 0 1 0 8 0V16M444 16V32m14 -16v16m15 -16v15')}
  ${paint('M263 55H313L309 38L269 39Z', '#90bdde')}
  ${line('M277 37Q268 32 277 23M290 36Q282 29 289 23M303 37Q294 30 303 21')}
  ${paint('M392 57L405 33H423L432 57Z', '#ff92b3')}
  ${line('M403 39h22M400 48h28M463 53h22m-19 -4h16')}
  ${paint('M168 54L530 53L534 70H169Z', '#ffc777')}
  ${paint('M178 70H526L523 92H181Z', '#ffeb98')}
  ${lettering(340, 86, 'Kitchen')}
  ${paint('M29 185L101 174L125 193L121 224L54 237L28 221Z', '#ffb878')}
  ${line('M30 185L53 207L124 193M53 207V235')}
  ${paint('M53 187Q52 174 68 174Q79 174 80 185Z', '#fff776')}
  ${line('M66 174v-5m-4 0h8M47 188L83 185')}
  ${lettering(89, 222, 'Desk')}
  ${paint('M18 328V276Q43 246 69 276V326Z', '#fc9ab6')}
  ${line('M57 299v3M23 323H65')}
  ${lettering(43, 291, 'Exit')}
  </g>`;
}

export function moomoo(x: number, y: number) {
  return (
    guest(3, x, y, 0.81) +
    `<g transform="translate(${x} ${y})">
  ${paint('M-3 -27H6L10 -10H-8Z', COLOUR.minnow)}
  ${line('M-3 -19H5Q5 -11 -3 -15Z')}</g>`
  );
}

export function takeawayBag() {
  return `<g data-takeaway>
  ${line('M-7 -6Q-7 -26 0 -25Q8 -26 8 -6')}
  ${paint('M-14 -10L14 -10L16 14L-15 14Z', '#ffd58a')}
  ${paint('M-5 2Q0 -6 10 2Q3 10 -5 3L-9 7V-2Z', COLOUR.pinkSoft)}
  ${line('M6 1v1')}</g>`;
}

export function squirrel(x: number, y: number) {
  return `<g transform="translate(${x} ${y}) scale(.82)">
  ${paint('M-7 -9C-51 -7 -43 -56 -22 -47Q-12 -41 -23 -34Q-32 -30 -13 -21Z', '#ffaf68')}
  ${paint('M-11 -3Q-18 -21 -5 -35L7 -35Q18 -21 9 -3Z', '#f3965e')}
  ${paint('M-12 -34Q-18 -41 -13 -60L-5 -52L6 -52L14 -60Q23 -34 9 -32Q-4 -27 -12 -34Z', '#ffbf7d')}
  ${line('M-6 -44v1M7 -44v1M-3 -39q4 5 7 0M-6 -4l-6 3M6 -4l6 3')}
  ${paint('M-6 -29H6L11 -10H-11Z', COLOUR.minnow)}</g>`;
}

/** Food pictures are reused on the order slip and the matching plate. */
export function foodPicture(name: string) {
  const red = COLOUR.pinkSoft;
  const wrap = paint('M-15 -6Q-13 -12 -3 -10L15 -3L10 10L-10 4Z', '#7bc7a3');
  const bowl = paint('M-16 -4Q-15 12 0 12Q14 11 16 -4Z', COLOUR.waterLight);
  if (/soy/i.test(name))
    return (
      paint('M-6 10L-4 -9H4L7 10Z', '#955442') +
      paint('M-7 -9V-14H7V-9Z', '#ff735d') +
      paint('M-5 -2H6V5H-5Z', '#fff')
    );
  if (/sushi/i.test(name))
    return (
      paint('M-14 5V-3Q0 -12 14 -3V5Q0 12 -14 5Z', '#fff') +
      paint('M-15 0Q-18 -13 14 -6L17 1Z', '#ff8767') +
      line('M-7 -6l-3 5M3 -7l-4 6M11 -6l-3 5')
    );
  if (/omelette/i.test(name))
    return paint('M-17 4Q-1 -19 18 4Q7 12 -17 4Z', COLOUR.yellow) + line('M-8 1l2 -2m9 3 3 -2');
  if (/eel/i.test(name))
    return (
      paint('M-16 -5Q-9 -13 0 -4T17 -7Q18 14 0 5T-16 -5Z', COLOUR.orange) +
      line('M-9 -7l-1 6M-3 -5l-3 6M4 -1l-2 6M11 0l-1 6')
    );
  if (/nightmare/i.test(name))
    return (
      paint('M-10 -4L-17 -13L-5 -8Q0 -12 6 -8L17 -13L12 -3Q15 10 1 10Q-13 10 -10 -4Z', '#c398ed') +
      line('M-7 -4l4 3M8 -4l-4 3M-5 5l4 -3 3 3 4 -3')
    );
  if (/capsicum/i.test(name))
    return (
      paint('M-14 -5L-6 -1Q1 -12 16 -1Q10 10 -6 4L-14 8Z', COLOUR.minnow) +
      paint('M-11 -1Q-19 -10 -9 -9Q-2 -13 -1 -3L-5 2Z', red)
    );
  if (/wrap|roll/i.test(name))
    return wrap + paint('M10 10Q3 -1 15 -3Q23 0 10 10Z', /prawn/i.test(name) ? red : COLOUR.yellow);
  const colour = /poke/i.test(name) ? red : /stew/i.test(name) ? COLOUR.orange : COLOUR.minnow;
  return (
    paint('M-15 0Q-20 -10 -9 -9Q-3 -17 3 -10Q15 -14 14 -3Z', colour) +
    bowl +
    line('M-9 -9l5 4m13 -5 -4 5')
  );
}

export function bubble(x: number, y: number, food: string) {
  return `<g transform="translate(${x} ${y})">
    ${paint('M-21 -12Q-19 -18 1 -17Q23 -19 22 -7L21 9Q19 15 8 14L2 22L-1 14Q-24 18 -22 6Z', '#fff')}
    ${foodPicture(food)}</g>`;
}
