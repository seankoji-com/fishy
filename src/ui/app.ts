/**
 * The page around the scene: coins, hint, bite meter, the Cast/Reel button,
 * the dock and the shop. `update` is safe to call every frame; it only
 * touches the DOM where something has changed.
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
import { createScene } from './scene';
import {
  approachProgress,
  countCoins,
  countFish,
  describeBasket,
  meterProgress,
  sceneView,
} from './view';

export interface AppHandlers {
  /** The main button was pressed while it showed `shown`. */
  action(shown: ShownAction): void;
  sell(): void;
  order(): void;
  buy(item: PurchaseId): void;
  spot(id: SpotId): void;
  reset(): void;
}

export interface App {
  /** `notice` is a short message that replaces the hint while it is set. */
  update(state: GameState, now: number, hint: Hint, notice: string | null): void;
  /** Press the main button now, for a key pressed with no control focused. */
  pressAction(): void;
  /** Show "+6" by the purse. */
  showGain(amount: number): void;
  /** Tell screen reader users what just happened, when they are next free. */
  announce(message: string): void;
  /**
   * Tell screen reader users something that cannot wait, such as a bite.
   * An empty message clears it, so the same words can be said again later.
   */
  alert(message: string): void;
  /** Bring the dock back into view, for when the player was down in the shop. */
  showScene(): void;
}

const NBSP = String.fromCharCode(160);

const ACTION_LABEL: Readonly<Record<ActionKind, string>> = {
  cast: 'Cast',
  wait: 'Wait…',
  reel: 'Reel!',
};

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

  // A press does what the button showed when the press began. The click comes
  // later, when the finger or the Space key comes back up, and by then the
  // game may have moved on and a new frame may have redrawn the button.
  //
  // Each press keeps its own note of what it began on: one per pointer (a
  // mouse, each finger) and one for the keyboard. A click takes the note of
  // the press that made it, so presses that overlap cannot swap notes.
  let shown: ShownAction = { kind: 'cast', ready: false };
  /** A press that must do nothing, whatever the button shows by now. */
  const NOTHING: ShownAction = { kind: 'wait', ready: false };
  /** How many unfinished pointer presses to remember. Only fingers that slid off pile up. */
  const MAX_POINTERS = 8;

  const pointerBegan = new Map<number, ShownAction>();
  let lastPointer: number | null = null;
  action.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    pointerBegan.delete(event.pointerId);
    pointerBegan.set(event.pointerId, shown);
    lastPointer = event.pointerId;
    if (pointerBegan.size > MAX_POINTERS) {
      for (const oldest of pointerBegan.keys()) {
        pointerBegan.delete(oldest);
        break;
      }
    }
  });
  // A cancelled press (the page began to scroll, say) makes no click. Nor
  // does a mouse press that is let go somewhere else on the page.
  action.addEventListener('pointercancel', (event) => pointerBegan.delete(event.pointerId));
  root.addEventListener(
    'pointerup',
    (event) => {
      const onButton = event.target instanceof Node && action.contains(event.target);
      if (!onButton) pointerBegan.delete(event.pointerId);
    },
    true,
  );

  /** Take the note for the pointer that made this click, if there is one. */
  function takePointerPress(event: MouseEvent): ShownAction | null {
    // Where a click does not name its pointer, it belongs to the latest press.
    const named = 'pointerId' in event ? (event as PointerEvent).pointerId : -1;
    const id = pointerBegan.has(named) ? named : lastPointer;
    if (id === null) return null;
    const began = pointerBegan.get(id) ?? null;
    pointerBegan.delete(id);
    return began;
  }

  // The keyboard. Enter clicks as the key goes down. Space clicks as the key
  // comes up, so it keeps its note in between. `keyClick` is the note for the
  // click the keyboard is about to make.
  let spaceBegan: ShownAction | null = null;
  let keyClick: ShownAction | null = null;
  function expectKeyClick(began: ShownAction): void {
    keyClick = began;
    // The click comes before this timer. If no click came, drop the note.
    window.setTimeout(() => {
      if (keyClick === began) keyClick = null;
    }, 0);
  }
  action.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (event.key === 'Enter') expectKeyClick(shown);
    if (event.key === ' ') spaceBegan = shown;
  });
  action.addEventListener('keyup', (event) => {
    if (event.key !== ' ') return;
    // Space that did not go down on this button, or whose press was cut
    // short by the focus moving away, must not act.
    expectKeyClick(spaceBegan ?? NOTHING);
    spaceBegan = null;
  });
  // Moving the focus away ends a keyboard press. A pointer press carries on.
  action.addEventListener('blur', () => {
    spaceBegan = null;
    keyClick = null;
  });

  action.addEventListener('click', (event) => {
    // `detail` counts mouse clicks and taps. It is 0 for a click made by the
    // keyboard, by a script or by assistive technology.
    let began: ShownAction | null;
    if (event.detail > 0) {
      began = takePointerPress(event);
    } else {
      began = keyClick;
      keyClick = null;
    }
    // A click with no press behind it (assistive technology) acts on what
    // the button shows now.
    handlers.action(began ?? shown);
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

  return {
    update(state, now, current, notice) {
      setText('coins', coins, String(state.coins));
      setText('coins-unit', coinsUnit, state.coins === 1 ? 'coin' : 'coins');

      const calm = reducedMotion.matches;
      const view = sceneView(state, now);
      scene.update(view);
      scene.frame(view, approachProgress(state, now, calm));
      setAttr(
        'scene',
        sceneArt,
        'aria-label',
        view.pose === 'stand'
          ? 'A cat stands on a dock by the water with a fishing rod.'
          : view.pose === 'caught'
            ? `The cat holds up a ${view.held === 'buttonfish' ? 'Buttonfish' : 'minnow'}.`
            : view.pose === 'alert'
              ? 'The bobber dips. A fish is biting!'
              : `The cat is fishing at the ${view.spot} spot.`,
      );

      const showNotice = notice !== null && current.id !== 'reel';
      setText('hint', hint, showNotice ? notice : current.text);
      setAttr('hint', hint, 'data-hint', showNotice ? 'notice' : current.id);

      shown = shownAction(state, now);
      setAttr('action', action, 'data-mode', shown.kind);
      setText('action', action, ACTION_LABEL[shown.kind]);
      setDisabled('action', action, !shown.ready);

      setAttr('meter', meter, 'data-line', view.line);
      setHtml('marker', marker, fishIcon(view.target, 'icon'));
      const progress = Math.round(meterProgress(state, now, calm) * 1000) / 10;
      if (changed('marker@left', String(progress))) {
        marker.style.setProperty('--progress', String(progress / 100));
      }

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

    pressAction() {
      handlers.action(shown);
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
