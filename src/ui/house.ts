import { FISH_NAME } from './view';
import {
  atMirror,
  featherTile,
  finishPlay,
  lockedToy,
  MIRROR,
  nameKitten,
  playTurn,
  canSnuggle,
  startPlay,
  TOYS,
  toys,
  type Play,
  type Toy,
} from '../game/house';
import { feedKitten, kittenFish, changeGear, inScuba, type GameState } from '../game/rules';
import { type YardPoint, YARD_RUN_SPEED, YARD_SPEED } from '../game/yard';
import { bedroom, kittenArt, toyArt } from './house-art';
import { drawKitty } from './homestead';
import './house.css';

const places = {
  bed: { x: 117, y: 229 },
  drawers: { x: 320, y: 184 },
  mirror: MIRROR,
  door: { x: 320, y: 265 },
  kitten: { x: 366, y: 265 },
  tiles: { x: 175, y: 255 },
};
type Place = keyof typeof places;
const directions = new Map<string, Place>([
  ['ArrowLeft', 'bed'],
  ['ArrowRight', 'mirror'],
  ['ArrowUp', 'drawers'],
  ['ArrowDown', 'door'],
]);
const tileNames = ['Left', 'Middle', 'Right'];
const tileX = (i: number) => 241 + 77 * i;

function place(element: SVGGElement, x: number, y: number, roll = 0) {
  const transform = `translate(${x} ${y}) rotate(${roll} 0 -20)`;
  if (element.getAttribute('transform') !== transform) element.setAttribute('transform', transform);
}

export function createHouse(
  game: () => GameState,
  commit: (next: GameState) => void,
  time: () => number,
  leave: () => void,
  sleep: () => void,
) {
  const room = document.querySelector<HTMLDialogElement>('#house')!;
  room.innerHTML = `<div class="room">
    <svg viewBox="0 0 640 400" aria-hidden="true">
      ${bedroom()}
      <g data-bloop></g>
      <g data-kitten></g>
      <g data-toy-art></g>
    </svg>
    <header><p id="friendship"></p><p id="house-news" role="status"></p><button data-break aria-label="Pause and settings">Ⅱ</button></header>
    <button id="back-yard" aria-label="Back to yard"><span>Yard</span></button>
    <div id="tiles">${tileNames.map((name, i) => `<button class="tile" data-tile="${i}" aria-label="${name} tile"></button>`).join('')}</div>
    <footer>
      <form id="meeting">
        <label for="kitten-name">Name your kitten</label>
        <input id="kitten-name" maxlength="20" autocomplete="off" required/>
        <button>Say hello</button>
      </form>
      <div id="furniture" class="choices">
        <button id="feed-kitty">Feed</button><button id="room-bed">Bed</button>
        <button id="drawers">Toy drawers</button>
        <button id="mirror">Walk to mirror</button>
        <button id="wardrobe">Wardrobe</button>
      </div>
      <div id="toy-list" class="choices">
        ${TOYS.map((toy) => `<button id="${toy}">${toys[toy].name}</button>`).join('')}
      </div>
      <button id="pounce">Pounce!</button>
      <button id="cuddle">Cuddle</button>
      <button id="put-away">Back</button>
    </footer>
  </div>`;
  const get = (id: string) => room.querySelector<HTMLElement>('#' + id)!;
  const input = room.querySelector<HTMLInputElement>('#kitten-name')!;
  const meeting = room.querySelector<HTMLFormElement>('#meeting')!;
  const news = room.querySelector('#house-news')!;
  const bloop = room.querySelector<SVGGElement>('[data-bloop]')!;
  const kitten = room.querySelector<SVGGElement>('[data-kitten]')!;
  const prop = room.querySelector<SVGGElement>('[data-toy-art]')!;
  const tiles = [...room.querySelectorAll<HTMLButtonElement>('.tile')];
  const farm = () => game().farm;
  let destination: Place = 'door';
  let from: YardPoint = places.door;
  let started = 0;
  let duration = 0;
  let play: Play | null = null;
  let choosing = false;
  let pose: Toy | 'cuddle' | 'snuggle' | null = null;
  let poseAt = 0;
  let beat = -1;
  let fetchTile: number | null = null;

  function position(now: number) {
    const end = places[destination];
    const t = duration ? Math.max(0, Math.min(1, (now - started) / duration)) : 1;
    return { x: from.x + (end.x - from.x) * t, y: from.y + (end.y - from.y) * t };
  }

  function refresh(message: string) {
    const { kitten: k, remainingMs, sales } = farm();
    const busy = choosing || !!play;
    const near = !duration && atMirror(position(time()));
    room.querySelector('#friendship')!.textContent = k.name
      ? `${k.name} · ♥ ${k.hearts}`
      : 'A little kitten!';
    const fish = kittenFish(game().basket);
    const hungry = !!k.name && !k.fed && !remainingMs;
    const feed = get('feed-kitty');
    feed.textContent = k.fed ? 'Fed ✓' : fish ? 'Feed · ' + FISH_NAME[fish] : 'Feed · 1 fish';
    feed.setAttribute('aria-disabled', String(k.fed || !fish));
    news.textContent = message;
    meeting.hidden = !!k.name;
    get('furniture').hidden = !k.name || busy;
    get('room-bed').textContent = remainingMs
      ? 'End day'
      : hungry
        ? 'Sleep hungry · −5 ♥'
        : 'Sleep till dawn';
    get('room-bed').setAttribute('aria-disabled', String(!!remainingMs && !sales));
    get('mirror').hidden = near;
    get('wardrobe').hidden = !near;
    get('wardrobe').setAttribute('aria-disabled', String(!game().seaRod || !remainingMs));
    get('wardrobe').setAttribute('aria-pressed', String(inScuba(game())));
    get('wardrobe').textContent = inScuba(game()) ? 'Wardrobe · on' : 'Wardrobe';
    get('toy-list').hidden = !choosing;
    for (const toy of TOYS) {
      get(toy).setAttribute('aria-disabled', String(!!lockedToy(game(), toy)));
      get(toy).textContent = toys[toy].name + (k.played.includes(toy) ? ' ✓' : '');
    }
    get('pounce').hidden = play?.toy !== 'wand';
    get('cuddle').hidden = !k.name;
    get('put-away').hidden = !busy;
    get('tiles').hidden = !play || play.toy === 'wand';
    for (const [i, b] of tiles.entries()) {
      const yarn = play?.toy === 'yarn' && play.tile === i;
      const mark = play && play.toy !== 'wand' && play.target === i;
      const star = mark && play?.toy === 'plush';
      b.dataset.mark = String(!!mark);
      b.dataset.star = String(!!star);
      b.textContent = star ? '★' : '';
      b.setAttribute(
        'aria-label',
        tileNames[i] + ' tile' + (star ? ', star' : mark ? ', kitten' : yarn ? ', yarn' : ''),
      );
    }
    const nextPose = pose ?? (hungry && !busy ? 'sad' : 'stand');
    if (kitten.dataset.pose !== nextPose) {
      kitten.dataset.pose = nextPose;
      kitten.innerHTML = kittenArt(pose === 'plush', nextPose === 'sad');
    }
    const toy = play?.toy ?? (fetchTile !== null ? 'plush' : '');
    if (prop.dataset.toy !== toy) {
      prop.dataset.toy = toy;
      prop.innerHTML = toy ? toyArt(toy) : '';
    }
    if (room.open && !room.querySelector(':focus:not([hidden])')?.getClientRects().length)
      room.focus();
  }

  function stopPlay() {
    play = null;
    choosing = false;
    pose = null;
    fetchTile = null;
    beat = -1;
  }

  let pending: (() => void) | undefined;
  function approach(to: Place, act: () => void) {
    if (!duration && destination === to) return act();
    move(to, true);
    pending = act;
  }
  function move(to: Place, run = false) {
    pending = undefined;
    const now = time();
    from = position(now);
    started = now;
    destination = to;
    const { x, y } = places[to];
    duration = (Math.hypot(x - from.x, y - from.y) * 1000) / (run ? YARD_RUN_SPEED : YARD_SPEED);
    stopPlay();
    room.focus();
    refresh('Walking to the ' + to + '…');
  }

  function showToys() {
    stopPlay();
    choosing = true;
    refresh('Pick a toy. Each one earns a heart once a day.');
    get('yarn').focus();
  }

  function turn(tile: number) {
    if (!play) return;
    const { toy } = play;
    const next = playTurn(play, tile, time(), Math.random);
    if (next === play) {
      news.textContent =
        toy === 'yarn'
          ? 'Move the yarn to an empty tile!'
          : toy === 'plush'
            ? 'Aim for the star!'
            : 'Try the middle beat!';
      return;
    }
    play = next;
    if (next?.toy === 'yarn') return refresh(`${next.dodges} of 3! Move to the empty tile.`);
    if (toy === 'plush') fetchTile = tile;
    const before = farm().kitten;
    const after = finishPlay(before, toy);
    if (after !== before) commit({ ...game(), farm: { ...farm(), kitten: after } });
    pose = after.hearts >= toys[toy].hearts ? toy : null;
    poseAt = time();
    const trick = pose
      ? toys[toy].trick + '!'
      : toys[toy].trick + ' at ' + toys[toy].hearts + ' hearts.';
    refresh((after !== before ? '+1 heart! ' : 'Well played! ') + trick);
    room.focus();
  }

  for (const toy of TOYS)
    get(toy).onclick = () => {
      const round = startPlay(game(), toy, time(), Math.random);
      if (!round) return refresh(lockedToy(game(), toy));
      choosing = false;
      play = round;
      beat = -1;
      refresh(
        toy === 'yarn'
          ? 'Dodge three pounces. Move the yarn to an empty tile.'
          : toy === 'plush'
            ? 'Throw the plush to the star for fetch!'
            : 'Pounce on the middle beat!',
      );
      (toy === 'wand' ? get('pounce') : tiles[0]!).focus();
    };
  tiles.forEach((b, i) => (b.onclick = () => turn(i)));
  get('pounce').onclick = () => turn(1);
  get('put-away').onclick = () => {
    if (play) return showToys();
    stopPlay();
    refresh('Arrows walk to things. Space uses them.');
    get('drawers').focus();
  };
  get('cuddle').onclick = () =>
    approach('tiles', () => {
      stopPlay();
      pose = 'cuddle';
      refresh(farm().kitten.name + ' curls up in your paws. Purrr!');
    });
  get('drawers').onclick = () => approach('tiles', showToys);
  get('mirror').onclick = () => move('mirror');
  get('wardrobe').onclick = () => {
    const before = game();
    const next = changeGear(before, position(time()));
    if (next === before)
      return refresh(
        !atMirror(position(time()))
          ? 'Walk to the mirror first.'
          : !before.seaRod
            ? 'Buy the Abyssal Coil at the pier first.'
            : 'Change gear in daylight.',
      );
    commit(next);
    refresh(
      inScuba(next)
        ? 'Scuba gear on! Walk to the pier to dive.'
        : 'Scuba gear off. Back to the deep spot.',
    );
  };

  get('feed-kitty').onclick = () => {
    if (farm().kitten.fed) return refresh('Already fed today.');
    if (!kittenFish(game().basket))
      return refresh('Keep one fish in the bucket for ' + farm().kitten.name + '.');
    approach('kitten', () => {
      const next = feedKitten(game());
      if (next === game()) return;
      commit(next);
      refresh(next.farm.kitten.name + ' ate a fish. Purrr!');
    });
  };
  get('room-bed').onclick = () =>
    approach('bed', () => {
      if (farm().remainingMs && !farm().sales) return refresh('Sell a fish before ending the day.');
      if (!farm().remainingMs && canSnuggle(farm().kitten) && pose !== 'snuggle') {
        stopPlay();
        pose = 'snuggle';
        refresh('Bedtime snuggles with ' + farm().kitten.name + '! Press Sleep till dawn to rest.');
        return;
      }
      room.close();
      sleep();
    });
  function exit() {
    approach('door', () => {
      room.close();
      leave();
    });
  }
  get('back-yard').onclick = exit;
  // A browser can close the top dialog on a second Escape, even over a toy.
  room.onclose = () => {
    if (!room.open && farm().insideHouse) leave();
  };
  room.oncancel = (e) => {
    e.preventDefault();
    if (play || choosing) get('put-away').click();
    else exit();
  };
  meeting.onsubmit = (e) => {
    e.preventDefault();
    const k = nameKitten(farm().kitten, input.value);
    if (!k.name) {
      input.focus();
      return refresh('Pick a name with more than just spaces.');
    }
    commit({ ...game(), farm: { ...farm(), kitten: k } });
    refresh('Hello, ' + k.name + '! Try the toy drawers.');
    room.focus();
  };
  room.onkeydown = (e) => {
    if (e.target === input || e.ctrlKey || e.metaKey || e.altKey || !farm().kitten.name) return;
    if (e.repeat && (e.key === ' ' || e.key === 'Enter')) return e.preventDefault();
    if (play || choosing) return;
    const to = directions.get(e.key);
    if (to) {
      e.preventDefault();
      if (!e.repeat) move(to, e.shiftKey);
    } else if (e.key === ' ' && e.target === room) {
      e.preventDefault();
      if (duration) return;
      get(
        {
          bed: 'room-bed',
          drawers: 'drawers',
          mirror: 'wardrobe',
          door: 'back-yard',
          kitten: 'feed-kitty',
          tiles: 'drawers',
        }[destination],
      ).click();
    }
  };

  return {
    room,
    open() {
      stopPlay();
      pending = undefined;
      destination = 'door';
      from = places.door;
      duration = 0;
      input.value = '';
      refresh(
        farm().kitten.name
          ? !farm().kitten.fed
            ? 'Keep one fish for ' +
              farm().kitten.name +
              ' today. Hungry kittens skip snuggles and lose 5 hearts.'
            : 'Arrows walk to things. Space uses them.'
          : 'What shall we call our new friend?',
      );
      room.showModal();
      (farm().kitten.name ? room : input).focus();
    },
    frame(now: number, calm: boolean) {
      const at = position(now);
      if (duration && now >= started + duration) {
        duration = 0;
        const action = pending;
        pending = undefined;
        if (action) action();
        else
          refresh(
            'Space: ' +
              {
                bed: 'use the bed',
                drawers: 'pick a toy',
                mirror: 'open the wardrobe',
                door: 'back to the yard',
                kitten: 'feed the kitten',
                tiles: 'pick a toy',
              }[destination],
          );
      }
      if (play?.toy === 'wand') {
        const tile = featherTile(play, now);
        if (tile !== beat) {
          beat = tile;
          news.textContent =
            beat === 1 ? 'Middle · Pounce now!' : tileNames[beat] + ' · Wait for the middle…';
        }
      }
      const x = at.x;
      const y = at.y;
      drawKitty(bloop, {
        x,
        y,
        step: duration ? (Math.floor(now / 160) % 2 ? 1 : 2) : 0,
        blink: pose === 'snuggle' || now % 4000 < 180,
        facing: 1,
        size: 1,
        t: now / 1000,
        scuba: inScuba(game()),
      });
      // Throw the plush onto the chosen tile and let the kitten carry it back.
      // The reward was already saved on the throw, so this can be interrupted.
      if (fetchTile !== null) {
        const t = calm ? 1 : Math.min(1, (now - poseAt) / 1100);
        const out = Math.min(1, t * 2);
        const back = Math.max(0, t * 2 - 1);
        const goal = tileX(fetchTile);
        const kittenX = 465 + (goal - 465) * out + (x + 40 - goal) * back;
        place(kitten, kittenX, 243);
        place(prop, 199 + (goal - 199) * out + (x + 40 - goal) * back, 232 - 180 * out * (1 - out));
        if (t < 1) return;
        fetchTile = null;
        prop.innerHTML = '';
        prop.dataset.toy = '';
      }
      const target = play?.toy === 'yarn' ? tileX(play.target) : play ? 465 : 407;
      const kx =
        pose === 'wand'
          ? x + 16
          : pose === 'cuddle' || pose === 'snuggle'
            ? x + 8
            : pose
              ? x + 40
              : target;
      const ky =
        pose === 'wand'
          ? y - 44
          : pose === 'snuggle' || pose === 'cuddle'
            ? y - 8
            : play || pose
              ? 243
              : 265;
      const roll = pose === 'yarn' ? (calm ? 90 : Math.min(1, (now - poseAt) / 900) * 360) : 0;
      place(kitten, kx, ky, roll);
      if (play) {
        const tile = play.toy === 'wand' ? beat : play.toy === 'plush' ? -1 : play.tile;
        place(prop, tile < 0 ? 199 : tileX(tile), 219);
      }
    },
  };
}
