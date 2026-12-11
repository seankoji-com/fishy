# fishy

Fish Simulator. A cat catches fish, sells them at the dock and saves up for a fish stall and a longer rod. It runs in a browser, on a phone or a desktop, and takes about five minutes to play through.

Play it at https://fishy.seankoji.com.

The game and its first playtest are described in [issue #1](https://github.com/seankoji-com/fishy/issues/1).

## How to play

1. Tap **Cast**. The cat drops a line at the near spot.
2. Wait for the bobber to dip. The fish on the bite meter swims into the pink part when it does.
3. Tap **Reel** within two seconds. The fish goes in the basket. If you miss, nothing is lost and you can cast again straight away.
4. Tap **Sell fish**. A minnow sells for 2 coins and a Buttonfish for 3.
5. With 6 coins, buy one of two things in the shop:
   - The **Fish Stall** replaces the market crate. It has a standing order that pays 6 coins for 2 minnows, and you can fill it as often as you like. Regular sales still work.
   - The **Longer Rod** opens the deep spot, where the Buttonfish live. Tap a spot ring on the water to choose where the next cast goes. The near spot stays open.

Three minnows pay for the first purchase. Using the new stall order or the new deep spot, two more catches pay for the other one.

Space or Enter casts and reels. Every control is a button you can reach with Tab. Progress is saved in the browser. **Start over** at the bottom of the page clears it.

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

`pnpm e2e` plays the built game in Chromium. It checks both purchase orders, a missed bite, the keyboard and saving at a phone size and a desktop size, and saves screenshots to `.artifacts/screenshots/`. Run `pnpm build` first. It needs a Chromium that Playwright can find: run `pnpm exec playwright install chromium` once, or set `FISHY_CHROMIUM` to a Chrome or Chromium binary.

## How the code is laid out

- `src/game/` holds the rules. They are pure functions of the state, the time and a random source, so the tests can play whole games without a browser. `rules.ts` covers casting, biting, selling and buying. `hints.ts` picks the hint under the scene. `clock.ts` is a game clock that stops while the tab is hidden. `save.ts` reads and writes progress.
- `src/ui/` draws the game. `art.ts` has the cat, the fish and the other drawings as SVG. `scene.ts` builds the dock scene and `app.ts` updates the rest of the page.
- `src/main.ts` connects the rules to the page.

The cat and the Buttonfish follow the original felt-tip drawing. The two "u" marks on the cat's chest are its paws. When an arm holds the rod or lifts a catch, that paw is not drawn on the chest.

## Deploy

The site is a folder of static files served by a Cloudflare Worker at https://fishy.seankoji.com. `wrangler.jsonc` points the Worker at `dist/`.

```sh
pnpm build
npx wrangler deploy
```

`wrangler deploy` needs a Cloudflare login (`npx wrangler login`) or a `CLOUDFLARE_API_TOKEN` with access to the account. CI does not deploy.
