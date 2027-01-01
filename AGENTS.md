# SpaceRPG development

Starship combat game in React, TypeScript and Three.js, built with Vite. Fetch `origin/main` before editing because other conversations may update it.

    bun install
    bun run dev      # http://localhost:3000
    bun run lint     # type-check
    bun run build

There is no automated test suite. Run lint and build, then check the change in the running game.


## Flight, shields and weapons in every map

- `src/game/flight.ts` holds acceleration, sliding, turning and top speed for every map. The numbers come from the three ship classes of the Leviathan fight in `ShipArchetypeDefinitions.ts`: raid ships name their class in `flies` (`raid/crewData.ts`), Haven Reach ships in `classId`. Never give a map its own speeds. The tank needs about 5 seconds for a quarter turn and 8 to reach full speed, so attacks and advice have to come early enough (`lead` in `SingingStormRaid.ts`, `stopping` for autopilots).
- The owner does not want auto fire. On every map the player fires every shot, and `Space` is every ready gun that points at the target. Ships only ever fire at their target, the player's and all others: a gun that does not reach it waits and never picks somebody else (`markFor` in both open maps, `choose` and `shoot` in `war/unitAi.ts`, `gunTarget` in the raids). The rules are in `gunnery.ts`: `playerGuns` finds which guns reach the target, `fireGuns` shoots, and `Trigger` keeps a press that came up to `EARLY` seconds too soon. The two raids for five ships have no arcs, so `RaidBattle.fire` does the same there.
- `1`, `2` and `3` are single guns from left to right on every map, and `6` to `9` set the power in the missions of `App.tsx`. Only in the raids, whose ships have no such guns, are `1` to `3` abilities.
- The arc on the ground, the button and, in Haven Reach, the ring around the target light up when a shot would hit. When the side is open or the hit does extra damage, light runs along the arc and the button gets a white border.
- Each gun has the colour of its key (`gunColor` in `src/game/gunOrder.ts`), the same on its arc, its button, its number beside the ship and in the shipyard. `src/fx/weaponArcs.ts` draws one arc for each gun, exactly as wide as it shoots, and `rules-check.ts` compares the two for every ship. Never give a gun a colour of its own for these.
- Shots are few and heavy, 3 to 4.5 s apart, so that each press matters. Keep that for new guns.
- Computer pilots fire by themselves, after `trigger` seconds with the enemy in their sights. The healer's Heal Beam in the raids is also by hand (`R`, `SKILL.tether` in `crewData.ts`): it works for a while on the ship that it started on, and Mend is the quick heal for big hits.
- One helm flies the ship in the duel, the older missions and Haven Reach: `src/game/helm.ts` (rules) and `components/useHelm.ts` (keys and gamepad). W and S set a speed that stays, A and D turn, Shift slides on, C boosts, X stops. The two five-ship raids still have their own controls in `components/raid/usePilot.ts` until they are rebuilt.
- `ship.speed` is what the engines push for, the movement of the ship follows it slowly. Engine flames, glow and trails belong to `ship.speed` (`drawEngines` in `CombatEffects.ts`) and are off below half a metre per second. The small flames in the models themselves shrink with them (`thrust` in `lowPolyKit.ts`).
- `P` pauses every map: `components/Pause.tsx`, which is part of `ThreeCanvas`, sets `hold.on` (`game/hold.ts`). Ask `engine.still` whether time stands still, for a pause or behind a menu. The pause screen shows a guide to the ship: `components/guideTexts.ts` collects it from the numbers and texts that the game uses, for every map, so new guns and abilities appear there by themselves.
- The ship never turns by itself, except on a course that the player clicked.
- Shields work the same in every map (`src/game/shieldRecharge.ts`). By themselves they hardly come back in a fight: 0.8% of one full side per second, shared by all four sides, and a third of that for a side under fire. An arrow key moves strength that is still there: for 10 seconds the chosen side takes from the other three, half a side in all, and then the keys rest for 20 seconds. Nothing is made and nothing is lost. The rest and the rate are on purpose: without them, parking with the nose on the enemy and pressing the key again and again beat every other way to fly. Computer pilots do the same with `saveSide`.
- No hull repairs itself, on any map, not even slowly out of a fight. A repair is something to go and get: docking at the home base or the outpost (K flies there), an ability, a Mender or an item that says so. Computer pilots fly home when they are hurt, and the display reminds the player of K.
- The jump of the open maps (`jumpDrive.ts`) winds up for 5 seconds, and any damage to hull or shields in that time breaks it off, so that nobody jumps out of a fight. `fx/JumpGates.ts` draws the gate that fills up in front of the ship, falls apart in red after a hit, or lets it through; `JumpBar` in `hudParts.tsx` shows the seconds.
- Stations are big targets. `SpaceCombatEngine.aimAt` decides for every weapon whether it reaches something: for a station the range counts to its edge, and an arc that covers one side of it hits that side. `gapTo` in `war/craft.ts` is the same distance for everybody else. Never measure to the middle of a station. `WAR_SIZES` has to match the models.
- Every weapon has a cooldown, and the player sees it (`FireSlot` and `GunKeys` in `hudParts.tsx`).

## One interface for every map

Every map uses the same look and layout: crew or ship at the top left, a raid boss at the top centre with one line of advice, menu buttons and radar at the top right, the current target at the bottom left, everything that pops up (tips, orders, messages) at the bottom right, and shield sides, weapons and throttle at the bottom centre. `TARGET_SPOT`, `RIGHT_SIDE` and `NEWS_SPOT` in `hudParts.tsx` are these corners; in windows narrower than 1520 they end above the controls. Panels, bars, ability buttons and gun cooldowns are in `components/hudParts.tsx`, the shield picture in `ShieldArcs.tsx`.

- The duel: `components/fleet/FleetHud.tsx`, with its own setup and result screen in `components/duel/`.
- Raids: `components/raid/RaidHud.tsx`. Haven Reach: `components/zone/ZoneHud.tsx`. The Leviathan fight, duel, patrol, defense and siege: `components/fleet/FleetHud.tsx`.
- `components/fleet/FleetTouch.tsx` is the same display for phones and tablets, with steering buttons. Only the missions of `fleet/` have a touch layout.
- `fleet/controls.ts` lists the buttons of each ship and `fleet/useFleetControls.ts` has the keys and the gamepad, so change both together.
- `game/leviathanAdvice.ts` picks the one instruction shown in the Leviathan fight.
- Text is short and plain, without words in capitals. Everything has to fit at 1024 x 600.

## Published page

The game is also published as a private claude.ai page called SpaceRPG. The owner wants every finished and tested change on `main` and on this page without being asked again (25 December 2026). Build it with the script below, which uses relative paths, starts in Haven Reach and copies only the models the game loads, then republish the folder in full:

    node scripts/build-page.mjs /tmp/spacerpg-page

## Cruiser Duel

Before building a new duel feature, read `docs/DESIGN_PILLARS.md`. If a request conflicts with it, say so and ask before building.

One cruiser against an equal one, the test for the core of the game: slow ships, four independent shield sides and weapons that only reach part of the way round. `?duel` in the address opens it. The rules are in `src/game/duel/`:

- `duelData.ts` holds every number: weapons and their arcs, the ship, the captains. Skill only changes how well a captain flies, never the strength of the ship. `care` matters most: how much it minds the state of its own shield.
- `captain.ts` weighs up headings: which guns reach, which side that shows, how long the turn takes.
- `Duel.ts` holds torpedoes, interception, the one line of advice and the review after the fight.

Turning a worn side away has to beat standing still, whatever else changes. Weapon arcs decide that: with cannons of 45 degrees only the front could be shown while firing, and parking won. After changing a number, run every row of:

    npx tsx scripts/duel-sim.ts 10 normal          # fights, skill of the enemy; add a row such as "nose" to run only that

Expect even captains to win about half and to take 2 to 4 minutes, a parked ship ("nose", "side") to lose nearly always against `normal`, and a "beginner" to beat `easy` in most fights. Cannons are a little stronger between normal captains and Broadside between hard ones.

## Boss raid

`src/game/BossRaidModeController.ts` runs the raid, and `RAID_TUNING` at the top holds its difficulty numbers. After changing either, check the balance:

    npx tsx scripts/raid-sim.ts        # or: raid-sim.ts 8 autopilot

The computer-flown crew should win nearly every time in 7 to 11 minutes with the support ship under 20% of the damage, and every row with an idle player should be a defeat.

Two rules keep the crew moving round the Leviathan. A crew that parks has to lose:

- **Burning ground** (`burningGround.ts`): the ground burns for 45 seconds wherever the big beam lands, blocked or not. It is a strip that points away from the boss, and it smoulders for 4 seconds first. Two or three burn at a time.
- **The boss turns** its open side away from the ship that broke the generator (`RAID_TUNING.turn`). Its generators, its shields and the wedge on the ground turn with it.

Computer pilots fly round the boss on a ring (`flyRound`) and keep one goal until it is reached: ships slide for seconds, so a goal that changes every frame makes them dither. The support ship heals about half of what it could at most; much less than now loses fights.

## Five-ship raids

Two raids share their ships and rules: Bulwark (tank), Vesper (healer) and Javelin (damage). The player flies one ship and the computer flies the others. There is no server.

- `src/game/raid/` is the shared part. `RaidBattle.ts` holds the rules of ships, shields and abilities, `crewData.ts` their numbers, `crewFlight.ts` the flying of the computer's crew, and `view/` the drawing that every arena needs.
- Each raid has its own folder with numbers and texts (`...Data.ts`), rules (`...Raid.ts`), crew behaviour (`...Mind.ts`), the one line that tells the player what to do now (`advice.ts`) and `view/`.
- `src/components/raid/` has the screens. A raid describes itself to them with a `RaidKit` (`raidKit.ts`), and `raids.ts` lists all raids. `usePilot.ts` reads keyboard and gamepad, `RaidStage.ts` the mouse.
- Nothing from Haven Reach makes a ship stronger in a raid, so the numbers here are the whole balance. A victory gives one of three things for Haven Reach: one of two parts, or credits (`raidRewards.ts`).

Show one instruction at a time and keep the arena calm. The ship's nose moves only when the player turns it, except with the option "nose follows the mouse", which is off by default.

After changing shared code, run the simulations of both raids. On normal, good play should win nearly always in about 5 minutes, clumsy play at least half the time and an idle player almost never.

### The Singing Storm

`src/game/singingStorm/`, `?storm` in the address. Ondrith is a living creature in a war harness; the crew frees it and never kills it.

- Colour is the rule of the whole fight. Gold is front and back, violet is left and right, for the ships and for Ondrith. A wave or bite that meets a side of its own colour refills that side and builds Harmony. Always show the colour together with its icon (`ToneIcon.tsx`), for players who cannot tell the colours apart.
- Two opposite sides of the harness open at the same time stun Ondrith. That is the moment for big damage.
- Every bubble with `twoTone` is drawn in these colours by `Shields.ts`.

      npx tsx scripts/storm-sim.ts 6 healer normal good      # runs, role, difficulty, style of play

### The Hollow Sun

`src/game/hollowSun/`, `?sun` in the address. Each of Caldrith's faces powers one attack. Breaking the face stops the attack and opens that side, so the four shield sides decide the fight for both the boss and the crew. Call faces by their colour, never left or right.

    npx tsx scripts/sun-sim.ts 6 healer normal      # runs, role, difficulty; leave out the role for all three

## Hunting zone

`src/game/zone/` is Haven Reach, an open map for hunting common mobs; `?zone` in the address opens it directly. It has its own screen in `src/components/zone/` with ship select, controls and display. It runs on one computer: there is no server, and the other captains are flown by the game.

The combat test (`?test`, `components/zone/CombatTest.tsx`) is an empty arena with the same rules: three lists choose the ship, the enemy and the number, `R` or Reset starts again. It is a `HuntingZoneController` with a `Trial` (`trial.ts`): one camp, no captains, outpost, loot or XP, and it never touches the saved progress. Its ships are at level 1, and every part can be put into them. Add new enemies to `LINEUPS` there. Keyboard and gamepad are shared with Haven Reach in `useZoneControls.ts`.

- `zoneData.ts` holds every number: ships, mobs, camps, contracts and `ZONE_TUNING`.
- `HuntingZoneController.ts` holds the rules: mobs, captains, experience, loot and contracts. `view/` draws the map.
- Progress is kept in the browser's local storage (`zoneProgress.ts`).
- Common enemies follow one rule: one habit you can see, one answer to it that is about where to fly, and a clear payoff. Ignoring the habit costs time and shields, hardly ever the ship. Aim for about 30 seconds when flown well and 45 when not.
- The Slag Hauler is the first one built like that (`siege` and `sides` in `MOBS`, `siege()` in the controller): four shield sides with a bare back, and a rhythm of lining up, charging and cooling down in which it can only turn during the first. Hull hits from behind do 50% more, and enough of them while it charges make the shot blow up inside. It always fights alone. One in eight is a loaded one that fires twice and carries a part for sure.
- `mobAi.ts` flies the common mobs for any map that is a `MobWorld`: Haven Reach and the camps of Glass Moons. `mobAdvice.ts` has the warnings and tips, `view/mobMarks.ts` the marked ground. Change a mob there and check both maps.
- Skiffs fight as a pack (`packs.ts`, one `Pack` for each camp, numbers in `PACK_TUNING`): they circle, and take turns at an attack run down a marked lane. A run strikes when the skiff touches the shield that the player sees (`contact`), and the skiff crashes there; otherwise it goes straight past. Ship collisions leave it alone during a run. After a run they are burnt out, without engines and shields, and for much longer if they missed; that is when to shoot, and `Tab` picks them first. A Pack Leader sends two at once from opposite sides, the first at the weakest shield. When it dies the others are burnt out too. The warning over the guns and the orange marks on the shield ring come from `incoming()`.
- Ember Bells (`bells.ts`, numbers in `MobDef.swell`): one at a time swells, follows its prey and bursts in a ring. The others trail behind the ship, so a ship that keeps flying leaves them in the ring: the burst burns them and leaves them and the Bell itself limp. A Bell that hits a ship is limp only for a moment. The ring turns green when it would hit other mobs and not you.
- Mender Drones (`menders.ts`, numbers in `MobDef.mend`) repair one friend at a time through a line on the ground. A ship that flies through the line takes the repair for its weakest shield side and shorts the drone out. The drone goes to a place where the line passes near its prey, and does nothing once it is alone.
- Crippling hits (`parts.ts`, numbers in `PART_TUNING`): a side without a shield, broken or bare from the start, is a gap. A torpedo that goes through it to the hull knocks out the part that it is made for: engines, weapons or shields. Guns never do. What a part means for an enemy is written in `MobDef.parts` and has to be true in its rules (`isDown`); creatures have no parts. Nothing is knocked out of an enemy that is burnt out already. The amber ground shows the nearest gap of the target.
- The other way round, an announced attack that gets through a shield (`smash()`) knocks out what `MobDef.cripples` says (only strong enemies have it: Slag Haulers, Pack Leaders and Ember Bells, not the skiffs), for 6 seconds and only in part: slower engines, slower reload or no recharge. The player never loses control. Pilots who leave marked ground hardly ever see it.
- `npx tsx scripts/rules-check.ts` checks what the simulators do not show, such as that a hit takes shield from one side only. Run it after every change to `hurtMob` or `parts.ts`, and add a check for each new rule.
- No part should be the best against everything. Compare them with `PART=none|engines|weapons|shields` (which torpedo is on board) in front of the two fight simulators below.
- All of them follow one pattern: a habit you can see, one answer about where to fly, then the enemy is open (`mob.vent > 0`: no shields, cannot fly, takes `weak` times the damage). `burnOut` and `drifting` in `zoneShips.ts` do that part. `zone.alert()` gives the one line above the weapons, `zone.advice()` the line below the target. Ignoring the habit costs time and shields, but should still win at least 95 of 100 fights (only a Wisp that never moves loses to the largest packs); check with the simulators below.

The hunt should stay relaxed: common mobs, small packs, one announced attack at a time against a ship. After changing numbers or rules, check the pace:

    npx tsx scripts/zone-sim.ts 8 Wisp 1      # minutes, ship, runs; leave out the ship for all three
    npx tsx scripts/mob-sim.ts 40 Wisp 1      # one Slag Hauler: fights, ship, level; add "loaded" for the rare one
    npx tsx scripts/group-sim.ts pack 16 Wisp 1 2     # one group: pack, bells or mender, then fights, ship, level, others besides the first

The zone simulator buys and builds parts as soon as it can, and changes them now and then. Expect 8 to 16 seconds per kill (up to 19 for the Solace, which deals less but heals), level 4 to 6 after 10 minutes and at most one lost ship. A Wisp that never moves out of the way may lose a few more.

Grazing Shoals and Ember Drift are kept open on purpose: few muted rocks, crystals only in the beds listed under `OPEN` and never in the colours of the mobs, one name per pack.

The player's ship turns only when the player steers (A and D, holding the right mouse button, or a gamepad) or has clicked a spot to fly to. It never keeps turning by itself after that, apart from the short run-out of a heavy ship. Attacking never turns or moves it: `aim` tells the player why no gun reaches the target.

### Guns in Haven Reach

Every ship has guns of its own, with their places and arcs, as part of its design (`HULLS` and `GUNS` in `zone/hulls.ts`). They cannot be found, bought or changed, here and on every other map. What a pilot chooses are passive parts. The owner decided that on purpose: keep it that way.

- Each ship has one torpedo, and each another one: the Meridian stalls engines, the Wisp jams weapons, the Solace drains shields. Every ship also has one turret, which shoots all the way round for less damage. The rules check wants both.
- Ships cripple through torpedoes only. Guns open a side, and the torpedo that hits the hull there knocks out its own part. A shield takes nine tenths of a torpedo and nothing breaks. Do not give guns that effect too.
- The key for all guns holds torpedoes back while a shield is in the way (`AimedGun.held`), the number key of the torpedo fires it anyway.
- The order of the guns in `HULLS` is the order of the number keys, from left to right, the stern last.
- `weaponModels.ts` builds the guns that show on the hull. A new kind needs a shape there and a line in `GUNS`.
- Sectors lie flat on the ground, so the middle of an arc is `3π/2 + localFacingAngle`; +X of a ship is its left side. The rules check compares what is drawn with where the gun shoots.
- The other captains and the raids use the simpler guns of `ZONE_SHIPS`.
- Old saves had weapons to find and mount. `sellWeapons` in `zoneProgress.ts` turns each into `SPARE` credits, once.

### Parts: engine, shield, coil and weave

Every ship has four slots. The engine is how it flies, the shield how its four sides hold, the coil when its guns hit hardest and the weave what its hull is made of. `zone/modules.ts` lists everything that fits into them, `zone/moduleEffects.ts` does what cannot be put into a number. They are a choice, not progress: every one gives something and costs something, none has a level or a rarity, and the standard ones stay good for ever. Keep it that way. A new one needs a cost that is felt by whoever uses what it gives. Only the level of the pilot makes a ship simply stronger.

- Every slot has three for sale, all for one price, and three to build. Each kind of enemy leaves the material for two (`built`, the same amount for both), and they do what that enemy does: a Bell burns and bursts, a Hauler is dangerous once it is cracked, a Drift Ray is hardly noticed.
- Enemies also leave whole parts behind (`ZONE_TUNING.partChance`, `rollModule`): one that the pilot does not have, sold ones or built from what this enemy leaves. The first two come early (kills 2 and 8), loaded enemies always have one.
- They belong to the pilot (`progress.modules`), and every hull remembers its own (`progress.fits`). Buying needs the outpost (`canBuy`), changing needs the end of the fight (`canRefit`). The page is `B` (`components/zone/ShipPage.tsx`; `I` and `U` open it too, from when there were three pages). It shows the guns and their arcs as well, and the time stands still meanwhile. A click on a part does the same as a drag, and a finger still scrolls the list. `refit()` puts the parts into the ship in flight.
- `ship.drive` (`flight.ts`) carries what an engine changes in the flight code: how fast it goes backwards, its boost, or a jump instead of the boost. Every other map leaves it out, so ships fly there as before. Computer pilots and raids do not use the slots.
- The four sides can have different strengths, so never take `shields.front.max` for all of them. `zone.shieldMost(ship)` is the sum.
- A coil only counts for guns, torpedoes and skills: `power()` in `hurtMob`, `loaded()` when a gun fires. Damage that comes from a part itself goes through `zone.hurt`, without the coil and only to enemies that are in the fight already.
- When a coil or a weave has its moment, the gun buttons get a white border (`ripe`), and the line over them shows what the coil does to the damage right now (`coilNow`). A coil with a moment needs both.
- `Module.weight` changes the mass in the flight state, so it changes how fast a ship speeds up, stops and swings round, never its top speed.
- The Phoenix weave hooks into `destroyShip` (`zone.saves`). Everything that can destroy the player's ship has to go through there.
- Old saves had gear with a rarity and a bonus in these four places. `tidyModules` turns every piece into credits.
- The combat test has the four slots as lists, with everything in them.

Compare them after every change of a number. No line should be the best in every column:

    npx tsx scripts/slot-sim.ts shield 16 Wisp           # engine, shield, coil or weave, then fights, ship, level
    HARD=1 ONLY=engine,comet npx tsx scripts/slot-sim.ts engine 24   # harder fights, only these

The pilots there pick the side towards the enemy and boost out of marked ground, but they always fly at the same share of their top speed. So a fast engine looks worse than it is, because they do not slow down for a turn. A Light weave looks worse than it is for the same reason, and these fights begin with everybody awake, so a Silk weave only shows its price: compare that one with `WEAVE=silk npx tsx scripts/zone-sim.ts`.

## Shipyard

`?yard` opens the shipyard (`components/yard/`): it shows the ships of Haven Reach with their guns and arcs, lets the player try every part on them for nothing, and takes the ship on a test flight, which is the combat test with that ship. The parts of each ship stay in the browser (`spacerpg.shipyard.v2`) and never come to Haven Reach, otherwise nobody would need finds.

- `ShipScreen.tsx` is the screen that the shipyard and the page of Haven Reach share, `Berth.tsx` has the ship with its marks, the list of guns and the dragging, `YardStage.ts` draws it.
- The view turns only when somebody drags it, and draws only when something changed.

Every ship should win at least 95 of 100 fights when flown carelessly. Check that after changing numbers:

    npx tsx scripts/yard-sim.ts 20 hauler      # fights, enemy, how many, ship

## Glass Moons

`?fangs` opens Twin Fangs. One Tide pilot faces two independent Cinder captains sharing one fleet and command station. `twinFangs.ts` defines the nine moons and camps. The second captain opens at Onyx and prioritizes raids. Keep Mason out of this roster, it cannot face two captains. Simulate with `npx tsx scripts/war-sim.ts 3 even 0.8 vanguard_brawler --fangs`.

`?war` opens the war (`src/game/war/`, screen in `components/war/`): two computer commanders mine crystal moons, build stations and ships and attack each other, and the player flies one hero ship of the Tide Fleet. The Cinder Fleet has a hero too. The war ends when a command station falls, usually after 15 to 25 minutes. Nothing is saved but the last choice of ship and difficulty.

- `warData.ts` holds the numbers of the war: ships, stations, moons, difficulty and `WAR`. `heroes.ts` has levels and abilities, `items.ts` the shop at the base.
- Both sides play by the same rules. Difficulty only changes what the enemy earns and how well its captain flies. The map is the same when turned round, so a new moon or belt needs its partner.
- The asteroid belts are the terrain (`belts.ts`): solid, opaque walls with passes and two hollows, where the camps are. A wall is a piece of a ring, not a list of rocks, and `rockGap` says how far away the rock is. Nobody flies, shoots or notices anything through one (`keepOut`, `walled`). All computer pilots, fleets, courses and jumps find the way around with `nextTurn`, by way of `WarController.pastMoons`. Bombardments and aircraft go over. Heroes right beside the rock are only seen from close by. `view/BeltRocks.ts` fills the walls with rock, and draws holes where it is between the camera and the player's ship. Whoever changes a wall runs `rules-check.ts`, which looks for goals in the rock and flies many ways around.
- `Commander.ts` spends the crystal and decides when to attack, `Fleet.ts` moves a group, `unitAi.ts` flies one ship or station, `captain.ts` flies a hero. It clears camps until level 5 or minute 8 (`GROWN`) and never goes near the other base without its fleet (`DEEP`). The player gives no orders: Rally (R) makes ships nearby follow for a few seconds.
- The commander says what it is about to do. `intents.ts` turns its state into the list beside the map and the marks on both maps, and `tell` speaks it. An attack is called `MUSTER` seconds before the fleet leaves (`Commander.muster`). Whatever new thing a commander does needs an intent and a sentence. The enemy's plans are never shown.
- Crystal is one pool for each fleet (`Commander.purse`). Everything that is paid from it goes through `spend` or `note`, so that the crystal bar (`CrystalBar.tsx`) shows what it was used for.
- `opening.ts` is the first two minutes: heroes start close to the pirates at the second moon and a little beside the way there, because the first shipyard is built on it, a builder and two miners wait behind them and move in once the pirates are gone. Its card (`OrderCard.tsx`) tells the player what to do. First damage should come within about 25 seconds and level 2 within a minute for every ship: `npx tsx scripts/opening-sim.ts 6 0.6 "Meridian Solace"`.
- `rally.ts` is how a hero leads. A Rally makes the warships in reach go for the target of the hero, the button counts them before, and without any ship it is not used up. Everybody gets it for the first attack (`giveRally`). Join (J) steers for the place where the hero meets the moving fleet, and the attack waits a little for a hero who is on the way.
- `warShips.ts` lists every ship of this map (`WAR_SHIPS`, never `ZONE_SHIPS`). Ten of them exist only here. Magpie (raider), Harrow (siege), Rampart (guard) and Aegis (drones) have a file each with their numbers, texts and abilities, all of them `Tricks` (`tricks.ts`), which work for both sides. `trickPilots.ts` flies them for the computer, `view/TrickMarks.ts` draws the wall, the lane of the lance and a hidden ship.
- `halberd.ts` is a plain ship for tests (`WarShip.plain`): one beam with an arc on both sides that breaks shields, one torpedo ahead that breaks hulls, and nothing on E, Q and F. `corona.ts` is another one: it turns best of all ships, fires bursts of three rounds ahead (`pulseGap`) and a torpedo behind. `pivot.ts` is the missile ship: a swarm for shields and a heavy missile for hulls, without arcs. Its heading bends them (`missiles.ts`): nose at the target hits the side in front, sideways the flank, flying away the far side. One curve (`spotOn`) is used for the flight, for the line on the ground (`view/MissileGuide.ts`) and for which side counts (`WarController.struckSide`), so keep it that way. They need 25 m (`Weapon.bends.least`), belts and moons stop them, and they only hit their target. The camera keeps the target in view, V turns that off. The ship flies the Skipjack model (`skipjack.ts`), whose heavy missile is gone while the next one loads. The three plain ships are the basic layouts: sides, nose, and missiles. Plain ships get no upgrade points, only the player flies them, and Twin Fangs does not have them. `Weapon.against` holds the shares of the damage that a shield and a bare hull take. A weapon that is mostly for hulls (`forHulls`) waits for an open side when Space fires all guns.
- `mason.ts` holds the builder: it mines, unloads, and builds turrets and refineries from the pool of its fleet (`Works`). It is the only hero of its fleet, so nobody faces the enemy hero for it. Instead all hulls, shields and guns of its fleet are stronger (`WORKS.forge`, more with each of its levels), and one more frigate comes along and sees to the first pirates (`OPENING.escort`). `scripts/masonPilot.ts` flies it in the simulation: `war-sim.ts 3 even 0.8 works_mason`. It should win about half on Normal, and much less when it is idle. The choices of a Mason: overload the hold and fly slowly, unload at the closest refinery or fly on to a yard or laboratory that is done sooner with it, and what a turret holds up (`Commander.delayOf`, shown on the buttons). Every refinery that it built counts what it brought in (`shipment`), and its stations notice raiders early (`Works.alarm`).
- `kestrel.ts` runs Kestrel power routing (E or Shift + E), the bow-fired missile (hold and release Q), Fire Control and Reactor Overdrive. `view/KestrelView.ts` draws the guide and missile.
- `aegis.ts` is the drone carrier. It holds three charges that build up one after the other, E spends one for a drone (at most six in space), and T calls the most damaged drone back for half a charge. The drones circle the target of the ship close together with their noses at it, and without a target they fly in a row ahead. Q lets every drone fire a torpedo the way it faces: it never turns and hits the first enemy in its way, target or not (`Projectile.straight`, `flyStraight`). A shield stops three quarters of it (`VOLLEY.on`), so the volley belongs to the moment when the drones pass an open side; the line above the guns says so. F blows them up at the target and fills the charges. Every armed enemy shoots at the drone closest to it (`underFire`). `view/DroneView.ts` draws them, the line ahead of each, and the drones that lie in the three bays of the hull (`aegisModel.ts`), one for each charge. The Hive Carrier of the older missions has drones of its own in the engine.
- `osprey.ts` runs the Osprey drone wings. E and Q assign independent targets. Hold Q to rotate the approach. Shift + E/Q recalls one wing and T recalls both. F adds reserve drones for Swarm Protocol. `Hangar.fit` keeps survivors when equipment or ranks change. Two bays replace losses. Flak frigates respond to drone damage. `view/AirView.ts` draws the aircraft, command ring and bombing approach. Run `scripts/war-sim.ts 3 even 0.8 carrier_osprey` to measure drone damage and losses.
- The hero model is what the mode is built around: one captain among many at the start, the most important ship at the end. Every level adds the same share of the first level's hull, shields, damage and recharge (`HERO`), and one point. Points go into a passive, E, Q (four ranks each) and an ultimate (three ranks, at levels 6, 9 and 12). A Rally and the refineries of a Mason get better by themselves. Aim for level 1 to 2 in the first two minutes, 3 to 4 until minute 5, 5 to 6 until 8, 7 to 9 until 13, and 10 to 12 after that (`xpToNext`).
- `passives.ts` and `ultimates.ts` hold one of each for every ship, with numbers, texts, rules and when a computer pilot uses it. No two ships may share one. `view/UltimateMarks.ts` draws them: the player's side in its own colour, the enemy's always red. A new one needs a line in `RINGS`, in `wantsUltimate` and in `hero-check.ts`.
- `items.ts` is the shop: four rooms, fifteen items, and each should change how somebody plays. Items are passive: no guns, no hardpoints, no keys of their own. The guns and arcs of a ship are part of its design (`warShips.ts` and the file of the ship), and only its levels and upgrades change what its keys do. `relics.ts` are finds that nobody can buy, one on board at a time. The Relic Keepers (`rare` in `campData.ts`) drop them from minute 4 on, far from everything else.
- `rewards.ts` compares what heroes get. Beating a captain of a higher level pays more, a streak puts a bounty on its owner, defending an own station teaches more, and weak creatures teach a strong captain less. Losing a ship costs time only, never levels or items. The big map lists what pays most at the moment.
- Every ship should win about half of its wars on Normal. `FIT` in `heroes.ts` holds what the war changes about the strength of the ships from the other maps. A handful of wars says nothing. A league between equal captains adds a line for each war to a file and sums it up, so that several can run at once:

      npx tsx scripts/war-league.ts 100 0.75 league.txt     # seconds, how well both fly, file

- `npx tsx scripts/hero-check.ts` checks levels, passives, ultimates, items, relics and rewards.
- `support.ts` is what a Solace does for its fleet: E finds the ship that needs it most (`patientFor`), and every ship that it repairs hits harder for a while (`lift`). Repairs pay experience and credits. Its own repairs stay as weak as on the other maps.
- `WarController` is an `OpenMap` (`src/game/openMap.ts`), like Haven Reach. The engine flies heroes, their shots and effects. Ships of the fleets carry a `craft`, and the war moves them, fires for them and keeps them apart. Heroes fly by `flight.ts` as on every map.
- The wild ones belong to nobody (`Camps.ts`, places and numbers in `campData.ts`, team `wild`). Every moon that a fleet can expand to has guards, and a commander sends ships to clear them before it builds there (`clearing`). Small camps in the passes of the belts are for heroes. They fight like in Haven Reach, never go near a base, and other ships only count them as enemies while they are after somebody (`foesNear`).
- The Glass Colossus (`colossus.ts`) is the event of the middle game. Its countdown is beside the clock and on both maps from the start, and a light grows over its place (`view/Omen.ts`). `gathering.ts` decides for each commander 100 seconds before it wakes whether the fleet takes it on, waits in ambush or stays at home, says so, and sends the ships. The last hit gets the light for its whole side, so it can be stolen. Both fleets should fight for it in at least two of three wars, and the side that gets the first one should win about two of three, not all of them. The league counts both.
- `siege.ts` makes the end last: a command station only loses so much hull at a time, a fleet that comes for it is announced, and at 45% it makes one last stand. A station should stand for 40 seconds or more after it falls below 90%.
- From minute 16 command stations take more damage and fleets turn back later, from minute 23 the stations wear out (`WAR.weary`, `last`, `wear`). Without that some wars never end.
- Ships of the fleets show their shields only while they are hit or picked, otherwise the picture is too full. In a crowd only the target, heroes and damaged ships have labels.
- `view/warModels.ts` builds every ship and station of both fleets from shared parts, so forty ships cost few draw calls. Names and shapes are our own; keep it that way.

After changing numbers play some wars without graphics. On Normal a good pilot (0.8) should win about half, on Easy a clumsy one (0.35) most, and somebody who stays at home (`idle`) none:

    npx tsx scripts/war-sim.ts 5 even 0.8 vector_dragoon     # wars, calm/even/hard, pilot, ship

## Combat effects

`src/fx/` draws beams, shields, explosions, trails and glow. The engine never draws: it reports one-off events with `emitEffect`, and `CombatEffects` reads the rest from its state each frame. Each kind of effect is one instanced draw call, so add new looks as styles of an existing batch where possible. Colours above 1 glow. Below 50 frames per second `PostFx` lowers the resolution in small steps, and keeps it if that does not help; add `?fullfx` to the address to keep it at full quality while comparing pictures.

The number of lights must never change during a battle: with every change all hull shaders compile again and the game stops for a moment. Move one of the existing lights instead. `PostFx.prepare` compiles everything that is in the scene when a battle starts, so put the first copy of a new effect there from the start.

Shields are four separate plates per ship. +X is on a ship's left when you look along its nose, so `port` is at +90 degrees and `starboard` at -90. `ShieldArcs.tsx` draws the same four sides in the display.

## Skills

Use the relevant skill in `.agents/skills/`:

- `spacerpg-ship-review` renders ship models from fixed angles and checks size, shield fit and readability.
- `spacerpg-ship-animation` covers ship motion, combat timing, engine glow and moving parts.

## Ship concepts

The strike, heavy and support ships are the Aurora fleet: Wisp, Meridian and Solace, in `src/game/auroraFleet.ts`. The shield display draws the same outlines in `ShieldStatusWidget.tsx`, so change both together.

`concepts/low-poly-ships/` holds the other proposed ships, which the game does not use. With the dev server running, compare them at `/concepts/low-poly-ships/`. No ship has a visible cockpit or bridge windows, and none should copy a design from an existing franchise.
