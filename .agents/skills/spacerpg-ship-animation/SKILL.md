---
name: spacerpg-ship-animation
description: Add or refine SpaceRPG ship motion and combat timing. Use for banking, engine flames, recoil, turrets, moving parts, hit reactions, destruction, camera kick or animation performance.
---

Adapted from the `crossfire-animation` skill in rocket452/crossFire. Ships here are rigid groups with no skeletons or clips, so its gait, foot-planting and IK advice is left out.

## Trace the motion

1. Movement and damage belong to the engine: `src/game/spaceCombatEngine.ts` and `src/game/ShipFlightController.ts`. The view reads that state each frame in `src/components/ThreeCanvas.tsx` ("Sync Ship Meshes"). Keep visual motion in the view. Never let it change position, heading, cooldowns or hit tests.
2. Check which mesh is visible. Several builders add boxes, then hide them when an OBJ loads. Animating the hidden fallback does nothing.
3. Write down the beats in seconds relative to the tick that deals damage. Preserve damage, travel, cooldown and invulnerability windows unless asked to change them.

| Task | Starting point |
| --- | --- |
| Banking and heading | `shipGroup.rotation` in ThreeCanvas.tsx |
| Speed, turn rate, drift | `ShipFlightController.updateFlightPhysics` |
| Dash flare and camera kick | the `burst` event in CombatEffects.ts. `engineFlareBurstTimer` and `fovKickbackTimer` are set by `executeVectorBurst` but nothing reads them |
| Muzzle positions and arcs | `src/game/WeaponHardpoint.ts`, hardpoints in ShipArchetypeDefinitions.ts |
| Beams, shields, impacts, explosions, trails | `src/fx/CombatEffects.ts`, which reads engine state each frame. One-off events arrive through `emitEffect` in the engine |
| Glow, exposure and the slow-machine fallback | `src/fx/PostFx.ts` |

## Pose and move

- Block anticipation, contact, follow-through and recovery first. Heavy ships start and settle slowly, light ships snap. Let loose parts trail the turn and then settle.
- Drive bank from turn rate and flame length from speed or throttle, not from absolute heading or wall-clock time.
- Smooth with `1 - Math.exp(-rate * dt)`. A fixed lerp factor per frame runs faster on a 120 Hz screen.
- Give moving parts their own named group with the pivot at the joint. Rebuild the pose from rest every frame so that error cannot build up.
- Read muzzle and engine positions after world matrices update.
- Glow must use MeshBasicMaterial. The targeting code overwrites `emissive` on every MeshStandardMaterial each frame. Give each ship its own materials, or targeting one ship makes the others flash.
- Reset timers, poses, trails and detached parts on destruction, respawn, ship change and mission restart. Dispose geometry and materials that are created per ship.
- Reuse vectors and buffers. Avoid new geometry, materials or lights per shot.

## Verify

Test interrupts at wind-up, contact and recovery, and compare 30, 60 and 120 Hz. Use **spacerpg-ship-review** for the model itself, then watch the same fight before and after in the running game. Report what still looks wrong and what was not measured.
