---
name: spacerpg-ship-review
description: Render a multi-angle contact sheet of SpaceRPG ship models, measure size, triangles and shield fit, and check them in the running game. Use when adding, restyling or replacing a ship, or for clipping, scale, orientation or readability problems.
---

Adapted from the `crossfire-motion-review` skill in rocket452/crossFire.

## Inspect and render

Run at the repo root after `bun install`. The script needs Playwright and Chromium, set CHROMIUM_PATH if Chromium is not found. It needs no dev server. Write to a fresh directory outside Git.

    tool=.agents/skills/spacerpg-ship-review/scripts/ships.cjs
    node "$tool" --out /tmp/ships-before dreadnought interceptor support carrier:stealth
    node "$tool" --out /tmp/concepts --module concepts/low-poly-ships/ships.ts kestrel ramhorn

The first form builds ships through `ShipModelBuilder.createShipMesh`. A name is a model type, or `carrier:` plus a design id. The second form reads any module that exports `SHIPS` as `{id, modelType, build()}`.

Open ships.png. The columns are top, side, front, three-quarter and the follow camera's distance, all under the lights from `ThreeCanvas.tsx`. Update the script if those lights or that camera change.

- Judge the follow camera column first. That is the size and angle players see. Dark hulls disappear against the background.
- The nose points along +Z. In the top view it points up.
- `reach` is the furthest hull point from the centre, measured flat. Keep it below `shieldRadius` or the hull pokes through the shield ring. `hullRadius` is what weapons hit once shields are down. It comes from a table in `shipModelBuilder.ts`, not from the mesh, so check it when a ship changes size.
- `degenerate` should be 0. Compare `meshes` and `materials` with similar ships, since each mesh is a draw call.
- Ships that load an OBJ show boxes until it arrives. The script waits for the swap and prints any load failure. A failed load leaves the boxes in place and can look intentional.

## Check the actual game

    bun run dev

Open port 3000. Check the changed ship as the player and as an ally or enemy, in the Follow, Target and Isometric cameras. Confirm that the nose faces the direction of travel, beams start and end sensibly, the shield ring clears the hull, and the ship still reads when targeted (its lit materials flash). Then change ship in Hangar Dock and replay the mission to check that nothing is left behind.

Software Chromium is fine for correctness. Never report its frame rate as real GPU performance. Say what was rendered, measured or not checked.
