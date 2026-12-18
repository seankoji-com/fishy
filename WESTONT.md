# Fishy • Bloop and Westont

Bloop fishes for three minutes of daylight. At sunset the player can linger on the pier, then walk past Westont on the way to the farm. Dinner starts when Bloop opens the doors. After service, Bloop can play with the kitten and sleep until morning.

Build in the order below. "Default." marks the rest of its paragraph or list item as a proposal for playtesting. Keep the children's spelling and Fishy's black marker lines, white paper and offset highlighter fills.

## 1. Walk home under the stars

First implement the dock at night, using the existing farm as the destination until the path is ready.

Move the sun left to right with the daylight clock, overhead at 90 seconds remaining. At zero show the moon, stars and a lit stall. Bloop stays on the pier until the player walks home. Default. Keep the sun below the top controls and visible in reduced motion. Announce the last 30 seconds and sunset.

### Sunset and departure

- Default. End sales, new arrivals and unhooked casts at zero. Let the queue file out without new orders. Finish any hooked fight, keep the catch in Bloop's paw and allow walking. Unavailable Cast and Sell buttons explain "It's night. Walk home to rest." Keep the early end after a sale.
- Default. Use the stall at x = 0 as the trailhead. A held left arrow or tap on the stall stops there. Leave only on a fresh left press begun at the stall, ignoring key repeats. Keep the main action there as Sell. Show a "Walk home" hint and a separate sign button so the exit is discoverable.
- Default. The new sign beside the stall and the existing visit button both request a walk to the stall followed by departure, even from across the dock. At the stall they leave immediately. Reject requests while the line is out. A new movement or gameplay action cancels the pending departure. Releasing the original tap does not. Sunset alone neither requests nor cancels departure. Charge daylight until arrival, including on a cancelled walk. Pause the fishing clock away from the pier.
- Default. On departure, move the carried fish to the bucket once and save the transfer and location together. Return by the existing signed path during daylight.

Separate the deadline for fishing and customer arrivals from ongoing movement and fights in src/game/rules.ts. Replace the sunset auto-stow and walk reset. Handle a fresh left press at the stall before the normal movement boundary check. In src/main.ts replace automatic visitFarm and the carrying refusal with deliberate departure. Draw the sun from timeLeft in src/ui/scene.ts. Use a real sign button, LETTER_SIZE and fitsTheScreen().

In src/ui/app.ts keep the left arrow available at the stall when departure is allowed. Label it "Walk home" so keyboard and touch input reach the same rule. Update the dock instructions in AGENTS.md when implementing this change.

### Reload and verification

Default. In stage 1 raise SAVE_VERSION from 13 to 14. Store onPier on entry and clear it on departure. At night restore a saved pier visit at the dock edge with zero daylight, with or without a held catch. Otherwise restore home at night. For older saves infer location from whether Bloop carries a fish. Preserve today's daytime startup rule of home unless carrying. Clear transient inputs and pending departure on load. Resume the night pier clock for walking without restarting daylight.

Default. Set onPier whenever Bloop enters the dock, including a reset that starts there. Clear it on every arrival home, including daytime startup. A reload ends an unfinished fight as it does today. Only landed catches persist.

**Check.** Cross zero in small steps and one late frame while idle, casting, walking, fighting or carrying. A hook, cast or sale at zero fails. Wait a minute, walk both ways, then leave. Each landed fish survives once. Check night reload, pause, hiding, early end and return after sleep. Reload by day with empty paws, end the day at home after a sale and reload again. Bloop must still be home. No free daylight or involuntary departure.

Test held left versus a second press, tap-to-stall versus sign, a cancelled visit and a requested walk spanning sunset. Test version 13 migration and night reload on both sides of departure. Replace the automatic home expectation in e2e/playthrough.mjs with a deliberate exit and keep the earnings check. Rerun both purchase routes and the difficulty suite.

## 2. Pass Westont and stock the kitchen

Update the yard path instructions alongside this stage. At night the route ends at Westont. Only the daytime route reaches the dock.

Put Westont on the path between the pier and farm. Draw the roof sign, divided oval window, low left door and queue of real guests. Default. Keep the existing restaurant purchase and prerequisites. Allow night travel from the farm back to Westont without reopening fishing. Let Bloop skip dinner and sleep.

Keep unsold fish in one bucket for cooking and next-day pier sales. Keep harvested ingredients and dive supplies in a fridge across nights. Default. Separate today's dive allowance from stored supplies. Keep unpicked garden rules and pre-restaurant sales. Stop automatic side dishes spending restaurant supplies. Replace instant restaurant payouts when stage 3 lands.

### Automatic menu

Offer every feasible dish. Rare fish only go into named recipes. Default. Use minnows then Buttonfish for ordinary slots, one of each listed ingredient unless specified, existing melon for watermelon and one fruit plus one vegetable for salad. Retain existing dive and egg dishes and their applicable specials. Keep these prices fixed.

| Dish                      | Ingredients                                                                   | Coins | Takeaway |
| ------------------------- | ----------------------------------------------------------------------------- | ----: | -------: |
| Sushi                     | Ordinary fish                                                                 |    10 |       30 |
| Salad                     | Garden fruit and vegetable                                                    |    16 |       36 |
| Fish and capsicum         | Two ordinary fish and one capsicum                                            |    10 |       30 |
| Sautéed striped zebra eel | Existing Zebra Eel                                                            |    10 |       30 |
| Pokebol                   | Apple, minnow, watermelon and capsicum                                        |    20 |       40 |
| Nightmare Fish            | One chunky-rabid seal, one existing Sharp-nose Mousefish and three Buttonfish |   100 |      120 |

Protect one complete Nightmare Fish serving at opening whenever possible. The first guest orders it. Default. Check combinations of remaining ingredients for the rest of the party. Reserve separate portions per guest at admission, reveal each dish when ordered and exclude held stock from later orders. Spend once on delivery or release once at closing.

**Check.** One kelp, one scallop and one prawn allow three recipes but only one serving. Suggest another kelp at the door. Two minnows allow two sushi orders. A complete special alone counts as one protected serving. Add a minnow and opening night can proceed. Sleep and dive again without losing yesterday's ingredients.

## 3. Run opening night

Start solo with one small table for two, an angled reception desk near the door and an open back-wall kitchen overlooking the room.

1. Require two feasible servings for opening night. Explain any shortfall at the door. Give no free food. Turtle Bub and Disco Penguin debut as the first pair. Keep the patterned shell, flippers, penguin tuft and little feet. From the next morning both can visit the pier and Westont.
2. Opening starts a 90-second rush. Press Space at reception to seat one party of one or two at a free table. Strangers never share. Walk to each guest and press Space separately. Waiting carries no penalty.
3. Press Space at the kitchen to cook instantly. Default. Cook the oldest taken order first, mark its destination and carry one plate at a time. Deliver to the right chair for payment and "Thanks, Bloop!" Bring requested soy sauce for one extra coin. Missing sauce never cancels a meal.
4. Occasional takeaway guests order and collect at reception without a table. Pay 20 extra on delivery. Default. They wait beside reception. Let diners leave together once served and any sauce request is fulfilled or declined. Offer solo guests when only one meal remains.
5. At zero reject deliveries and return all undelivered ingredients, including cooked plates, to the bucket or fridge. If the last possible meal is delivered, stop time, show "Sold out!" and wait for manual closure at reception. Default. End optional sauce requests on sellout. Either ending completes the shift. Allow one shift per night.

**Check.** Serve one of a pair and miss the bell with the other plate. Verify payment and stock. Wait after selling out before closing. Test identical plates, a takeaway in a full room, a failed opening and attempted reopening.

## 4. Surprise catches

The chunky-rabid seal sells for 20 and appears at either regular spot. Give it a longer fight with stronger, unpredictable single pulls. Default. Keep regular hook timing, preserve the beginner lesson and allow a careful starter-rod catch. Enable Nightmare Fish and test the protected order through delivery and timeout.

Roll a hidden 2% chance per cast for the giant candy cane. Reveal it only alongside a successfully landed fish. Keep both. Only an explicit pier customer order pays 30. Default. Include Deep Sea casts. Keep unsold canes overnight outside recipe stock and fish totals. Only new customers can ask for available, unclaimed canes.

**Check.** Force rolls either side of 2%, misses, reload after landing and competing orders. No duplicate bonuses. Replay seal fights at different frame rates. Preserve tiddler cues.

## 5. Expand the dining room

After one completed solo shift offer permanent hires and movable two-seat tables at 3 coins each. Floor space limits expansion. Default. Rearrange freely before opening. Reject overlap or blocked paths to seats, doors, counter and desk.

| Hire                  | Once | Work                                                             |
| --------------------- | ---: | ---------------------------------------------------------------- |
| Moomoo the cow        |   30 | Seat parties and take takeaway orders                            |
| Squirlez the squirrel |   50 | Take individual table orders, deliver plates and bring soy sauce |

Bloop covers unfilled jobs, cooks and hands over takeaway bags. Default. Leave plates for Squirlez at a pickup spot. Claim a task once even if two characters reach it together.

**Check.** Play solo, with either hire and with both. Save staff, earnings and table positions. Defer the eight-chair table, group bookings and further workers.

## 6. Come home to the kitten

Update the house-door and gear instructions alongside this stage so the controls match the wardrobe.

Enter through the house door. Draw the bed on the left, drawers above the tiled play area, mirror on the right and rounded door below. Change deep diving gear only at the mirror using Space or a nearby Wardrobe button. Remove the global shortcut. Default. Keep the Abyssal Coil requirement and existing Deep Sea rules.

Name the kitten on first meeting. Remember the name. Cuddle separately at any time. Pick toys from the drawers. Each toy has a mini-game and triggers its own unlocked trick after play. Earn one friendship heart per toy per game day. Replay freely. Sleep resets daily eligibility and keeps friendship.

| Toy              | Available                                 | Proposed game                    | Proposed trick            |
| ---------------- | ----------------------------------------- | -------------------------------- | ------------------------- |
| Yarn             | Immediately                               | Dodge pounces across the tiles   | Roll over at 1 heart      |
| Plush Buttonfish | First Buttonfish, including saved catches | Throw at a marked tile for fetch | High five at 3 hearts     |
| Feather wand     | 10 meals served at Westont                | Time a pounce                    | Shoulder ride at 5 hearts |

Default. Award hearts for completion, add bedtime snuggles at 10 hearts and count all delivered meals including takeaway and staff deliveries. Exclude sauce and unfinished orders.

**Check.** Replay yarn after reloading and unlock a second toy that afternoon. Verify at most one heart per toy before sleep and fresh chances afterwards. Check mirror proximity and suit access before and after unlocking.

## Checks throughout

Keep game rules pure. Roll randomness on actions, store outcomes and advance timers from game time. Pause while hidden. Version new save fields, supply defaults and test old saves and blocked storage. Default. Persist location, stock, orders, time remaining, reservations and payments together. Restore paused service without rerolls or duplicate earnings.

Provide real accessible buttons for touch and keyboard, unavailable reasons, spoken order equivalents, picture bubbles, reduced motion and readable lettering. Check focus, overlapping holds, supported phone and tablet layouts and offline play. Run lint, typecheck, formatting, unit tests, build and Chromium playthroughs. Update both cast dice helpers, check difficulty and purchase routes and refresh dock images after drawing changes.
