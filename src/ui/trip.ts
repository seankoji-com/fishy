import './trip.css';

import {
  buoy,
  inReach,
  scoop,
  steerDive,
  cargo,
  dishPrice,
  saveDive,
  diveAt,
  sites,
  special,
  startDive,
  swimTo,
  sprint,
  swimMs,
  type Dive,
  urchinReward,
} from '../game/dive';
import type { GameState } from '../game/rules';
import { cat, sketch } from './art';
import { petArt } from './homestead';

import { prawn } from './hannah';
const drawings = {
  urchin:
    '<path fill="#804f97" d="M-14 -5L-22 -13L-9 -10L-11 -19L-4 -13L0 -20L4 -11L12 -18L11 -8L19 -12L15 -3L23 0L14 4L19 12L10 10L9 18L3 12L-3 19L-6 12L-15 16L-13 8L-22 6L-14 2L-23 -3Z"/><path stroke="#cc98de" d="M-9 -4L-4 -1M0 -8L1 -4M9 -3L5 2M-6 6L0 4"/>',
  kelp: '<path fill="#8beaa4" d="M0 16Q-25 -6 -14 -11L-3 4Q-9 -23 1 -19Q7 -17 3 5Q19 -19 16 -5L4 16Z"/>',
  scallop:
    '<path fill="#ff9fb8" d="M-7 14Q-25 -4 -15 -9Q-12 -15 -7 -13Q0 -23 7 -13Q14 -15 16 -9Q24 -4 7 14Z"/><path d="M-11 -7L-3 9M0 -11V9M11 -7L3 9"/>',
  prawn: sketch(prawn, { filter: '' }),
};
function food(item: keyof typeof drawings) {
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
  ${[10, 190, 480, 610]
    .map(
      (x, i) => `<g transform="translate(${x} ${i % 2 ? 331 : 310})">
 <path fill="#82b3be" d="M-36 7Q-26 -15 -12 -9Q1 -29 14 -7Q28 -10 32 8Z"/>
 <path stroke="#358d82" stroke-width="5" d="M-9 -5Q-23 -24 -15 -44M-10 -13Q-32 -16 -32 -31M-13 -25Q0 -34 -4 -49"/>
 <path fill="#ff978c" d="M6 1L1 -22Q6 -27 11 -23L14 -8L17 -29Q24 -35 28 -28L20 1Z"/>
 <path d="M2 -22Q6 -18 11 -23M17 -29Q22 -24 28 -28"/>
 </g>`,
    )
    .join('')}
 ${sites
   .map(
     ({ x, y, item }) => `<g transform="translate(${x} ${y + 17})">
 ${item === 'prawn' ? '' : `<path fill="#86b9c6" d="M-35 2Q-24 -9 -11 -5Q1 -13 15 -5Q26 -8 32 2Q1 9 -35 2Z"/>`}
 <path d="M-26 -24a3 3 0 1 0 .1 0m5 -11a2 2 0 1 0 .1 0" stroke="#fff" stroke-width="1.5"/></g>`,
   )
   .join('')}
  <g transform="translate(535 305) rotate(19)" stroke-width="3">
<path d="M0 -29V5M-23 -8Q0 22 23 -8" stroke-width="7"/><path fill="#393042" d="M-28 -17L-13 -9L-26 -3ZM29 -17L15 -9L26 -3Z"/><path stroke="#55bca5" d="M-24 -10l4 2M19 -8l5 -3"/>
${Array.from({ length: 6 }, (_, i) => `<ellipse cx="${i * i * 0.6}" cy="${-32 - 7 * i}" rx="4" ry="6"/>`).join('')}</g>
<g data-shoal transform="translate(108 186)">${[0, 1, 2, 3, 4].map((i) => `<g transform="translate(${-i * 12} ${[0, -12, 10, -5, 14][i]}) scale(.42)">${drawings.prawn}</g>`).join('')}</g>
<g data-guide>${petArt('whiskerfin')}</g>
  <path data-route stroke-dasharray="3 7"/>
  <g data-diver>
  ${sketch(cat('stand'), { at: 'translate(0 25) scale(.39)', scale: 0.39, stroke: 1.6, filter: '' })}
  <rect x="-12" y="-18" width="24" height="11" rx="5" fill="#80dbff" fill-opacity=".45"/>
  <path d="M10 -10Q18 -7 16 -26" stroke-width="3"/>
  <g data-hoop>
  <path d="M9 4L29 3" stroke-width="4"/>
  <path fill="#d6ffff" fill-opacity=".55" d="M25 -4Q20 22 40 24Q57 21 51 -4Z"/>
  <path stroke-width="1" d="M26 0L46 20M34 0L51 17M45 0L27 18M51 6L35 23"/>
  <ellipse cx="38" cy="-3" rx="15" ry="6" fill="none" stroke-width="3"/>
  <g data-caught></g></g>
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
  let reduced = true;
  let scoopedAt = -Infinity;
  let controls = '';
  const buttons = (selector: string) => dialog.querySelectorAll<HTMLElement>(selector);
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
      <p>One dive a day. Arrows to swim, Space or Net to scoop. Sprint doubles speed for 2s or the trip back. Bring an urchin back for 2 coins. No air? Lose everything!</p>
      <p>${state.hasRod ? 'Longer Rod · extra air' : 'Longer Rod adds 6s'} · ${state.hasStall ? 'Stall · two sprints' : 'Stall adds a sprint'}</p>
      <button id="cancel-trip">Back</button> <button id="start-trip">Dive · ${ready.until / 1000}s · ${ready.capacity} slots</button>
    </section></div>`;
    find('[data-diver]').setAttribute('transform', 'translate(50 190) scale(1.45)');
    find('[data-guide]').setAttribute('transform', 'translate(590 212) scale(1.05)');
    find('#cancel-trip').onclick = () => dialog.close();
    find('#start-trip').onclick = begin;
    dialog.showModal();
    find('#start-trip').focus();
  }
  const arrows: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    ArrowRight: [1, 0],
  };
  const held = new Map<string, string>();
  function steer() {
    if (!dive) return;
    let x = 0,
      y = 0;
    for (const key of new Set(held.values())) {
      const [dx, dy] = arrows[key]!;
      x += dx;
      y += dy;
    }
    dive = steerDive(dive, Math.sign(x), Math.sign(y), time());
  }
  function release(id: string) {
    if (held.delete(id)) steer();
  }
  function stop() {
    held.clear();
    steer();
  }
  window.addEventListener('blur', stop);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
  });
  document.addEventListener('keyup', (e) => release(e.key));
  for (const type of ['pointerup', 'pointercancel'] as const)
    window.addEventListener(type, (event) => release(String(event.pointerId)));
  function begin() {
    held.clear();
    const state = read();
    const now = time();
    dive = startDive(state, now);
    if (!dive) return;
    controls = '';
    scoopedAt = -Infinity;
    commit(saveDive(state, dive));
    dialog.innerHTML = `<div class="ocean">${water()}
      <div class="gauges"><strong id="air"></strong><span role="status" id="trip-status"></span><span id="dive-bag"></span><button data-break aria-label="Pause dive">Ⅱ</button></div>
      ${sites.map(({ x, y, item }, i) => `<span data-site="${i}" aria-hidden="true" style="left:${x / 6.4}%;top:${y / 4}%">${food(item)}</span>`).join('')}
      <div class="return"><div class="swim-keys">${Object.keys(arrows)
        .map(
          (key, i) =>
            `<button data-swim="${key}" aria-label="Swim ${key.slice(5)}">${'←↑↓→'[i]}</button>`,
        )
        .join(
          '',
        )}</div><button id="net">Net</button><button id="sprint">Sprint</button><button id="surface"></button></div></div>`;
    buttons('[data-swim]').forEach((b) => {
      b.onpointerdown = (e) => {
        if (e.button !== 0) return;
        try {
          b.setPointerCapture(e.pointerId);
        } catch {
          // The window still receives releases outside the arrow.
        }
        held.set(String(e.pointerId), b.dataset.swim!);
        steer();
      };
      b.oncontextmenu = (e) => e.preventDefault();
      b.onpointerup =
        b.onpointercancel =
        b.onlostpointercapture =
          (e) => release(String(e.pointerId));
    });
    find('#net').onclick = useNet;
    find('#sprint').onclick = () => {
      if (!dive) return;
      const now = time();
      dive = sprint(dive, now);
      frame(now, reduced);
    };
    find('#surface').onclick = () => returnToBoat();
    frame(now, reduced);
    find('#net').focus({ preventScroll: true });
  }
  function useNet() {
    if (!dive) return;
    const now = time();
    const before = dive.picked.length;
    dive = scoop(dive, now);
    if (dive.picked.length > before) {
      scoopedAt = now;
      find('[data-caught]').innerHTML =
        `<g transform="translate(38 8) scale(.55)">${drawings[sites[dive.picked[before]!]!.item]}</g>`;
    }
    frame(now, reduced);
  }
  dialog.onkeydown = (e) => {
    if (!dive || e.altKey || e.ctrlKey || e.metaKey) return;
    if (arrows[e.key]) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) {
        find('#net').focus({ preventScroll: true });
        held.set(e.key, e.key);
        steer();
      }
      return;
    }
    if (e.key !== ' ' && e.key !== 'Enter') return;
    if (e.target instanceof HTMLButtonElement) {
      const key = e.target.dataset.swim;
      if (!key) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) {
        held.set(e.key, key);
        steer();
      }
      return;
    }
    if (e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) useNet();
  };
  function returnToBoat() {
    if (!dive) return;
    const now = time();
    dive = swimTo(dive, 'boat', now);
    frame(now, reduced);
  }
  function label(selector: string, text: string) {
    const el = find(selector);
    if (el.textContent !== text) el.textContent = text;
  }
  function frame(now: number, calm: boolean) {
    if (!dive) return;
    reduced = calm;
    dive = diveAt(dive, now);
    const { result, position, picked, swim, capacity, until } = dive;
    if (result) {
      const state = read();
      const haul = cargo(dive);
      const reward = urchinReward(dive);
      commit(saveDive(state, dive));
      dive = null;
      close(
        (result === 'safe' ? 'Back aboard! ' : 'Rescued! You dropped everything. ') +
          (reward ? 'Sea urchin +2 coins! ' : '') +
          (haul.length
            ? (state.farm.owned.includes('restaurant') ? 'Dinner · ' : 'Haul · ') +
              haul.join(', ') +
              (state.farm.sales ? '. End the day to cash in.' : '. Go fishing until night.')
            : reward
              ? ''
              : 'Try again tomorrow.'),
      );
      return;
    }

    const air = until - now;
    const back = swim?.target === 'boat' ? swim.end - now : swimMs(dive, buoy, now);
    label('#sprint', 'Sprint ×' + dive.sprints);
    find('#sprint').setAttribute(
      'aria-disabled',
      String((!swim && !dive.steering) || swim?.boosted || !dive.sprints || now < dive.boostUntil),
    );
    const reach = inReach(dive);
    for (const [i, button] of buttons('[data-site]').entries()) {
      if (picked.includes(i)) continue;
      const art = button.querySelector('svg')!;
      const phase = now / 800 + 3 * i;
      const drift = calm ? 0 : Math.sin(phase);
      const item = sites[i]!.item;
      art.style.transform =
        item === 'kelp'
          ? `rotate(${drift * 7}deg)`
          : item === 'prawn'
            ? `translateY(${drift * 9}%) rotate(${drift * 6}deg)`
            : '';
    }
    find('#net').setAttribute('aria-disabled', String(reach < 0));
    const swing = Math.min(1, (now - scoopedAt) / 450);
    find('[data-hoop]').setAttribute(
      'transform',
      `rotate(${calm ? 0 : -55 * Math.sin(Math.PI * swing)} 9 4)`,
    );
    find('[data-caught]').setAttribute('visibility', swing < 1 ? 'visible' : 'hidden');
    const target = swim?.target;
    const to = target === 'boat' ? buoy : null;
    find('[data-route]').setAttribute(
      'd',
      to ? `M${position.x} ${position.y}L${to.x} ${to.y}` : '',
    );
    const tilt =
      reach >= 0 || calm
        ? 0
        : (to ? Math.sign(to.x - position.x) : (dive.steering?.dx ?? 0)) *
          (swim?.boosted || now < dive.boostUntil ? 38 : 18);
    find('[data-diver]').setAttribute(
      'transform',
      `translate(${position.x} ${position.y}) rotate(${tilt})`,
    );
    find('[data-guide]').setAttribute(
      'transform',
      `translate(${425 + (calm ? 0 : Math.sin(now / 1500) * 35)} 201) scale(.85)`,
    );
    const shoalTime = calm ? 0 : Math.floor(now / 100) / 10;
    find('[data-shoal]').setAttribute(
      'transform',
      `translate(${-14 + ((shoalTime * 29 + 122) % 730)} ${182 + 16 * Math.sin(shoalTime * 1.5)})`,
    );
    const low = air - back < 3500;
    if (find('#air').dataset.low !== String(low)) find('#air').dataset.low = String(low);
    label('#air', 'Air · ' + Math.ceil(air / 1000) + 's');
    label('#dive-bag', `Bag · ${picked.length}/${capacity}`);
    label('#surface', `${target === 'boat' ? 'Returning' : 'Return'} · ${Math.ceil(back / 1000)}s`);
    const full = picked.length === capacity;
    const key = [reach, picked.length, target, low, air < back, dive.sprints].join('-');
    if (controls === key) return;
    controls = key;
    label(
      '#trip-status',
      target === 'boat'
        ? air < back
          ? dive.sprints && !swim?.boosted
            ? 'Sprint now!'
            : 'Out of reach!'
          : 'Swimming back…'
        : low
          ? reach >= 0
            ? 'Space · Net! Low air!'
            : 'Low air! Return now.'
          : full
            ? 'Bag full! Return to the boat.'
            : reach >= 0
              ? 'Space · Scoop ' + sites[reach]!.item
              : 'Arrows · Swim',
    );
    buttons('[data-site]').forEach((b, i) => {
      const taken = picked.includes(i);
      b.hidden = taken;
      b.dataset.near = String(i === reach);
    });
    find('#surface').setAttribute('aria-disabled', String(target === 'boat'));
  }
  dialog.oncancel = (e) => {
    if (dive) {
      e.preventDefault();
      returnToBoat();
    }
  };
  return { plan, frame, stop, open: () => dialog.open };
}
