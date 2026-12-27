# Working on fishy

Fishy is a static browser game built with Vite and TypeScript. Use pnpm.

## Commands

```sh
pnpm install
pnpm dev             # local dev server
pnpm lint
pnpm typecheck
pnpm format:check    # `pnpm format` rewrites files
pnpm test            # Vitest, runs once
pnpm build           # writes dist/
pnpm e2e             # plays dist/ in Chromium; run `pnpm build` first
```

Run lint, typecheck, format:check, test and build before you hand work back. CI runs them through the organisation's reusable Node workflow, which calls the script `prettier:check`. Keep that script and `format:check` in step.

## Rules for changes

- Game rules live in `src/game/` and stay pure. They take the state, the time and a random source as arguments. Do not call `Date.now`, `Math.random`, timers, the DOM or storage from there.
- Every acceptance criterion in issue #1 has a unit test in `src/game/rules.test.ts`. A change to prices, the hook window, the fight or the purchases needs those tests updated in the same change.
- Roll every random number when the player acts: `cast()` rolls the visitors to the circle and the bite, `hook()` rolls the size of the fish and its pulls. `tick()` takes no random source, so the same cast replays the same way at any frame rate. Customers read the rolls kept in `state.crowd.rolls`. `src/main.ts` refills them with `rollCrowd()` when a game starts and after each press and purchase.
- A cast keeps its visitors in `WaitingPhase.visitors`: fish that only look, tiddlers and things that are not fish, one at a time, then the bite. `hook()` decides what a strike does from who is in the circle at that moment: a fight, `small`, `snag` or `spooked`. A tiddler pulls the bobber under just as a bite does, and the cat reacts the same way, so the size of the shadow is the only thing that tells them apart on screen. Keep it that way: do not add a cue to the button, the hint or the cat that gives the tiddler away. Screen readers get the difference in words, from `waterNews()` in `src/ui/view.ts` and the "A bite!" alert.
- `rollCast()` takes the same four rolls for every visitor. `castDice()` in `src/game/test-helpers.ts` lines the dice up for a test, and `e2e/playthrough.mjs` has its own copy.
- The dock is a line from 0 at the stall to `DOCK_LENGTH` at the edge, with the places in `PLACE_X`. A walk is stored as where and when it began (`Walk`), and `catX()` works out where the cat is from the time, as `fightAt()` does for a fight. Customers come and go inside `tick()` in the order it happens, so a late frame gives the same queue as an early one. `src/game/world.test.ts` covers walking, the bucket and the customers.
- A customer's order is settled when they arrive and never changes, not even after a catch. After each sale the dock goes quiet for a rolled gap so the cat can fill the bucket. Rare fish are only ever ordered by a newcomer while one is in the paw or the bucket, so every order can be filled.
- A change to the customers (how often they come, their patience, what they ask for) needs the two route tests in `src/game/rules.test.ts` to pass: a player who serves customers as they come still earns both purchases with five catches. Run `pnpm exec vitest run src/game/rules.test.ts --silent=false` to read how long each route takes.
- The numbers that set the difficulty are the exported constants at the top of `src/game/rules.ts`. `src/game/difficulty.test.ts` plays a thousand casts with each of several scripted players and holds their catch rates inside a range. When you change a number, run `pnpm exec vitest run src/game/difficulty.test.ts --silent=false` to read the new rates. Move a range only when the owner asked for a different difficulty.
- The main button acts the moment a press begins, on what it showed then. Hooking is timed and reeling is a hold, so neither waits for a click. Send the press through `press()` in `src/game/rules.ts` with the `ShownAction` the last frame drew, and send the end of a hold through `release()`. A button drawn as not ready does nothing. Only a press that began on a ready "Hold to reel" reels, and only until it ends. `src/ui/presses.ts` keeps one note per pointer and per key, so presses that overlap cannot swap what they do. `pnpm e2e` checks each boundary on a clock it drives by hand; keep those checks when you change the button.
- What the main button offers depends on where the cat stands: `shownAction()` returns Cast, Hook and Reel at the edge, "Put in bucket" at the bucket and Sell at the stall. Anywhere else it returns `go`, which names the place to walk to, and a press walks there; at the stall with nothing left to sell it leads back to the edge. After sunset it returns `home`, and a press walks home. A `go` or `home` is not ready for `SIGN_SETTLE_MS` after a catch or after sunset, so a press meant for the button before cannot send the cat off. The same wait applies while a press is still down and after any press on the main button, so a double tap or a mashing thumb never walks: `rested()` in `src/ui/presses.ts`, asked when the button is drawn and again when a press begins. A mouse click or tap on any other dock button hands the focus back to the main button, so Space still casts; a button reached with the keyboard keeps it. A ready Sell carries the id of the customer it was drawn for, and the press serves that customer or nobody. Give a new action a case in `shownAction()`, `press()` and `actionLabel()` in `src/ui/app.ts`.
- Walking is a hold. An arrow key or arrow button calls `walkStart()` when it goes down and `walkEnd()` when it comes up, and `createWalkHolds()` in `src/ui/presses.ts` keeps one note per held arrow. A tap on a place calls `walkTo()`. Both a held left arrow and a tap on the stall stop at x = 0. Only a fresh left press there walks home. Keep Sell on the main button and label the available left arrow "Walk home". The sign and Farm button call `walkHome()` from anywhere on the pier. Refuse while the line is out. Store the request on the walk and cancel it on a new movement or gameplay action. At night `yard.open()` restores the Westont path before the yard. The walk down the yard path passes the breeding portal without stepping through it.
- Sunset ends unhooked casts, sales and arrivals. Keep the dock clock running for fights and walks. On departure, put any carried fish in the bucket and save it with `onPier: false`. On reload, resume on the pier with a carried fish or a saved night visit. Otherwise restore Westont or the house if saved there, or start in the yard.
- Shift held with an arrow runs, on the dock (`setRunning()`) and at home. On the dock Shift alone still charges a cast.
- At home the cat walks the yard with all four arrows and uses things with Space. `src/game/yard.ts` works out where the cat is from the time, as `catX()` does on the dock, and `spotAt()` says what Space would use. Every Space action also has a button, for touch and screen readers. Walking off the right-hand edge in daylight goes to the dock, and that is the only way there: the signed path runs along the bottom of the yard, and a tap on the sign (`#path`) or Escape walks the cat down it. At night the same path leads to Westont. Do not add a button that jumps to the dock. `src/game/yard.test.ts` covers it.
- Westont keeps reservations in `dinner.guests`. Only delivery spends ingredients and counts a meal. Keep `dinnerAction()`, `advanceDinner()` and `validDinner()` in step. A saved shift resumes paused. `farm.haul` tracks today's dive and `unpack()` moves the haul to the fridge once.
- Eggs are laid onto the barn floor (`farm.laid`) and wait there until the cat picks them up.
- The fish breeding centre opens at `BREEDING_AT` lifetime catches. Its rules are in `src/game/breeding.ts` and the boxes are in `farm.boxes`; `src/game/breeding.test.ts` covers them. The centre is a second place in the home dialog, walked like the yard and reached by stepping on the portal.
- The barn is the third place in the home dialog, after the yard and the breeding centre: `where` is `'barn'`, `barnSpots()` in `src/game/yard.ts` lists what Space can use, and `drawBarn()` in `src/ui/farm.ts` shows its buttons only there. The place is not saved. Eggs lying in front of the barn win Space over going in, and `#barn-door` over the roof always goes in.
- The animals, their prices, where they are at any time and the grumpy one's poo are in `src/game/barn.ts`, which takes only types from the farm and the rules so there is no import cycle. `src/game/barn.test.ts` covers it, and `src/ui/barn-art.ts` draws it from a child's drawings, so keep the wonky shapes. The rainbow's six bands match the six animals, one each: a change to the number of animals changes the rainbow too. In the barn, whatever stands nearer than the cat is drawn again over it with `<use>` (`overTheCat()`). A button that turns up under the pointer (the farmer's choices, the barn's things, the yard's footer after the barn) ignores the pointer for `SETTLE_MS`, through `unlessEcho()`. Keyboard presses always count.
- Space at the front door or a tap on `#front-door` enters the house. Before the purchase Bloop sleeps on the cushion. Inside, arrows walk to the furniture and Space uses it. Only at the mirror can Bloop use Space or Wardrobe to put on or take off scuba gear by day. `changeGear()` checks the location and the Abyssal Coil. The Deep Sea is fished only in scuba gear while `state.spot` is `ocean`.
- The house restores from `farm.insideHouse`. Keep the kitten’s name, hearts and toys played today in the save. Only sleep resets daily hearts. The feather wand counts delivered meals from `farm.meals`.
- Wrap every `localStorage` access in try/catch. The game must play with storage blocked.
- The game installs as an app and plays offline. `sw/plugin.mjs` writes `sw/service-worker.js` to `dist/sw.js` with the list of every built file. The manifest, icons, robots.txt and sitemap are in `public/`. After changing the look of the dock or the favicon, run `pnpm build && node scripts/make-images.mjs` to redraw the icons and `public/social.png`.
- Saves from every earlier version keep loading. When you add a field to the save, raise `SAVE_VERSION` in `src/game/save.ts`, give the field a default for older saves and add a test that loads one.
- Every control is a real `<button>`. Mark an unavailable one with `aria-disabled`, not `disabled`, so it keeps the keyboard focus and can say why it is unavailable.
- The `gatekeeper` job in `.github/workflows/ci.yml` posts the required check `gatekeeper / all-checks-passed`, using the organisation's native CI result workflow at an approved pinned commit. When you add a validation job, list it in both `needs` and `expected_jobs` of that job. Do not add another workflow that posts the same check.

## Art

The look is felt-tip and highlighter: black marker outlines on white paper, with highlighter fills drawn 3px right and 2px down of the outline. Text stays black. Buttons differ by shape as well as colour.

Words inside the drawing all use `LETTER_SIZE` in `src/ui/scene.ts`. It comes out at 16px or more on every screen the game is made for, starting with a tablet at 1024 by 768, and at 14px or more on the smallest screen it supports, a phone on its side at 667 by 375. Do not letter anything smaller; make the sign bigger. Words on the water get the paper-coloured halo. `pnpm e2e` measures both at those sizes, and `src/ui/art.test.ts` checks the sum with `sceneScale()`. Order bubbles show pictures of fish and no words.

Fish in the water are shadows with no outline. Things that are not fish (`thing()` in `src/ui/art.ts`) are outlined drawings afloat on the water, so shape tells them from fish and colour does not have to. A tiddler is the minnow's shadow at `TIDDLER_SIZE`, well under half the size of either proper fish. A fish at the bait sits to one side of the bobber (`BAIT_SPOT`), clear of the splash.

The cat's two chest "u" marks are its paws. Standing or walking with free paws, both are on the chest. When an arm holds the rod, fights a fish, carries a catch or serves a customer, draw only the other paw. `src/ui/art.test.ts` checks this for every pose and every step of the walk.

A drawing that faces the other way is mirrored with `mirror` in `sketch()`, which keeps the highlighter right and down of the outline.

## Layout

The game is made for a wide screen: a tablet on its side (1024 by 768, 1180 by 820, 1366 by 1024) or a desktop (1280 by 800, 1440 by 900, 1920 by 1080). A phone on its side (844 by 390, down to 667 by 375) must stay playable. A phone held upright gets the "Turn sideways to play" note, and the game still plays behind it.

- The drawing is 640 by 400 units and is as big as fits the screen. `--u` in `src/styles.css` is the size of one unit in pixels. Size everything round the drawing from `--u` with a `clamp()`, so the page keeps its proportions, and keep text there at 14px or more.
- Nothing scrolls. The coins, the hint and the shop go along the top over the sky. The arrows go in the bottom left corner and the main button in the bottom right, over open water. Keep the sky above y 75 and the water below y 348 free of play for them.
- On a screen of another shape the dock and the water carry on past the edges of the drawing (`BLEED` in `src/ui/scene.ts`). Draw anything that crosses an edge with the `wob-wide` filter.
- `fitsTheScreen()` in `e2e/playthrough.mjs` checks every one of those screens: nothing scrolls, the controls are on the screen, and nothing laid over the drawing covers the cat, the stall, the bucket, the rod or the spots. Run it for a new control.

## Animation

Everything in the scene moves, and all of it is worked out from the game time passed to `frame()` in `src/ui/scene.ts`. That keeps the rules pure and lets `pnpm e2e` step the picture by hand.

- `update()` redraws a layer when its key changes. `frame()` moves things by attribute, through `move()`, which writes only what changed.
- Things that move for show (the wobble of the line, the water, the clouds, the tail, the fish in the bucket) step every `AMBIENT_MS`. Things the player steers or reads (the cat's walk, the customers, the line and the fish in a fight) move every frame.
- Give a drawing that moves the `wob-m` filter. The `wob` filter covers the scene and stays where it is.
- `Motion.calm` is reduced motion. The line does not wobble and nothing shakes, bobs or flies, but the cat still walks, breathes and blinks, and the clouds and the water drift slowly. Give every new movement a calm form.
- `src/main.ts` runs the one `requestAnimationFrame` loop and stops it while the page is hidden.

The Buttonfish keeps the round body, dot eye, c-shaped scale marks, wavy tail and hanging fin of the original drawing.
