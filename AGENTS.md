# SpaceRPG development

Starship combat game in React, TypeScript and Three.js, built with Vite. Fetch `origin/main` before editing because other conversations may update it.

    bun install
    bun run dev      # http://localhost:3000
    bun run lint     # type-check
    bun run build

There is no automated test suite. Run lint and build, then check the change in the running game.

## Skills

Use the relevant skill in `.agents/skills/`:

- `spacerpg-ship-review` renders ship models from fixed angles and checks size, shield fit and readability.
- `spacerpg-ship-animation` covers ship motion, combat timing, engine glow and moving parts.

## Ship concepts

`concepts/low-poly-ships/` holds proposed ships that the game does not use yet. With the dev server running, compare them at `/concepts/low-poly-ships/`.
