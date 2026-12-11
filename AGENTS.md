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
- Roll every random number when the player acts: `cast()` rolls the nibbles and the bite, `hook()` rolls the size of the fish and its pulls. `tick()` takes no random source, so the same cast replays the same way at any frame rate.
- The numbers that set the difficulty are the exported constants at the top of `src/game/rules.ts`. `src/game/difficulty.test.ts` plays a thousand casts with each of several scripted players and holds their catch rates inside a range. When you change a number, run `pnpm exec vitest run src/game/difficulty.test.ts --silent=false` to read the new rates. Move a range only when the owner asked for a different difficulty.
- The main button acts the moment a press begins, on what it showed then. Hooking is timed and reeling is a hold, so neither waits for a click. Send the press through `press()` in `src/game/rules.ts` with the `ShownAction` the last frame drew, and send the end of a hold through `release()`. A button drawn as not ready does nothing. Only a press that began on a ready "Hold to reel" reels, and only until it ends. `src/ui/presses.ts` keeps one note per pointer and per key, so presses that overlap cannot swap what they do. `pnpm e2e` checks each boundary on a clock it drives by hand; keep those checks when you change the button.
- Wrap every `localStorage` access in try/catch. The game must play with storage blocked.
- Saves from every earlier version keep loading. When you add a field to the save, raise `SAVE_VERSION` in `src/game/save.ts`, give the field a default for older saves and add a test that loads one.
- Every control is a real `<button>`. Mark an unavailable one with `aria-disabled`, not `disabled`, so it keeps the keyboard focus and can say why it is unavailable.
- The `gatekeeper` job in `.github/workflows/ci.yml` posts the required check `gatekeeper / all-checks-passed`, using the organisation's native CI result workflow at an approved pinned commit. When you add a validation job, list it in both `needs` and `expected_jobs` of that job. Do not add another workflow that posts the same check.

## Art

The look is felt-tip and highlighter: black marker outlines on white paper, with highlighter fills drawn 3px right and 2px down of the outline. Text stays black. Buttons differ by shape as well as colour.

Words inside the drawing all use `LETTER_SIZE` in `src/ui/scene.ts`, which comes out at 14px on a phone 360px wide. Do not letter anything smaller; make the sign bigger. Words on the water get the paper-coloured halo. `pnpm e2e` measures both.

The cat's two chest "u" marks are its paws. Standing, both are on the chest. When an arm holds the rod, fights a fish or lifts a catch, draw only the other paw. `src/ui/art.test.ts` checks this for every pose.

The Buttonfish keeps the round body, dot eye, c-shaped scale marks, wavy tail and hanging fin of the original drawing.
