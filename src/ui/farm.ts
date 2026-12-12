import {
  petNames,
  crops,
  DAY_SALES,
  HOUSE_COST,
  sleep,
  tend,
  type Crop,
  type Farm,
} from '../game/farm';
import { animateYard, landscape, plantArt } from './homestead';

function pondHint(farm: Farm) {
  const clues = [];
  if (!farm.pets.includes('comet')) clues.push('Near the dock, look for a Cometfin’s forked tail.');
  if (!farm.pets.includes('moon')) clues.push('A Moonray glides on wide wings in deep water.');
  if (!farm.pets.includes('queen')) clues.push('Look for the Queen’s crown in deep water.');
  return clues[(farm.day - 1) % clues.length] ?? 'All three pets are home!';
}
export function createFarm(
  read: () => Farm,
  write: (farm: Farm) => void,
  resume: (walk: boolean) => void,
  coins: () => number,
  buyHouse: () => void,
) {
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

  function draw(message: string) {
    const farm = read();
    land.setAttribute(
      'aria-label',
      farm.pets.length ? 'Pond: ' + farm.pets.map((id) => petNames[id]).join(', ') : 'Empty pond',
    );
    land.setAttribute('role', 'img');
    land.removeAttribute('aria-hidden');
    const upgraded = farm.plots.length > 0;
    const scene = night + '-' + upgraded;
    if (key !== scene) {
      land.innerHTML = landscape(farm, night);
      key = scene;
    }
    dialog.dataset.night = String(night);
    dialog.querySelector('#farm-title')!.textContent =
      (night ? 'Good night' : 'Home') + ' · Day ' + farm.day;
    dialog.querySelector('#farm-goal')!.textContent = upgraded
      ? 'Fish house · 8 beds'
      : 'Little cottage';
    dialog.querySelector('#produce')!.textContent = upgraded
      ? `${farm.carrots} carrot${farm.carrots === 1 ? '' : 's'} · ${farm.melons} melon${farm.melons === 1 ? '' : 's'}`
      : `${coins()} coins`;
    button('upgrade').hidden = upgraded;
    button('upgrade').textContent = `Upgrade house · ${HOUSE_COST} coins`;
    button('upgrade').setAttribute('aria-disabled', String(coins() < HOUSE_COST));
    beds.hidden = !upgraded;
    button('carrot').hidden = button('melon').hidden = !upgraded;
    button('trail').hidden = night;
    news.textContent = message;
    button('dock').hidden = night;
    button('sleep').textContent = night ? 'Sleep till dawn' : 'End day';
    button('sleep').setAttribute('aria-disabled', String(!farm.sales));
    for (const crop of ['carrot', 'melon'] as const)
      button(crop).setAttribute('aria-pressed', String(crop === seed));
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
        bed.setAttribute('aria-disabled', String(Boolean(plot?.nights)));
        bed.onclick = () => {
          const next = tend(farm, index, seed);
          if (next === farm) {
            news.textContent = `Still growing! Sleep ${label} to pick this ${plot?.crop}.`;
            return;
          }
          write(next);
          draw(
            plot
              ? `Picked a ${plot.crop}! +${crops[plot.crop].bonus} coin${crops[plot.crop].bonus === 1 ? '' : 's'} with a fish sale.`
              : `Planted a ${seed}! ${farm.sales ? 'Sleep to grow it.' : 'Sell a fish before bedtime.'}`,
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
  button('upgrade').onclick = () => {
    if (walking) return;
    const old = read();
    buyHouse();
    const farm = read();
    if (farm === old) {
      news.textContent = 'Sell fish to earn four coins for the house.';
      return;
    }

    draw('Barn and eight beds unlocked! Choose a seed and plant it.');
    button('carrot').focus();
  };
  function arrive(dark: boolean) {
    walking = false;
    departure = null;
    since = 0;
    night = dark;
    key = '';
    draw(
      !read().plots.length
        ? night
          ? 'Sleep till dawn or upgrade your house.'
          : 'Walk right to fish. Sell fish to upgrade your house.'
        : night
          ? 'Home for the night! Plant before you sleep.'
          : read().plots.some((p) => p?.nights === 0)
            ? 'Pick ripe crops to earn extra coins with fish sales.'
            : pondHint(read()),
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
    if (!read().sales) {
      news.textContent = 'Sell at least one fish before bedtime.';
      return;
    }
    if (!night) return arrive(true);
    write(sleep(read()));
    arrive(false);
  };
  return {
    dialog,
    open: () => arrive(read().sales >= DAY_SALES),
    frame(now: number) {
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
