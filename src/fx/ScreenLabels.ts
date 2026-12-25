import * as THREE from 'three';

export interface Rising {
  x: number;
  y: number;
  z: number;
  text: string;
  color?: string;
}
export interface RisingLook {
  size: number;
  color: string;
  weight: number;
  /** Seconds on screen. */
  life: number;
  /** Numbers spread out sideways, so that they do not cover each other. */
  spread?: boolean;
  /** Lines of text go on top of each other. */
  stack?: boolean;
  /** How much bigger it starts. */
  pop?: number;
}

const FONT = 'ui-sans-serif, system-ui, sans-serif';

/** Names, bars and rising numbers, drawn on a flat canvas over the 3D view. */
export class ScreenLabels<Kind extends string> {
  readonly canvas = document.createElement('canvas');
  protected readonly pen = this.canvas.getContext('2d')!;
  /** Where ships were drawn last, for clicking on them. */
  protected readonly places = new Map<string, { x: number; y: number }>();
  protected width = 1;
  protected height = 1;
  private rising: (Rising & { kind: Kind; age: number; drift: number })[] = [];
  private readonly spot = new THREE.Vector3();
  private slot = 0;

  constructor(private readonly looks: Record<Kind, RisingLook>) {
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
  }

  /** Clears the canvas. Returns false while there is nothing to draw on. */
  protected begin(): boolean {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return false;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (this.canvas.width !== Math.round(width * ratio) || this.canvas.height !== Math.round(height * ratio)) {
      this.canvas.width = Math.round(width * ratio);
      this.canvas.height = Math.round(height * ratio);
    }
    this.width = width;
    this.height = height;
    const { pen } = this;
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, width, height);
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.lineJoin = 'round';
    this.places.clear();
    return true;
  }

  /** Takes the new texts out of `fresh` and lets all of them rise. */
  protected rise(dt: number, camera: THREE.PerspectiveCamera, fresh: (Rising & { kind: Kind })[]) {
    fresh.splice(0).forEach((f) => {
      this.slot = (this.slot + 1) % 5;
      this.rising.push({ ...f, age: 0, drift: this.looks[f.kind].spread ? (this.slot - 2) * 15 : 0 });
    });
    this.rising = this.rising.filter((f) => (f.age += dt) < this.looks[f.kind].life);
    let line = 0;
    this.rising.forEach((f) => {
      const at = this.project(camera, f.x, f.y + 2, f.z);
      if (!at) return;
      const look = this.looks[f.kind];
      const part = f.age / look.life;
      const pop = 1 + (look.pop ?? 0.25) * Math.max(0, 1 - f.age * (look.pop ? 7 : 9));
      const stack = look.stack ? (line++ % 4) * 17 : 0;
      this.pen.globalAlpha = part < 0.65 ? 1 : 1 - (part - 0.65) / 0.35;
      this.text(f.text, at.x + f.drift, at.y - 14 - 46 * (1 - (1 - part) ** 2) - stack, look.size * pop, f.color ?? look.color, look.weight);
    });
    this.pen.globalAlpha = 1;
  }

  /** The ship nearest to a point on the screen, if it is close enough to mean it. */
  pick(x: number, y: number): string | null {
    let best: string | null = null;
    let nearest = 46;
    this.places.forEach((at, id) => {
      const distance = Math.hypot(at.x - x, at.y - y);
      if (distance < nearest) {
        nearest = distance;
        best = id;
      }
    });
    return best;
  }

  protected bar(x: number, y: number, wide: number, high: number, share: number, color: string) {
    const { pen } = this;
    pen.fillStyle = 'rgba(4, 10, 18, 0.78)';
    pen.fillRect(x - wide / 2 - 1.5, y - high / 2 - 1.5, wide + 3, high + 3);
    pen.fillStyle = color;
    pen.fillRect(x - wide / 2, y - high / 2, wide * Math.max(0, Math.min(1, share)), high);
  }

  protected text(text: string, x: number, y: number, size: number, color: string, weight: number) {
    const { pen } = this;
    pen.font = `${weight} ${size}px ${FONT}`;
    pen.lineWidth = Math.max(2.5, size * 0.22);
    pen.strokeStyle = 'rgba(3, 8, 15, 0.85)';
    pen.strokeText(text, x, y);
    pen.fillStyle = color;
    pen.fillText(text, x, y);
  }

  protected project(camera: THREE.PerspectiveCamera, x: number, y: number, z: number): { x: number; y: number } | null {
    const at = this.spot.set(x, y, z).project(camera);
    if (at.z > 1 || Math.abs(at.x) > 1.1 || Math.abs(at.y) > 1.1) return null;
    return { x: ((at.x + 1) / 2) * this.width, y: ((1 - at.y) / 2) * this.height };
  }
}
