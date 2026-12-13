import {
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
  type Crop,
  type Farm,
} from '../game/farm';
import { animateYard, landscape, plantArt } from './homestead';
import { createTrip } from './trip';
import { countCoins } from './view';
import { buyHouse, improve, tend, pickApple, type GameState } from '../game/rules';
import { sellHaul, useEgg, EGG_PRICE } from '../game/dive';

function pondHint({ farm, hasStall, hasRod }: GameState) {
  if (farm.pets.length === capacity(farm) && farm.pets.length < 6)
    return 'No room for more fish! Visit Upgrades for a bigger pond.';
  const clues = [];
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
export function createFarm(
  game: () => GameState,
  write: (farm: Farm) => void,
  resume: (walk: boolean) => void,
  commit: (state: GameState) => void,
  time: () => number,
) {
  const read = () => game().farm;
  const dialog = document.querySelector<HTMLDialogElement>('#farm')!;
  const land = dialog.querySelector<SVGSVGElement>('#land')!;
  const kitty = dialog.querySelector<SVGGElement>('[data-kitty]')!;
  const beds = dialog.querySelector<HTMLElement>('.beds')!;
  const button = (id: string) => dialog.querySelector<HTMLButtonElement>('#' + id)!;
  const news = dialog.querySelector('#farm-news')!;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let seed: Crop = 'carrot';
  let night = false;
  let since = 0;
  let key = '';
  let walking = false;
  let departure: number | null = null;
  const tripView = createTrip(game, commit, time, draw);
  const market = document.querySelector<HTMLDialogElement>('#market')!;
  const wares = market.querySelector('#wares')!;
  const marketNews = market.querySelector('#market-news')!;
  const offers = shopItems.map((item) => {
    const offer = document.createElement('button');
    offer.type = 'button';
    offer.dataset.buy = item;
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
    const { coins, farm } = game();
    market.querySelector('#market-title')!.textContent = `Home upgrades · ${countCoins(coins)}`;
    marketNews.textContent = message;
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
    if (walking) return;
    showOffers('Choose an upgrade. Tap a locked item to see what it needs.');
    market.showModal();
  };
  market.querySelector('button#market-back')!.addEventListener('click', () => market.close());
  function supper() {
    const before = game();
    if (before.farm.owned.includes('restaurant')) return tripView.dinner();
    const after = sellHaul(before);
    commit(after);
    draw(
      `Sold the dive haul for ${after.coins - before.coins} coins. ${after.farm.earnings} earned today!`,
    );
  }
  function canServeEggs(farm: Farm) {
    return night && farm.eggs > 0 && farm.owned.includes('restaurant');
  }
  button('sell-egg').onclick = () => {
    const before = game();
    const after = useEgg(before, 'sell');
    if (before === after) {
      news.textContent = 'Each chicken lays an egg every 1–3 days.';
      return;
    }
    commit(after);
    draw(`Sold an egg for ${EGG_PRICE} coin!`);
  };
  button('outing').onclick = () => {
    if (walking) return;
    if (night && (read().haul?.length || canServeEggs(read()))) supper();
    else if (!night && read().haul === null) tripView.plan();
    else
      news.textContent = read().haul?.length
        ? 'Bring your haul home at night.'
        : 'Dive again tomorrow morning.';
  };

  function draw(message: string) {
    const farm = read();
    land.setAttribute(
      'aria-label',
      (farm.house ? 'House. ' : 'Cushion. ') +
        (farm.owned.includes('barn') ? `Barn with ${farm.chickens} chickens. ` : '') +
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
    const days = Math.min(...farm.layIn);
    egg.innerHTML = farm.eggs
      ? `Eggs · ${farm.eggs}<small>Sell 1 · +${EGG_PRICE}</small>`
      : `Next egg<small>${days === 1 ? 'Tomorrow' : days + ' days'}</small>`;
    const tree = button('pick-apple');
    tree.hidden = !farm.owned.includes('tree');
    tree.setAttribute('aria-disabled', String(!farm.apples));
    tree.setAttribute(
      'aria-label',
      farm.apples ? `Pick an apple for one coin. ${farm.apples} left.` : 'Apples grow at dawn',
    );
    tree.innerHTML = `<span>${farm.apples ? 'Pick · +1' : 'At dawn'}</span>`;
    dialog.querySelector<HTMLElement>('#farm-goal')!.hidden = upgraded;
    button('upgrades').hidden = !upgraded;
    button('upgrades').textContent = `Upgrades · ${countCoins(game().coins)}`;
    button('outing').hidden = !farm.owned.includes('suit') && !farm.haul?.length;
    button('outing').textContent = canServeEggs(farm)
      ? 'Serve dinner'
      : farm.haul?.length
        ? night
          ? farm.owned.includes('restaurant')
            ? 'Serve dinner'
            : `Sell haul · +${farm.haul.length}`
          : 'Bag · ' + farm.haul.length
        : !night && farm.haul === null
          ? 'Dive the reef'
          : 'Dive tomorrow';
    button('outing').setAttribute(
      'aria-disabled',
      String(night ? !farm.haul?.length && !canServeEggs(farm) : farm.haul !== null),
    );
    const scene = [
      night,
      upgraded,
      capacity(farm),
      farm.plots.length,
      farm.owned.join(','),
      farm.chickens,
      farm.apples,
    ].join('-');
    if (key !== scene) {
      land.innerHTML = landscape(farm, night);
      key = scene;
    }
    dialog.dataset.night = String(night);
    dialog.querySelector('#farm-title')!.textContent =
      (night ? 'Good night' : 'Home') + ' · Day ' + farm.day;
    dialog.querySelector('#farm-goal')!.textContent = 'Save for a house';
    dialog.querySelector('#produce')!.textContent =
      upgraded && !farm.owned.includes('restaurant') && !farm.melons && !farm.carrots
        ? farm.plots.length
          ? 'Crops sell on picking'
          : 'No garden yet'
        : upgraded
          ? `${farm.carrots} carrot${farm.carrots === 1 ? '' : 's'} · ${farm.melons} melon${farm.melons === 1 ? '' : 's'}`
          : `${countCoins(game().coins)}`;
    button('upgrade').hidden = upgraded;
    button('upgrade').textContent = `Buy house · ${HOUSE_COST} coins`;
    button('upgrade').setAttribute('aria-disabled', String(game().coins < HOUSE_COST));
    beds.hidden = !farm.plots.length;
    button('carrot').hidden = button('melon').hidden = !farm.plots.length;
    button('trail').hidden = night;
    news.textContent = message;
    button('dock').hidden = night;
    button('sleep').textContent = night ? 'Sleep till dawn' : 'End day';
    button('sleep').setAttribute('aria-disabled', String(!night && !farm.sales));
    for (const crop of ['carrot', 'melon'] as const) {
      button(crop).setAttribute('aria-pressed', String(crop === seed));
      const { cost, nights } = crops[crop];
      button(crop).innerHTML =
        `${crop === 'carrot' ? 'Carrot' : 'Melon'} · ${cost} coin${cost === 1 ? '' : 's'}<small>${nights} night${nights === 1 ? '' : 's'}</small>`;
    }
    beds.replaceChildren(
      ...farm.plots.map((plot, index) => {
        const bed = document.createElement('button');
        const label = plot
          ? plot.nights
            ? `${plot.nights} night${plot.nights === 1 ? '' : 's'}`
            : 'Pick!'
          : 'Plant';
        bed.type = 'button';
        bed.dataset.ready = String(plot?.nights === 0);
        bed.innerHTML = plantArt(plot) + '<span>' + label + '</span>';
        const task = !plot
          ? `Plant a ${seed}`
          : plot.nights
            ? `${plot.crop} ready in ${label}`
            : `Pick the ${plot.crop}`;
        bed.setAttribute('aria-label', `Bed ${index + 1}. ${task}.`);
        bed.setAttribute(
          'aria-disabled',
          String(Boolean(plot?.nights) || (!plot && game().coins < crops[seed].cost)),
        );
        bed.onclick = () => {
          const before = game();
          const next = tend(before, index, seed);
          if (next === before) {
            news.textContent = plot
              ? `Still growing! Sleep ${label} to pick this ${plot.crop}.`
              : `You need ${crops[seed].cost} coin${crops[seed].cost === 1 ? '' : 's'} for this seed.`;
            return;
          }
          commit(next);
          draw(
            !plot
              ? `Planted a ${seed}! Sleep to grow it.`
              : next.coins > before.coins
                ? `Sold a ${plot.crop} for ${next.coins - before.coins} coins. 1 coin profit!`
                : `Picked a ${plot.crop}! +${crops[plot.crop].bonus} coins with a fish sale.`,
          );
          beds.querySelectorAll('button')[index]?.focus({ preventScroll: true });
        };
        return bed;
      }),
    );
  }
  for (const crop of ['carrot', 'melon'] as const)
    button(crop).onclick = () => {
      seed = crop;
      draw(`Tap an empty bed to plant a ${seed}.`);
    };
  button('pick-apple').onclick = () => {
    const before = game();
    const after = pickApple(before);
    if (after === before) {
      news.textContent = 'More apples grow at dawn.';
      return;
    }
    commit(after);
    draw('Sold an apple for 1 coin!');
  };
  button('upgrade').onclick = () => {
    if (walking) return;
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
  function arrive(dark: boolean) {
    walking = false;
    departure = null;
    since = 0;
    night = dark;
    key = '';
    const farm = read();
    draw(
      night
        ? `${farm.sales} served · ${countCoins(farm.earnings)} earned` +
            (farm.haul?.length
              ? farm.owned.includes('restaurant')
                ? ' · Dinner is ready!'
                : ' · Sell your haul!'
              : '')
        : !farm.house
          ? `Fish for ${DAY_MS / 60000} minutes. Sell fish to buy a house.`
          : read().plots.some((p) => p?.nights === 0)
            ? farm.owned.includes('restaurant')
              ? 'Pick ripe crops for side dishes.'
              : 'Pick ripe crops to sell for 1 coin profit each.'
            : pondHint(game()),
    );
    animateYard(land, kitty, 0, night, calm.matches);
    if (!dialog.open) dialog.showModal();
    dialog.style.filter = calm.matches ? '' : 'brightness(.55)';
    button(night ? 'sleep' : 'dock').focus({ preventScroll: true });
  }
  function leave(walk = false) {
    if (night) return;
    dialog.close();
    resume(walk);
  }
  dialog.oncancel = (e) => {
    e.preventDefault();
    leave();
  };
  button('dock').onclick = () => leave();
  function startWalk() {
    if (night || walking) return;
    walking = true;
    news.textContent = 'Off to the dock!';
  }
  button('trail').onclick = startWalk;
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      startWalk();
    }
  });
  button('sleep').onclick = () => {
    if (!night && !read().sales) {
      news.textContent = 'Sell at least one fish before bedtime.';
      return;
    }
    if (!night) {
      write(endDay(read()));
      return arrive(true);
    }
    if (read().haul?.length) return supper();
    const before = read();
    const morning = sleep(before, Math.random);
    write(morning);
    arrive(false);
    const laid = morning.eggs - before.eggs;
    if (laid)
      news.textContent = `${laid} fresh egg${laid === 1 ? '' : 's'}! Sell at the barn or keep for an omelette.`;
  };
  return {
    dialog,
    open: () => arrive(!read().remainingMs),
    frame(now: number) {
      if (tripView.open()) return tripView.frame(now, calm.matches);
      if (!since) since = now;
      if (dialog.style.filter)
        dialog.style.filter =
          calm.matches || now - since >= 320
            ? ''
            : `brightness(${0.55 + (0.45 * (now - since)) / 320})`;
      if (walking && departure === null) departure = now;
      const trip = departure === null ? 0 : Math.min(1, (now - departure) / 1650);
      animateYard(land, kitty, now - since, night, calm.matches, trip);
      if (trip === 1) leave(true);
    },
  };
}
