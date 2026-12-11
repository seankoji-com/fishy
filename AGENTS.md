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
- Every acceptance criterion in issue #1 has a unit test in `src/game/rules.test.ts`. A change to prices, the bite window or the purchases needs those tests updated in the same change.
- The main button does what it showed when the press began. The game can move on between two frames, and between a finger going down and coming back up. Send presses through `press()` in `src/game/rules.ts` with the `ShownAction` that was on screen at that moment. A button drawn as not ready does nothing. Each pointer and the keyboard keep their own note of what their press began on, so presses that overlap cannot swap them. `pnpm e2e` checks each boundary on a clock it drives by hand; keep those checks when you change the button.
- Wrap every `localStorage` access in try/catch. The game must play with storage blocked.
- Every control is a real `<button>`. Mark an unavailable one with `aria-disabled`, not `disabled`, so it keeps the keyboard focus and can say why it is unavailable.
- The `gatekeeper` job in `.github/workflows/ci.yml` posts the required check `gatekeeper / all-checks-passed`, using the organisation's native CI result workflow at an approved pinned commit. When you add a validation job, list it in both `needs` and `expected_jobs` of that job. Do not add another workflow that posts the same check.

## Art

The look is felt-tip and highlighter: black marker outlines on white paper, with highlighter fills drawn 3px right and 2px down of the outline. Text stays black. Buttons differ by shape as well as colour.

Words inside the drawing all use `LETTER_SIZE` in `src/ui/scene.ts`, which comes out at 14px on a phone 360px wide. Do not letter anything smaller; make the sign bigger. Words on the water get the paper-coloured halo. `pnpm e2e` measures both.

The cat's two chest "u" marks are its paws. Standing, both are on the chest. When an arm holds the rod or lifts a catch, draw only the other paw. `src/ui/art.test.ts` checks this for every pose.

The Buttonfish keeps the round body, dot eye, c-shaped scale marks, wavy tail and hanging fin of the original drawing.
