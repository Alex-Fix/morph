import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, inject, output, signal, viewChild } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';

export interface SignaturePicture {
  png: Uint8Array<ArrayBuffer>;
  /** width / height */
  aspect: number;
  url: string;
}

type Way = 'draw' | 'type' | 'image';

const PAD_W = 520;
const PAD_H = 170;
const MAX_IMAGE_SIDE = 800;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const INKS = [
  { id: 'black', css: '#111111', label: 'Black' },
  { id: 'blue', css: '#1b3a9c', label: 'Blue' },
] as const;
const FONTS = [
  { id: 'script', css: "'Brush Script MT', 'Segoe Script', 'Snell Roundhand', cursive", label: 'Script' },
  { id: 'classic', css: "'Apple Chancery', 'Lucida Handwriting', 'URW Chancery L', cursive", label: 'Classic' },
  { id: 'plain', css: "'Comic Sans MS', 'Chalkboard SE', 'Segoe Print', cursive", label: 'Casual' },
] as const;

/**
 * Makes the signature picture: drawn with the mouse or a finger, typed in a handwriting font, or taken from an image file
 * (with the option to turn a white background transparent). The result is a PNG cut to the ink. Everything stays on this device.
 */
@Component({
  selector: 'app-signature-pad',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './signature-pad.html',
  styleUrl: './signature-pad.scss',
})
export class SignaturePad implements OnDestroy {
  protected readonly i18n = inject(I18n);
  readonly picked = output<SignaturePicture | null>();

  protected readonly way = signal<Way>('draw');
  protected readonly ink = signal<(typeof INKS)[number]['id']>('black');
  protected readonly inks = INKS;
  protected readonly fonts = FONTS;
  protected readonly font = signal<(typeof FONTS)[number]['id']>('script');
  protected readonly text = signal('');
  protected readonly cutWhite = signal(true);
  protected readonly preview = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly padW = PAD_W;
  protected readonly padH = PAD_H;

  private readonly pad = viewChild<ElementRef<HTMLCanvasElement>>('pad');
  private drawing = false;
  private last: { x: number; y: number } | null = null;
  private strokes = 0;
  private imageBitmap: ImageBitmap | null = null;
  private url: string | null = null;
  private seq = 0;

  ngOnDestroy(): void {
    this.imageBitmap?.close();
    if (this.url) URL.revokeObjectURL(this.url);
  }

  protected setWay(w: Way): void {
    if (this.way() === w) return;
    this.way.set(w);
    this.error.set(null);
    void this.refresh();
  }

  protected setInk(id: (typeof INKS)[number]['id']): void {
    this.ink.set(id);
    if (this.way() !== 'draw') void this.refresh();
    // A drawing keeps the colour it was drawn in; the next stroke uses the new one.
  }

  protected setFont(id: (typeof FONTS)[number]['id']): void { this.font.set(id); void this.refresh(); }
  protected setText(v: string): void { this.text.set(v.slice(0, 40)); void this.refresh(); }
  protected setCutWhite(v: boolean): void { this.cutWhite.set(v); void this.refresh(); }

  private cssInk(): string { return INKS.find((i) => i.id === this.ink())!.css; }

  protected clear(): void {
    const c = this.pad()?.nativeElement;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    this.strokes = 0;
    this.error.set(null);
    this.imageBitmap?.close();
    this.imageBitmap = null;
    void this.refresh();
  }

  // Drawing ---------------------------------------------------------------------------------------------------------

  private point(ev: PointerEvent): { x: number; y: number } {
    const c = this.pad()!.nativeElement;
    const r = c.getBoundingClientRect();
    return { x: ((ev.clientX - r.left) * c.width) / r.width, y: ((ev.clientY - r.top) * c.height) / r.height };
  }

  protected down(ev: PointerEvent): void {
    if (this.way() !== 'draw') return;
    ev.preventDefault();
    (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
    this.drawing = true;
    this.last = this.point(ev);
    this.dot(this.last);
  }

  protected move(ev: PointerEvent): void {
    if (!this.drawing || !this.last) return;
    const p = this.point(ev);
    const ctx = this.pad()!.nativeElement.getContext('2d')!;
    ctx.strokeStyle = this.cssInk();
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(this.last.x, this.last.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    this.last = p;
  }

  protected up(): void {
    if (!this.drawing) return;
    this.drawing = false;
    this.last = null;
    this.strokes++;
    void this.refresh();
  }

  private dot(p: { x: number; y: number }): void {
    const ctx = this.pad()!.nativeElement.getContext('2d')!;
    ctx.fillStyle = this.cssInk();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Image -----------------------------------------------------------------------------------------------------------

  protected async onFile(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.error.set(null);
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { this.error.set('Choose a PNG, JPEG or WebP picture.'); return; }
    if (file.size > MAX_IMAGE_BYTES) { this.error.set('That picture is too large (limit 10 MB).'); return; }
    try {
      this.imageBitmap?.close();
      this.imageBitmap = await createImageBitmap(file);
    } catch {
      this.imageBitmap = null;
      this.error.set('That picture could not be read.');
    }
    await this.refresh();
  }

  // Result ----------------------------------------------------------------------------------------------------------

  /** Draws the current source on a work canvas, cuts it to the ink and publishes the PNG. */
  private async refresh(): Promise<void> {
    const mine = ++this.seq;
    const work = document.createElement('canvas');
    const way = this.way();
    if (way === 'draw') {
      const pad = this.pad()?.nativeElement;
      if (!pad || this.strokes === 0) return this.publish(null, mine);
      work.width = pad.width;
      work.height = pad.height;
      work.getContext('2d')!.drawImage(pad, 0, 0);
    } else if (way === 'type') {
      const t = this.text().trim();
      if (!t) return this.publish(null, mine);
      const size = 96;
      const ctx0 = work.getContext('2d')!;
      ctx0.font = `${size}px ${FONTS.find((f) => f.id === this.font())!.css}`;
      const w = Math.min(2400, Math.ceil(ctx0.measureText(t).width) + 40);
      work.width = w;
      work.height = Math.ceil(size * 1.6);
      const ctx = work.getContext('2d')!;
      ctx.font = `${size}px ${FONTS.find((f) => f.id === this.font())!.css}`;
      ctx.fillStyle = this.cssInk();
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(t, 20, size * 1.15);
    } else {
      const bmp = this.imageBitmap;
      if (!bmp) return this.publish(null, mine);
      const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bmp.width, bmp.height));
      work.width = Math.max(1, Math.round(bmp.width * scale));
      work.height = Math.max(1, Math.round(bmp.height * scale));
      const ctx = work.getContext('2d')!;
      ctx.drawImage(bmp, 0, 0, work.width, work.height);
      if (this.cutWhite()) whiteToTransparent(ctx, work.width, work.height);
    }
    const box = inkBox(work);
    if (!box) return this.publish(null, mine);
    const out = document.createElement('canvas');
    const pad = 6;
    out.width = box.w + pad * 2;
    out.height = box.h + pad * 2;
    out.getContext('2d')!.drawImage(work, box.x, box.y, box.w, box.h, pad, pad, box.w, box.h);
    const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/png'));
    if (!blob || mine !== this.seq) return;
    const png = new Uint8Array(await blob.arrayBuffer());
    if (mine !== this.seq) return;
    this.publish({ png, aspect: out.width / out.height, url: URL.createObjectURL(blob) }, mine);
  }

  private publish(p: SignaturePicture | null, mine: number): void {
    if (mine !== this.seq) return;
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = p?.url ?? null;
    this.preview.set(p?.url ?? null);
    this.picked.emit(p);
  }
}

/** The smallest rectangle that holds every visible pixel, or null when the canvas is empty. */
export function inkBox(c: HTMLCanvasElement): { x: number; y: number; w: number; h: number } | null {
  const ctx = c.getContext('2d')!;
  const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** Turns near-white pixels transparent, softly at the edge, so a photographed signature on paper can sit on a page. */
function whiteToTransparent(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (lum >= 235) d[i + 3] = 0;
    else if (lum > 170) d[i + 3] = Math.round(d[i + 3] * ((235 - lum) / 65));
  }
  ctx.putImageData(img, 0, 0);
}
