import './trip.css';
import { countCoins } from './view';
import {
  buoy,
  cargo,
  dishPrice,
  saveDive,
  cook,
  useEgg,
  OMELETTE_PRICE,
  diveAt,
  menu,
  sites,
  special,
  startDive,
  swimTo,
  travelMs,
  type Dive,
  type Ingredient,
} from '../game/dive';
import type { GameState } from '../game/rules';
import { cat, customer, sketch } from './art';
import { petArt } from './homestead';

const drawings = {
  kelp: '<path fill="#8beaa4" d="M0 16Q-25 -6 -14 -11L-3 4Q-9 -23 1 -19Q7 -17 3 5Q19 -19 16 -5L4 16Z"/>',
  scallop:
    '<path fill="#ff9fb8" d="M-7 14Q-25 -4 -15 -9Q-12 -15 -7 -13Q0 -23 7 -13Q14 -15 16 -9Q24 -4 7 14Z"/><path d="M-11 -7L-3 9M0 -11V9M11 -7L3 9"/>',
  prawn:
    '<path fill="#ffae61" d="M-18 -5Q-5 -24 13 -10Q27 5 3 12L-6 17L-5 6L4 7Q14 0 -2 0Z"/><path d="M1 -13L-2 0M11 -10L6 0M17 0L10 2M-13 -8Q-22 -17 -22 -3"/><circle class="k" cx="-9" cy="-7" r="1.5"/>',
};
function food(item: Ingredient) {
  return `<svg viewBox="-26 -22 52 44" aria-hidden="true"><g class="ink" stroke-width="2.2">${drawings[item]}</g></svg>`;
}

function water() {
  return `<svg class="seascape" viewBox="0 0 640 400" aria-hidden="true">
  <g class="ink" stroke-width="2.3">
  <path fill="#fffceb" d="M-500 -50H1200V65H-500Z"/>
  <path fill="#bdebfa" d="M-500 67Q160 61 305 68T1150 66V450H-500Z"/>
  <path fill="#8fdbfa" stroke="none" d="M-500 200Q130 110 360 163T1150 140V450H-500Z"/>
  <path fill="#78bddf" stroke="none" d="M-500 300Q120 205 300 255T1150 230V450H-500Z"/>
  <path fill="#ffe2a0" d="M-500 298Q18 290 101 331T304 330T485 326T700 305L1150 307V450H-500Z"/>
  <path d="M60 93h27m425 71h33M130 209h25m238 -92h16m-76 146h22m144 21h36" stroke="#fff"/>
  <path fill="#ff8cc0" d="M281 60L358 59L347 75H293Z"/><path d="M319 60V36L340 45L319 51" fill="#ffe94d"/>
  ${[18, 190, 480, 615].map((x, i) => `<g transform="translate(${x} ${i === 0 || i === 3 ? 312 : 343}) scale(1.55)">${drawings.kelp}</g>`).join('')}
  <g data-guide>${petArt('whiskerfin')}</g>
  <path data-route stroke-dasharray="3 7"/>
  <g data-diver>
  ${sketch(cat('stand'), { at: 'translate(0 25) scale(.39)', scale: 0.39, stroke: 1.6, filter: '' })}
  <rect x="-12" y="-18" width="24" height="11" rx="5" fill="#80dbff" fill-opacity=".45"/>
  <path d="M10 -10Q18 -7 16 -26" stroke-width="3"/>
  <circle cx="19" cy="-33" r="3" class="p"/><circle cx="25" cy="-41" r="2" class="p"/>
  </g></g></svg>`;
}

export function createTrip(
  read: () => GameState,
  commit: (s: GameState) => void,
  time: () => number,
  refresh: (message: string) => void,
) {
  const dialog = document.querySelector<HTMLDialogElement>('#reef-trip')!;
  const find = (selector: string) => dialog.querySelector<HTMLElement>(selector)!;
  let dive: Dive | null = null;
  let controls = '';
  const buttons = (selector: string) => dialog.querySelectorAll<HTMLButtonElement>(selector);
  function close(message: string) {
    dialog.close();
    refresh(message);
  }
  function plan() {
    const state = read();
    const ready = startDive(state, 0);
    if (!ready) return;
    const dish = special(state.farm.day);
    dialog.innerHTML = `<div class="ocean">${water()}<section class="trip-paper">
      <h2>Reef dive · Day ${state.farm.day}</h2>
      <p>${state.farm.owned.includes('restaurant') ? `Tonight’s special · ${dish.name} (+${dishPrice(state.farm.day, dish)} coins)` : 'Sell each catch for 1 coin at night.'}</p>
      <div class="supplies">${state.farm.owned.includes('restaurant') ? dish.needs.map((item) => food(item) + item).join(' + ') : 'Buy a restaurant to cook for tips.'}</div>
      <p>One dive a day. Tap a catch to swim to it. Return before your air runs out or keep only your first catch.</p>
      <p>${state.hasRod ? 'Longer Rod · extra air' : 'Longer Rod adds 6s'} · ${state.hasStall ? 'Stall · bigger bag' : 'Stall adds 1 slot'}</p>
      <button id="cancel-trip">Back</button> <button id="start-trip">Dive · ${ready.until / 1000}s · ${ready.capacity} slots</button>
    </section></div>`;
    find('[data-diver]').setAttribute('transform', 'translate(50 190) scale(1.45)');
    find('[data-guide]').setAttribute('transform', 'translate(590 212) scale(1.05)');
    find('#cancel-trip').onclick = () => dialog.close();
    find('#start-trip').onclick = begin;
    dialog.showModal();
    find('#start-trip').focus();
  }
  function begin() {
    const state = read();
    const now = time();
    dive = startDive(state, now);
    if (!dive) return;
    controls = '';
    commit(saveDive(state, dive));
    dialog.innerHTML = `<div class="ocean">${water()}
      <div class="gauges"><strong id="air"></strong><span>${state.farm.owned.includes('restaurant') ? 'Special · ' + special(state.farm.day).needs.join(' + ') : '1 coin per catch'}</span><span id="bag"></span></div>
      ${sites.map(({ x, y, item }, i) => `<button data-site="${i}" style="left:${x / 6.4}%;top:${y / 4}%">${food(item)}${item}</button>`).join('')}
      <div class="return"><span role="status" id="trip-status">Pick a catch to swim to it.</span><button id="surface"></button></div></div>`;
    buttons('[data-site]').forEach((b, i) => (b.onclick = () => choose(i)));
    find('#surface').onclick = () => choose('boat');
    frame(now, true);
    find('[data-site]').focus({ preventScroll: true });
  }
  function choose(target: number | 'boat') {
    if (!dive) return;
    const now = time();
    dive = swimTo(dive, target, now);
    frame(now, true);
  }
  function label(selector: string, text: string) {
    const el = find(selector);
    if (el.textContent !== text) el.textContent = text;
  }
  function frame(now: number, calm: boolean) {
    if (!dive) return;
    dive = diveAt(dive, now);
    const { result, position, picked, swim, capacity, until } = dive;
    if (result) {
      const state = read();
      const haul = cargo(dive);
      commit(saveDive(state, dive));
      dive = null;
      close(
        (result === 'safe' ? 'Back aboard! ' : 'Rescued! ') +
          (haul.length
            ? (state.farm.owned.includes('restaurant') ? 'Dinner · ' : 'Haul · ') +
              haul.join(', ') +
              (state.farm.sales ? '. End the day to cash in.' : '. Go fishing until night.')
            : 'Try again tomorrow.'),
      );
      return;
    }
    if (picked.length && !read().farm.haul?.length) commit(saveDive(read(), dive));
    const air = until - now;
    const back = travelMs(position, buoy);
    const target = swim?.target;
    const to = typeof target === 'number' ? sites[target] : target === 'boat' ? buoy : null;
    find('[data-route]').setAttribute(
      'd',
      to ? `M${position.x} ${position.y}L${to.x} ${to.y}` : '',
    );
    find('[data-diver]').setAttribute('transform', `translate(${position.x} ${position.y})`);
    find('[data-guide]').setAttribute(
      'transform',
      `translate(${425 + (calm ? 0 : Math.sin(now / 1500) * 35)} 201) scale(.85)`,
    );
    const low = air - back < 3500;
    if (find('#air').dataset.low !== String(low)) find('#air').dataset.low = String(low);
    label('#air', 'Air · ' + Math.ceil(air / 1000) + 's');
    label('#bag', `Bag · ${picked.length}/${capacity}`);
    label('#surface', `${target === 'boat' ? 'Returning' : 'Return'} · ${Math.ceil(back / 1000)}s`);
    const full = picked.length === capacity;
    const key = [picked.length, target, low].join('-');
    if (controls === key) return;
    controls = key;
    const items = cargo(dive).join(', ');
    label(
      '#trip-status',
      target === 'boat'
        ? 'Swimming back…'
        : low
          ? 'Low air! Return now.'
          : full
            ? 'Bag full! Return to the boat.'
            : items || 'Pick a catch to swim to it.',
    );
    buttons('[data-site]').forEach((b, i) => {
      const taken = picked.includes(i);
      if (taken && b === document.activeElement) find('#surface').focus({ preventScroll: true });
      b.hidden = taken;
      b.setAttribute('aria-disabled', String(full || target === 'boat'));
      b.setAttribute('aria-pressed', String(target === i));
    });
    find('#surface').setAttribute('aria-disabled', String(target === 'boat'));
  }
  function dinner() {
    const state = read();
    const { day, eggs } = state.farm;
    const haul = state.farm.haul ?? [];
    if (!eggs && !haul.length) return;
    const guest = special(day);
    dialog.innerHTML = `<section class="trip-paper supper">
      <h2>Reef supper · ${countCoins(state.coins)}</h2>
      <div class="order"><svg viewBox="-32 -80 64 84" aria-hidden="true">${sketch(customer(day), { filter: '' })}</svg>
      <p>${haul.length ? `“${guest.name}, please!”<br>+2 tip for the special` : '“An omelette, please!”'}</p></div>
      <div class="supplies">${haul.map((item) => food(item) + item).join(' · ')}${eggs ? `<svg viewBox="0 0 32 36" aria-hidden="true"><path fill="#ffe697" d="M17 4C27 4 36 34 17 34S8 4 17 4Z"/><path fill="none" stroke="currentColor" stroke-width="2" d="M14 2C24 2 33 32 14 32S5 2 14 2Z"/></svg><span>Eggs · ${eggs}</span>` : ''}</div>
      <div class="recipes">${
        haul.length
          ? ` ${menu.map((dish, i) => `<button data-meal="${i}" aria-disabled="${!dish.needs.every((item) => haul.includes(item))}">${dish.name} · +${dishPrice(day, dish)}<small>${dish.needs.join(' + ')}</small></button>`).join('')}
      <button data-meal="${menu.length}">Broth · +1<small>Uses first item</small></button>`
          : ''
      }
      ${eggs ? `<button id="omelette">Omelette · +${OMELETTE_PRICE}<small>1 egg</small></button>` : ''}</div>
      <p role="status" id="bill">Choose a dish to serve.</p>
      <button id="leave-table">Back home</button></section>`;
    buttons('[data-meal]').forEach(
      (b, i) =>
        (b.onclick = () => {
          const before = read();
          const next = cook(before, i);
          if (next === before) {
            label('#bill', 'You need ' + menu[i]?.needs.join(' and ') + '.');
            return;
          }
          serve(next, menu[i]?.name ?? 'Broth');
        }),
    );
    if (eggs) find('#omelette').onclick = () => serve(useEgg(read(), 'omelette'), 'Omelette');
    function serve(next: GameState, name: string) {
      const before = read();
      if (next === before) return;
      commit(next);
      const receipt = `${name} served! +${countCoins(next.coins - before.coins)}. You have ${next.coins}.`;
      if (!next.farm.haul?.length && !next.farm.eggs) return close(receipt);
      dinner();
      label('#bill', receipt);
    }
    find('#leave-table').onclick = () =>
      close(
        haul.length ? 'Serve the rest before you sleep.' : 'Your eggs will keep until tomorrow.',
      );
    if (!dialog.open) dialog.showModal();
    find('.recipes button:not([aria-disabled=true])').focus();
  }
  dialog.oncancel = (e) => {
    if (dive) {
      e.preventDefault();
      choose('boat');
    } else if (read().farm.haul?.length) {
      e.preventDefault();
      close('Serve the rest before you sleep.');
    }
  };
  return { plan, dinner, frame, open: () => dialog.open };
}
