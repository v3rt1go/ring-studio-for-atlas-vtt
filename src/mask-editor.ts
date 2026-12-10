// The Ring Studio's mask editor (docs/design.md, "Mask editor"): a cut line, a brush and a polygon on a canvas-sized mask, fixed to the ring.
import { BAKE_SIZE, type Look } from './bake-webp.ts';
import { PLAIN_INNER, subjectBox } from './bake.ts';
import { fillPolygon, lineMask, paintStroke, type MaskLine } from './masks.ts';

/** A custom mask: its cut line, and its pixels (null while a preset is chosen); `painted` once the brush touched them. */
export interface CustomMask {
  line: MaskLine;
  pixels: Uint8Array | null;
  painted: boolean;
}

type Point = { x: number; y: number };
type Snapshot = CustomMask & { key: string | null };

/** Keys typed into a text field are the field's. */
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.tagName === 'TEXTAREA') return true;
  return target.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button', 'color'].includes((target as HTMLInputElement).type);
}

/** The ring's inner radius on the canvas, in pixels: inside it the subject shows unless the ring art reaches in. */
const innerRadius = (look: Look): number => (look.ringShare * BAKE_SIZE) / 2 * (look.ring.url ? look.ring.shape.inner : PLAIN_INNER);
const outerRadius = (look: Look): number => (look.ringShare * BAKE_SIZE) / 2;

export class MaskEditor {
  readonly el: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  /** The purple pop-out overlay, drawn over the faded subject. */
  private readonly overlay = new OffscreenCanvas(BAKE_SIZE, BAKE_SIZE);
  private readonly overlayPixels = new ImageData(BAKE_SIZE, BAKE_SIZE);
  private tool: 'line' | 'brush' | 'polygon' = 'line';
  /** The polygon being drawn, canvas pixels. */
  private corners: Point[] = [];
  private size = 20;
  private brushSoftness = 0.5;
  private erase = false;
  private undo: Snapshot[] = [];
  private hover: Point | null = null;
  private frame = 0;
  private readonly sync: (() => void)[] = [];

  constructor(
    parent: HTMLElement,
    private readonly state: CustomMask,
    private readonly look: () => Look,
    /** The mask changed: the Studio bakes its preview again. */
    private readonly changed: () => void,
    done: () => void,
  ) {
    for (let i = 0; i < BAKE_SIZE * BAKE_SIZE; i++) this.overlayPixels.data.set([138, 92, 246], i * 4);
    this.el = parent.createDiv({ cls: 'ring-studio__mask-editor' });
    this.el.hide();
    const tools = this.el.createDiv({ cls: 'ring-studio__mask-tools', attr: { role: 'group', 'aria-label': 'Mask tool' } });
    this.toggle(tools, 'Line', 'Drag the line to grow or shrink the pop-out; drag the round handle to turn it', () => this.tool === 'line', () => { this.tool = 'line'; });
    this.toggle(tools, 'Brush', 'Paint where the subject pops out ([ and ] size, X paint or erase)', () => this.tool === 'brush', () => { this.tool = 'brush'; });
    this.toggle(tools, 'Polygon', 'Click corners around what pops out; click the first corner, double-click or press Enter to fill (X paint or erase)', () => this.tool === 'polygon', () => { this.tool = 'polygon'; });
    this.canvas = this.el.createEl('canvas', {
      cls: 'ring-studio__mask-canvas',
      attr: { width: BAKE_SIZE, height: BAKE_SIZE, role: 'img', 'aria-label': 'Mask: purple where the subject is drawn over the ring, inside it too; the inside of the ring is greyed' },
    });
    this.el.createEl('p', { cls: 'ring-studio__mask-hint', text: 'Mask stays with the ring: frame the subject first.' });

    const line = this.el.createDiv({ cls: 'ring-studio__mask-options' });
    this.slider(line, 'Softness', 0, 0.3, 0.01, () => this.state.line.softness, (value) => {
      this.begin('line-softness');
      this.setLine({ ...this.state.line, softness: value });
    });
    const repaint = line.createEl('p', { cls: 'ring-studio__mask-hint', text: 'Changing the line starts the mask again from it; Cmd+Z brings the painting back.' });
    const mode = this.el.createDiv({ cls: 'ring-studio__mask-tools', attr: { role: 'group', 'aria-label': 'Paint or erase' } });
    this.toggle(mode, 'Paint', 'Paint pop-out', () => !this.erase, () => { this.erase = false; });
    this.toggle(mode, 'Erase', 'Erase pop-out', () => this.erase, () => { this.erase = true; });
    const brush = this.el.createDiv({ cls: 'ring-studio__mask-options' });
    this.slider(brush, 'Size', 2, 80, 1, () => this.size, (value) => { this.size = value; });
    this.slider(brush, 'Softness', 0, 1, 0.05, () => this.brushSoftness, (value) => { this.brushSoftness = value; });
    const polygon = this.el.createEl('p', { cls: 'ring-studio__mask-hint', text: 'Backspace removes the last corner, Esc drops the polygon.' });
    this.sync.push(() => {
      line.toggle(this.tool === 'line');
      repaint.toggle(this.state.painted);
      brush.toggle(this.tool === 'brush');
      mode.toggle(this.tool !== 'line');
      polygon.toggle(this.tool === 'polygon');
      if (this.tool !== 'polygon') this.corners = [];
    });
    this.el.createEl('button', { text: 'Done', attr: { type: 'button' } }).addEventListener('click', done);
    this.pointer();
    this.el.doc.addEventListener('keydown', this.keys);
  }

  get isOpen(): boolean {
    return this.el.isShown();
  }

  open(): void {
    this.el.show();
    this.refresh();
  }

  close(): void {
    this.el.hide();
    this.undo = [];
    this.corners = [];
  }

  destroy(): void {
    this.el.doc.removeEventListener('keydown', this.keys);
    window.cancelAnimationFrame(this.frame);
  }

  /** Draws the canvas again on the next frame, once however often it's asked. */
  redraw(): void {
    if (!this.isOpen || this.frame) return;
    this.frame = window.requestAnimationFrame(() => {
      this.frame = 0;
      this.paint();
    });
  }

  /** A button that is on or off, as aria-pressed says. */
  private toggle(el: HTMLElement, text: string, title: string, on: () => boolean, click: () => void): void {
    const button = el.createEl('button', { text, attr: { type: 'button', title } });
    button.addEventListener('click', () => { click(); this.refresh(); });
    this.sync.push(() => {
      button.toggleClass('is-active', on());
      button.setAttr('aria-pressed', String(on()));
    });
  }

  private slider(el: HTMLElement, text: string, min: number, max: number, step: number, value: () => number, set: (value: number) => void): void {
    const label = el.createEl('label', { cls: 'ring-studio__mask-slider', text });
    const input = label.createEl('input', { cls: 'slider', attr: { type: 'range', min, max, step } });
    input.addEventListener('input', () => { set(Number(input.value)); this.redraw(); });
    this.sync.push(() => { input.value = String(value()); });
  }

  /** Shows the tools, modes and slider values as they are, and the canvas. */
  private refresh(): void {
    for (const sync of this.sync) sync();
    this.redraw();
  }

  /** Keeps what the mask was before an edit, for Cmd+Z; edits of the same key in a row (a slider's moves) are one step. */
  private begin(key: string | null): void {
    const last = this.undo.at(-1);
    if (key === null || last?.key !== key) {
      this.undo.push({ key, line: { ...this.state.line }, pixels: this.state.pixels && this.state.pixels.slice(), painted: this.state.painted });
      if (this.undo.length > 30) this.undo.shift();
    }
  }

  private undoLast(): void {
    const last = this.undo.pop();
    if (!last) return;
    Object.assign(this.state, { line: last.line, pixels: last.pixels, painted: last.painted });
    this.changed();
    this.refresh();
  }

  private setLine(line: MaskLine): void {
    const painted = this.state.painted;
    Object.assign(this.state, { line, pixels: lineMask(line, BAKE_SIZE), painted: false });
    this.changed();
    if (painted) this.refresh();
    else this.redraw();
  }

  private stroke(from: Point, to: Point): void {
    this.state.pixels ??= lineMask(this.state.line, BAKE_SIZE);
    const brush = { radius: this.size, softness: this.brushSoftness, erase: this.erase };
    paintStroke(this.state.pixels, BAKE_SIZE, from, to, brush);
    if (!this.state.painted) {
      this.state.painted = true;
      this.refresh();
    }
    this.changed();
    this.redraw();
  }

  /** Drops the polygon being drawn, the Studio's Esc; false when there is none. */
  dropPolygon(): boolean {
    if (!this.isOpen || !this.corners.length) return false;
    this.corners = [];
    this.redraw();
    return true;
  }

  /** Fills the polygon drawn so far with the Paint or Erase mode, as one undo step. */
  private fill(): void {
    const corners = this.corners;
    this.corners = [];
    if (corners.length < 3) return this.redraw();
    this.begin(null);
    this.state.pixels ??= lineMask(this.state.line, BAKE_SIZE);
    fillPolygon(this.state.pixels, BAKE_SIZE, corners, this.erase);
    this.state.painted = true;
    this.changed();
    this.refresh();
  }

  private readonly keys = (event: KeyboardEvent): void => {
    if (!this.isOpen || typing(event.target) || event.altKey) return;
    const mod = event.metaKey || event.ctrlKey;
    const drawing = this.tool === 'polygon' && this.corners.length > 0;
    if (mod && !event.shiftKey && event.key.toLowerCase() === 'z') this.undoLast();
    else if (mod) return;
    else if (drawing && event.key === 'Enter') this.fill();
    else if (drawing && event.key === 'Backspace') this.corners.pop();
    else if (event.key === '[') this.size = Math.max(2, this.size - 4);
    else if (event.key === ']') this.size = Math.min(80, this.size + 4);
    else if (event.key.toLowerCase() === 'x') this.erase = !this.erase;
    else return;
    event.preventDefault();
    event.stopPropagation();
    this.refresh();
  };

  /** The line's cut point nearest the centre and its handle, which sits on the pop-out side, as canvas shares from the centre. */
  private handles(): { normal: Point; cut: Point; handle: Point } {
    const { angle, offset } = this.state.line;
    const normal = { x: Math.sin(angle), y: -Math.cos(angle) };
    const out = Math.max(offset + 0.1, 0.1);
    return { normal, cut: { x: normal.x * offset, y: normal.y * offset }, handle: { x: normal.x * out, y: normal.y * out } };
  }

  /** Drag the line or its handle; paint with the brush. Points are canvas shares from the centre. */
  private pointer(): void {
    let drag: 'rotate' | 'move' | 'paint' | null = null;
    let grab = 0;
    let moved = false;
    let last: Point = { x: 0, y: 0 };
    const at = (event: PointerEvent): Point => {
      const box = this.canvas.getBoundingClientRect();
      return { x: (event.clientX - box.left) / (box.width || 1) - 0.5, y: (event.clientY - box.top) / (box.height || 1) - 0.5 };
    };
    const pixel = (p: Point): Point => ({ x: (p.x + 0.5) * BAKE_SIZE, y: (p.y + 0.5) * BAKE_SIZE });
    this.canvas.addEventListener('pointerdown', (event) => {
      const p = at(event);
      this.canvas.setPointerCapture(event.pointerId);
      last = p;
      moved = false;
      if (this.tool === 'polygon') {
        const point = pixel(p);
        const first = this.corners[0];
        const last = this.corners.at(-1);
        if (first && this.corners.length >= 3 && Math.hypot(point.x - first.x, point.y - first.y) < 8) return this.fill();
        // a double-click's second press lands where the first did
        if (!last || Math.hypot(point.x - last.x, point.y - last.y) > 2) this.corners.push(point);
        return this.redraw();
      }
      if (this.tool === 'brush') {
        drag = 'paint';
        this.begin(null);
        return this.stroke(pixel(p), pixel(p));
      }
      const { normal, handle } = this.handles();
      drag = Math.hypot(p.x - handle.x, p.y - handle.y) < 0.05 ? 'rotate' : 'move';
      grab = p.x * normal.x + p.y * normal.y - this.state.line.offset;
    });
    this.canvas.addEventListener('pointermove', (event) => {
      const p = at(event);
      this.hover = p;
      const { normal } = this.handles();
      // a click on the line, with no drag, changes nothing to undo
      if ((drag === 'rotate' || drag === 'move') && !moved) this.begin(null);
      moved = true;
      if (drag === 'paint') this.stroke(pixel(last), pixel(p));
      else if (drag === 'rotate') this.setLine({ ...this.state.line, angle: Math.atan2(p.x, -p.y) });
      else if (drag === 'move') this.setLine({ ...this.state.line, offset: Math.min(0.5, Math.max(-0.5, p.x * normal.x + p.y * normal.y - grab)) });
      else this.redraw();
      last = p;
    });
    const stop = (): void => { drag = null; };
    this.canvas.addEventListener('pointerup', stop);
    this.canvas.addEventListener('pointercancel', stop);
    this.canvas.addEventListener('dblclick', () => { if (this.tool === 'polygon') this.fill(); });
    this.canvas.addEventListener('pointerleave', () => { this.hover = null; this.redraw(); });
  }

  /** The subject faded at its framing, purple where it pops out, the ring's outline, its inside greyed; the line or the brush. */
  private paint(): void {
    const context = this.canvas.getContext('2d');
    if (!context) return;
    const look = this.look();
    const c = BAKE_SIZE / 2;
    context.clearRect(0, 0, BAKE_SIZE, BAKE_SIZE);
    const box = subjectBox(look.subject.width, look.subject.height, BAKE_SIZE, look.framing);
    context.globalAlpha = 0.8;
    context.drawImage(look.subject, box.x, box.y, box.width, box.height);
    context.globalAlpha = 1;
    const circle = (radius: number): void => {
      context.beginPath();
      context.arc(c, c, radius, 0, Math.PI * 2);
    };
    // greyed under the purple: what is painted inside the ring stays visible
    circle(innerRadius(look));
    context.fillStyle = 'rgba(110, 110, 110, 0.25)';
    context.fill();
    const mask = this.state.pixels ?? lineMask(this.state.line, BAKE_SIZE);
    const data = this.overlayPixels.data;
    for (let i = 0; i < mask.length; i++) data[i * 4 + 3] = mask[i] >> 1;
    this.overlay.getContext('2d')?.putImageData(this.overlayPixels, 0, 0);
    context.drawImage(this.overlay, 0, 0);
    circle(innerRadius(look));
    context.strokeStyle = '#ffffff';
    context.lineWidth = 2;
    context.stroke();
    circle(outerRadius(look));
    context.stroke();
    if (this.tool === 'line') {
      const { normal, cut, handle } = this.handles();
      context.strokeStyle = '#ffcc00';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(c + (cut.x + normal.y) * BAKE_SIZE, c + (cut.y - normal.x) * BAKE_SIZE);
      context.lineTo(c + (cut.x - normal.y) * BAKE_SIZE, c + (cut.y + normal.x) * BAKE_SIZE);
      context.stroke();
      context.beginPath();
      context.arc(c + handle.x * BAKE_SIZE, c + handle.y * BAKE_SIZE, 10, 0, Math.PI * 2);
      context.fillStyle = '#ffcc00';
      context.fill();
    } else if (this.tool === 'polygon') {
      const corners = this.hover ? [...this.corners, { x: c + this.hover.x * BAKE_SIZE, y: c + this.hover.y * BAKE_SIZE }] : this.corners;
      context.strokeStyle = this.erase ? '#ff5555' : '#ffcc00';
      context.fillStyle = context.strokeStyle;
      context.lineWidth = 2;
      context.beginPath();
      corners.forEach((p, i) => (i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y)));
      context.stroke();
      for (const p of this.corners) context.fillRect(p.x - 3, p.y - 3, 6, 6);
      if (this.corners.length >= 3) {
        context.beginPath();
        context.arc(this.corners[0].x, this.corners[0].y, 8, 0, Math.PI * 2);
        context.stroke();
      }
    } else if (this.hover) {
      context.strokeStyle = this.erase ? '#ff5555' : '#ffffff';
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(c + this.hover.x * BAKE_SIZE, c + this.hover.y * BAKE_SIZE, this.size, 0, Math.PI * 2);
      context.stroke();
    }
  }
}
