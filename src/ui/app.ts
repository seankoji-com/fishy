/**
 * The page round the scene, laid over its edges: coins, hint and shop along
 * the top, and along the bottom the arrows that walk the cat, the notes about
 * the dock, the tension meter and the one main button (Cast, Hook, Hold to
 * reel, Put in bucket, Sell). `update` is safe to call every frame; it only
 * touches the DOM where something has changed.
 */
import { reducedMotion } from './motion';
import { NIGHT_HINT, THING_NAME, TENSION_WARNING, type Hint } from '../game/hints';
import { crops, sideDish } from '../game/farm';
import {
  FIGHT_START,
  FAR_CAST_MS,
  SEA_ROD_COST,
  inScuba,
  ORDERS,
  takesSide,
  purchaseCost,
  FISH_IDS,
  SCHOOLS,
  SPOT_FISH,
  basketCount,
  canBuy,
  canWalk,
  catX,
  owns,
  PLACE_X,
  shownAction,
  timeLeft,
  type FishId,
  type GameState,
  type PlaceId,
  type PurchaseId,
  type ShownAction,
  type SpotId,
} from '../game/rules';
import { arrow, candyCane, fish, coin, icon, rodIcon, stallIcon, turnIcon } from './art';
import { createPresses, createWalkHolds, rested, type Direction } from './presses';
import { createScene } from './scene';
import {
  FISH_NAME,
  PLACE_NAME,
  castProgress,
  countCoins,
  describeBasket,
  describeBests,
  describeQueue,
  fightView,
  sceneView,
  visitorView,
  type CustomerView,
  type FightView,
  type SceneView,
  type VisitorView,
} from './view';

export interface AppHandlers {
  /** A press on the main button began while it showed `shown`. */
  action(shown: ShownAction): void;
  now(): number;
  /** The last press that began on "Hold to reel" ended. */
  release(): void;
  /**
   * An arrow is held: walk that way, running if Shift is down. Null: the last
   * arrow came up, so stop.
   */
  walk(direction: Direction | null, run: boolean, fresh: boolean): void;
  /** Shift went down or came up while the cat may be walking. */
  run(on: boolean): void;
  explainBlockedWalk(): void;
  /** An arrow button was clicked with no press behind it: walk to the next place that way. */
  stride(direction: Direction): void;
  /** A place on the dock was tapped: walk there. */
  go(place: PlaceId): void;
  seaRod(): void;
  buy(item: PurchaseId): void;
  spot(id: SpotId): void;
  pauseFor(dialog: HTMLDialogElement): void;
  reset(): boolean;
}

export interface App {
  /** `notice` is a short message that replaces the hint while it is set. */
  update(state: GameState, now: number, hint: Hint, notice: string | null): FightView | null;
  /** End every press and every held arrow, for when the page loses the player. */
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
}

const NBSP = String.fromCharCode(160);

/** What the main button says. A button that sends the cat somewhere names the place. */
export function actionLabel(shown: ShownAction): string {
  switch (shown.kind) {
    case 'cast':
      return 'Cast';
    case 'hook':
      return 'Hook!';
    case 'reel':
      return 'Hold to reel';
    case 'stow':
      return 'Put in bucket';
    case 'sell':
      return 'Sell';
    case 'go':
      return `Walk to the ${PLACE_NAME[shown.to ?? 'edge']}`;
    case 'home':
      return 'Walk home';
  }
}

function whereabouts(view: SceneView): string {
  if (view.place === 'stall') return 'at the stall';
  if (view.place === 'bucket') return 'by the bucket';
  if (view.place === 'edge') return 'at the edge of the dock';
  return 'on the dock';
}

/** What is near the bobber, in words. */
function describeVisitor(visitor: VisitorView | null): string {
  if (!visitor) return '';
  if (visitor.kind === 'fish') return ' A fish is near the bobber.';
  if (visitor.prawn) return ' A tiny prawn is near the bobber.';
  if (visitor.kind === 'tiddler') return ' A tiny fish is near the bobber.';
  return ` A ${THING_NAME[visitor.kind]} is near the bobber. It is not a fish.`;
}

function describeScene(view: SceneView, visitor: VisitorView | null): string {
  const queue = view.customers.some((each) => each.slot !== null)
    ? ` ${describeQueue(view.customers)}`
    : '';
  switch (view.line) {
    case 'returning':
      return 'The empty bobber flies back to the cat.';
    case 'casting':
    case 'waiting':
    case 'bump':
    case 'nibble':
      return `The cat is fishing ${view.spot === 'ocean' ? 'in The Deep Sea' : 'at the ' + view.spot + ' spot'}.${describeVisitor(visitor)}${queue}`;
    case 'dunk':
      return 'A tiny fish pulls the bobber under. It is too small to keep.';
    case 'snagged':
      return `The cat has hooked a ${THING_NAME[view.snag ?? 'leaf']}, not a fish.`;
    case 'released':
      if (view.thrownBack?.prawn) return 'The cat lets a tiny prawn go.';
      return view.thrownBack?.what === 'tiddler'
        ? 'The cat lets a tiny fish go.'
        : 'The cat throws it back.';
    case 'biting':
      return 'The bobber goes right under. A fish is biting!';
    case 'fighting':
      return view.pose === 'strain'
        ? 'A fish is on the line and it is pulling hard.'
        : 'A fish is on the line. The cat reels it in.';
    case 'snapped':
      return `The line has snapped.${queue}`;
    case 'none': {
      const does = view.walking ? 'walks' : 'stands';
      const carries = view.held
        ? `, holding up ${view.held === 'angler' ? 'an' : 'a'} ${FISH_NAME[view.held]} ${view.heldCm} centimetres long`
        : '';
      return `A cat ${does} ${whereabouts(view)}${carries}.${queue}`;
    }
  }
}

const ITEM_NAME: Readonly<Record<PurchaseId, string>> = {
  stall: 'Fish Stall',
  rod: 'Longer Rod',
};

const FISH_VIEWBOX: Partial<Record<FishId, string>> = {
  smiley: '-42 -25 80 52',
  royal: '-37 -24 76 50',
  minnow: '-29 -12 51 24',
  buttonfish: '-47 -30 92 73',
};

const PLACES: readonly PlaceId[] = ['stall', 'bucket', 'edge'];

function caneIcon(): string {
  return icon(candyCane(), '-29 -20 56 34', 'icon icon--cane');
}

function fishIcon(id: FishId, className = 'icon'): string {
  return icon(fish(id), FISH_VIEWBOX[id] ?? '-31 -23 64 46', className);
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
  const queue = need<HTMLElement>(root, '#queue');
  const status = need<HTMLElement>(root, '#status');
  const urgent = need<HTMLElement>(root, '#alert');
  const reset = need<HTMLButtonElement>(root, '#reset');
  const confirm = need<HTMLDialogElement>(root, '#reset-confirm');
  const resetYes = need<HTMLButtonElement>(root, '#reset-yes');
  const resetNo = need<HTMLButtonElement>(root, '#reset-no');
  const walkButtons: ReadonlyArray<{ button: HTMLButtonElement; direction: Direction }> = [
    { button: need<HTMLButtonElement>(root, '#walk-left'), direction: -1 },
    { button: need<HTMLButtonElement>(root, '#walk-right'), direction: 1 },
  ];
  const places: Readonly<Record<PlaceId, { button: HTMLButtonElement; label: HTMLElement }>> = {
    stall: {
      button: need<HTMLButtonElement>(root, '#go-stall'),
      label: need<HTMLElement>(root, '#go-stall-label'),
    },
    bucket: {
      button: need<HTMLButtonElement>(root, '#go-bucket'),
      label: need<HTMLElement>(root, '#go-bucket-label'),
    },
    edge: {
      button: need<HTMLButtonElement>(root, '#go-edge'),
      label: need<HTMLElement>(root, '#go-edge-label'),
    },
  };
  const sea = need<HTMLButtonElement>(root, '#sea-rod');
  const seaPrice = need<HTMLElement>(sea, 'span');
  let seaOwned = false;
  const spots: Readonly<
    Record<Exclude<SpotId, 'ocean'>, { button: HTMLButtonElement; label: HTMLElement }>
  > = {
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
  need<HTMLElement>(root, '#walk-left-icon').innerHTML = icon(
    arrow(),
    '-13 -13 26 26',
    'icon',
    true,
  );
  need<HTMLElement>(root, '#walk-right-icon').innerHTML = icon(arrow(), '-13 -13 26 26');
  const wayLeft = icon(arrow(), '-13 -13 26 26', 'icon', true);
  const wayRight = icon(arrow(), '-13 -13 26 26');
  need<HTMLElement>(root, '#rotate-icon').innerHTML = icon(turnIcon(), '-50 -36 100 72');

  // A phone held upright is asked to turn. The player can put the note away
  // and play as it is: hand the focus to the main button when they do.
  need<HTMLButtonElement>(root, '#rotate-dismiss').addEventListener('click', () => {
    root.body.classList.add('plays-upright');
    need<HTMLButtonElement>(root, '#action').focus({ preventScroll: true });
  });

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
  /** Every press that is down on the main button, for the pressed-in look. */
  const pressing = new Set<string>();
  /** When a press on the main button last began or ended. */
  let pressedAt = Number.NEGATIVE_INFINITY;

  function showPressed(): void {
    action.dataset.down = String(pressing.size > 0);
  }

  let charging: number | null = null;
  let castingKey = '';
  const castKey = (event: KeyboardEvent) => event.code === 'Space' || event.key === 'Shift';
  let longRod = false;

  function down(source: string): void {
    charging = null;
    const now = handlers.now();
    const others = [...pressing].some((each) => each !== source);
    const began = rested(shown, now, pressedAt, others);
    pressedAt = now;
    const wasReeling = presses.reeling();
    const reels = presses.begin(source, began);
    pressing.add(source);
    showPressed();
    // Like a tap on a place, a walk from the button takes over from held arrows.
    if (began.ready && (began.kind === 'go' || began.kind === 'home')) {
      if (walkHolds.endWhere(() => true)) showWalkHeld();
    }
    handlers.action(began);
    // A source that began again on something else has stopped reeling.
    if (wasReeling && !reels && !presses.reeling()) handlers.release();
  }

  function up(source: string): void {
    // A release of something that never pressed the button is not a press.
    if (pressing.delete(source)) pressedAt = handlers.now();
    showPressed();
    if (presses.end(source)) handlers.release();
  }

  function letGo(matches: (source: string) => boolean = () => true): void {
    if (matches('key:' + castingKey)) charging = null;
    for (const source of [...pressing]) {
      if (matches(source) && pressing.delete(source)) pressedAt = handlers.now();
    }
    showPressed();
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
  // A press whose capture failed can lift anywhere, and must still end.
  for (const type of ['pointerup', 'pointercancel'] as const) {
    window.addEventListener(type, (event) => {
      const source = `pointer:${event.pointerId}`;
      up(source);
      walkUp(source);
      showWalkHeld();
    });
  }
  // A long press must reel, not open a menu.
  action.addEventListener('contextmenu', (event) => event.preventDefault());

  // The arrows. Walking is a hold, like reeling: the cat walks from the
  // moment an arrow goes down until it comes up. `walkHolds` keeps one note
  // for each arrow that is down, so two arrows held at once cannot leave the
  // cat walking after both have come up.
  const walkHolds = createWalkHolds();
  /** True while Shift is held: a walk is a run. */
  let running = false;

  function walkDown(source: string, direction: Direction): void {
    const arrow = walkButtons.find((each) => each.direction === direction);
    if (arrow?.button.getAttribute('aria-disabled') === 'true') {
      handlers.explainBlockedWalk();
      return;
    }
    // Shift held to run must not also cast when it comes up.
    charging = null;
    walkHolds.begin(source, direction);
    handlers.walk(direction, running, true);
  }

  function walkUp(source: string): void {
    if (walkHolds.end(source)) handlers.walk(walkHolds.direction(), running, false);
  }

  function walkLetGo(matches: (source: string) => boolean = () => true): void {
    if (walkHolds.endWhere(matches)) handlers.walk(walkHolds.direction(), running, false);
  }

  function setRun(on: boolean): void {
    if (running === on) return;
    running = on;
    handlers.run(on);
  }

  function showWalkHeld(): void {
    const direction = walkHolds.direction();
    for (const each of walkButtons) each.button.dataset.down = String(each.direction === direction);
  }

  /** Which arrow button a key event came from, if any. */
  function walkButtonOf(event: Event): { button: HTMLButtonElement; direction: Direction } | null {
    const target = event.target instanceof Element ? event.target : null;
    return walkButtons.find((each) => target !== null && each.button.contains(target)) ?? null;
  }

  /** How long after a key event a click is taken to be that key's click. */
  const KEY_CLICK_MS = 100;
  /** When the keyboard last pressed a held button, to tell its click from others. */
  let keyStamp = Number.NEGATIVE_INFINITY;

  for (const { button, direction } of walkButtons) {
    button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      try {
        button.setPointerCapture(event.pointerId);
      } catch {
        // The pointer is already gone. The press still counts.
      }
      walkDown(`pointer:${event.pointerId}`, direction);
      showWalkHeld();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      button.addEventListener(type, (event) => {
        walkUp(`pointer:${event.pointerId}`);
        showWalkHeld();
      });
    }
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    button.addEventListener('blur', () => {
      walkLetGo((source) => source.startsWith('key:button:'));
      showWalkHeld();
    });
    button.addEventListener('click', (event) => {
      // A mouse click or a tap walked while it was held, and so did a key.
      if (event.detail > 0) return;
      if (event.timeStamp - keyStamp < KEY_CLICK_MS) return;
      // What is left is a click with no press behind it: assistive
      // technology, or a script. It cannot hold, so it walks to the next
      // place that way.
      handlers.stride(direction);
    });
  }

  // The keyboard. Space and Enter press the main button when it has the
  // focus, and when no control has it. With the focus on another control the
  // key belongs to that control.
  function ownsKey(event: KeyboardEvent): boolean {
    if (event.key !== ' ' && event.key !== 'Enter' && event.key !== 'Shift') return false;
    const target = event.target instanceof Element ? event.target : null;
    const control = target?.closest('button, a, input, select, textarea, [tabindex]') ?? null;
    return control === null || control === action;
  }

  function arrowOf(event: KeyboardEvent): Direction | null {
    if (event.key === 'ArrowLeft') return -1;
    if (event.key === 'ArrowRight') return 1;
    return null;
  }

  /** Arrow keys walk the cat unless the focus is somewhere that uses them. */
  function ownsArrow(event: KeyboardEvent): boolean {
    const target = event.target instanceof Element ? event.target : null;
    return (target?.closest('input, select, textarea, [contenteditable]') ?? null) === null;
  }

  root.addEventListener('keydown', (event) => {
    if (event.target instanceof Element && event.target.closest('dialog')) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;

    if (event.key === 'Tab') charging = null;
    if (event.key === 'Shift') {
      setRun(true);
      // While an arrow is held Shift runs, and does not charge a cast.
      if (walkHolds.direction() !== null) return;
    }
    if (event.key === 'Shift' && (shown.kind !== 'cast' || !shown.ready)) return;
    const direction = arrowOf(event);
    if (direction !== null) {
      if (!ownsArrow(event)) return;
      running = event.shiftKey;
      // The arrows walk the cat. They must not scroll the page as well.
      event.preventDefault();
      // A key held down repeats. The walk began once.
      if (!event.repeat) {
        walkDown(`key:${event.code}`, direction);
        showWalkHeld();
      }
      return;
    }

    const isPress = event.key === ' ' || event.key === 'Enter';
    const walkButton = isPress ? walkButtonOf(event) : null;
    if (walkButton) {
      // Space or Enter on an arrow button holds it, the way a finger does.
      event.preventDefault();
      keyStamp = event.timeStamp;
      if (!event.repeat) {
        walkDown(`key:button:${event.code}`, walkButton.direction);
        showWalkHeld();
      }
      return;
    }

    if (!ownsKey(event)) {
      // Holding a key down on another button must not press it over and over.
      const onButton = event.target instanceof Element && event.target.closest('button');
      if (event.repeat && onButton && isPress) event.preventDefault();
      return;
    }
    // The press is handled here, so the browser must not also click the
    // button or scroll the page.
    event.preventDefault();
    keyStamp = event.timeStamp;
    // A key held down repeats. The press began once.
    if (event.repeat) return;
    // Defer Shift until release even on the short rod so Shift+Tab can move focus.
    if (
      castKey(event) &&
      (longRod || event.key === 'Shift') &&
      shown.kind === 'cast' &&
      shown.ready
    ) {
      if (charging !== null) return;
      castingKey = event.code;
      charging = handlers.now();
      return;
    }
    down(`key:${event.code}`);
  });
  root.addEventListener('keyup', (event) => {
    if (event.key === 'Shift') setRun(false);
    if (arrowOf(event) !== null) {
      // Wherever the focus is by now, the key is up: its walk is over.
      walkUp(`key:${event.code}`);
      showWalkHeld();
      return;
    }
    if (event.key !== ' ' && event.key !== 'Enter' && event.key !== 'Shift') return;
    if (walkButtonOf(event)) {
      event.preventDefault();
      keyStamp = event.timeStamp;
    }
    walkUp(`key:button:${event.code}`);
    showWalkHeld();
    if (ownsKey(event)) {
      event.preventDefault();
      keyStamp = event.timeStamp;
    }
    if (event.code === castingKey && charging !== null) {
      const elapsed = handlers.now() - charging;
      charging = null;
      if (ownsKey(event) && shown.kind === 'cast' && shown.ready) {
        if (longRod) handlers.spot(elapsed >= FAR_CAST_MS ? 'deep' : 'near');
        down('key:' + event.code);
      }
    }
    // Wherever the focus is by now, the key is up: its press is over.
    up(`key:${event.code}`);
  });
  // Moving the focus away ends a keyboard press. A pointer press carries on.
  action.addEventListener('blur', () => letGo(isKey));
  // When the window loses the player no key-up or pointer-up may ever come.
  window.addEventListener('blur', () => {
    letGo();
    setRun(false);
    walkLetGo();
    showWalkHeld();
  });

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
    else {
      down('click');
      // Such a click has no release of its own. Only a reel goes on until the next.
      if (!presses.has('click')) up('click');
    }
  });

  items.stall.button.addEventListener('click', () => handlers.buy('stall'));
  items.rod.button.addEventListener('click', () => handlers.buy('rod'));
  sea.addEventListener('click', () => handlers.seaRod());
  spots.near.button.addEventListener('click', () => handlers.spot('near'));
  spots.deep.button.addEventListener('click', () => handlers.spot('deep'));
  for (const place of PLACES) {
    places[place].button.addEventListener('click', () => {
      // A destination takes over from held arrows, even after reaching the dock end.
      if (walkHolds.endWhere(() => true)) showWalkHeld();
      // A tap on the bucket stirs up the fish in it.
      if (place === 'bucket') scene.poke();
      handlers.go(place);
    });
  }

  // A mouse click or a tap leaves the focus on whatever it hit, and Space
  // would then press that again in place of Cast or Hook. Hand it back. A
  // button reached with the keyboard keeps it.
  need<HTMLElement>(root, '.page').addEventListener('click', (event) => {
    if (event.detail === 0 || !(event.target instanceof Element)) return;
    const button = event.target.closest('button');
    if (button && button !== action && !button.closest('dialog'))
      action.focus({ preventScroll: true });
  });

  function closeConfirm(): void {
    confirm.close();
    reset.focus();
  }
  reset.addEventListener('click', () => {
    if (reset.getAttribute('aria-disabled') === 'true') return;
    handlers.pauseFor(confirm);
  });
  resetNo.addEventListener('click', closeConfirm);
  resetYes.addEventListener('click', () => {
    if (resetYes.getAttribute('aria-disabled') === 'true') return;
    if (!handlers.reset()) {
      if (!confirm.open) return; // A stale save replaced this dialog.
      resetYes.setAttribute('aria-disabled', 'true');
      need<HTMLElement>(root, '#reset-error').hidden = false;
      resetNo.focus();
      return;
    }
    confirm.close();
    // A new game starts at the edge of the dock: hand the focus to Cast.
    action.focus({ preventScroll: true });
  });

  let gainTimer: number | undefined;

  function updateShop(state: GameState, id: PurchaseId): void {
    const { card, button, owned } = items[id];
    const cost = purchaseCost(state);
    const name = ITEM_NAME[id];
    const mine = owns(state, id);
    if (changed(`item-${id}@owned`, String(mine))) {
      card.dataset.owned = String(mine);
      // The Buy button goes away once the thing is bought. If it had the
      // focus, hand the focus to the main button, which is what comes next.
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
    for (const id of FISH_IDS) {
      const count = state.basket[id] ?? 0;
      if (count > 0) {
        parts.push(
          `<span class="basket__fish" aria-hidden="true">${fishIcon(id, `icon icon--${id}`)}×${count}</span>`,
        );
      }
    }
    // Keep the notes out of the fishing spots on a full dock.
    const visible =
      parts.length + Number(state.canes > 0) > 4
        ? `<span aria-hidden="true">${basketCount(state.basket)} fish · ${parts.length} kinds</span>`
        : !parts.length && !state.canes
          ? `<span aria-hidden="true">empty</span>`
          : parts.join('');
    const canes = state.canes
      ? `<span class="basket__fish" aria-hidden="true">${caneIcon()}×${state.canes}</span><span class="sr-only">${state.canes} giant candy cane${state.canes === 1 ? '' : 's'}</span>`
      : '';
    setHtml(
      'basket',
      basket,
      `<span aria-hidden="true">Bucket:</span> ${visible}<span class="sr-only">Bucket: ${describeBasket(state.basket)}</span> ${canes}`,
    );
  }

  /** Who is waiting at the stall, what they want and what they pay. */
  function updateQueue(customers: readonly CustomerView[], bonus: number): void {
    const waiting = customers.filter((each) => each.slot !== null);
    const parts = waiting.map((each) => {
      const order = ORDERS[each.order];
      const count = order.count > 1 ? `×${order.count}` : '';
      return (
        `<span class="queue__order" aria-hidden="true">` +
        `${order.fish ? fishIcon(order.fish, `icon icon--${order.fish}`) : caneIcon()}${count}` +
        `<span class="queue__pays">= ${order.pays + (takesSide(each.order) ? bonus : 0)}</span>${icon(coin(), '-12 -12 26 26')}` +
        `</span>`
      );
    });
    const visible =
      parts.length === 0 ? `<span aria-hidden="true">nobody yet</span>` : parts.join('');
    setHtml(
      'queue',
      queue,
      `<span aria-hidden="true">Customers:</span> ${visible}<span class="sr-only">${describeQueue(customers, bonus)}</span>`,
    );
  }

  /** The biggest fish of each kind so far: something to beat. */
  function updateBests(state: GameState): void {
    const words = describeBests(state.best);
    if (changed('bests@hidden', String(words === null))) bests.hidden = words === null;
    if (words === null) return;
    const parts: string[] = [];
    const bySpot = FISH_IDS.filter((id) => state.best[id]).length > 4;
    const local =
      state.spot === 'ocean' ? SCHOOLS.ocean : ([...SCHOOLS[state.spot], 'seal'] as const);
    for (const id of bySpot ? local : FISH_IDS) {
      const size = state.best[id] ?? 0;
      if (size > 0) {
        parts.push(
          `<span class="bests__fish" aria-hidden="true">${fishIcon(id, `icon icon--${id}`)}${size}${NBSP}cm</span>`,
        );
      }
    }
    setHtml(
      'bests',
      bests,
      `<span aria-hidden="true">Biggest${bySpot ? ` ${state.spot === 'ocean' ? 'in The Deep Sea' : state.spot}` : ''}:</span> ${parts.join('')}<span class="sr-only">Biggest catches: ${words}</span>`,
    );
  }

  return {
    update(state, now, current, notice) {
      setText('coins', coins, String(state.coins));
      setText('coins-unit', coinsUnit, state.coins === 1 ? 'coin' : 'coins');

      const calm = reducedMotion();
      const fight = fightView(state, now, calm);
      const view = sceneView(state, now, fight);
      const visitor = visitorView(state, now, calm);
      scene.update(view);
      const daylight = timeLeft(state, now);
      scene.frame(view, {
        daylight,
        visitor,
        cast: castProgress(state, now, calm),
        fight,
        now,
        calm,
      });
      setAttr('scene', sceneArt, 'aria-label', describeScene(view, visitor));
      setAttr('scene', sceneArt, 'data-line', view.line);
      setAttr('scene', sceneArt, 'data-visitor', visitor?.kind ?? 'none');
      setAttr('scene', sceneArt, 'data-place', view.place ?? 'between');
      setAttr('scene', sceneArt, 'data-walking', String(view.walking));
      setAttr('scene', sceneArt, 'data-carrying', view.held ?? 'none');
      setAttr('scene', sceneArt, 'data-pose', view.pose);

      // A bite or a pull is not hidden behind a notice.
      const urgentHint = current.id === 'hook' || current.id === 'pull' || current.id === 'tight';
      const showNotice = notice !== null && !urgentHint;
      setText('hint', hint, showNotice ? notice : current.text);
      setAttr('hint', hint, 'data-hint', showNotice ? 'notice' : current.id);

      // Once the fight is over, a press that is still down has done its work.
      if (!fight) {
        presses.clear();
        // A click that reeled has no release to come: stop counting it as down.
        if (pressing.delete('click')) {
          pressedAt = now;
          showPressed();
        }
      }

      shown = rested(shownAction(state, now), now, pressedAt, pressing.size > 0);
      longRod = state.hasRod && state.spot !== 'ocean';
      seaOwned = state.seaRod;
      sea.hidden = !state.hasRod;
      items.rod.card.hidden = state.hasRod;
      // Once owned, the coil is not a way to sea: the scuba gear at the house mirror is.
      setDisabled('sea', sea, seaOwned || state.coins < SEA_ROD_COST);
      setAttr(
        'sea',
        sea,
        'aria-label',
        seaOwned
          ? 'Abyssal Coil: owned. Put on your scuba gear at the house mirror, then walk to the pier to fish The Deep Sea'
          : 'Upgrade the Longer Rod to the Abyssal Coil for 300 coins to unlock The Deep Sea',
      );
      setText('sea-price', seaPrice, seaOwned ? 'Owned · House mirror' : `${SEA_ROD_COST} coins`);
      if (shown.kind !== 'cast' || !shown.ready) charging = null;
      const aim =
        !longRod || charging === null ? null : now - charging >= FAR_CAST_MS ? 'Far' : 'Near';
      setAttr('scene', sceneArt, 'data-aim', aim ?? '');
      setAttr('action', action, 'data-aim', aim ?? '');
      if (charging !== null)
        action.style.setProperty(
          '--aim',
          Math.min(100, ((now - charging) * 100) / FAR_CAST_MS) + '%',
        );
      setAttr('action', action, 'data-mode', shown.kind);
      const label = fight?.cue ?? (aim ? `${aim} · release` : actionLabel(shown));
      const pause =
        fight?.cue && !fight.holding
          ? '<span class="action__pause" aria-hidden="true"></span>'
          : '';
      // A walk also shows which way, for a player who cannot read the words yet.
      let way: -1 | 1 | 0 = 0;
      if (shown.kind === 'home') way = -1;
      else if (shown.kind === 'go' && shown.to) way = PLACE_X[shown.to] < catX(state, now) ? -1 : 1;
      setHtml(
        'action',
        action,
        way
          ? `<span class="action__way" data-way="${way}">${way < 0 ? wayLeft : wayRight}</span>${label}`
          : pause + label,
      );
      setDisabled('action', action, !shown.ready);
      setAttr('action', action, 'aria-description', shown.kind === 'home' ? NIGHT_HINT : '');
      setAttr('action', action, 'data-held', String(fight?.holding ?? false));
      setAttr('action', action, 'data-pull', String(fight?.pulling ?? false));
      setAttr('action', action, 'data-warning', String(!!fight?.cue));

      // The arrows. The line keeps the cat at the edge while it is out.
      const busy = state.phase.kind !== 'idle';
      for (const { button, direction } of walkButtons) {
        const key = direction < 0 ? 'walk-left' : 'walk-right';
        const towards = direction < 0 ? 'left, towards the stall' : 'right, towards the water';
        const able = canWalk(state, direction, now);
        setDisabled(key, button, !able);
        setAttr(
          key,
          button,
          'aria-label',
          direction < 0 && view.place === 'stall' && able
            ? 'Walk home'
            : able
              ? `Walk ${towards}`
              : busy
                ? `Walk ${towards}. Finish this cast first.`
                : `Walk ${towards}. The dock ends here.`,
        );
      }
      for (const place of PLACES) {
        const { button, label } = places[place];
        const here = view.place === place;
        setDisabled(`go-${place}`, button, here || busy);
        setAttr(`go-${place}`, button, 'aria-current', String(here));
        setText(
          `go-${place}-label`,
          label,
          here
            ? `The cat is at the ${PLACE_NAME[place]}.`
            : busy
              ? `Walk to the ${PLACE_NAME[place]}. Finish this cast first.`
              : `Walk to the ${PLACE_NAME[place]}`,
        );
      }

      // The meter shows the load on the line. It rests when no fish is on it.
      const tension = fight?.tension ?? 0;
      const landed = fight
        ? Math.max(0, Math.floor(100 * (1 - fight.distance / FIGHT_START)))
        : state.carrying
          ? 100
          : 0;
      if (changed('action@landed', String(landed)))
        action.style.setProperty('--landed', landed + '%');
      setAttr('meter', meter, 'data-line', view.line);
      setAttr('meter', meter, 'data-level', tension >= TENSION_WARNING ? 'high' : 'low');
      setAttr('meter', meter, 'data-pull', String(fight?.pulling ?? false));
      setHtml('marker', marker, fishIcon(fight ? view.target : SPOT_FISH[state.spot], 'icon'));
      const progress = String(Math.round(tension * 1000) / 1000);
      if (changed('meter@progress', progress)) {
        marker.style.setProperty('--progress', progress);
        fill.style.setProperty('--progress', progress);
      }

      updateBests(state);
      updateBasket(state);
      const side = sideDish(state.farm);
      updateQueue(view.customers, side ? crops[side].bonus : 0);

      updateShop(state, 'stall');
      updateShop(state, 'rod');

      for (const id of ['near', 'deep'] as const) {
        const { button, label } = spots[id];
        const locked = id === 'deep' && !state.hasRod;
        const suited = inScuba(state);
        setAttr(`spot-${id}`, button, 'aria-pressed', String(state.spot === id));
        setDisabled(`spot-${id}`, button, locked || suited || (busy && state.spot !== id));
        setAttr(`spot-${id}`, button, 'data-locked', String(locked));
        setText(
          `spot-${id}-label`,
          label,
          suited
            ? `${id === 'near' ? 'Near' : 'Deep'} spot: take off your scuba gear at the house mirror first.`
            : state.hasStall && state.hasRod
              ? `${id === 'near' ? 'Near' : 'Deep'} spot: ${SCHOOLS[id].map((f) => FISH_NAME[f]).join(', ')}`
              : id === 'near'
                ? 'Near spot: minnows'
                : locked
                  ? 'Deep spot: locked. The Longer Rod opens this.'
                  : 'Deep spot: Buttonfish',
        );
      }
      return fight;
    },

    letGo() {
      letGo();
      walkLetGo();
      showWalkHeld();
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
  };
}
