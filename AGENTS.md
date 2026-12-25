# SpaceRPG development

Starship combat game in React, TypeScript and Three.js, built with Vite. Fetch `origin/main` before editing because other conversations may update it.

    bun install
    bun run dev      # http://localhost:3000
    bun run lint     # type-check
    bun run build

There is no automated test suite. Run lint and build, then check the change in the running game.

## Boss raid

`src/game/BossRaidModeController.ts` runs the raid, and `RAID_TUNING` at the top holds its difficulty numbers. After changing either, check the balance:

    npx tsx scripts/raid-sim.ts        # or: raid-sim.ts 8 autopilot

The computer-flown crew should win nearly every time in 5 to 7 minutes with the support ship under 20% of the damage, and every row with an idle player should be a defeat.

## Combat effects

`src/fx/` draws beams, shields, explosions, trails and glow. The engine never draws: it reports one-off events with `emitEffect`, and `CombatEffects` reads the rest from its state each frame. Each kind of effect is one instanced draw call, so add new looks as styles of an existing batch where possible. Colours above 1 glow. On a slow machine `PostFx` lowers the picture quality by itself; add `?fullfx` to the address to keep it at full quality while comparing pictures.

## Skills

Use the relevant skill in `.agents/skills/`:

- `spacerpg-ship-review` renders ship models from fixed angles and checks size, shield fit and readability.
- `spacerpg-ship-animation` covers ship motion, combat timing, engine glow and moving parts.

## Ship concepts

The strike, heavy and support ships are the Aurora fleet: Wisp, Meridian and Solace, in `src/game/auroraFleet.ts`. The shield display draws the same outlines in `ShieldStatusWidget.tsx`, so change both together.

`concepts/low-poly-ships/` holds the other proposed ships, which the game does not use. With the dev server running, compare them at `/concepts/low-poly-ships/`. No ship has a visible cockpit or bridge windows, and none should copy a design from an existing franchise.
