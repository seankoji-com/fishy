import { reducedMotion } from './motion';
import { aisle, follow } from '../game/aisles';
import {
  nightsToHarvest,
  rainy,
  petNames,
  crops,
  capacity,
  endDay,
  DAY_MS,
  improvements,
  lockedReason,
  shopItems,
  HOUSE_COST,
  sleep,
  BED_COUNT,
  MAX_CHICKENS,
  pickEgg,
  CROPS,
  inStore,
  BOX_COST,
  BOX_SIZE,
  MAX_BIRTHS,
  MAX_BOXES,
  boxCount,
  residents,
  type Box,
  type Brood,
  type Crop,
  type Farm,
} from '../game/farm';
import {
  BARN_DOOR,
  BARN_FRONT,
  FARMER_STAND,
  CENTRE_ARRIVAL,
  CENTRE_PORTAL,
  type YardPoint,
  EGGS_SHOWN,
  YARD_ARRIVAL,
  YARD_BAG,
  YARD_DOOR,
  YARD_ENTRY,
  YARD_PORTAL,
  atYardExit,
  boxSlot,
  eggAt,
  groundOf,
  onPortal,
  pondShape,
  spotAt,
  standAt,
  steerYard,
  yardAt,
  type Heading,
  type Where,
  type YardSpot,
  type YardWalk,
} from '../game/yard';
import {
  bagFish,
  baggable,
  breedingOpen,
  BREEDING_AT,
  buyBox,
  canBuyBox,
  takeFish,
} from '../game/breeding';
import {
  ANIMAL_IDS,
  ARRIVAL_MS,
  animalHome,
  animalLocked,
  animals,
  buyAnimal,
  growingBed,
  pooAt,
  scoopPoo,
  theAnimal,
  MAX_POO,
  type AnimalId,
} from '../game/barn';
import {
  ANIMAL_BOX,
  FARMER_AT,
  TRICK_SECONDS,
  animalArt,
  animateBarn,
  barnScene,
  overTheCat,
} from './barn-art';
import { LETTER_SIZE, fish, icon } from './art';
import { bag, centreScene, portalTo } from './centre';
import { FISH_NAME } from './view';
import { basketCount, type FishId } from '../game/rules';
import {
  animateYard,
  drawKitty,
  eggArt,
  landscape,
  plantArt,
  FEED_SECONDS,
  PIER_SIGN,
} from './homestead';
import { createWestont } from './westont';
import { createHouse } from './house';
import { createTrip } from './trip';
import { countCoins } from './view';
import { buyHouse, improve, inScuba, tend, pickApple, type GameState } from '../game/rules';
import { sellHaul, sellEgg, EGG_PRICE } from '../game/dive';

/** "Minnow", "Parrotfish": a fish's name to start a line with. */
function fishName(kind: FishId) {
  const name = FISH_NAME[kind];
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * A fish's picture for a button. The Buttonfish is drawn bigger than the
 * others (order bubbles shrink it to 0.3 where the rest take 0.5), so it gets
 * a wider view to come out the same size.
 */
function fishIcon(kind: FishId) {
  return icon(fish(kind), kind === 'buttonfish' ? '-43 -33 87 67' : '-26 -20 52 40');
}

/** "1 carrot", "6 bananas". */
function cropCount(crop: Crop, count: number) {
  return `${count} ${crop}${count === 1 ? '' : 's'}`;
}

function pondHint(state: GameState) {
  const { farm, hasStall, hasRod } = state;
  const catches = basketCount(state.caught);
  if (catches >= BREEDING_AT && farm.boxes.every((box) => !boxCount(box)))
    return 'The fish breeding centre is open! Put fish in the bag, then step on the portal.';
  if (farm.pets.length === capacity(farm) && farm.pets.length < 6)
    return 'No room for more fish! Visit Upgrades for a bigger pond.';
  const clues = [];
  if (catches >= BREEDING_AT / 2 && catches < BREEDING_AT)
    clues.push(`Catch ${BREEDING_AT - catches} more fish to open the fish breeding centre.`);
  if (!farm.pets.includes('comet')) clues.push('Near the dock, look for a Cometfin’s forked tail.');
  if (!farm.pets.includes('moon')) clues.push('A Moonray glides on wide wings in deep water.');
  if (!farm.pets.includes('queen')) clues.push('Look for the Queen’s crown in deep water.');
  if (!farm.pets.includes('whiskerfin'))
    clues.push('Watch for the Whiskerfin’s tall fins in deep water.');
  if (!hasStall || !hasRod) clues.push('Get both dock upgrades to attract two more legends.');
  else {
    if (!farm.pets.includes('octopus')) clues.push('Look for eight arms near the dock.');
    if (!farm.pets.includes('king')) clues.push('Watch for King Chompy-fish’s jaws in deep water.');
  }
  return clues[(farm.day - 1) % clues.length] ?? 'All six pets are home!';
}

/** How the cat comes into the yard: out of the front door, or up the path from the dock. */
type Entry = 'door' | 'path' | 'stay';

/** The cat steps out of the door over this long. */
const DOOR_MS = 1550;
/** The cat walks into the yard from the dock path over this long. */
const PATH_MS = 450;
/** Each step of the walk in the yard. Running steps twice as fast. */
const STEP_MS = 140;
/** How often a hen clucks: somewhere between these, in milliseconds. */
const CLUCK_EVERY: readonly [number, number] = [3500, 9000];

/** What the news says when an animal is patted. */
const PATS: Record<AnimalId, string> = {
  blob: 'Boing! The Pink Blob wobbles like jelly.',
  pig: 'The Pig waggles its flying eyebrows. Very fancy.',
  penguin: 'Flap, flap! The Penguin is nearly flying. Nearly.',
  lobster: 'Snip snip! The Lobster offers you a haircut.',
  grump: 'Grumpy gives you one slow blink. Still grumpy.',
  turtle: 'Twinkle! The Gem Turtle shows off its jewels.',
};

/**
 * How long a button that turns up under the pointer ignores it, so the second
 * press of a double press does not buy an animal or end the day. The keyboard
 * is never ignored: its clicks have no count (`detail` is 0).
 */
const SETTLE_MS = 400;

/** How wide each animal's button is: its drawing and the patch it potters in. */
const PATCH = 28;

const ARROWS: Readonly<Record<string, readonly [Heading, Heading]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export function createFarm(
  game: () => GameState,
  write: (farm: Farm) => void,
  resume: () => void,
  commit: (state: GameState) => void,
  time: () => number,
  touch: () => boolean,
  cluck: () => void = () => {},
) {
  const read = () => game().farm;
  const dialog = document.querySelector<HTMLDialogElement>('#farm')!;
  const land = dialog.querySelector<SVGSVGElement>('#land')!;
  const catLayer = dialog.querySelector<SVGSVGElement>('#home-cat')!;
  const kitty = dialog.querySelector<SVGGElement>('[data-kitty]')!;
  const beds = dialog.querySelector<HTMLElement>('.beds')!;
  const eggs = dialog.querySelector<HTMLElement>('.eggs')!;
  const button = (id: string) => dialog.querySelector<HTMLButtonElement>('#' + id)!;
  const news = dialog.querySelector('#farm-news')!;

  // What the cat could use from where it stands, written over its head.
  const prompt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  prompt.setAttribute('class', 'yard-letter');
  prompt.setAttribute('font-size', String(LETTER_SIZE));
  prompt.setAttribute('text-anchor', 'middle');
  prompt.dataset.prompt = '';
  // Copies of what in the barn stands nearer than the cat.
  const front = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  front.dataset.front = '';
  catLayer.append(front, prompt);

  let seed: Crop = 'carrot';
  let night = false;
  let since = 0;
  let key = '';
  let leaving = false;
  /** True while `leave()` closes the dialog itself. */
  let closing = false;
  let walk: YardWalk = standAt(YARD_DOOR);
  let facing: -1 | 1 = 1;
  let entry: Entry = 'door';
  let enteredAt: number | null = null;
  let moved = false;
  let running = false;
  let fedAt: number | null = null;
  /** In the yard, through the portal at the breeding centre, or in the barn. */
  let where: Where = 'yard';
  /** A portal works once the cat has stepped off the one it arrived on. */
  let armed = true;
  const boxes = dialog.querySelector<HTMLElement>('.boxes')!;
  const held = new Map<string, readonly [Heading, Heading]>();
  /** The animal last patted, and the one walking in from the car, with when. */
  let patted: { id: AnimalId; at: number } | null = null;
  let arriving: { id: AnimalId; at: number } | null = null;
  /** The places on the barn floor that still have a poo in the drawing. */
  let pooSlots: number[] = [];
  /** When the cat last changed place, or a panel last opened or closed. */
  let changedAt = -Infinity;
  const isEcho = (event: MouseEvent) => event.detail > 0 && time() - changedAt < SETTLE_MS;
  const unlessEcho = (act: () => void) => (event: MouseEvent) => {
    if (!isEcho(event)) act();
  };
  const nextCluck: number[] = [];
  const lastCluck: number[] = [];

  const barnThings = dialog.querySelector<HTMLElement>('.barn-things')!;
  function thing(name: string, label: string, act: () => void) {
    const one = document.createElement('button');
    one.type = 'button';
    one.hidden = true;
    one.dataset.thing = name;
    one.setAttribute('aria-label', label);
    one.onclick = unlessEcho(act);
    barnThings.append(one);
    return one;
  }
  const mat = thing('mat', 'Go out to the yard', () => approach(BARN_DOOR, leaveBarn));
  const farmer = thing('farmer', 'The farmer: buy animals', () =>
    approach(FARMER_STAND, () => openAnimals()),
  );
  farmer.setAttribute('aria-haspopup', 'dialog');
  // Back row first, so a front-row button lies over the one behind it.
  const pets = [...ANIMAL_IDS]
    .sort((a, b) => animalHome[a].y - animalHome[b].y)
    .map((id) => {
      const one = thing(id, `Pat ${theAnimal(id)}`, () => pat(id));
      one.dataset.patch = '';
      const [, , w = 0, h = 0] = ANIMAL_BOX[id].split(' ').map(Number);
      const { x, y } = animalHome[id];
      placeOver(one, x, y - h / 2 + 4, w + PATCH, h);
      return { id, one };
    });
  // The poo goes on top, so no animal takes its taps.
  const poos = Array.from({ length: MAX_POO }, (_, index) => {
    const one = thing('poo', 'Scoop the poo onto the garden', () => scoop(index));
    const { x, y } = pooAt(index);
    placeOver(one, x, y - 10, 26, 22);
    return one;
  });
  placeOver(mat, BARN_DOOR.x, BARN_DOOR.y, 82, 42);
  placeOver(farmer, FARMER_AT.x, FARMER_AT.y - 52, 48, 108);

  const westont = createWestont(game, commit, time, () => arrive(true, 'path'));
  const tripView = createTrip(game, commit, time, draw);
  const market = document.querySelector<HTMLDialogElement>('#market')!;
  const wares = market.querySelector('#wares')!;
  const marketNews = market.querySelector('#market-news')!;
  let lastOffer: HTMLButtonElement | undefined;
  const offers = shopItems.map((item) => {
    const offer = document.createElement('button');
    offer.type = 'button';
    offer.dataset.buy = item;
    offer.onfocus = () => {
      lastOffer = offer;
    };
    offer.onclick = () => {
      const before = game();
      const after = improve(before, item, Math.random);
      const { name, cost } = improvements[item];
      if (before === after) {
        marketNews.textContent =
          lockedReason(before.farm, item) ||
          `Earn ${cost - before.coins} more coins for the ${name.toLowerCase()}.`;
        return;
      }
      commit(after);
      draw(`${name} unlocked!`);
      showOffers(`${name} unlocked!`);
    };
    wares.append(offer);
    return { offer, item };
  });
  function showOffers(message: string) {
    delete market.dataset.animals;
    const { coins, farm } = game();
    market.querySelector('#market-title')!.textContent = `Home upgrades · ${countCoins(coins)}`;
    marketNews.textContent = message;
    if (wares.firstElementChild !== offers[0]?.offer)
      wares.replaceChildren(...offers.map(({ offer }) => offer));
    market.querySelector('#market-back')!.textContent = 'Back home';
    for (const { offer, item } of offers) {
      const { name, cost, detail } = improvements[item];
      const reason = lockedReason(farm, item);
      offer.setAttribute('aria-disabled', String(!!reason || coins < cost));
      offer.dataset.owned = String(reason === 'Owned');
      const progress =
        item === 'chicken'
          ? ` · ${farm.chickens}/${MAX_CHICKENS}`
          : item === 'garden'
            ? ` · ${farm.plots.length}/${BED_COUNT}`
            : '';
      offer.innerHTML = `<strong>${name}${progress}</strong><span>${detail}</span><b>${reason === 'Owned' ? '✓ Owned' : cost + ' coins'}</b>`;
    }
  }
  button('upgrades').onclick = () => {
    if (leaving) return;
    stopWalking();
    showOffers('Choose an upgrade. Tap a locked item to see what it needs.');
    const previous = lastOffer;
    market.showModal();
    previous?.focus({ preventScroll: true });
  };
  const backButton = market.querySelector<HTMLButtonElement>('button#market-back')!;
  backButton.addEventListener('click', () => market.close());
  market.addEventListener('close', () => {
    changedAt = time();
    if (!(
      document.activeElement instanceof HTMLButtonElement &&
      document.activeElement.matches(':focus-visible') &&
      dialog.contains(document.activeElement)
    ))
      dialog.focus({ preventScroll: true });
  });
  // A key still held from opening a panel must not press the choice it landed on.
  market.addEventListener('keydown', (event) => {
    if (event.repeat && (event.key === ' ' || event.key === 'Enter')) event.preventDefault();
  });
  function supper() {
    const before = game();
    const after = sellHaul(before);
    commit(after);
    draw(
      `Sold the dive haul for ${after.coins - before.coins} coins. ${after.farm.earnings} earned today!`,
    );
  }
  button('sell-egg').onclick = () => {
    const before = game();
    const after = sellEgg(before);
    if (before === after) {
      news.textContent = before.farm.laid
        ? 'Pick up the eggs in the barn first.'
        : 'Each chicken lays an egg every 1–3 days.';
      return;
    }
    commit(after);
    draw(`Sold an egg for ${EGG_PRICE} coin!`);
  };
  button('outing').onclick = () => {
    if (leaving) return;
    if (night && read().owned.includes('restaurant')) startWalk();
    else if (night && read().haul?.length) supper();
    else if (!night && read().haul === null) {
      stopWalking();
      tripView.plan();
    } else
      news.textContent = read().haul?.length
        ? 'Bring your haul home at night.'
        : 'Dive again tomorrow morning.';
  };

  function nextEggIn(farm: Farm) {
    const days = Math.min(...farm.layIn);
    return days === 1 ? 'tomorrow' : `in ${days} days`;
  }

  function draw(message: string) {
    const farm = read();
    land.setAttribute(
      'aria-label',
      (farm.house ? 'House. ' : 'Cushion. ') +
        (farm.owned.includes('barn')
          ? `Barn with ${farm.chickens} chickens` +
            (farm.laid ? ` and ${farm.laid} egg${farm.laid === 1 ? '' : 's'}. ` : '. ')
          : '') +
        (capacity(farm) === 1 ? 'Fishbowl' : 'Pond') +
        `, ${farm.pets.length} of ${capacity(farm)}. ` +
        farm.pets.map((id) => petNames[id]).join(', '),
    );
    land.setAttribute('role', 'img');
    land.removeAttribute('aria-hidden');
    const upgraded = farm.house;
    const egg = button('sell-egg');
    egg.hidden = !farm.chickens;
    egg.setAttribute('aria-disabled', String(!farm.eggs));
    egg.innerHTML = farm.eggs
      ? `Eggs · ${farm.eggs}<small>Sell 1 · +${EGG_PRICE}</small>`
      : farm.laid
        ? `Eggs · 0<small>Pick up ${farm.laid}</small>`
        : `Next egg<small>${nextEggIn(farm) === 'tomorrow' ? 'Tomorrow' : nextEggIn(farm).slice(3)}</small>`;
    const kitchen = farm.owned.includes('restaurant');
    const tree = button('pick-apple');
    tree.hidden = !farm.owned.includes('tree');
    tree.setAttribute('aria-disabled', String(!farm.apples));
    tree.setAttribute(
      'aria-label',
      farm.apples
        ? `Pick an apple ${kitchen ? 'for Westont' : 'for one coin'}. ${farm.apples} left.`
        : 'Apples grow at dawn',
    );
    tree.innerHTML = `<span>${farm.apples ? (kitchen ? 'Pick' : 'Pick · +1') : 'At dawn'}</span>`;
    dialog.querySelector<HTMLElement>('#farm-goal')!.hidden = upgraded;
    button('upgrades').hidden = !upgraded;
    button('upgrades').textContent = `Upgrades · ${countCoins(game().coins)}`;
    button('outing').hidden = !farm.owned.includes('suit') && !farm.haul?.length;
    button('outing').textContent =
      night && kitchen
        ? 'Westont'
        : farm.haul?.length
          ? night
            ? `Sell haul · +${farm.haul.length}`
            : 'Bag · ' + farm.haul.length
          : !night && farm.haul === null
            ? 'Dive the reef'
            : 'Dive tomorrow';
    button('outing').setAttribute(
      'aria-disabled',
      String(night ? !farm.haul?.length && !kitchen : farm.haul !== null),
    );
    const open = breedingOpen(game());
    if (pooSlots.length !== farm.poo)
      pooSlots = Array.from({ length: farm.poo }, (_, index) => index);
    const wet = rainy(farm.day);
    const scene = [
      wet,
      where,
      open,
      farm.boxes.length,
      night,
      upgraded,
      capacity(farm),
      farm.plots.length,
      farm.owned.join(','),
      farm.chickens,
      farm.apples,
      farm.animals.join(','),
      pooSlots.join(),
    ].join('-');
    if (key !== scene) {
      land.innerHTML =
        where === 'centre'
          ? centreScene(farm)
          : where === 'barn'
            ? barnScene(farm, pooSlots)
            : landscape(farm, night) +
              (open
                ? `<g fill="none" class="ink" stroke-width="2.2">${portalTo()}${bag()}</g>`
                : '');
      key = scene;
      // Put everyone where they are at once, so a pat or an arrival carries on.
      if (where === 'barn') animateInside(time(), []);
    }
    dialog.dataset.night = String(night);
    dialog.querySelector('#farm-title')!.textContent =
      (night ? 'Good night' : 'Home') + ' · Day ' + farm.day;
    dialog.querySelector('#farm-goal')!.textContent = 'Save for a house';
    const pantry = CROPS.filter((crop) => inStore(farm, crop)).map((crop) =>
      cropCount(crop, inStore(farm, crop)),
    );
    dialog.querySelector('#produce')!.textContent = !upgraded
      ? countCoins(game().coins)
      : pantry.length
        ? pantry.join(' · ')
        : !farm.plots.length
          ? 'No garden yet'
          : farm.owned.includes('restaurant')
            ? 'Crops keep for dinner'
            : 'Crops sell on picking';
    button('upgrade').hidden = upgraded;
    button('upgrade').textContent = `Buy house · ${HOUSE_COST} coins`;
    button('upgrade').setAttribute('aria-disabled', String(game().coins < HOUSE_COST));
    beds.hidden = !farm.plots.length;
    button('seed').hidden = !farm.plots.length;
    news.textContent = message;
    // The sign to the pier can be tapped: the cat walks down the path.
    placeOver(button('path'), PIER_SIGN.x - 2, PIER_SIGN.y - 18, 96, 44);
    button('path').hidden = false;
    button('barn-door').hidden = !farm.owned.includes('barn');
    button('path').setAttribute(
      'aria-label',
      night ? 'Walk down the path to Westont' : 'Walk down the path to the pier',
    );
    button('sleep').hidden = night && upgraded;
    button('front-door').hidden = !upgraded;
    placeOver(button('front-door'), YARD_DOOR.x, 178, 52, 52);
    button('sleep').textContent = night ? 'Sleep till dawn' : 'End day';
    button('sleep').setAttribute('aria-disabled', String(!night && !farm.sales));
    {
      // One button picks the seed: each press moves on to the next crop.
      const { name, cost, yield: count } = crops[seed];
      const nights = nightsToHarvest(farm.day, crops[seed].nights);
      button('seed').dataset.seed = seed;
      button('seed').setAttribute(
        'aria-label',
        `Seed: ${name}, ${cost} coin${cost === 1 ? '' : 's'}, ${nights} night${nights === 1 ? '' : 's'}. Press for the next seed.`,
      );
      button('seed').innerHTML =
        `${name}${count > 1 ? ' ×' + count : ''} · ${cost} coin${cost === 1 ? '' : 's'} ▸<small>${nights} night${nights === 1 ? '' : 's'}</small>`;
    }
    beds.replaceChildren(
      ...farm.plots.map((plot, index) => {
        const bed = document.createElement('button');
        const nights = nightsToHarvest(farm.day, plot?.nights ?? 0);
        const label = plot
          ? plot.nights
            ? `${nights} night${nights === 1 ? '' : 's'}`
            : 'Pick!'
          : 'Plant';
        bed.type = 'button';
        bed.dataset.ready = String(plot?.nights === 0);
        bed.innerHTML = plantArt(plot, wet && !!plot?.nights) + '<span>' + label + '</span>';
        const task = !plot
          ? `Plant a ${seed}`
          : plot.nights
            ? `${plot.crop} ready in ${label}`
            : `Pick the ${plot.crop}`;
        bed.setAttribute(
          'aria-label',
          `Bed ${index + 1}. ${task}.${wet && plot?.nights ? ' Rain adds an extra night of growth.' : ''}`,
        );
        bed.setAttribute(
          'aria-disabled',
          String(Boolean(plot?.nights) || (!plot && game().coins < crops[seed].cost)),
        );
        bed.onclick = () => {
          tendBed(index);
          beds.querySelectorAll('button')[index]?.focus({ preventScroll: true });
        };
        return bed;
      }),
    );
    const lying = Math.min(farm.laid, EGGS_SHOWN);
    eggs.replaceChildren(
      ...Array.from({ length: lying }, (_, index) => {
        const one = document.createElement('button');
        const at = eggAt(index);
        one.type = 'button';
        one.dataset.egg = String(index);
        one.style.left = `${(at.x / 640) * 100}%`;
        one.style.top = `${(at.y / 400) * 100}%`;
        one.innerHTML = eggArt();
        one.setAttribute('aria-label', `Pick up an egg. ${farm.laid} in the barn.`);
        one.onclick = () => collectEgg();
        return one;
      }),
    );
    placeOver(button('bag'), YARD_BAG.x, YARD_BAG.y - 18, 44, 44);
    placeOver(button('portal'), YARD_PORTAL.x, YARD_PORTAL.y, 64, 30);
    button('bag').hidden = button('portal').hidden = !open;
    // The pond's fish can be fed by a tap as well as by Space.
    const water = pondShape(farm);
    placeOver(button('feed'), water.cx, water.cy, water.rx * 1.6, water.ry * 1.4);
    button('feed').hidden = !farm.pets.length;
    if (where !== 'centre') {
      boxes.replaceChildren();
      button('buy-box').hidden = button('home-portal').hidden = true;
    }
    drawBarn(farm);
    if (where === 'centre') drawCentre(farm);
  }

  /** Lay a button over a thing in the drawing: centred on x, y, so many units across and down. */
  function placeOver(control: HTMLElement, x: number, y: number, w: number, h: number) {
    control.style.left = `${((x - w / 2) / 640) * 100}%`;
    control.style.top = `${((y - h / 2) / 400) * 100}%`;
    control.style.width = `${(w / 640) * 100}%`;
    control.style.height = `${(h / 400) * 100}%`;
  }

  /* -------------------------------------------------------------- */
  /* The fish breeding centre                                        */
  /* -------------------------------------------------------------- */

  /** Away from the yard, its things are put away. */
  function putYardAway() {
    for (const id of [
      'pick-apple',
      'sell-egg',
      'upgrades',
      'outing',
      'upgrade',
      'seed',
      'sleep',
      'front-door',
      'path',
      'bag',
      'portal',
      'feed',
      'barn-door',
    ])
      button(id).hidden = true;
    beds.hidden = true;
    eggs.replaceChildren();
    dialog.querySelector<HTMLElement>('#farm-goal')!.hidden = true;
    dialog.querySelector('#produce')!.textContent = countCoins(game().coins);
  }

  /** In the centre the boxes come out. */
  function drawCentre(farm: Farm) {
    putYardAway();
    dialog.querySelector('#farm-title')!.textContent = 'Fish breeding centre';
    land.setAttribute(
      'aria-label',
      `Fish breeding centre with ${farm.boxes.length} box${farm.boxes.length === 1 ? '' : 'es'}.`,
    );
    const buy = button('buy-box');
    buy.hidden = farm.boxes.length >= MAX_BOXES;
    buy.textContent = `Box · ${BOX_COST} coins`;
    buy.setAttribute('aria-disabled', String(!canBuyBox(game())));
    button('home-portal').hidden = false;
    boxes.replaceChildren(
      ...farm.boxes.map((box, index) => {
        const one = document.createElement('button');
        one.type = 'button';
        one.dataset.box = String(index);
        const slot = boxSlot(index);
        placeOver(one, slot.x + 2, slot.y - 22, 62, 48);
        const kinds = residents(box).slice(0, 3);
        one.innerHTML =
          `<span class="fishes">${kinds.map((b) => fishIcon(b.kind as FishId)).join('')}</span>` +
          `<span>${boxCount(box)}/${BOX_SIZE}</span>`;
        one.setAttribute('aria-label', `Box ${index + 1}: ${describeBox(box)}. Open it.`);
        one.onclick = () => openBox(index);
        return one;
      }),
    );
  }

  /* -------------------------------------------------------------- */
  /* The barn                                                        */
  /* -------------------------------------------------------------- */

  /** Show the barn's buttons in the barn, and none of them anywhere else. */
  function drawBarn(farm: Farm) {
    const here = where === 'barn';
    const focused = document.activeElement;
    mat.hidden = farmer.hidden = button('barn-exit').hidden = !here;
    for (const { id, one } of pets) one.hidden = !here || !farm.animals.includes(id);
    poos.forEach((one, index) => {
      one.hidden = !here || !pooSlots.includes(index);
      one.setAttribute('aria-disabled', String(growingBed(farm) === null));
    });
    // A scooped poo takes its button with it: keep the keyboard in the barn.
    if (focused instanceof HTMLElement && barnThings.contains(focused) && focused.hidden)
      dialog.focus({ preventScroll: true });
    if (!here) return;
    putYardAway();
    dialog.querySelector('#farm-title')!.textContent = 'The barn';
    const home = ANIMAL_IDS.filter((id) => farm.animals.includes(id));
    land.setAttribute(
      'aria-label',
      'Inside the barn. ' +
        (home.length
          ? `Animals: ${home.map((id) => animals[id].name).join(', ')}. `
          : 'No animals yet. ') +
        `${farm.chickens} hen${farm.chickens === 1 ? '' : 's'}. ` +
        (farm.poo ? `${farm.poo} poo on the floor. ` : '') +
        `The rainbow has ${home.length} of ${ANIMAL_IDS.length} bands. The farmer is by the car.`,
    );
  }

  function animateInside(now: number, clucks: (number | null)[]) {
    if (arriving && now - arriving.at >= ARRIVAL_MS) arriving = null;
    if (patted && (now - patted.at) / 1000 >= TRICK_SECONDS) patted = null;
    const extras = {
      clucks,
      patted: patted && { id: patted.id, age: (now - patted.at) / 1000 },
      arriving: arriving && { id: arriving.id, since: now - arriving.at },
    };
    animateBarn(land, now, reducedMotion(), extras);
    drawInFront(overTheCat(catAt(now).y, read(), pooSlots, now, reducedMotion(), extras));
  }

  /** Each `use` follows the drawing it copies, so only a change of list redraws. */
  function drawInFront(ids: readonly string[]) {
    const list = ids.join(' ');
    if (front.dataset.front === list) return;
    front.dataset.front = list;
    front.innerHTML = ids.map((id) => `<use href="#${id}"/>`).join('');
  }

  function enterBarn() {
    teleport('barn');
  }

  function leaveBarn() {
    teleport('yard');
  }

  function pat(id: AnimalId) {
    // Choosing an animal calls off a walk to somewhere else.
    if (route) stopWalking();
    patted = { id, at: time() };
    news.textContent = PATS[id];
  }

  /** Scoop the poo in `slot`, or the last one drawn when none was picked out. */
  function scoop(slot = pooSlots.at(-1)) {
    const before = game();
    const farm = scoopPoo(before.farm);
    if (farm === before.farm) {
      if (farm.poo) news.textContent = 'Plant something first, then scoop it onto the garden.';
      return;
    }
    pooSlots = pooSlots.filter((each) => each !== slot);
    commit({ ...before, farm });
    const bed = farm.plots.findIndex((plot, i) => plot?.nights !== before.farm.plots[i]?.nights);
    const plot = farm.plots[bed];
    draw(
      plot?.nights
        ? `Scooped onto bed ${bed + 1}! Your ${plot.crop} got a boost.`
        : `Scooped onto bed ${bed + 1}! Your ${plot?.crop} is ready to pick.`,
    );
  }

  function openAnimals() {
    changedAt = time();
    const { coins, farm } = game();
    panel(
      `Animals · ${countCoins(coins)}`,
      'Choose an animal. Each one paints a band of the rainbow.',
      ANIMAL_IDS.map((id) => {
        const { name, cost } = animals[id];
        const reason = animalLocked(farm, id);
        const owned = reason === 'Owned';
        const one = choice(
          `${icon({ ink: animalArt(id), wash: '' }, ANIMAL_BOX[id])}<strong>${name}</strong><b>${owned ? '✓ Home' : cost + ' coins'}</b>`,
          `${name}, ${owned ? 'home already' : cost + ' coins'}`,
          (event) => adopt(id, event),
          !!reason || coins < cost,
        );
        one.dataset.animal = id;
        one.dataset.owned = String(owned);
        return one;
      }),
    );
    market.dataset.animals = '';
  }

  function adopt(id: AnimalId, event: MouseEvent) {
    const before = game();
    const after = buyAnimal(before, id);
    const { cost } = animals[id];
    const who = theAnimal(id);
    const Who = who.charAt(0).toUpperCase() + who.slice(1);
    if (after === before) {
      const reason = animalLocked(before.farm, id);
      const short = cost - before.coins;
      marketNews.textContent =
        reason === 'Owned'
          ? `${Who} already lives here.`
          : reason || `Earn ${short} more coin${short === 1 ? '' : 's'} for ${who}.`;
      return;
    }
    if (isEcho(event)) return;
    commit(after);
    arriving = { id, at: time() };
    // Close the panel, so the walk in from the car is seen.
    market.close();
    draw(
      after.farm.animals.length === ANIMAL_IDS.length
        ? `Hooray! ${Who} is home, and the rainbow is finished!`
        : `${Who} climbs out of the car!`,
    );
  }

  function describeBox(box: Box) {
    if (!boxCount(box)) return 'empty';
    return residents(box)
      .map((b) => `${b.count} ${FISH_NAME[b.kind as FishId]}${b.count === 1 ? '' : 's'}`)
      .join(', ');
  }

  function broodNote(brood: Brood, box: Box) {
    if (brood.births >= MAX_BIRTHS) return `Bred ${MAX_BIRTHS} times`;
    if (brood.count < 2) return 'Needs a pair';
    if (boxCount(box) >= BOX_SIZE) return 'Box is full';
    return `Baby in ${brood.due} night${brood.due === 1 ? '' : 's'}`;
  }

  /** Show a panel of choices in the market dialog. */
  function panel(title: string, message: string, choices: HTMLButtonElement[]) {
    stopWalking();
    // A choice that redraws the panel keeps the keyboard on the same place in it.
    const focused = [...wares.children].indexOf(document.activeElement as Element);
    delete market.dataset.animals;
    market.querySelector('#market-title')!.textContent = title;
    marketNews.textContent = message;
    wares.replaceChildren(...choices);
    market.querySelector('#market-back')!.textContent = 'Done';
    if (!market.open) market.showModal();
    if (focused >= 0)
      (choices[Math.min(focused, choices.length - 1)] ?? backButton).focus({ preventScroll: true });
  }

  /**
   * A panel takes the keyboard away from the yard, so an arrow let go while it
   * is open would never be heard. Stop the cat before it opens.
   */
  function stopWalking() {
    if (!route && !held.size && !running) return;
    held.clear();
    running = false;
    steer();
  }

  function choice(html: string, label: string, act: (event: MouseEvent) => void, disabled = false) {
    const one = document.createElement('button');
    one.type = 'button';
    one.innerHTML = html;
    one.setAttribute('aria-label', label);
    one.setAttribute('aria-disabled', String(disabled));
    one.onclick = act;
    return one;
  }

  function openBox(index: number, message?: string) {
    const box = read().boxes[index];
    if (!box) return;
    panel(
      `Box ${index + 1} · ${boxCount(box)}/${BOX_SIZE}`,
      message ??
        (boxCount(box)
          ? 'Two of a kind have a baby every 2 nights. Take fish to the bucket to sell them.'
          : 'This box is empty. Put fish in the bag at home to send them here.'),
      residents(box).map((brood) => {
        const name = fishName(brood.kind as FishId);
        return choice(
          `${fishIcon(brood.kind as FishId)}<strong>${name} ×${brood.count}</strong><span>${broodNote(brood, box)}</span><b>Take 1</b>`,
          `${name}, ${brood.count}. ${broodNote(brood, box)}. Take one to the bucket.`,
          () => {
            commit(takeFish(game(), index, brood.kind));
            draw(`A ${name} went to the bucket on the dock.`);
            openBox(index, `A ${name} went to the bucket on the dock.`);
          },
        );
      }),
    );
  }

  function openBag(message?: string) {
    const state = game();
    const kinds = baggable(state);
    const full = state.farm.boxes.every((box) => boxCount(box) >= BOX_SIZE);
    panel(
      'Bag to the breeding centre',
      message ??
        (!kinds.length
          ? 'The bucket on the dock is empty. Catch some fish first.'
          : full
            ? 'Every box is full. Buy another box at the breeding centre.'
            : 'Put a fish from the bucket in the bag. It turns up in a box at the centre.'),
      kinds.map((kind) => {
        const name = fishName(kind);
        const count = state.basket[kind] ?? 0;
        return choice(
          `${fishIcon(kind)}<strong>${name} ×${count}</strong><span>In the bucket</span><b>Send 1</b>`,
          `${name}, ${count} in the bucket. Send one to the breeding centre.`,
          () => {
            const before = game();
            const after = bagFish(before, kind);
            if (after === before)
              return openBag('Every box is full. Buy another box at the centre.');
            commit(after);
            draw(`A ${name} went off to the breeding centre.`);
            openBag(`A ${name} went off to the breeding centre.`);
          },
          full,
        );
      }),
    );
  }

  function buyABox() {
    const before = game();
    const after = buyBox(before);
    if (after === before) {
      news.textContent =
        before.farm.boxes.length >= MAX_BOXES
          ? 'The centre is full of boxes.'
          : `A box costs ${BOX_COST} coins. Earn ${BOX_COST - before.coins} more.`;
      return;
    }
    commit(after);
    draw(`A new box! ${after.farm.boxes.length} of ${MAX_BOXES}.`);
    // The eighth box hides the button that bought it: keep the keyboard in the centre.
    if (button('buy-box').hidden) dialog.focus({ preventScroll: true });
  }

  /** Step through a portal or the barn door to another place. */
  function teleport(to: Where) {
    const from = where;
    changedAt = time();
    route = null;
    where = to;
    held.clear();
    running = false;
    patted = arriving = null;
    walk = standAt(
      to === 'centre'
        ? CENTRE_ARRIVAL
        : to === 'barn'
          ? BARN_DOOR
          : from === 'barn'
            ? BARN_FRONT
            : YARD_ARRIVAL,
      time(),
    );
    facing = 1;
    armed = false;
    entry = 'stay';
    key = '';
    since = 0;
    dialog.style.filter = reducedMotion() ? '' : 'brightness(.55)';
    draw(
      to === 'centre'
        ? 'Welcome to the fish breeding centre! Step on the portal to go home.'
        : to === 'barn'
          ? read().animals.length
            ? 'In the barn. Pat an animal, or see the farmer.'
            : 'In the barn. The farmer by the car has animals.'
          : 'Back home!',
    );
    // The button just used is hidden on the other side: give the
    // keyboard back to the place itself, so the arrows walk at once.
    dialog.focus({ preventScroll: true });
  }

  /* -------------------------------------------------------------- */
  /* Things to do in the yard, by button or by Space                  */
  /* -------------------------------------------------------------- */

  function tendBed(index: number) {
    const plot = read().plots[index];
    if (plot === undefined) return;
    const nights = nightsToHarvest(read().day, plot?.nights ?? 0);
    const label = nights ? `${nights} night${nights === 1 ? '' : 's'}` : '';
    const before = game();
    const next = tend(before, index, seed);
    if (next === before) {
      news.textContent = plot
        ? `${rainy(read().day) ? 'Rain helps it grow!' : 'Still growing!'} Sleep ${label} to pick this ${plot.crop}.`
        : `You need ${crops[seed].cost} coin${crops[seed].cost === 1 ? '' : 's'} for this seed.`;
      return;
    }
    commit(next);
    if (!plot) return draw(`Planted a ${seed}! Sleep to grow it.`);
    const { cost, yield: count } = crops[plot.crop];
    const earned = next.coins - before.coins;
    const profit = earned - cost;
    draw(
      earned > 0
        ? `Sold ${cropCount(plot.crop, count)} for ${countCoins(earned)}. ${countCoins(profit)} profit!`
        : `Picked ${cropCount(plot.crop, count)} for Westont!`,
    );
  }

  function chooseSeed(crop: Crop) {
    seed = crop;
    draw(`Tap an empty bed to plant a ${seed}.`);
  }

  /** The next seed along, round to the first again. */
  function nextSeed() {
    chooseSeed(CROPS[(CROPS.indexOf(seed) + 1) % CROPS.length] ?? 'carrot');
  }

  function pickTheApple() {
    const before = game();
    const after = pickApple(before);
    if (after === before) {
      news.textContent = 'More apples grow at dawn.';
      return;
    }
    commit(after);
    draw(after.coins === before.coins ? 'An apple for Westont!' : 'Sold an apple for 1 coin!');
  }

  function collectEgg() {
    const before = game();
    const farm = pickEgg(before.farm);
    if (farm === before.farm) {
      news.textContent = before.farm.chickens
        ? `No eggs yet. The next one comes ${nextEggIn(before.farm)}.`
        : 'Buy a chicken to get eggs.';
      return;
    }
    commit({ ...before, farm });
    cluck();
    draw(
      `Picked up an egg! ${farm.eggs} in your basket` +
        (farm.laid ? `, ${farm.laid} still in the barn.` : '.'),
    );
  }

  function feedFish() {
    const farm = read();
    if (!farm.pets.length) {
      news.textContent = `Nobody lives in the ${capacity(farm) === 1 ? 'fishbowl' : 'pond'} yet. Catch a legendary fish at the dock.`;
      return;
    }
    fedAt = time();
    const names = farm.pets.map((id) => petNames[id]);
    news.textContent =
      names.length === 1
        ? `You sprinkle some food. ${names[0]} gobbles it up!`
        : `You sprinkle some food. ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} gobble it up!`;
  }

  const house = createHouse(
    game,
    commit,
    time,
    () => {
      write({ ...read(), insideHouse: false });
      arrive(!read().remainingMs, 'door');
    },
    goToBed,
  );

  function useDoor() {
    if (!read().house) return goToBed();
    if (leaving || where !== 'yard' || house.room.open) return;
    held.clear();
    running = false;
    steer();
    write({ ...read(), insideHouse: true });
    house.open();
  }

  function goToBed() {
    if (!night && !read().sales) {
      news.textContent = 'Sell at least one fish before bedtime.';
      return;
    }
    if (!night) {
      write({ ...endDay(read()), insideHouse: false });
      return arrive(true, 'stay');
    }
    if (read().haul?.length && !read().owned.includes('restaurant')) {
      write({ ...read(), insideHouse: false });
      return supper();
    }
    const before = read();
    const morning = sleep(before, Math.random);
    write(morning);
    arrive(false, 'door');
    const updates = [];
    if (before.kitten.name && !before.kitten.fed) {
      const lost = before.kitten.hearts - morning.kitten.hearts;
      updates.push(before.kitten.name + ' went to bed hungry.' + (lost ? ' −' + lost + ' ♥.' : ''));
    }
    const laid = morning.laid - before.laid;
    if (laid)
      updates.push(
        `${laid} fresh egg${laid === 1 ? '' : 's'} in the barn! Pick ${laid === 1 ? 'it' : 'them'} up to sell or cook.`,
      );
    if (updates.length) news.textContent = updates.join(' ');
  }

  /** What Space would do where the cat stands, in a couple of words. */
  function promptFor(spot: YardSpot | null): string {
    const farm = read();
    if (!spot) return '';
    switch (spot.kind) {
      case 'tree':
        return farm.apples ? 'pick an apple' : 'no apples yet';
      case 'pond':
        return farm.pets.length ? 'feed the fish' : 'empty pond';
      case 'door':
        return farm.house
          ? 'enter the house'
          : night
            ? 'sleep'
            : farm.sales
              ? 'end the day'
              : 'sell a fish first';
      case 'eggs':
        return farm.laid ? 'pick up an egg' : 'no eggs yet';
      case 'barn':
        return 'go in the barn';
      case 'barn-exit':
        return 'back to the yard';
      case 'farmer':
        return 'see the animals';
      case 'animal':
        return `pat ${theAnimal(spot.id)}`;
      case 'poo':
        return 'scoop the poo';
      case 'bed': {
        const plot = farm.plots[spot.index];
        if (!plot) return `plant a ${seed}`;
        return plot.nights ? 'growing' : `pick the ${plot.crop}`;
      }
      case 'bag':
        return 'put fish in the bag';
      case 'box':
        return `open box ${spot.index + 1}`;
      case 'buy-box':
        return `buy a box · ${BOX_COST} coins`;
    }
  }

  function useSpot(spot: YardSpot | null) {
    if (!spot) {
      news.textContent =
        where === 'centre'
          ? 'Walk up to a box, or step on the portal to go home.'
          : where === 'barn'
            ? 'Walk up to an animal, the farmer or the mat.'
            : 'Walk up to the tree, the pond, the beds, the barn or the door.';
      return;
    }
    switch (spot.kind) {
      case 'bag':
        return openBag();
      case 'box':
        return openBox(spot.index);
      case 'buy-box':
        return buyABox();
      case 'tree':
        return pickTheApple();
      case 'pond':
        return feedFish();
      case 'door':
        return useDoor();
      case 'eggs':
        return collectEgg();
      case 'barn':
        return enterBarn();
      case 'barn-exit':
        return leaveBarn();
      case 'farmer':
        return openAnimals();
      case 'animal':
        return pat(spot.id);
      case 'poo':
        return scoop();
      case 'bed':
        return tendBed(spot.index);
    }
  }

  button('seed').onclick = unlessEcho(nextSeed);
  button('pick-apple').onclick = pickTheApple;
  button('upgrade').onclick = () => {
    if (leaving) return;
    const old = read();
    commit(buyHouse(game()));
    const farm = read();
    if (farm === old) {
      news.textContent = 'Sell fish to earn four coins for the house.';
      return;
    }

    draw('Your house is ready! Visit Upgrades to start a garden or build a barn.');
    button('upgrades').focus();
  };

  /* -------------------------------------------------------------- */
  /* Walking round the yard                                          */
  /* -------------------------------------------------------------- */

  function ground() {
    return groundOf(read(), where);
  }

  let route: { steps: YardPoint[]; action: () => void } | null = null;
  function approach(to: YardPoint, action: () => void) {
    stopWalking();
    const now = time();
    walk = standAt(catAt(now), now);
    const steps = aisle(ground(), walk.from, to);
    if (steps.length) route = { steps, action };
    dialog.focus({ preventScroll: true });
  }
  function catAt(now: number) {
    if (route) return follow(walk.from, route.steps, now - walk.since);
    return yardAt(ground(), walk, now);
  }

  /** What the cat could use from where it stands. */
  function spotHere(now: number) {
    return spotAt(read(), catAt(now), where, breedingOpen(game()));
  }

  button('bag').onclick = () => openBag();
  button('feed').onclick = () => feedFish();
  button('portal').onclick = () => approach(YARD_PORTAL, () => teleport('centre'));
  button('home-portal').onclick = () => approach(CENTRE_PORTAL, () => teleport('yard'));
  button('buy-box').onclick = buyABox;
  button('barn-door').onclick = () => approach(BARN_FRONT, enterBarn);
  button('barn-exit').onclick = unlessEcho(() => approach(BARN_DOOR, leaveBarn));
  // The roof and the lettering of the barn in the yard.
  placeOver(button('barn-door'), 470, 90, 134, 94);

  function steer() {
    if (route) {
      walk = standAt(catAt(time()), time());
      route = null;
    }
    let dx = 0;
    let dy = 0;
    for (const [x, y] of held.values()) {
      dx += x;
      dy += y;
    }
    const sx = Math.sign(dx) as Heading;
    const sy = Math.sign(dy) as Heading;
    walk = steerYard(ground(), walk, sx, sy, running, time());
    if (sx) facing = sx;
    if (sx || sy) moved = true;
  }

  function arrive(dark: boolean, from: Entry) {
    leaving = false;
    since = 0;
    night = dark;
    key = '';
    held.clear();
    running = false;
    fedAt = null;
    patted = arriving = null;
    entry = from;
    enteredAt = null;
    if (where !== 'yard' && from !== 'stay') where = 'yard';
    armed = true;
    if (from === 'door') {
      walk = standAt(YARD_DOOR, time());
      facing = 1;
    } else if (from === 'path') {
      walk = standAt(YARD_ENTRY, time());
      facing = -1;
    } else walk = standAt(catAt(time()), time());
    // A tap route does not outlast a change of day.
    route = null;
    if (from !== 'stay') moved = false;
    const farm = read();
    draw(
      night
        ? `${farm.sales} served · ${countCoins(farm.earnings)} earned` +
            (farm.haul?.length
              ? farm.owned.includes('restaurant')
                ? ' · Walk to Westont for dinner!'
                : ' · Sell your haul!'
              : farm.house
                ? ' · Sleep in the house when you’re ready.'
                : ' · Sleep till dawn when you’re ready.')
        : !farm.house
          ? `Fish for ${DAY_MS / 60000} minutes. Sell fish to buy a house.`
          : farm.laid
            ? `${farm.laid} egg${farm.laid === 1 ? '' : 's'} waiting in the barn.`
            : read().plots.some((p) => p?.nights === 0)
              ? farm.owned.includes('restaurant')
                ? 'Pick ripe crops for Westont.'
                : 'Pick ripe crops to sell for 1 coin profit each.'
              : pondHint(game()),
    );
    if (!dialog.open) dialog.showModal();
    dialog.style.filter = reducedMotion() ? '' : 'brightness(.55)';
    // The yard itself has the focus, so Space uses things and the arrows walk.
    dialog.focus({ preventScroll: true });
  }
  /** The cat has walked down the path: it comes out at the end of the pier. */
  function leave() {
    held.clear();
    if (night) {
      stopWalking();
      return westont.visit();
    }
    closing = true;
    dialog.close();
    closing = false;
    resume();
  }
  // Escape heads for the pier too: the only way there is down the path.
  dialog.oncancel = (e) => {
    e.preventDefault();
    if (where === 'yard') startWalk();
  };
  // A browser closes the dialog on a second Escape whatever the page says.
  // By day in the yard that goes on to the pier; anywhere else home stays open.
  dialog.addEventListener('close', () => {
    if (closing) return;
    if (!night && where === 'yard') {
      held.clear();
      resume();
    } else {
      dialog.showModal();
      dialog.focus({ preventScroll: true });
    }
  });
  /** Trot down to the path along the bottom of the yard, then along it off the edge. */
  function startWalk() {
    if (leaving || where !== 'yard') return;
    held.clear();
    held.set('trail', [1, 1]);
    running = true;
    steer();
    news.textContent = night ? 'Off to Westont!' : 'Off down the path to the pier!';
  }
  button('path').onclick = startWalk;
  button('sleep').onclick = unlessEcho(goToBed);
  button('front-door').onclick = () => approach(YARD_DOOR, useDoor);

  /** Space and Enter belong to a button that has the focus. Anywhere else, Space uses things. */
  function onControl(event: KeyboardEvent) {
    const target = event.target instanceof Element ? event.target : null;
    return !!target?.closest('button, a, input, select, textarea');
  }
  dialog.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Shift') {
      running = true;
      steer();
      return;
    }
    const arrow = ARROWS[event.key];
    if (arrow) {
      event.preventDefault();
      if (event.repeat) return;
      held.delete('trail');
      held.set(event.key, arrow);
      running = event.shiftKey;
      steer();
      return;
    }
    if (event.key === ' ' && !onControl(event)) {
      event.preventDefault();
      if (event.repeat || leaving) return;
      useSpot(spotHere(time()));
      return;
    }
    // S moves on to the next seed; 1 to 5 pick one straight away.
    if (where === 'yard' && !onControl(event) && !event.repeat && read().plots.length) {
      if (event.key === 's' || event.key === 'S') nextSeed();
      const picked = CROPS[Number(event.key) - 1];
      if (/^[1-9]$/.test(event.key) && picked) chooseSeed(picked);
    }
  });
  // A key comes up wherever the focus has gone by then, a panel included,
  // so listen on the whole page: a walk must end when its arrow does.
  document.addEventListener('keyup', (event) => {
    if (!dialog.open) return;
    if (event.key === 'Shift' && running) {
      running = false;
      steer();
    }
    if (ARROWS[event.key] && held.delete(event.key)) steer();
  });
  window.addEventListener('blur', () => {
    if (dialog.open) stopWalking();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && dialog.open && !held.has('trail') && !route) stopWalking();
  });
  // A tap or click on a button gives the focus back to the yard, so Space
  // goes on using things. The keyboard keeps its focus where it put it.
  dialog.addEventListener('click', (event) => {
    if (event.detail > 0 && dialog.open && !market.open) dialog.focus({ preventScroll: true });
  });

  /** Seconds since each hen last clucked. Each clucks now and then, at her own times. */
  function cluckTimes(now: number) {
    const count = read().owned.includes('barn') ? read().chickens : 0;
    const ages: (number | null)[] = [];
    for (let i = 0; i < count; i += 1) {
      nextCluck[i] ??= now + 1500 + i * 2100;
      if (now >= nextCluck[i]!) {
        lastCluck[i] = now;
        nextCluck[i] = now + CLUCK_EVERY[0] + Math.random() * (CLUCK_EVERY[1] - CLUCK_EVERY[0]);
        if (!tripView.open() && !market.open && document.visibilityState === 'visible') cluck();
      }
      const last = lastCluck[i];
      ages.push(last === undefined ? null : (now - last) / 1000);
    }
    return ages;
  }

  return {
    dialog,
    stopWalking() {
      if (tripView.open()) tripView.stop();
      else stopWalking();
    },
    open() {
      arrive(!read().remainingMs, read().insideHouse ? 'door' : 'path');
      if (read().insideHouse) house.open();
      else if (game().westont) westont.open();
    },
    frame(now: number) {
      if (westont.dialog.open) return westont.frame(now, reducedMotion());
      if (house.room.open) return house.frame(now, reducedMotion());
      if (tripView.open()) return tripView.frame(now, reducedMotion());
      if (!since) since = now;
      if (enteredAt === null) enteredAt = now;
      if (dialog.style.filter)
        dialog.style.filter =
          reducedMotion() || now - since >= 320
            ? ''
            : `brightness(${0.55 + (0.45 * (now - since)) / 320})`;
      const farm = read();
      const at = catAt(now);
      if (route) {
        if (at === route.steps.at(-1)) {
          const { action } = route;
          route = null;
          walk = standAt(at, now);
          action();
          return;
        }
        const prev = catAt(now - 16);
        if (at.x !== prev.x) facing = at.x > prev.x ? 1 : -1;
      }
      // Stepping on a portal takes the cat to the other side, once it has
      // stepped off the one it arrived on.
      const portal = (where === 'centre' || breedingOpen(game())) && onPortal(at, where);
      // The walk down the path passes the portal without stepping through it.
      if (portal && held.has('trail')) armed = false;
      if (!route && portal && armed) return teleport(where === 'yard' ? 'centre' : 'yard');
      if (!portal) armed = true;
      if (where === 'yard' && !leaving && atYardExit(at)) {
        leaving = true;
        leave();
        return;
      }
      const doorway =
        entry === 'door' && !reducedMotion() ? Math.min(1, (now - enteredAt) / DOOR_MS) : 1;
      const inside = 1 - doorway;
      // Up the path from the dock, the cat takes its last few steps into view.
      const arriving =
        entry === 'path' && !reducedMotion() ? 1 - Math.min(1, (now - enteredAt) / PATH_MS) : 0;
      const stepping = !!route || walk.dx !== 0 || walk.dy !== 0 || arriving > 0;
      const t = (now - since) / 1000;
      const pace = route || walk.run ? STEP_MS / 2 : STEP_MS;
      drawKitty(kitty, {
        x: at.x + arriving * 48,
        y: at.y - 29 * inside ** 2,
        facing,
        step: stepping ? (Math.floor(now / pace) % 2 ? 1 : 2) : 0,
        blink: t % 4 > 3.75,
        size: 1 - 0.58 * inside ** 5,
        t,
        scuba: inScuba(game()),
      });
      const pond = pondShape(farm);
      if (where === 'barn') animateInside(now, cluckTimes(now));
      else {
        drawInFront([]);
        animateYard(land, now - since, reducedMotion(), {
          clucks: cluckTimes(now),
          feed:
            fedAt === null || (now - fedAt) / 1000 >= FEED_SECONDS
              ? null
              : { x: pond.cx + pond.rx * 0.55, y: pond.cy - 4, age: (now - fedAt) / 1000 },
        });
      }
      // A keyboard player is told how to walk until they do, then what Space would do.
      // A touch player taps things instead, so the words only name the thing.
      const spot = spotAt(farm, at, where, breedingOpen(game()));
      // While an animal does its trick, the words get out of the way of it.
      const text =
        touch() || patted
          ? ''
          : !moved
            ? // In the barn the longer line would lie across the lobster.
              where === 'barn'
              ? 'Arrows walk'
              : 'Arrows walk · Shift runs'
            : spot
              ? `Space: ${promptFor(spot)}`
              : '';
      if (prompt.textContent !== text) prompt.textContent = text;
      // In the yard the Eggs button is on the right; the barn has room there.
      const edge = where === 'barn' ? 550 : 455;
      prompt.setAttribute('x', String(Math.round(Math.min(Math.max(at.x, 90), edge))));
      prompt.setAttribute('y', String(Math.round(Math.max(at.y - 84, 40))));
    },
  };
}
