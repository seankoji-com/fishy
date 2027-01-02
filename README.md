# fishy

Fish Simulator. A cat catches fish, carries them to its bucket, sells them to the customers who come to the dock, and saves up for a fish stall and a longer rod. It runs in a browser and takes about five minutes to play through. It is made for a wide screen: a tablet on its side or a desktop. A phone on its side works too, and a phone held upright is asked to turn.

Play it at https://fishy.seankoji.com.

The game and its first playtest are described in [issue #1](https://github.com/seankoji-com/fishy/issues/1).

## How to play

The drawing fills the screen: a long dock from the shore on the left to the water on the right. The coins, the hint and the shop sit along the top of it. The arrows are in the bottom left corner, the main button is in the bottom right, and nothing scrolls.

The dock has three places. The cat fishes from the edge, over the water on the right. The bucket stands in the middle. The stall is at the shore end on the left, where the customers queue. The one main button does whatever the place the cat stands at is for.

1. At the edge, tap **Cast**. The cat throws a line to the near spot and the main button turns into **Hook!**.
2. Watch the water around the bobber. Things come to it one at a time, and most of them are not worth hooking:
   - A proper fish is a full-size shadow that glides in. Some only circle the bobber, perhaps with a nibble, and swim off. Not all fish bite.
   - A tiddler is a tiny shadow that darts. It nibbles, and it can pull the bobber right under just as a bite does.
   - A leaf, an old boot, a bottle or a crab floats through on top of the water and bumps the bobber.
3. Tap **Hook!** only when a proper fish has the bobber right under. You get three seconds for your first catch. After that you have 2.2 seconds for a minnow or 1.9 seconds for a Buttonfish. The bobber and the "!" over the cat look the same for a tiddler's tug, and the button does not tell you which is which, so look at the size of the fish. A tap at the wrong time loses the cast:
   - with an object at the bait you snag it ("Snagged a boot!"), and the cat throws it back;
   - with a tiddler at the bait you hook the tiddler ("Too small! Let it go."), and the cat lets it go;
   - at any other time the fish swims off ("Too soon!").

   About one cast in sixteen ends with no bite at all ("Nothing's biting. Cast again.").

4. Hold the reel button to pull the fish towards the dock. Let go when the fish pulls or you see "Line tight!" A heavy Buttonfish can strain the line even in calm water. Wait for "Hold to reel" before you pull again. If the tension meter fills, the line snaps. If you wait too long, the fish swims away.
5. Reel the fish all the way in and the cat holds it up, with its length lettered beside it, such as "Minnow" and "7 cm!". The dock remembers your biggest catch of each kind, and a bigger one gets a "New best!".
6. Walk left or tap the stall to sell straight from the cat’s paw. To save the fish for later, stop at the bucket and choose **Put in bucket**.
7. Customers wait as long as you need. Check their pictures and press **Sell** at the stall. One minnow pays 1 coin and a Buttonfish pays 3. A pair can come from the bucket or from one minnow in the bucket and one in the cat’s paw. If neither customer in a full queue can buy anything, the second one asks for a fish you have.
8. Your first dock upgrade costs 3 coins. The other costs 6.
   - The **Fish Stall** replaces the market crate. It brings customers more often, and some of them pay 6 coins for 2 minnows. Customers who want one fish still come.
   - The **Longer Rod** opens the deep spot, where the Buttonfish live, and customers start to ask for them. Tap near or deep on the water to choose where the next cast goes. The near spot stays open.

Away from the place it is needed, the main button names that place, such as "Walk to the bucket", with an arrow pointing the way, and pressing it walks there. The sign stays grey until the button has been left alone for a moment, so a double tap never walks by accident. Customers only ask for fish you can catch.

A lost cast costs nothing. The bucket and the coins stay as they were, and you can cast again straight away, or after the second it takes the cat to let a tiddler or a snag go.

Three minnows pay for the first purchase. Using the stall's two-minnow customers or the new deep spot, two more catches pay for the other one.

Once you own both dock upgrades, six more fish start biting. The second customer in line will ask for one you have. They prefer the fish in your paw, then the most valuable new fish in your bucket.

| Share of sellable bites | Near                 | Coins | Deep              | Coins |
| ----------------------- | -------------------- | ----- | ----------------- | ----- |
| 55%                     | Minnow               | 1     | Buttonfish        | 3     |
| 20%                     | Sharp-nose Mousefish | 2     | Zebra Eel         | 3     |
| 15%                     | Flying Fish          | 3     | Striped Barracuda | 4     |
| 10%                     | Parrotfish           | 4     | Anglerfish        | 5     |

After the introductory catches a chunky-rabid seal can bite at either regular spot. Its longer fight pays 20 coins at the pier. Keep one with a Sharp-nose Mousefish and three Buttonfish for Nightmare Fish at Westont. Each cast also has a 2% chance of a giant candy cane. Land the fish to keep both. Wait for a customer to order the cane for 30 coins.

The first fish is easier than the rest. Nothing else comes to the bait, it gives you three seconds to hook it, and it pulls gently enough to land with the button held down the whole time. The next two casts bring one visitor at most, and the hint names it ("Not a fish. Leave it!"). From the third catch on a cast can bring two visitors at the near spot and three at the deep spot. After that a minnow takes about three seconds to land and a Buttonfish about six. A Buttonfish is heavy: the line loads all the while you reel it, so after a long calm stretch there is little left for the pull. Ease off for a moment in the calm and it comes in.

With the Longer Rod, tap **Space** or **Shift** to cast near. Hold it until the button says **Far** (just over half a second), then release to cast deep. Enter and the on-screen Cast button use the selected spot. Press Space or Enter to hook, then press again and hold to reel. The left and right arrow keys walk the cat while they are held, and so do the two arrow buttons in the bottom left corner. On a tablet the arrows are under your left thumb and the main button under your right. Let go near a place and the cat takes the last steps to it. A tap on the stall, the bucket or the end of the dock walks the cat there. Every control is a button you can reach with Tab. Assistive technology that can click but not hold starts reeling with one click and stops with the next, and a click on an arrow walks to the next place.

Everything in the drawing moves: the marker lines wobble, the water and the clouds drift, the cat breathes, blinks and swishes its tail, and the fish in the bucket flop. If your device asks for reduced motion, the wobble, the shaking and the things thrown through the air are left out, and the rest slows down.

Progress is saved in the browser, a fish in the cat's paw included. The customers start again when you come back. Choose **Start over** at the bottom of the dock to clear your save. On a phone, open **Pause** at the dock to find it. The game asks before it clears anything.

## Analytics

https://fishy.seankoji.com records page views in Google Analytics 4, measurement ID `G-CPGFRHX5XH`. The game sends no events of its own. Google's tag collects the page address and title, the referrer, browser, device, screen size, language and an approximate location, and sets `_ga` cookies to tell visits apart. It also records Google's own visit and engagement events. Google signals and ad personalisation are off. Saves and game progress are not sent.

The tag is added after the page loads, and only on `fishy.seankoji.com`: previews, local builds and tests send nothing. The game plays the same when Google is blocked or the player is offline, and offline page views are not recorded. See `src/analytics.ts`.

## A night at home

Follow the sign at the bottom of the yard to the pier. You have three minutes of daylight. The clock stops at home and while the tab is hidden. After one sale you can end the day early at home. At sunset finish any fight, then stay as long as you like. The main button says **Walk home**, and you can also press left again at the stall or tap the sign. Bloop puts the catch in the bucket and passes Westont on the way home.

You start with a cushion and a fishbowl. Tap **Farm** and buy a house for 4 coins to open **Upgrades**. A barn costs 10 coins and starts empty. Buy up to three chickens for 3 coins each. Each chicken lays one egg every one to three days. Tap the button beside the barn to sell one egg for 1 coin. Eggs keep overnight. An apple tree costs 8 coins and grows three apples at dawn. Pick an apple for 1 coin or keep it for dinner once you own Westont.

Buy a row of four garden beds for 6 coins. A second row costs another 6. Select a seed and tap an empty bed to pay for it. A carrot seed costs 1 coin and grows overnight. A melon seed costs 2 coins and takes two nights. Until you own a restaurant, picking a crop sells it immediately for 1 coin more than the seed cost. Once you own Westont, picked crops stay in the fridge until you cook them.

Once you own the barn, go in: tap its roof, or stand in front of it and press **Space** when no eggs are lying there. The farmer by the car sells six animals: the Pink Blob (8 coins), the Pig (10), the Penguin (12), the Lobster (14), Grumpy (16) and the Gem Turtle (20). Tap an animal or press Space beside it to pat it. Each one adds a band to the rainbow on the wall, and with all six home a rainbow comes out behind the barn by day. Grumpy leaves a poo each night, up to three. Scoop it and the slowest growing bed is ready one night sooner. With nothing growing, the poo waits.

Open **Upgrades** to buy more space for rare fish. The bowl holds one fish, the garden pond holds two (12 coins), and the large pond holds six (28 more coins). Older saves get enough room for every fish you already have.

Buy the diving suit for 24 coins to **Dive the reef** once a day. Hold the arrow keys or the on-screen arrows to swim. Line up the net with an ingredient. Press **Space** or tap **Net** when Bloop gets close. The Return button shows how long it takes to reach the boat. You can collect all six, but if you run out of air or reload underwater, you lose the whole haul. Tap **Sprint** during a swim to double your speed for two seconds or for the rest of the return trip. The Fish Stall gives you a second sprint and the Longer Rod adds six seconds of air.

At night, sell your haul for one coin per catch. Once you own the suit, you can buy Westont for 36 coins. Your dive ingredients then keep overnight, even if you skip dinner. The day's special pays two extra coins.

Buy the house and catch two ordinary fish at a spot to attract rare visitors there. Look for the forked tail of a Cometfin near the dock. In deep water, watch for the tall fins of a Whiskerfin, the wide wings of a Moonray or the crown of the legendary Queen Fish. With both dock upgrades, two more legends can visit. Look for the eight arms of the One-toothed Octopus near the dock and the crown and open jaws of King Chompy-fish in deep water. Leave room in the pond for them. Each has a 6% chance of taking an eligible bite at its spot. Hook a visitor and reel it all the way in to bring it home. If it escapes, it can visit again.

## Dinner at Westont

Follow the yard sign at night. Bring enough food for two on opening night. Two minnows will do. Go inside and open the doors for 90 seconds of service. Use the arrows to walk and Space to work, or tap a station or guest to walk there and help them.

Seat a party at the desk, ask each guest for their order, then visit the kitchen. Carry the plate to the marked guest. Once everyone at the table has finished, tap the dirty dishes to clear them before seating another party. Soy sauce earns one extra coin. Hand takeaway orders over at the desk for 20 extra coins. When you sell out, close at the desk. When the bell rings, any unused food goes back into storage.

After your first shift you can buy and move tables, hire Moomoo for reception or hire Squirlez to wait tables. Squirlez collects plates from the kitchen, serves guests and clears their dishes. Bloop still cooks and hands over takeaway bags.

## Back home

Step through the house door. Change into scuba gear at the mirror once you have the Abyssal Coil. Keep one fish in the bucket each day and choose **Feed** in the house. Bloop uses the cheapest fish first. A hungry kitten skips bedtime snuggles and loses up to five friendship hearts overnight. Name the kitten, cuddle it and try the toys in the drawers. Each game earns one heart the first time you finish it each day. Catch a Buttonfish for the plush toy and serve ten meals for the feather wand.

## Grow the reef

Make a sale to grow coral under the dock. Earn six coins to meet the seahorse. Spending coins counts towards that goal too. Buy both upgrades to bring in a turtle, serve two minnows in one order to open the pearl shell, then land a Buttonfish at least 24 cm long to crown the turtle. The game remembers earlier catches and orders.

During a fight, the colour filling the reel button shows how close the fish is to landing. Watch the separate Snap! meter to see how tight the line is. Press P or tap Pause at home, on the dock or during a dive. During dinner, pause and choose **Settings**. A break stops the clock, including your air supply on a dive. Music and FX start on after your first input. Switch **Calm** on to reduce motion. If your device already requests reduced motion, Calm stays on. The browser remembers your choices when storage is available. The tune slows down at bedtime. Listen for the float going under, then check the size of the shadow before you hook.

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

`pnpm test` includes `src/game/difficulty.test.ts`, which plays a thousand casts with each of several scripted players and checks how many fish each one lands. In the seeded tests a player who reacts in 300 to 400 milliseconds lands about 95% of minnows and 94% of Buttonfish. Holding the button through every pull loses most minnows and all Buttonfish after the first catch. Striking at the first movement catches about a third of minnows and a quarter of Buttonfish.

`pnpm e2e` plays the built game in Chromium and saves screenshots to `.artifacts/screenshots/`. Most of it runs the page on a clock, on frames and on dice that the script drives by hand, so each press lands at an exact moment and every run is the same. It checks both purchase orders with real customers, at 1280 by 800 with the mouse and at 1024 by 768 with a finger. It plays the whole loop at 1280 by 800 with the keyboard and at 1024 by 768 with a finger: a boot snagged, a tiddler let go, a tiddler's tug left alone, a fish that circles and swims off, a bite, a fight, a catch, the walk to the bucket with the arrow button, the walk to the stall with the arrow key, a queue, a sale and a purchase, and then a snap, a scared fish and an escape. It checks presses that land just either side of a change, the keyboard, touch and saving. On every screen size the game is made for, it checks that nothing scrolls, that the controls are on the screen and cover none of the play, and that the lettering in the drawing is 16px or more. A phone on its side gets a shorter run, with lettering of 14px or more, and a phone held upright is checked for the note that asks to be turned. It also checks that the drawing moves, and that reduced motion calms it. One part plays on the real clock. Run `pnpm build` first. It needs a Chromium that Playwright can find: run `pnpm exec playwright install chromium` once, or set `FISHY_CHROMIUM` to a Chrome or Chromium binary.

## How the code is laid out

- `src/game/` holds the rules. They are pure functions of the state, the time and a random source, so the tests can play whole games without a browser. `rules.ts` covers casting, the visitors to the bait, the bite, hooking, the fight, walking the dock, the bucket, the customers, selling and buying, and holds every number that sets the difficulty. `hints.ts` picks the hint under the scene. `clock.ts` is a game clock that stops while the tab is hidden. `farm.ts` tracks home upgrades, crop growth and the fridge. `dive.ts` handles swimming and air. `barn.ts` keeps the animals in the barn and their poo. `dinner.ts` runs Westont, and `save.ts` restores earlier saves.
- `src/ui/` draws the game. `art.ts` has the cat, the customers, the fish, the things that are not fish and the other drawings as SVG. `scene.ts` builds the dock scene and moves everything in it: the cat, the customers, the line, the fish and the weather. `view.ts` works out what to draw from the state. `presses.ts` keeps track of which mouse button, finger or key is holding the main button or an arrow. `app.ts` updates the rest of the page. `src/styles.css` lays the page out round the drawing and sizes everything from the size of the drawing.
- `src/main.ts` connects the rules to the page.

The cat and the Buttonfish follow the original felt-tip drawing. The two "u" marks on the cat's chest are its paws. When an arm holds the rod, carries a catch or hands a fish to a customer, that paw is not drawn on the chest. A spotted cow visits first. A duck, frog, rabbit, octopus and jellyfish also come to buy fish.

## Deploy

The site is a folder of static files served by a Cloudflare Worker at https://fishy.seankoji.com. `wrangler.jsonc` points the Worker at `dist/`.

```sh
pnpm build
npx wrangler deploy
```

`wrangler deploy` needs a Cloudflare login (`npx wrangler login`) or a `CLOUDFLARE_API_TOKEN` with access to the account. CI does not deploy.
