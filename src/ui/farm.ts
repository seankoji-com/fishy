import { crops, DAY_SALES, HOUSE_GOAL, sleep, tend, type Crop, type Farm } from '../game/farm';
import { animateYard, landscape, plantArt } from './homestead';

export function createFarm(read: () => Farm, write: (farm: Farm) => void, resume: () => void) {
  const dialog = document.querySelector<HTMLDialogElement>('#farm')!;
  const land = dialog.querySelector<SVGSVGElement>('#land')!;
  const beds = dialog.querySelector<HTMLElement>('.beds')!;
  const button = (id: string) => dialog.querySelector<HTMLButtonElement>('#' + id)!;
  const news = dialog.querySelector('#farm-news')!;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let seed: Crop = 'carrot';
  let night = false;
  let since = 0;
  let key = '';

  function draw(message: string) {
    const farm = read();
    const upgraded = farm.harvested >= HOUSE_GOAL;
    const scene = night + '-' + upgraded;
    if (key !== scene) {
      land.innerHTML = landscape(farm, night);
      key = scene;
    }
    dialog.dataset.night = String(night);
    dialog.querySelector('#farm-title')!.textContent =
      (night ? 'Good night' : 'Cat’s farm') + ' · Day ' + farm.day;
    dialog.querySelector('#farm-goal')!.textContent = upgraded
      ? 'Fish house · 4 beds'
      : `Bigger house · ${farm.harvested}/${HOUSE_GOAL} picked`;
    dialog.querySelector('#produce')!.textContent =
      `${farm.carrots} carrot${farm.carrots === 1 ? '' : 's'} · ${farm.melons} melon${farm.melons === 1 ? '' : 's'}`;
    news.textContent = message;
    button('dock').hidden = night;
    button('sleep').textContent = night ? 'Sleep till dawn' : 'Go home';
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
            !upgraded && next.harvested === HOUSE_GOAL
              ? 'Your Fish house is ready! You have a fourth bed.'
              : plot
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
  function arrive(dark: boolean) {
    since = 0;
    night = dark;
    key = '';
    draw(
      night
        ? 'Home for the night! Plant before you sleep.'
        : read().plots.some((p) => p?.nights === 0)
          ? 'Pick ripe crops to earn extra coins with fish sales.'
          : 'Choose a seed and tap an empty bed. Sell a fish to go home.',
    );
    animateYard(land, 0, night, calm.matches);
    if (!dialog.open) dialog.showModal();
    dialog.style.filter = calm.matches ? '' : 'brightness(.55)';
    button(night ? 'sleep' : 'dock').focus({ preventScroll: true });
  }
  function leave() {
    if (night) return;
    dialog.close();
    resume();
  }
  dialog.oncancel = (e) => {
    e.preventDefault();
    leave();
  };
  button('dock').onclick = leave;
  button('sleep').onclick = () => {
    if (!read().sales) {
      news.textContent = 'Sell at least one fish before going home.';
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
      animateYard(land, now - since, night, calm.matches);
    },
  };
}
