import { buttonfish, COLOUR, sketch } from './art';
import type { Toy } from '../game/house';

const { pinkSoft, dock, minnow, yellow, waterLight } = COLOUR;

function paint(d: string, colour: string) {
  return sketch({ ink: `<path class="p" d="${d}"/>`, wash: `<path d="${d}" fill="${colour}"/>` });
}

export function bedroom() {
  return `
    <path class="ink" stroke-width="2.6" d="M10 173Q300 170 629 174M12 180H630"/>
    ${paint('M45 158V91Q47 82 55 90L56 127H161L163 110Q168 103 174 110V193H161V177H56V193H44Z', dock)}
    ${paint('M40 121Q103 117 174 125L191 164Q99 160 36 163Z', pinkSoft)}
    ${paint('M50 123Q52 104 60 105L87 107L91 132L51 135Z', yellow)}
    <path class="ink" stroke-width="2.6" d="M94 121L100 161M114 140q-11-11 0-11q7-9 10 1q10-3 0 9l-5 4zM144 149q-12-10 0-11q8-8 10 2q10-1-4 11Z"/>
    ${paint('M263 82L376 79L377 151H262Z', dock)}
    ${paint('M255 74L382 73L383 84L255 86Z', yellow)}
    <g class="ink" stroke-width="2.6">
      <path d="M263 116L375 115M270 151v8m99-8v8M306 99q13 13 28 0M306 131q13 12 28 0"/>
      <path d="M485 167L477 187M561 162L570 186"/>
    </g>
    ${paint('M481 113Q480 62 526 61Q571 61 567 118Q564 178 523 175Q480 174 481 113Z', dock)}
    ${paint('M491 112Q490 72 525 71Q562 70 557 118Q553 167 523 164Q489 163 491 112Z', waterLight)}
    <path stroke="white" stroke-width="5" stroke-linecap="round" d="M505 111l23-25m-20 44l33-38"/>
    ${paint('M285 326L284 295Q284 266 320 266Q354 265 355 296L356 325Z', minnow)}
    <path class="ink" stroke-width="2.6" d="M297 324V293M320 325V267M342 325V291"/><circle cx="336" cy="305" r="4"/>
    ${[waterLight, yellow, pinkSoft].map((c, i) => paint(`M${205 + i * 77} 187l72 -2 1 66 -74 2Z`, c)).join('')}
  `;
}

export const kittenArt = (highFive: boolean, sad = false) =>
  sketch(
    {
      ink: `<path class="p" d="M10 -4C37 1 30 -23 23 -18Q20 -6 9 -10"/>
    <path class="p" d="M-10 -17Q-21 1 -8 0H10Q22 0 10 -20Z"/>
    ${highFive ? '<path class="p" d="M-9 -8Q-34 -23 -24 -26L-10 -18"/>' : ''}
    <path class="p" d="M-16 -30L-16 -45L-5 -37Q0 -39 7 -37L17 -45L16 -30Q22 -13 0 -13Q-22 -13 -16 -30Z"/>
    <path d="M-7 -5V0M6 -5V0M-13 -24l-8 -2M13 -24l8 -2${sad ? 'M-5 -19Q0 -25 5 -19M-11 -32l6 -3M11 -32l-6 -3' : 'M-5 -21Q-2 -18 0 -22Q2 -18 5 -21'}"/>
    <circle class="k" cx="-7" cy="-27" r="1.4"/><circle class="k" cx="7" cy="-27" r="1.4"/>`,
      wash: `<path fill="${dock}" d="M-16 -30L-16 -45L-5 -37Q0 -39 7 -37L17 -45L16 -30Q22 -13 0 -13Q-22 -13 -16 -30ZM10 -4C37 1 30 -23 23 -18Q20 -6 9 -10"/>`,
    },
    { filter: 'wob-m', stroke: 2 },
  );

export function toyArt(toy: Toy) {
  if (toy === 'plush')
    return sketch(buttonfish(), { at: 'scale(.57)', scale: 0.57, filter: 'wob-m' });
  if (toy === 'wand')
    return sketch(
      {
        ink: '<path d="M-23 17L14 -14"/><path class="p" d="M3 -5Q0 -25 24 -20Q24 -1 3 -5Z"/>',
        wash: `<path fill="${minnow}" d="M3 -5Q0 -25 24 -20Q24 -1 3 -5Z"/>`,
      },
      { filter: 'wob-m' },
    );
  return sketch(
    {
      ink: '<circle class="p" r="17"/><path d="M-14 -9Q6 -4 9 14M-16 -3Q-5 -1 4 16M-4 -6L9 -13M0 -1L15 -8M11 13Q22 23 31 10"/>',
      wash: `<circle r="17" fill="${pinkSoft}"/>`,
    },
    { filter: 'wob-m' },
  );
}
