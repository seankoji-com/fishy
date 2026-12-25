/**
 * The inside of the barn and everyone in it, traced from a child's drawings.
 * Keep the wonky shapes: they are the point.
 *
 * Each drawing is traced in the pixels of its photo crop and then shrunk so
 * that its feet sit on the origin. Highlighter is given `stroke="none"`, so it
 * picks up no outline when a drawing is put inside another `ink` group.
 */
import { COLOUR, LETTER_SIZE, PAPER, sketch } from './art';
import { animateHens, hen } from './homestead';
import { ANIMAL_IDS, animalAt, animalHome, arrivalAt, pooAt, type AnimalId } from '../game/barn';
import { BARN_DOOR } from '../game/yard';
import type { Farm } from '../game/farm';

type Point = readonly [number, number];
type Face = 1 | -1;

/* ------------------------------------------------------------------ */
/* Marks                                                               */
/* ------------------------------------------------------------------ */

const shape = (d: string) => `<path class="p" d="${d}"/>`;
const line = (d: string, width?: number) =>
  `<path ${width ? `stroke-width="${width}" ` : ''}d="${d}"/>`;
const solid = (d: string) => `<path class="k" d="${d}"/>`;
const fill = (d: string, colour: string) => `<path fill="${colour}" stroke="none" d="${d}"/>`;
const scribble = (d: string, colour: string, width: number) =>
  `<path fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" d="${d}"/>`;

/** A repeatable wobble between -1 and 1. */
const jitter = (n: number) => Math.sin(n * 12.9898) * Math.cos(n * 4.1414);

/**
 * Felt-tip hatching: strokes at `degrees`, `gap` apart, across a polygon, each
 * running a little short of the edge or past it.
 */
function hatch(polygon: readonly Point[], degrees: number, gap: number, spill: number) {
  const a = (degrees * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const turned = polygon.map(([x, y]): Point => [x * cos + y * sin, y * cos - x * sin]);
  const heights = turned.map(([, y]) => y);
  let d = '';
  let n = 0;
  for (let y = Math.min(...heights) + gap / 2; y < Math.max(...heights); y += gap) {
    const cuts: number[] = [];
    turned.forEach(([x1, y1], i) => {
      const [x2, y2] = turned[(i + 1) % turned.length] ?? [x1, y1];
      if (y1 > y !== y2 > y) cuts.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
    });
    cuts.sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      n += 1;
      const from = (cuts[i] ?? 0) - spill * jitter(n);
      const to = (cuts[i + 1] ?? 0) + spill * jitter(n + 40);
      const at = (x: number, dy: number) =>
        `${(x * cos - (y + dy) * sin).toFixed(0)} ${(x * sin + (y + dy) * cos).toFixed(0)}`;
      d += `M${at(from, jitter(n + 7) * gap * 0.3)}L${at(to, jitter(n + 19) * gap * 0.3)}`;
    }
  }
  return d;
}

/** Where a traced drawing lands: feet on the origin, `scale` units to a crop pixel. */
interface Trace {
  readonly cx: number;
  readonly ground: number;
  readonly scale: number;
  readonly face: Face;
}

function layer(t: Trace, ink: string, wash = '') {
  return sketch(
    { ink, wash },
    {
      at: `scale(${t.face * t.scale} ${t.scale}) translate(${-t.cx} ${-t.ground})`,
      scale: t.scale,
      filter: '',
      stroke: 2.3,
    },
  );
}

const round = (n: number) => Math.round(n * 100) / 100;

/** A piece that moves in a trick, turning about a point of the crop. */
function part(name: string, t: Trace, [x, y]: Point, body: string, hidden = false) {
  return `<g data-part="${name}" data-px="${round((x - t.cx) * t.scale * t.face)}" data-py="${round(
    (y - t.ground) * t.scale,
  )}"${hidden ? ' opacity="0"' : ''}>${body}</g>`;
}

/* ------------------------------------------------------------------ */
/* The animals                                                         */
/* ------------------------------------------------------------------ */

/** The crop faces left, so facing right is its mirror image. */
function turtle(face: Face) {
  const t: Trace = { cx: 385, ground: 550, scale: 0.158, face: face === 1 ? -1 : 1 };
  const leg = (d: string, colour: string) => layer(t, shape(d), fill(d, colour));
  const shell =
    'M205 245C222 196 262 152 302 122C352 92 420 62 488 60C528 60 560 82 592 118C624 150 650 205 662 262C680 318 682 372 690 418L700 462C676 430 650 372 596 362C556 356 540 366 520 366C440 360 330 352 232 350C222 318 208 280 205 245Z';
  const green: Point[] = [
    [196, 232],
    [255, 140],
    [350, 82],
    [470, 58],
    [560, 68],
    [628, 140],
    [668, 240],
    [690, 350],
    [640, 368],
    [520, 372],
    [350, 355],
    [215, 362],
    [178, 296],
  ];
  const gem = (d: string, colour = 'none') =>
    layer(t, `<path fill="${colour}" stroke-width="${3 / t.scale}" d="${d}"/>`);
  const star = ([x, y]: Point, r: number) =>
    `M${x} ${y - r}Q${x + 5} ${y - 5} ${x + r} ${y}Q${x + 5} ${y + 5} ${x} ${y + r}Q${x - 5} ${y + 5} ${x - r} ${y}Q${x - 5} ${y - 5} ${x} ${y - r}Z`;
  return (
    // The stripe of green that runs down between the back legs.
    layer(
      t,
      '',
      fill('M556 350L642 340L628 452L620 548L584 552L592 440Z', '#2f8a52') +
        scribble('M566 380L590 545M600 370L606 540M625 360L604 500', '#236b40', 9),
    ) +
    leg('M240 340C232 420 228 480 240 548Q262 556 281 548C292 480 302 420 312 348Z', '#8a62c4') +
    leg('M318 340C304 400 306 480 310 538Q330 548 356 536C366 470 372 410 386 346Z', '#ff5fa2') +
    leg(
      'M528 366C530 420 496 460 506 546Q530 556 552 546C566 500 606 470 598 410L570 372Z',
      '#1e8fe6',
    ) +
    leg('M628 440C640 470 634 510 634 540Q664 552 694 540C696 500 694 470 688 424Z', '#2b2470') +
    // Head and neck.
    layer(
      t,
      shape(
        'M205 248C160 242 112 222 84 190C54 156 52 116 72 98C98 70 140 66 172 92C196 108 222 138 246 160L262 215Z',
      ),
      fill(
        'M62 104L88 78L104 70L122 76L150 68L168 90L188 88L196 112L250 160L262 224L190 254L150 236L120 234L96 204L66 210L72 170L48 130Z',
        '#ff8cc0',
      ),
    ) +
    layer(
      t,
      solid(
        'M113 117a9 8 -30 1 0 18 -2a9 8 -30 1 0 -18 2ZM88 153a9 8 -30 1 0 18 -2a9 8 -30 1 0 -18 2Z',
      ) +
        `<path fill="#e02a20" d="M186 128C214 140 210 180 188 196C168 210 142 212 132 198C154 188 168 170 172 142Q176 126 186 128Z"/>`,
    ) +
    // The tall shell, scribbled in, with the marker running past its back.
    layer(
      t,
      shape(shell),
      fill(
        'M178 298L214 250L206 226L262 150L330 96L420 70L470 58L540 76L600 130L640 196L668 270L684 336L712 372L676 368L700 392L640 370L520 374L480 362L400 366L372 352L300 356L270 346L214 362L232 332L180 312L204 300Z',
        '#338a52',
      ) +
        scribble(hatch(green, 4, 19, 34), '#226039', 11) +
        scribble(hatch(green, -9, 31, 12), '#2b7a47', 13) +
        scribble('M372 100L452 90M430 130L520 118M486 150L540 146M548 232L604 228', '#cfe8d6', 6) +
        scribble(
          'M440 66L572 62M470 92L610 108M520 124L650 140M556 160L646 176M590 196L668 214M612 244L690 262M622 292L704 320M630 330L716 362',
          '#2f8a52',
          10,
        ),
    ) +
    layer(t, line(shell.slice(0, shell.indexOf('L700 462')) + 'L700 462')) +
    // Five marks on the shell: a blue diamond and four letters.
    gem('M304 146Q344 158 362 190Q354 212 342 230Q312 208 300 180Z', '#4aa3ff') +
    gem('M452 182Q466 176 470 190L458 196ZM478 196L490 226L506 194M492 204a9 11 0 1 0 1 0') +
    gem('M518 162Q540 154 546 176L550 206Q532 214 524 200ZM530 178Q542 184 534 194') +
    gem('M402 258L418 272L436 254M418 272L412 292') +
    gem('M498 274L524 272L500 304L526 302M510 289h8') +
    layer(t, solid('M702 510a9 11 0 1 0 18 0a9 11 0 1 0 -18 0Z')) +
    part(
      'twinkle',
      t,
      [420, 220],
      layer(
        t,
        [
          star([348, 148], 46),
          star([506, 150], 34),
          star([566, 238], 40),
          star([388, 304], 36),
          star([470, 252], 28),
        ]
          .map((d) => `<path fill="${COLOUR.yellow}" stroke-width="${1.4 / t.scale}" d="${d}"/>`)
          .join(''),
      ),
      true,
    )
  );
}

function blob(face: Face) {
  const t: Trace = { cx: 300, ground: 690, scale: 0.112, face };
  const body =
    'M265 84C330 80 392 108 432 152C474 196 494 236 490 290C486 350 452 408 424 468C396 532 352 582 290 578C228 574 188 530 148 468C112 410 90 340 94 266C98 204 128 150 178 110C204 92 232 86 265 84Z';
  return (
    layer(
      t,
      line('M222 556Q190 600 174 662M276 574L272 660', 26) +
        line('M342 570Q362 640 372 694M384 552Q412 620 436 676', 28) +
        solid('M340 618a15 22 -8 1 0 30 -4a15 22 -8 1 0 -30 4Z'),
    ) +
    layer(
      t,
      shape(body),
      fill(
        'M262 82L190 100L186 62L160 66L156 122L108 150L96 164L120 170L82 250L90 330L76 384L98 392L104 442L130 446L170 512L232 572L290 598L300 578L352 572L420 488L446 430L492 396L470 392L496 300L508 266L486 262L502 226L470 222L442 150L448 130L410 126L390 108L350 112L320 86Z',
        '#e0327d',
      ) +
        scribble('M180 300L196 470M230 340L270 500M262 150L250 250M400 260L380 420', '#c81e68', 14),
    ) +
    layer(
      t,
      solid(
        'M158 250C150 214 192 168 226 162C256 160 258 190 246 220C232 252 214 264 190 262C172 262 162 260 158 250Z',
      ) +
        solid(
          'M334 290C326 256 350 222 380 214C408 212 406 238 396 262C386 286 374 298 356 298Q338 300 334 290Z',
        ) +
        line('M186 424C206 462 240 476 268 474C296 470 312 440 338 432', 30),
    )
  );
}

function pig(face: Face) {
  const t: Trace = { cx: 376, ground: 660, scale: 0.111, face };
  const body =
    'M100 372C94 300 166 224 270 202C330 188 420 188 476 200C578 222 662 292 652 376C648 458 560 540 446 564C390 576 330 574 270 556C172 530 106 456 100 372Z';
  const brow = (name: string, d: string, at: Point) => part(name, t, at, layer(t, line(d, 24)));
  return (
    layer(t, line('M184 526Q172 580 158 636M236 540L214 640M286 552L262 660M338 558L314 668', 25)) +
    layer(
      t,
      shape(body),
      fill(
        'M112 340L170 254L280 206L418 196L420 172L478 176L480 208L560 244L590 262L580 286L636 284L640 298L670 300L652 338L646 420L640 462L610 470L608 500L572 510L578 544L540 540L440 570L330 570L262 552L166 500L118 426Z',
        '#f0609c',
      ),
    ) +
    layer(
      t,
      solid(
        'M378 292a24 24 0 1 0 48 0a24 24 0 1 0 -48 0ZM440 296a23 22 0 1 0 46 0a23 22 0 1 0 -46 0Z',
      ) +
        line(
          'M356 388C358 352 408 336 456 342C508 348 542 366 534 394C524 430 478 440 432 434C386 426 354 414 356 388Z',
          24,
        ) +
        line('M338 452C350 492 390 516 448 516C506 516 560 500 574 458Q584 420 576 390', 24),
    ) +
    brow('brow-l', 'M418 118Q452 94 482 104Q512 118 508 150', [462, 122]) +
    brow('brow-r', 'M570 190Q596 170 628 176Q668 190 658 224', [618, 196])
  );
}

function penguin(face: Face) {
  const t: Trace = { cx: 242, ground: 690, scale: 0.118, face };
  const wing = (name: string, d: string, at: Point) => part(name, t, at, layer(t, shape(d), ''));
  return (
    // Stick legs with three toes.
    layer(
      t,
      line(
        'M146 494Q138 550 122 596M122 596L86 640M122 596L122 646M122 596L164 638M276 514Q272 570 262 610M262 610L216 652M262 610L254 694M262 610L298 682',
        24,
      ),
    ) +
    layer(
      t,
      shape(
        'M250 80C322 76 368 126 388 186C404 238 402 300 392 362C384 426 370 496 322 522C288 540 248 536 214 514C180 492 118 510 100 474C90 420 92 340 98 280C104 212 120 164 154 126C178 98 212 82 250 80Z',
      ),
    ) +
    layer(
      t,
      // Two tall eyes, a tiny heart for a beak and the arch on the belly.
      line('M212 122Q220 160 204 208M298 130Q290 176 286 220', 28) +
        solid(
          'M240 262C224 252 204 236 218 230Q232 228 240 240Q250 226 264 234C274 244 254 256 240 262Z',
        ) +
        line(
          'M112 476C124 420 150 366 196 342C232 324 270 328 286 360C298 386 292 430 290 482',
          22,
        ),
    ) +
    wing(
      'wing-l',
      'M98 292C128 296 148 322 138 354C130 386 114 396 114 430L112 482L96 482C82 420 82 350 98 292Z',
      [104, 302],
    ) +
    wing(
      'wing-r',
      'M386 272C354 282 328 312 324 346L320 402Q334 410 340 398L344 364C368 342 386 310 386 272Z',
      [384, 282],
    )
  );
}

function lobster(face: Face) {
  const t: Trace = { cx: 300, ground: 692, scale: 0.105, face };
  const red = '#dd3a28';
  const marks = (polygon: readonly Point[], degrees: number) =>
    scribble(hatch(polygon, degrees, 30, 8), '#ff8a2a', 9) +
    scribble(hatch(polygon, degrees - 7, 47, 2), '#b01f4e', 7);
  const piece = (d: string, polygon: readonly Point[], degrees: number, base = red) =>
    layer(t, shape(d), fill(d, base) + marks(polygon, degrees));
  const leftClaw =
    'M80 262C66 222 100 172 134 146C158 122 188 106 208 108L196 166L232 134L270 130C282 142 262 156 258 176C254 220 226 252 192 270C152 288 96 292 80 262Z';
  const rightClaw =
    'M440 128C448 108 468 104 488 114L512 142L498 90L508 76C556 80 608 110 640 140C674 176 678 236 640 264C612 290 548 276 514 254C478 232 448 190 440 128Z';
  return (
    part(
      'claw-l',
      t,
      [240, 240],
      piece(
        leftClaw,
        [
          [95, 250],
          [130, 165],
          [190, 130],
          [190, 180],
          [240, 145],
          [245, 200],
          [190, 260],
        ],
        -62,
      ) + layer(t, line('M162 163l11 -6M143 192l11 -5M124 221l11 -4', 9)),
    ) +
    part(
      'claw-r',
      t,
      [470, 220],
      piece(
        rightClaw,
        [
          [455, 130],
          [500, 150],
          [520, 95],
          [600, 125],
          [655, 180],
          [640, 250],
          [560, 265],
          [490, 215],
        ],
        55,
      ),
    ) +
    // The body, standing up on its fan of a tail.
    layer(
      t,
      shape(
        'M214 518C178 502 156 478 156 434C154 370 170 310 196 280C220 240 248 196 276 166Q290 156 300 178Q326 186 346 180Q362 196 380 168Q406 140 424 166C456 200 490 252 510 306C528 350 522 408 500 444C470 500 402 524 338 524C344 564 388 590 408 628C420 660 392 680 350 676Q322 680 300 660Q292 688 272 690Q242 686 234 668Q206 686 164 678C130 668 134 642 148 618C170 584 196 552 214 518Z',
      ),
      fill(
        'M214 518C178 502 156 478 156 434C154 370 170 310 196 280C220 240 248 196 276 166L300 178L346 180L380 168L424 166C456 200 490 252 510 306C528 350 522 408 500 444C470 500 402 524 338 524L408 628L398 672L300 660L272 690L234 668L164 678L140 650L214 518Z',
        red,
      ) +
        marks(
          [
            [165, 440],
            [185, 300],
            [280, 180],
            [400, 175],
            [500, 300],
            [505, 420],
            [420, 500],
            [330, 525],
            [390, 620],
            [180, 640],
            [240, 515],
          ],
          -60,
        ) +
        fill(
          'M140 648C170 622 190 650 232 648Q262 622 298 650Q340 624 404 634L398 672L350 678L300 660L272 692L232 668L164 680Z',
          '#ff8cc0',
        ) +
        fill('M440 190C480 230 512 300 512 350C488 290 462 244 428 206Z', '#ff8cc0') +
        fill('M86 250C92 224 112 196 130 184C124 214 128 244 146 270L106 280Z', '#ff8cc0'),
    )
  );
}

function grump(face: Face) {
  const t: Trace = { cx: 190, ground: 428, scale: 0.215, face };
  const body =
    'M222 58C190 54 160 66 144 88C130 106 126 126 132 138C152 152 190 154 228 164C254 170 278 166 296 150C314 134 320 108 316 90C310 72 284 66 252 62';
  return (
    // Highlighter first, running down past the longest leg.
    layer(
      t,
      '',
      scribble('M160 160L120 280M196 170L150 318M232 176L186 300', '#fff07a', 9) +
        scribble('M270 176Q214 290 192 380Q178 420 176 446', '#fff07a', 10),
    ) +
    layer(
      t,
      line('M165 150Q146 214 112 276M196 162Q178 230 143 316M230 166Q212 240 170 344', 11.5) +
        line('M276 156C244 232 196 270 182 318C168 360 156 400 144 428', 11.5),
    ) +
    layer(
      t,
      shape(body),
      fill(
        'M166 70L220 46L280 54L322 74L330 108L318 144L292 176L246 182L214 170L164 168L126 150L116 122L130 96Z',
        COLOUR.yellow,
      ),
    ) +
    layer(
      t,
      line('M190 128C200 112 222 104 244 108C266 112 278 130 282 150', 11.5) +
        solid(
          'M264 100C264 84 278 76 294 78C310 80 316 94 312 106C306 120 286 124 274 118Q264 112 264 100Z',
        ) +
        `<ellipse cx="297" cy="92" rx="7" ry="5" fill="#fff" stroke="none"/>`,
    ) +
    // The slow blink: a yellow lid drawn down over the one eye.
    part(
      'lid',
      t,
      [290, 100],
      layer(
        t,
        `<path fill="${COLOUR.yellow}" stroke="none" d="M256 98C256 76 278 70 296 72C314 74 324 92 320 108C312 128 284 132 270 124Q256 116 256 98Z"/>` +
          line('M262 104Q290 116 316 100', 11.5),
      ),
      true,
    )
  );
}

const DRAW: Record<AnimalId, (face: Face) => string> = {
  blob,
  pig,
  penguin,
  lobster,
  grump,
  turtle,
};

/** Origin at the feet, facing right. */
export function animalArt(id: AnimalId): string {
  return DRAW[id](1);
}

export const ANIMAL_BOX: Record<AnimalId, string> = {
  blob: '-27 -75 56 80',
  pig: '-33 -68 70 72',
  penguin: '-23 -76 50 80',
  lobster: '-27 -68 70 73',
  grump: '-23 -85 58 94',
  turtle: '-57 -84 116 89',
};

/** How tall each one stands, for the hearts to float above. */
const HEIGHT: Record<AnimalId, number> = {
  blob: 68,
  pig: 63,
  penguin: 72,
  lobster: 65,
  grump: 81,
  turtle: 78,
};

/* ------------------------------------------------------------------ */
/* The farmer, the car, the poo and the rainbow                        */
/* ------------------------------------------------------------------ */

/** A stick figure with a blank face and a hat like a roof. Origin at the feet. */
export function farmerArt(): string {
  const t: Trace = { cx: 228, ground: 700, scale: 0.128, face: 1 };
  return (
    layer(
      t,
      line(
        'M190 598Q196 650 207 702M255 596Q264 650 280 698M183 486L92 454M264 472Q330 444 390 420',
        19,
      ) +
        solid('M82 453a13 13 0 1 0 26 0a13 13 0 1 0 -26 0Z') +
        shape('M222 388Q240 386 246 400L292 584L222 596L166 602Q184 500 208 394Z') +
        shape(
          'M196 118C250 110 292 158 300 224C306 300 276 382 228 386C182 388 122 300 122 222C124 168 150 124 196 118Z',
        ),
    ) +
    layer(
      t,
      `<path stroke="#6e4a3a" stroke-width="24" d="M80 184Q140 130 214 66"/>` +
        `<path class="k" stroke="#6e4a3a" style="fill:#6e4a3a" stroke-width="10" d="M214 62L240 70Q300 140 380 216L352 206Q290 158 214 76Z"/>`,
    )
  );
}

/** The white car with the bubble cabin. Origin on the ground, between the wheels. */
export function carArt(): string {
  const t: Trace = { cx: 385, ground: 505, scale: 0.172, face: 1 };
  const wheel = (d: string) => layer(t, shape(d));
  return (
    wheel('M456 388C432 384 408 414 412 440C416 466 440 478 464 476Z') +
    layer(
      t,
      shape(
        'M68 352C78 300 92 240 104 196C130 130 180 92 262 82C300 78 346 74 390 76C440 76 490 90 516 118C538 144 548 176 548 206C580 196 610 184 642 184C680 188 710 218 706 252C702 296 672 346 630 362C550 374 450 370 372 374C310 386 250 400 196 396Q140 396 122 384Q86 374 68 352Z',
      ) +
        line('M108 210Q130 246 176 246C250 244 310 244 368 232C440 248 500 240 548 206') +
        line(
          'M276 84Q258 170 244 250Q232 330 226 394M376 78Q356 130 356 180Q356 214 368 232Q364 300 362 374',
        ) +
        line('M142 312h12M284 316h22M416 306h64', 17) +
        line('M112 376L98 412M128 388l-8 22', 12),
    ) +
    wheel(
      'M128 396C112 420 108 466 130 484C152 500 190 496 204 474C218 450 218 422 214 402Q170 396 128 396Z',
    ) +
    wheel(
      'M524 386C486 388 454 426 456 456C458 490 486 508 520 504C560 498 598 462 596 428C592 398 558 382 524 386Z',
    )
  );
}

/** A solid brown swirl of three tiers, with no outline. Origin at the bottom. */
export function pooArt(): string {
  return `<g transform="scale(.135) translate(-122 -708)">${fill(
    'M46 668C40 650 58 640 76 642C68 622 84 606 104 608C98 592 108 586 120 590Q128 588 126 574Q146 578 144 598C164 600 170 618 160 628C184 630 190 650 176 660C200 664 206 690 190 702C170 714 130 702 100 704C74 704 50 694 46 668Z',
    '#6b3a22',
  )}<path fill="none" stroke="#4a2616" stroke-width="8" stroke-linecap="round" d="M80 644Q120 656 158 630M106 610Q130 618 142 600"/></g>`;
}

const BAND_COLOURS = ['#e8352b', '#ff9628', '#ffe42e', '#56a832', '#2a8fe0', '#8a5cb8'] as const;

/** The middle of the red band and of the purple band, in the crop. */
const OUTER: readonly Point[] = [
  [95, 270],
  [145, 190],
  [235, 120],
  [360, 90],
  [470, 108],
  [565, 180],
  [635, 282],
  [655, 385],
];
const INNER: readonly Point[] = [
  [195, 335],
  [232, 300],
  [290, 272],
  [368, 268],
  [440, 296],
  [500, 340],
  [530, 395],
  [552, 440],
];

/** The rainbow crop squeezed into 210 by 120. */
const across = (x: number) => (x - 56) * 0.318;
const down = (y: number) => (y - 55) * 0.248;

/** A smooth line through points, as a felt-tip would take it. */
function through(points: readonly Point[]) {
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))] ?? [0, 0];
  const f = (n: number) => n.toFixed(1);
  let d = `M${f(at(0)[0])} ${f(at(0)[1])}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`;
  }
  return d;
}

function bandPath(i: number, shift = 0) {
  return through(
    OUTER.map(([x, y], n): Point => {
      const [ix, iy] = INNER[n] ?? [x, y];
      const k = i / 5;
      return [
        across(x + (ix - x) * k) + jitter(i * 9 + n + shift) * 2.2,
        down(y + (iy - y) * k) + jitter(i * 17 + n + 3 + shift) * 2.2 + shift * 0.2,
      ];
    }),
  );
}

/** A cloud traced in the crop, hung where its middle falls on the rainbow. */
function cloud([x, y]: Point, d: string) {
  return `<path data-cloud transform="translate(${across(x).toFixed(1)} ${down(y).toFixed(1)}) scale(.3) translate(${-x} ${-y})" fill="${PAPER}" stroke="#18181b" stroke-width="${2.6 / 0.3}" stroke-linejoin="round" stroke-linecap="round" d="${d}"/>`;
}

/**
 * One band for each animal, outside in. Unfinished, it has the face of the
 * drawing under it; with all six it is just the rainbow. 210 by 120, origin
 * top left.
 */
export function rainbowArt(bands: number): string {
  const count = Math.max(0, Math.min(BAND_COLOURS.length, Math.floor(bands)));
  const drawn = BAND_COLOURS.slice(0, count)
    .map(
      (colour, i) =>
        `<g data-band="${i}"><path fill="none" stroke="${colour}" stroke-width="10.4" stroke-linecap="round" d="${bandPath(i)}"/>` +
        `<path fill="none" stroke="${colour}" stroke-width="7" stroke-linecap="round" opacity=".7" d="${bandPath(i, 5)}"/></g>`,
    )
    .join('');
  const dashed = count
    ? ''
    : `<path data-outline fill="none" stroke="#18181b" stroke-width="2" stroke-dasharray="7 8" stroke-linecap="round" d="${bandPath(0)}"/>`;
  const face =
    count > 0 && count < BAND_COLOURS.length
      ? `<g data-rainbow-face>
      <ellipse fill="#18181b" stroke="none" cx="84" cy="69" rx="4" ry="6.5" transform="rotate(-8 84 69)"/>
      <ellipse fill="#18181b" stroke="none" cx="112" cy="68" rx="3.8" ry="6" transform="rotate(-14 112 68)"/>
      <path fill="${PAPER}" stroke="#18181b" stroke-width="3.6" stroke-linejoin="round" d="M84 87Q100 89 116 84Q112 99 100 100Q89 99 84 87Z"/>
    </g>`
      : '';
  return `<g data-rainbow="${count}">${drawn}${dashed}${face}${
    // Left and right clouds, lobes and all.
    cloud(
      [134, 308],
      'M82 256C92 236 118 240 122 250C128 226 168 228 168 262C200 252 222 280 204 298C232 316 210 350 180 344C172 344 164 344 160 340C166 366 132 388 112 368C92 376 72 356 84 328C52 326 50 290 74 284C66 274 68 262 82 256Z',
    ) +
    cloud(
      [610, 455],
      'M578 398C580 368 620 362 632 388C660 380 680 400 668 424C700 428 700 468 674 476C692 500 668 524 644 508C644 536 596 540 582 514C560 520 546 498 556 480C530 478 530 438 556 434C538 420 548 396 578 398Z',
    )
  }</g>`;
}

/* ------------------------------------------------------------------ */
/* The inside of the barn                                              */
/* ------------------------------------------------------------------ */

/** Where the farmer and the car stand, and the rainbow hangs. */
export const FARMER_AT = { x: 488, y: 216 } as const;
export const CAR_AT = { x: 570, y: 212 } as const;
const RAINBOW_AT = { x: 215, y: 45 } as const;
/** The hens' own floor is at 118 in the barn drawing: this lifts it onto the shelf. */
const SHELF_AT = { x: 29, y: 22 } as const;

const inked = (body: string) => `<g fill="none" class="ink" stroke-width="2.2">${body}</g>`;
const word = (x: number, y: number, text: string) =>
  `<text class="yard-letter" x="${x}" y="${y}" font-size="${LETTER_SIZE}" text-anchor="middle">${text}</text>`;

function room() {
  const planks = Array.from({ length: 27 }, (_, i) => {
    const x = -470 + i * 61 + jitter(i) * 7;
    return `M${x.toFixed(0)} -400Q${(x + jitter(i + 3) * 9).toFixed(0)} -80 ${(x + jitter(i + 9) * 6).toFixed(0)} 186`;
  }).join('');
  const straw = Array.from({ length: 34 }, (_, i) => {
    const x = (i * 137 + 23) % 640;
    const y = 204 + ((i * 53) % 114);
    return `M${x} ${y}l${(9 + jitter(i) * 5).toFixed(0)} ${(jitter(i + 5) * 5).toFixed(0)}m-7 3l8 -5`;
  }).join('');
  return `<path fill="#fbe9c6" d="M-500 -400H1150V196H-500Z"/>
    <path fill="none" stroke="#dcb985" stroke-width="2" d="${planks}"/>
    <path fill="#f2d592" d="M-500 190Q-60 182 160 188T470 186T1150 190V460H-500Z"/>
    <path fill="none" stroke="#c39a4e" stroke-width="1.6" stroke-linecap="round" d="${straw}"/>
    ${inked('<path d="M-500 190Q-60 182 160 188T470 186T1150 190"/>')}`;
}

function shelf() {
  const board = 'M20 141Q90 137 170 140L169 150Q90 148 21 151Z';
  return `<g data-shelf>${inked(
    `<path class="p" d="M34 150L36 172L56 150M148 149L146 171L126 149"/><path class="p" d="${board}"/>`,
  )}<path fill="${COLOUR.dock}" stroke="none" transform="translate(3 2)" style="mix-blend-mode:multiply" d="${board}"/>
    <path fill="${COLOUR.dock}" stroke="none" transform="translate(3 2)" style="mix-blend-mode:multiply" d="M34 150L36 172L56 150ZM148 149L146 171L126 149Z"/>
    <path fill="none" stroke="#c99a2e" stroke-width="1.8" stroke-linecap="round" d="M24 140l-6 -9m10 9l1 -10m4 10l7 -7M150 139l-5 -9m10 9l3 -11m3 11l9 -6M96 138l-4 -6m9 6l5 -7"/>
  </g>`;
}

function mat() {
  const d = 'M16 290Q52 286 92 291L87 311Q50 314 12 309Z';
  return `<g data-mat transform="translate(${BARN_DOOR.x - 52} ${BARN_DOOR.y - 300})">${inked(
    `<path class="p" d="${d}"/><path d="M22 295l60 1M19 305l62 1" stroke-dasharray="4 5"/>`,
  )}<path fill="#c98f5a" stroke="none" opacity=".75" transform="translate(3 2)" style="mix-blend-mode:multiply" d="${d}"/>
    ${word(52, 321, 'Yard')}</g>`;
}

const HEART = 'M0 4C-12 -4 -7 -13 0 -6C6 -14 13 -4 0 4Z';
const hearts = () =>
  `<g id="barn-hearts" data-hearts opacity="0">${[0, 1]
    .map(
      (i) =>
        `<g data-heart="${i}"><path fill="${COLOUR.pink}" stroke="#18181b" stroke-width="1.6" d="${HEART}"/></g>`,
    )
    .join('')}</g>`;

function resident(id: AnimalId) {
  const { x, y } = animalHome[id];
  return `<g id="barn-${id}" data-animal="${id}" transform="translate(${x} ${y})">
    <g data-face="right">${DRAW[id](1)}</g>
    <g data-face="left" display="none">${DRAW[id](-1)}</g>
  </g>`;
}

/**
 * The whole interior. Only the animals and hens the player owns are in it.
 * `slots` says which places on the floor still have a poo.
 */
export function barnScene(
  farm: Farm,
  slots: readonly number[] = Array.from({ length: farm.poo }, (_, i) => i),
): string {
  const owned = ANIMAL_IDS.filter((id) => farm.animals.includes(id));
  const hens = farm.owned.includes('barn') ? Math.min(farm.chickens, 3) : 0;
  const poo = slots
    .map((i) => {
      const { x, y } = pooAt(i);
      return `<g id="barn-poo-${i}" data-poo="${i}" transform="translate(${x} ${y})">${pooArt()}</g>`;
    })
    .join('');
  // Back to front, so the front row stands before the back row.
  const animals = [...owned]
    .sort((a, b) => animalHome[a].y - animalHome[b].y)
    .map(resident)
    .join('');
  return `<g data-barn-inside>
    ${room()}
    <g transform="translate(${RAINBOW_AT.x} ${RAINBOW_AT.y})">${rainbowArt(owned.length)}</g>
    ${shelf()}
    <g transform="translate(${SHELF_AT.x} ${SHELF_AT.y})">${Array.from({ length: hens }, (_, i) => hen(i)).join('')}</g>
    ${mat()}
    <g data-car transform="translate(${CAR_AT.x} ${CAR_AT.y})">${carArt()}</g>
    <g data-farmer transform="translate(${FARMER_AT.x} ${FARMER_AT.y})">${farmerArt()}</g>
    ${word(FARMER_AT.x, FARMER_AT.y - 91, 'Animals')}
    ${poo}
    ${animals}
    ${hearts()}
  </g>`;
}

/* ------------------------------------------------------------------ */
/* Movement                                                            */
/* ------------------------------------------------------------------ */

/** How long a pat's trick lasts, in seconds. */
export const TRICK_SECONDS = 1.2;

export interface BarnExtras {
  /** The animal last patted, and the seconds since. */
  readonly patted?: { readonly id: AnimalId; readonly age: number } | null;
  /** The animal walking in from the car. `since` is as `arrivalAt()` takes it. */
  readonly arriving?: { readonly id: AnimalId; readonly since: number } | null;
  /** For each hen, seconds since she began to cluck, as in the yard. */
  readonly clucks?: readonly (number | null)[];
}

export interface Pose {
  readonly x: number;
  readonly y: number;
  readonly facing: Face;
  /** How far off the floor, upwards. */
  readonly lift: number;
  /** Lean, in degrees. */
  readonly tilt: number;
  readonly sx: number;
  readonly sy: number;
  /** For each moving part: turn in degrees, shift down, and whether it shows. */
  readonly parts: Readonly<
    Record<string, { readonly turn?: number; readonly dy?: number; readonly show?: number }>
  >;
}

/** Where one animal is at a moment, and what shape it is pulling. */
export function barnPose(id: AnimalId, ms: number, calm: boolean, extras: BarnExtras = {}): Pose {
  const arriving = extras.arriving?.id === id ? extras.arriving : null;
  const at = (arriving ? arrivalAt(id, arriving.since, calm, ms) : null) ?? animalAt(id, ms, calm);
  const t = ms / 1000;
  const step = at.walking && !calm ? Math.sin(t * 13) : 0;
  let lift = Math.abs(step) * 4;
  const tilt = step * 4;
  let sx = 1;
  // A slow breath, so nobody stands frozen.
  let sy = calm ? 1 : 1 + 0.012 * Math.sin(t * 3 + ANIMAL_IDS.indexOf(id));
  const parts: Record<string, { turn?: number; dy?: number; show?: number }> = {};
  const age = extras.patted?.id === id ? extras.patted.age : null;
  if (age !== null && age >= 0 && age < TRICK_SECONDS) {
    // `beat` goes to and fro; calm holds one gentle shape instead.
    const beat = calm ? 0 : Math.sin(age * 16);
    if (id === 'turtle') parts.twinkle = { show: calm || Math.sin(age * 18) > -0.3 ? 1 : 0.25 };
    if (id === 'blob') {
      const squash = calm ? 0.07 : 0.22 * Math.sin(age * 11) * (1 - age / TRICK_SECONDS);
      sx = 1 + squash;
      sy = 1 - squash;
      if (!calm) lift += Math.max(0, -squash) * 60;
    }
    if (id === 'pig') {
      parts['brow-l'] = { dy: calm ? -4 : -3 - 3 * beat, turn: calm ? 0 : beat * 14 };
      parts['brow-r'] = { dy: calm ? -4 : -3 + 3 * beat, turn: calm ? 0 : -beat * 14 };
    }
    if (id === 'penguin') {
      const flap = calm ? 26 : 30 + 26 * beat;
      parts['wing-l'] = { turn: flap };
      parts['wing-r'] = { turn: -flap };
      if (!calm) lift += Math.abs(Math.sin(age * 8)) * 9;
    }
    if (id === 'lobster') {
      const snip = calm ? 14 : 9 + 13 * beat;
      parts['claw-l'] = { turn: snip };
      parts['claw-r'] = { turn: -snip };
    }
    if (id === 'grump') parts.lid = { show: age > 0.25 && age < 0.95 ? 1 : 0 };
  }
  return { x: at.x, y: at.y, facing: at.facing, lift, tilt, sx, sy, parts };
}

/**
 * The ids of what to draw again over the cat, back to front: whatever stands
 * nearer than its feet, the animal doing its trick, and the hearts.
 */
export function overTheCat(
  catY: number,
  farm: Farm,
  slots: readonly number[],
  ms: number,
  calm: boolean,
  extras: BarnExtras = {},
): string[] {
  const things = [
    ...slots.map((i) => ({ id: `barn-poo-${i}`, y: pooAt(i).y, show: false })),
    ...ANIMAL_IDS.filter((id) => farm.animals.includes(id)).map((id) => ({
      id: `barn-${id}`,
      y: barnPose(id, ms, calm, extras).y,
      show: extras.patted?.id === id,
    })),
  ];
  return [
    ...things
      .filter((thing) => thing.show || thing.y > catY)
      // A trick is shown off in front of everything else.
      .sort((a, b) => Number(a.show) - Number(b.show) || a.y - b.y)
      .map((thing) => thing.id),
    'barn-hearts',
  ];
}

function set(element: Element, name: string, value: string) {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}

export function animateBarn(
  svg: SVGSVGElement,
  ms: number,
  calm: boolean,
  extras: BarnExtras = {},
): void {
  animateHens(svg, ms / 1000, calm, extras.clucks);
  svg.querySelectorAll<SVGGElement>('[data-animal]').forEach((animal) => {
    const id = animal.getAttribute('data-animal') as AnimalId;
    const pose = barnPose(id, ms, calm, extras);
    set(
      animal,
      'transform',
      `translate(${round(pose.x)} ${round(pose.y - pose.lift)}) rotate(${round(pose.tilt)}) scale(${round(pose.sx)} ${round(pose.sy)})`,
    );
    for (const face of animal.querySelectorAll('[data-face]')) {
      const shown = face.getAttribute('data-face') === (pose.facing > 0 ? 'right' : 'left');
      set(face, 'display', shown ? 'inline' : 'none');
    }
    for (const piece of animal.querySelectorAll('[data-part]')) {
      const name = piece.getAttribute('data-part') ?? '';
      const move = pose.parts[name];
      // The left-facing drawing is a mirror image, so it turns the other way.
      const side = piece.closest('[data-face="left"]') ? -1 : 1;
      set(
        piece,
        'transform',
        `translate(0 ${round(move?.dy ?? 0)}) rotate(${round((move?.turn ?? 0) * side)} ${piece.getAttribute('data-px')} ${piece.getAttribute('data-py')})`,
      );
      if (name === 'twinkle' || name === 'lid') set(piece, 'opacity', String(move?.show ?? 0));
    }
  });
  const hearts = svg.querySelector('[data-hearts]');
  if (!hearts) return;
  const patted = extras.patted;
  const on =
    !!patted &&
    patted.age >= 0 &&
    patted.age < TRICK_SECONDS &&
    !!svg.querySelector(`[data-animal="${patted.id}"]`);
  set(hearts, 'opacity', on ? '1' : '0');
  if (!on) return;
  const pose = barnPose(patted.id, ms, calm, extras);
  hearts.querySelectorAll('[data-heart]').forEach((heart, i) => {
    const rise = calm ? 0 : patted.age * (22 + i * 8);
    set(
      heart,
      'transform',
      `translate(${round(pose.x + (i ? 15 : -11))} ${round(pose.y - HEIGHT[patted.id] - 4 - i * 9 - rise)}) scale(${i ? 0.8 : 1.1})`,
    );
  });
}
