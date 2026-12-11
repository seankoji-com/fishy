# fishy

Fish Simulator. A cat catches fish, sells them at the dock and saves up for a fish stall and a longer rod. It runs in a browser, on a phone or a desktop, and takes about five minutes to play through.

Play it at https://fishy.seankoji.com.

The game and its first playtest are described in [issue #1](https://github.com/seankoji-com/fishy/issues/1).

## How to play

1. Tap **Cast**. The cat drops a line at the near spot and the main button turns into **Hook!**.
2. Watch the bobber. A nibble makes it twitch. A bite pulls it right under with a splash, and a "!" pops up over the cat. The button does not tell you which is which.
3. Tap **Hook!** while the bobber is under. You get about a second for a minnow and three quarters of a second for a Buttonfish. A tap at any other time scares the fish off, and so does a tap at a nibble.
4. Fight the fish. Hold **Hold to reel** to pull it towards the dock. Holding loads the line, and the tension meter under the scene shows how much. Every second or two the fish pulls. The cat strains, the water says "Pulling!" and the button turns pink. Let go until it stops, then hold again. If the meter fills, the line snaps. If you leave the fish alone too long, it swims away.
5. Reel the fish all the way in and it goes in the basket. The cat holds it up and says how long it is, such as "Minnow, 7 cm!". The dock keeps your biggest minnow and your biggest Buttonfish, and a bigger one gets a "New best!".
6. Tap **Sell fish**. A minnow sells for 2 coins and a Buttonfish for 3, whatever their size.
7. With 6 coins, buy one of two things in the shop:
   - The **Fish Stall** replaces the market crate. It has a standing order that pays 6 coins for 2 minnows, and you can fill it as often as you like. Regular sales still work.
   - The **Longer Rod** opens the deep spot, where the Buttonfish live. Tap a spot ring on the water to choose where the next cast goes. The near spot stays open.

A lost fish costs nothing. The basket and the coins stay as they were, and you can cast again straight away.

Three minnows pay for the first purchase. Using the new stall order or the new deep spot, two more catches pay for the other one.

The first fish is easier than the rest. It nibbles at most once, it gives you a second and a half to hook it, and it pulls gently enough to land with the button held down the whole time. After that a minnow takes about four seconds to land and a Buttonfish about six.

Space or Enter presses the main button, and you hold the key to reel. Every control is a button you can reach with Tab. Assistive technology that can click but not hold starts reeling with one click and stops with the next. Progress is saved in the browser. **Start over** at the bottom of the page clears it.

## Run it locally

You need [pnpm](https://pnpm.io) and Node 22 (22.13 or newer), Node 24, or Node 26 or newer. The lint and test tools do not support Node 23 or 25.

```sh
pnpm install
pnpm dev
```

`pnpm dev` prints a local address to open in a browser.

## Checks

```sh
pnpm lint            # ESLint
pnpm typecheck       # tsc
pnpm format:check    # Prettier
pnpm test            # Vitest unit tests
pnpm build           # production build in dist/
```

CI runs the same checks on every pull request.

`pnpm test` includes `src/game/difficulty.test.ts`, which plays a thousand casts with each of several scripted players and checks how many fish each one lands. A player who reads the bobber and lets go on the pulls lands nearly every fish. One who never lets go loses every fish after the first, and one who strikes at the first twitch scares off at least two casts in three. Change a number in `rules.ts` and these tests tell you whether the game is still fair.

`pnpm e2e` plays the built game in Chromium and saves screenshots to `.artifacts/screenshots/`. Most of it runs the page on a clock, on frames and on dice that the script drives by hand, so each press lands at an exact moment and every run is the same. It checks both purchase orders at a phone size and a desktop size, and a whole cast at 360px wide with a nibble, a bite, a fight, a catch, a snap, a scared fish and an escape. It also checks the keyboard, touch, saving and the size of the lettering. One part plays on the real clock. Run `pnpm build` first. It needs a Chromium that Playwright can find: run `pnpm exec playwright install chromium` once, or set `FISHY_CHROMIUM` to a Chrome or Chromium binary.

## How the code is laid out

- `src/game/` holds the rules. They are pure functions of the state, the time and a random source, so the tests can play whole games without a browser. `rules.ts` covers casting, nibbles and bites, hooking, the fight, selling and buying, and holds every number that sets the difficulty. `hints.ts` picks the hint under the scene. `clock.ts` is a game clock that stops while the tab is hidden. `save.ts` reads and writes progress.
- `src/ui/` draws the game. `art.ts` has the cat, the fish and the other drawings as SVG. `scene.ts` builds the dock scene and moves the rod, the line and the fish during a fight. `view.ts` works out what to draw from the state. `presses.ts` keeps track of which mouse button, finger or key is holding the main button. `app.ts` updates the rest of the page.
- `src/main.ts` connects the rules to the page.

The cat and the Buttonfish follow the original felt-tip drawing. The two "u" marks on the cat's chest are its paws. When an arm holds the rod or lifts a catch, that paw is not drawn on the chest.

## Deploy

The site is a folder of static files served by a Cloudflare Worker at https://fishy.seankoji.com. `wrangler.jsonc` points the Worker at `dist/`.

```sh
pnpm build
npx wrangler deploy
```

`wrangler deploy` needs a Cloudflare login (`npx wrangler login`) or a `CLOUDFLARE_API_TOKEN` with access to the account. CI does not deploy.
