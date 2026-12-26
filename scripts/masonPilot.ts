/** Flies a Mason for the war simulation: mines at the seams, brings the crystal in, builds, and runs from fights. */
import { pointNose, steerTo } from '../src/game/helm';
import type { SpaceCombatEngine } from '../src/game/spaceCombatEngine';
import { bearing, gap, health, type Spot } from '../src/game/war/craft';
import { canRaise, raise, type Track } from '../src/game/war/heroes';
import { itemById, priceOf } from '../src/game/war/items';
import { wantsUltimate } from '../src/game/war/ultimates';
import type { WarController } from '../src/game/war/WarController';
import { CRAFT, HOME } from '../src/game/war/warData';

const LIST = ['dig', 'plating', 'core', 'bank'];
const ORDER: Track[] = ['skill', 'passive', 'special'];

export class MasonPilot {
  private rest = 0;
  private fleeing = false;
  private fireIn = 0;
  readonly time = { mine: 0, haul: 0, build: 0, flee: 0, other: 0 };

  /** `skill` from 0 to 1: whether it looks for the bright seam, and how long it waits between two steps. */
  constructor(private readonly war: WarController, private readonly skill: number) {}

  update(dt: number, engine: SpaceCombatEngine) {
    const { war, skill } = this;
    const hero = war.player;
    const { ship } = hero;
    const works = hero.works!;
    const wish = LIST.map((id) => priceOf(hero.items, itemById(id))).filter((p) => p !== null).sort((a, b) => a - b)[0];
    if (ship.isDestroyed) return void (this.fleeing = false);
    if (hero.points) {
      const track = canRaise(hero, 'ultimate') ? 'ultimate' : ORDER.filter((t) => canRaise(hero, t)).sort((a, b) => hero.ranks[a] - hero.ranks[b] || ORDER.indexOf(a) - ORDER.indexOf(b))[0];
      if (track) raise(hero, track);
    }
    for (const id of LIST) {
      const price = priceOf(hero.items, itemById(id));
      if (price !== null && war.canBuy() && hero.credits >= price) war.buy(hero, itemById(id));
    }
    this.fireIn -= dt;
    if (this.fireIn <= 0) {
      this.fireIn = 0.2 + (1 - skill) * 1.5;
      war.guns().forEach((g) => g.ready && !g.held && g.mark && engine.fireWeapon(ship, g.index, g.mark));
    }

    const danger = war.danger('tide', ship.position, 95);
    const friends = war.might('tide', ship.position, 95);
    if (wantsUltimate(war, hero, null, danger)) war.useUltimate();
    if (danger > friends * 1.1 || (danger > 0 && health(ship) < 0.5)) this.fleeing = true;
    if (this.fleeing && !danger && health(ship) > 0.7) this.fleeing = false;
    const home = { x: HOME.tide.x, z: HOME.tide.z + 45 };
    if (this.fleeing) {
      this.time.flee += dt;
      return void this.go(home);
    }
    this.rest -= dt;
    if (this.rest > 0) return void (ship.targetSpeed = 0);
    const pause = () => (this.rest = (1 - skill) * 7);

    if (works.order) {
      this.time.build += dt;
      if (this.go(works.order.at, CRAFT[works.order.kind].room + 25) < 60) ship.targetSpeed = 0;
      return;
    }
    // Shopping, with enough for two things
    if (wish !== undefined && hero.credits >= wish * 1.8 && !works.digging && !works.full) return void this.go(home, 14);
    // A refinery where the fleet wants the next one
    const commander = war.commanders.tide;
    const moon = works.load < 20 && commander.crystal > 90 && (war.time > 80 || !war.camps.guardsOf(commander.opening!.moon)) ? commander.nextMoon() : undefined;
    if (moon && !war.camps.guardsOf(moon) && war.danger('tide', moon.def, 120, 'all') < 60) {
      this.time.build += dt;
      const way = bearing(moon.def, HOME.tide);
      const at = { x: moon.def.x + Math.sin(way) * (moon.rim + 50), z: moon.def.z + Math.cos(way) * (moon.rim + 50) };
      if (this.go(at, 14) < 16 && war.callRally()) pause();
      return;
    }
    // Turrets beside the refineries that have none
    if (works.turrets < works.mostTurrets && works.load < 20 && commander.crystal > 260 && works.wait <= 0) {
      const bare = war.crafts.tide.filter((s) => s.craft!.kind === 'refinery' && gap(s.position, HOME.tide) > 180 && war.crafts.tide.filter((t) => t.craft!.kind === 'turret' && gap(t.position, s.position) < 60).length < 2)[0];
      if (bare) {
        this.time.build += dt;
        const way = bearing(bare.position, HOME.cinder) + (war.crafts.tide.some((t) => t.craft!.kind === 'turret' && gap(t.position, bare.position) < 60) ? 0.7 : -0.4);
        const at = { x: bare.position.x + Math.sin(way) * 34, z: bare.position.z + Math.cos(way) * 34 };
        if (this.go(at, 14) < 15) {
          ship.targetSpeed = 0;
          if (war.useSpecial(engine)) pause();
          else pointNose(ship, ship.rotation.y + 0.6);
        }
        return;
      }
    }
    if (works.digging) {
      this.time.mine += dt;
      ship.targetSpeed = 0;
      return;
    }
    const docks = war.crafts.tide.filter((s) => (s.craft!.kind === 'refinery' || s.craft!.kind === 'command') && s.craft!.built >= 1).sort((a, b) => gap(a.position, ship.position) - gap(b.position, ship.position));
    if (works.full || works.unloading) {
      this.time.haul += dt;
      const [dock] = docks;
      if (dock && this.go(dock.position, dock.craft!.def.room + 8) < dock.craft!.def.room + 11) {
        ship.targetSpeed = 0;
        if (works.load < 1) pause();
      }
      return;
    }
    const mines = docks.filter((s) => s.craft!.moon).map((s) => war.moon(s.craft!.moon!)).filter((m) => m.left > 0 && war.danger('tide', m.def, 110) < 60);
    const [best] = mines.sort((a, b) => gap(a.def, ship.position) - gap(b.def, ship.position));
    if (!best) {
      this.time.other += dt;
      return void this.go(home);
    }
    this.time.haul += dt;
    const lazy = skill < 0.5;
    const way = lazy ? bearing(best.def, ship.position) : works.seamOf(best).way;
    const at = { x: best.def.x + Math.sin(way) * (best.rim + 16), z: best.def.z + Math.cos(way) * (best.rim + 16) };
    // Around the moon instead of over it
    const now = bearing(best.def, ship.position);
    const turn = Math.atan2(Math.sin(way - now), Math.cos(way - now));
    const via = gap(ship.position, best.def) < best.rim + 70 && Math.abs(turn) > 0.7 ? now + Math.sign(turn) * 0.6 : null;
    const goal = via === null ? at : { x: best.def.x + Math.sin(via) * (best.rim + 19), z: best.def.z + Math.cos(via) * (best.rim + 19) };
    if (this.go(goal, via === null ? 5 : 1) < 9 && via === null) {
      war.useSkill(engine);
      pause();
    }
  }

  private go(to: Spot, near = 6): number {
    const { ship } = this.war.player;
    const far = gap(ship.position, to);
    if (far < near) {
      ship.waypoint = null;
      ship.targetSpeed = 0;
      ship.targetAngularVelocity = 0;
      return far;
    }
    if (far > 90) {
      if (!ship.waypoint || gap(ship.waypoint, to) > 20) ship.waypoint = { x: to.x, z: to.z };
    } else ship.waypoint = null;
    steerTo(ship, to, { bend: this.war.bend });
    return far;
  }
}
