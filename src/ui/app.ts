/**
 * The page around the scene: coins, hint, tension meter, the one main button
 * (Cast, Hook, Hold to reel), the dock and the shop. `update` is safe to call
 * every frame; it only touches the DOM where something has changed.
 */
import type { Hint } from '../game/hints';
import {
  PURCHASE_COST,
  STALL_ORDER,
  basketCount,
  basketValue,
  canBuy,
  canFillOrder,
  owns,
  shownAction,
  type ActionKind,
  type FishId,
  type GameState,
  type PurchaseId,
  type ShownAction,
  type SpotId,
} from '../game/rules';
import { buttonfish, coin, icon, minnow, rodIcon, stallIcon } from './art';
import { createPresses } from './presses';
import { createScene } from './scene';
import {
  TENSION_WARNING,
  approachProgress,
  countCoins,
  countFish,
  describeBasket,
  describeBests,
  fightView,
  sceneView,
  type SceneView,
} from './view';

export interface AppHandlers {
  /** A press on the main button began while it showed `shown`. */
  action(shown: ShownAction): void;
  /** The last press that began on "Hold to reel" ended. */
  release(): void;
  sell(): void;
  order(): void;
  buy(item: PurchaseId): void;
  spot(id: SpotId): void;
  reset(): void;
}

export interface App {
  /** `notice` is a short message that replaces the hint while it is set. */
  update(state: GameState, now: number, hint: Hint, notice: string | null): void;
  /** End every press on the main button, for when the page loses the player. */
  letGo(): void;
  /** Show "+6" by the purse. */
  showGain(amount: number): void;
  /** Tell screen reader users what just happened, when they are next free. */
  announce(message: string): void;
  /**
   * Tell screen reader users something that cannot wait: a bite, a pull.
   * An empty message clears it, so the same words can be said again later.
   */
  alert(message: string): void;
  /** Bring the dock back into view, for when the player was down in the shop. */
  showScene(): void;
}

const NBSP = String.fromCharCode(160);

const ACTION_LABEL: Readonly<Record<ActionKind, string>> = {
  cast: 'Cast',
  hook: 'Hook!',
  reel: 'Hold to reel',
};

function describeScene(view: SceneView): string {
  switch (view.line) {
    case 'waiting':
    case 'nibble':
      return `The cat is fishing at the ${view.spot} spot.`;
    case 'biting':
      return 'The bobber goes right under. A fish is biting!';
    case 'fighting':
      return view.pose === 'strain'
        ? 'A fish is on the line and it is pulling hard.'
        : 'A fish is on the line. The cat reels it in.';
    case 'snapped':
      return 'The line has snapped.';
    case 'none':
      return view.pose === 'caught'
        ? `The cat holds up a ${view.held === 'buttonfish' ? 'Buttonfish' : 'minnow'}, ${view.heldCm} centimetres long.`
        : 'A cat stands on a dock by the water with a fishing rod.';
  }
}

const ITEM_NAME: Readonly<Record<PurchaseId, string>> = {
  stall: 'Fish Stall',
  rod: 'Longer Rod',
};

const FISH_VIEWBOX: Readonly<Record<FishId, string>> = {
  minnow: '-29 -12 51 24',
  buttonfish: '-47 -30 92 73',
};

function fishIcon(id: FishId, className = 'icon'): string {
  return icon(id === 'minnow' ? minnow() : buttonfish(), FISH_VIEWBOX[id], className);
}

function need<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Fishy: missing ${selector}`);
  return element;
}

export function createApp(root: Document, handlers: AppHandlers): App {
  const sceneArt = need<SVGSVGElement>(root, '#scene');
  const scene = createScene(sceneArt);
  const coins = need<HTMLElement>(root, '#coins');
  const coinsUnit = need<HTMLElement>(root, '#coins-unit');
  const gain = need<HTMLElement>(root, '#gain');
  const hint = need<HTMLElement>(root, '#hint');
  const meter = need<HTMLElement>(root, '#meter');
  const marker = need<HTMLElement>(root, '#meter-marker');
  const fill = need<HTMLElement>(root, '#meter-fill');
  const bests = need<HTMLElement>(root, '#bests');
  const action = need<HTMLButtonElement>(root, '#action');
  const basket = need<HTMLElement>(root, '#basket');
  const sell = need<HTMLButtonElement>(root, '#sell');
  const sellDetail = need<HTMLElement>(root, '#sell-detail');
  const order = need<HTMLButtonElement>(root, '#order');
  const orderDetail = need<HTMLElement>(root, '#order-detail');
  const status = need<HTMLElement>(root, '#status');
  const urgent = need<HTMLElement>(root, '#alert');
  const reset = need<HTMLButtonElement>(root, '#reset');
  const confirm = need<HTMLElement>(root, '#reset-confirm');
  const resetYes = need<HTMLButtonElement>(root, '#reset-yes');
  const resetNo = need<HTMLButtonElement>(root, '#reset-no');
  const spots: Readonly<Record<SpotId, { button: HTMLButtonElement; label: HTMLElement }>> = {
    near: {
      button: need<HTMLButtonElement>(root, '#spot-near'),
      label: need<HTMLElement>(root, '#spot-near-label'),
    },
    deep: {
      button: need<HTMLButtonElement>(root, '#spot-deep'),
      label: need<HTMLElement>(root, '#spot-deep-label'),
    },
  };
  const items: Readonly<
    Record<PurchaseId, { card: HTMLElement; button: HTMLButtonElement; owned: HTMLElement }>
  > = {
    stall: {
      card: need<HTMLElement>(root, '#item-stall'),
      button: need<HTMLButtonElement>(root, '#buy-stall'),
      owned: need<HTMLElement>(root, '#owned-stall'),
    },
    rod: {
      card: need<HTMLElement>(root, '#item-rod'),
      button: need<HTMLButtonElement>(root, '#buy-rod'),
      owned: need<HTMLElement>(root, '#owned-rod'),
    },
  };

  need<HTMLElement>(root, '#purse-icon').innerHTML = icon(coin(), '-12 -12 26 26');
  need<HTMLElement>(root, '#icon-stall').innerHTML = icon(stallIcon(), '-24 -22 50 46');
  need<HTMLElement>(root, '#icon-rod').innerHTML = icon(rodIcon(), '-24 -22 50 46');

  // Remember what was last written, so a frame that changes nothing costs
  // nothing.
  const written = new Map<string, string>();
  function changed(key: string, value: string): boolean {
    if (written.get(key) === value) return false;
    written.set(key, value);
    return true;
  }
  function setText(key: string, element: Element, value: string): void {
    if (changed(key, value)) element.textContent = value;
  }
  function setHtml(key: string, element: Element, value: string): void {
    if (changed(key, value)) element.innerHTML = value;
  }
  function setAttr(key: string, element: Element, name: string, value: string): void {
    if (changed(`${key}@${name}`, value)) element.setAttribute(name, value);
  }
  function setDisabled(key: string, element: Element, disabled: boolean): void {
    setAttr(key, element, 'aria-disabled', String(disabled));
  }

  // A press acts the moment it begins, on what the button showed at that
  // moment: `shown` is what the last frame drew. Hooking is a matter of
  // timing and reeling is a hold, so neither can wait for the finger to come
  // back up the way a click does.
  //
  // Each press is its own source: one per pointer (a mouse, each finger) and
  // one per key. `presses` remembers which of them began on "Hold to reel".
  // Only those reel, and only until they end, so presses that overlap cannot
  // swap what they do.
  let shown: ShownAction = { kind: 'cast', ready: false };
  const presses = createPresses();

  function down(source: string): void {
    const began = shown;
    const wasReeling = presses.reeling();
    const reels = presses.begin(source, began);
    handlers.action(began);
    // A source that began again on something else has stopped reeling.
    if (wasReeling && !reels && !presses.reeling()) handlers.release();
  }

  function up(source: string): void {
    if (presses.end(source)) handlers.release();
  }

  function letGo(matches: (source: string) => boolean = () => true): void {
    if (presses.endWhere(matches)) handlers.release();
  }

  const isKey = (source: string): boolean => source.startsWith('key:');

  action.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    // Keep the press if the finger slides off the button: a hold ends when
    // the finger lifts, not when it wanders.
    try {
      action.setPointerCapture(event.pointerId);
    } catch {
      // The pointer is already gone. The press still counts.
    }
    down(`pointer:${event.pointerId}`);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    action.addEventListener(type, (event) => up(`pointer:${event.pointerId}`));
  }
  // A long press must reel, not open a menu.
  action.addEventListener('contextmenu', (event) => event.preventDefault());

  // The keyboard. Space and Enter press the main button when it has the
  // focus, and when no control has it. With the focus on another control the
  // key belongs to that control.
  function ownsKey(event: KeyboardEvent): boolean {
    if (event.key !== ' ' && event.key !== 'Enter') return false;
    const target = event.target instanceof Element ? event.target : null;
    const control = target?.closest('button, a, input, select, textarea, [tabindex]') ?? null;
    return control === null || control === action;
  }
  /** When the keyboard last pressed the main button, to tell its click from others. */
  let keyStamp = Number.NEGATIVE_INFINITY;
  root.addEventListener('keydown', (event) => {
    if (!ownsKey(event)) {
      // Holding a key down on another button must not press it over and over.
      const onButton = event.target instanceof Element && event.target.closest('button');
      if (event.repeat && onButton && (event.key === ' ' || event.key === 'Enter')) {
        event.preventDefault();
      }
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    // The press is handled here, so the browser must not also click the
    // button or scroll the page.
    event.preventDefault();
    keyStamp = event.timeStamp;
    // A key held down repeats. The press began once.
    if (event.repeat) return;
    down(`key:${event.code}`);
  });
  root.addEventListener('keyup', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    if (ownsKey(event)) {
      event.preventDefault();
      keyStamp = event.timeStamp;
    }
    // Wherever the focus is by now, the key is up: its press is over.
    up(`key:${event.code}`);
  });
  // Moving the focus away ends a keyboard press. A pointer press carries on.
  action.addEventListener('blur', () => letGo(isKey));
  // When the window loses the player no key-up or pointer-up may ever come.
  window.addEventListener('blur', () => letGo());

  /** How long after a key event a click is taken to be that key's click. */
  const KEY_CLICK_MS = 100;
  action.addEventListener('click', (event) => {
    // `detail` counts mouse clicks and taps. Their press was handled when the
    // pointer went down.
    if (event.detail > 0) return;
    // A click the keyboard made in spite of `preventDefault` is not a press.
    if (event.timeStamp - keyStamp < KEY_CLICK_MS) return;
    // What is left is a click with no press behind it: assistive technology,
    // or a script. It cannot hold, so on "Hold to reel" one click starts
    // reeling and the next one stops.
    if (presses.has('click')) up('click');
    else down('click');
  });

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  sell.addEventListener('click', () => handlers.sell());
  order.addEventListener('click', () => handlers.order());
  items.stall.button.addEventListener('click', () => handlers.buy('stall'));
  items.rod.button.addEventListener('click', () => handlers.buy('rod'));
  spots.near.button.addEventListener('click', () => handlers.spot('near'));
  spots.deep.button.addEventListener('click', () => handlers.spot('deep'));

  function showScene(): void {
    if (sceneArt.getBoundingClientRect().top >= 0) return;
    window.scrollTo({ top: 0, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  }

  function closeConfirm(): void {
    confirm.hidden = true;
    reset.hidden = false;
    reset.focus();
  }
  reset.addEventListener('click', () => {
    confirm.hidden = false;
    reset.hidden = true;
    resetNo.focus();
  });
  resetNo.addEventListener('click', closeConfirm);
  resetYes.addEventListener('click', () => {
    handlers.reset();
    confirm.hidden = true;
    reset.hidden = false;
    // A new game starts at the dock: hand the focus to Cast and show the cat.
    action.focus({ preventScroll: true });
    showScene();
  });

  let gainTimer: number | undefined;

  function updateShop(state: GameState, id: PurchaseId): void {
    const { card, button, owned } = items[id];
    const cost = PURCHASE_COST[id];
    const name = ITEM_NAME[id];
    const mine = owns(state, id);
    if (changed(`item-${id}@owned`, String(mine))) {
      card.dataset.owned = String(mine);
      // The Buy button goes away once the thing is bought. If it had the
      // focus, hand the focus to Cast, which is what comes next.
      const hadFocus = root.activeElement === button;
      button.hidden = mine;
      owned.hidden = !mine;
      if (mine && hadFocus) action.focus({ preventScroll: true });
    }
    if (mine) return;
    const affordable = canBuy(state, id);
    const short = cost - state.coins;
    const sub = affordable ? '' : `<span class="btn__sub">Need ${short} more</span>`;
    setHtml(`buy-${id}`, button, `<span class="btn__main">Buy: ${countCoins(cost)}</span>${sub}`);
    setAttr(
      `buy-${id}`,
      button,
      'aria-label',
      affordable
        ? `Buy the ${name} for ${countCoins(cost)}`
        : `The ${name} costs ${countCoins(cost)}. You need ${short} more.`,
    );
    setDisabled(`buy-${id}`, button, !affordable);
  }

  function updateBasket(state: GameState): void {
    const parts: string[] = [];
    for (const id of ['minnow', 'buttonfish'] as const) {
      const count = state.basket[id];
      if (count > 0) {
        parts.push(
          `<span class="basket__fish" aria-hidden="true">${fishIcon(id, `icon icon--${id}`)}×${count}</span>`,
        );
      }
    }
    const visible = parts.length === 0 ? `<span aria-hidden="true">empty</span>` : parts.join('');
    setHtml(
      'basket',
      basket,
      `<span aria-hidden="true">Basket:</span> ${visible}<span class="sr-only">Basket: ${describeBasket(state.basket)}</span>`,
    );
  }

  /** The biggest fish of each kind so far: something to beat. */
  function updateBests(state: GameState): void {
    const words = describeBests(state.best);
    if (changed('bests@hidden', String(words === null))) bests.hidden = words === null;
    if (words === null) return;
    const parts: string[] = [];
    for (const id of ['minnow', 'buttonfish'] as const) {
      const size = state.best[id];
      if (size > 0) {
        parts.push(
          `<span class="bests__fish" aria-hidden="true">${fishIcon(id, `icon icon--${id}`)}${size}${NBSP}cm</span>`,
        );
      }
    }
    setHtml(
      'bests',
      bests,
      `<span aria-hidden="true">Biggest:</span> ${parts.join('')}<span class="sr-only">Biggest catches: ${words}</span>`,
    );
  }

  return {
    update(state, now, current, notice) {
      setText('coins', coins, String(state.coins));
      setText('coins-unit', coinsUnit, state.coins === 1 ? 'coin' : 'coins');

      const calm = reducedMotion.matches;
      const view = sceneView(state, now);
      const fight = fightView(state, now, calm);
      scene.update(view);
      scene.frame(view, { approach: approachProgress(state, now, calm), fight, now, calm });
      setAttr('scene', sceneArt, 'aria-label', describeScene(view));
      setAttr('scene', sceneArt, 'data-line', view.line);

      // A bite or a pull is not hidden behind a notice.
      const urgentHint = current.id === 'hook' || current.id === 'pull';
      const showNotice = notice !== null && !urgentHint;
      setText('hint', hint, showNotice ? notice : current.text);
      setAttr('hint', hint, 'data-hint', showNotice ? 'notice' : current.id);

      // Once the fight is over, a press that is still down has done its work.
      if (!fight) presses.clear();

      shown = shownAction(state, now);
      setAttr('action', action, 'data-mode', shown.kind);
      setText('action', action, ACTION_LABEL[shown.kind]);
      setDisabled('action', action, !shown.ready);
      setAttr('action', action, 'data-held', String(fight?.holding ?? false));
      setAttr('action', action, 'data-pull', String(fight?.pulling ?? false));

      // The meter shows the load on the line. It rests when no fish is on it.
      const tension = fight?.tension ?? 0;
      setAttr('meter', meter, 'data-line', view.line);
      setAttr('meter', meter, 'data-level', tension >= TENSION_WARNING ? 'high' : 'low');
      setAttr('meter', meter, 'data-pull', String(fight?.pulling ?? false));
      setHtml('marker', marker, fishIcon(view.target, 'icon'));
      const progress = String(Math.round(tension * 1000) / 1000);
      if (changed('meter@progress', progress)) {
        marker.style.setProperty('--progress', progress);
        fill.style.setProperty('--progress', progress);
      }

      updateBests(state);
      updateBasket(state);
      const count = basketCount(state.basket);
      setDisabled('sell', sell, count === 0);
      setText(
        'sell-detail',
        sellDetail,
        count === 0 ? 'Basket is empty' : `+${countCoins(basketValue(state.basket))}`,
      );

      if (changed('order@hidden', String(!state.hasStall))) order.hidden = !state.hasStall;
      const missing = Math.max(STALL_ORDER.minnows - state.basket.minnow, 0);
      setDisabled('order', order, !canFillOrder(state));
      setText(
        'order-detail',
        orderDetail,
        missing === 0
          ? `${countFish('minnow', STALL_ORDER.minnows)} for ${countCoins(STALL_ORDER.pays)}`
          : `Catch ${missing} more ${missing === 1 ? 'minnow' : 'minnows'}`,
      );

      updateShop(state, 'stall');
      updateShop(state, 'rod');

      for (const id of ['near', 'deep'] as const) {
        const { button, label } = spots[id];
        const locked = id === 'deep' && !state.hasRod;
        const busy = state.phase.kind !== 'idle';
        setAttr(`spot-${id}`, button, 'aria-pressed', String(state.spot === id));
        setDisabled(`spot-${id}`, button, locked || (busy && state.spot !== id));
        setAttr(`spot-${id}`, button, 'data-locked', String(locked));
        setText(
          `spot-${id}-label`,
          label,
          id === 'near'
            ? 'Near spot: minnows'
            : locked
              ? 'Deep spot: locked. The Longer Rod opens this.'
              : 'Deep spot: Buttonfish',
        );
      }
    },

    letGo() {
      letGo();
    },

    showGain(amount) {
      gain.textContent = `+${amount}`;
      gain.classList.remove('is-on');
      // Restart the animation when two gains arrive close together.
      void gain.offsetWidth;
      gain.classList.add('is-on');
      window.clearTimeout(gainTimer);
      gainTimer = window.setTimeout(() => gain.classList.remove('is-on'), 1400);
    },

    announce(message) {
      // A repeat of the same message is still news; make the text differ so
      // it is read out again.
      status.textContent = status.textContent === message ? message + NBSP : message;
    },

    alert(message) {
      if (urgent.textContent !== message) urgent.textContent = message;
    },

    showScene,
  };
}
