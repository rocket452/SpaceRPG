import { ScreenLabels } from '../../../fx/ScreenLabels';
import type { ShipEntity } from '../../../types';
import { PART_NAMES, PART_TUNING, PARTS } from '../parts';

/** Labels for maps with common mobs. */
export class MobLabels<Kind extends string> extends ScreenLabels<Kind> {
  /** What a mob is up to: an attack that it announced, how long it is open, and parts that are down. Returns the height above it. */
  protected state({ mob }: ShipEntity, x: number, y: number): number {
    if (!mob) return y;
    const { cast } = mob;
    if (cast) {
      const wide = 78;
      this.bar(x, y, wide, 6, 1 - cast.left / cast.total, '#ffb347');
      this.text(cast.name, x, y - 10, 12, '#ffd9a0', 700);
      y -= 24;
    }
    const open = mob.def.siege ? 0 : mob.vent;
    if (open > 0) {
      this.bar(x, y, 54, 4, Math.min(1, open / 6.5), '#5ff0a8');
      this.text('Open', x, y - 9, 12, '#8fffc0', 700);
      y -= 22;
    }
    const down = PARTS.filter((part) => mob.parts.down[part] > 0);
    if (down.length) {
      this.bar(x, y, 54, 4, Math.max(...down.map((part) => mob.parts.down[part])) / PART_TUNING.down, '#ffc861');
      this.text(`${down.map((part, i) => (i ? part : PART_NAMES[part])).join(', ')} down`, x, y - 9, 12, '#ffdf9a', 700);
      y -= 22;
    }
    return y;
  }
}
