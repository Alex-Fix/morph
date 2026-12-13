import qrcode from 'qrcode-generator';
import { ToolError } from '../../../core/tool-runner/tool-runner';

export type QrLevel = 'L' | 'M' | 'Q' | 'H';
export const QR_LEVELS: readonly { id: QrLevel; label: string }[] = [
  { id: 'L', label: 'Low (7%)' },
  { id: 'M', label: 'Medium (15%)' },
  { id: 'Q', label: 'Quartile (25%)' },
  { id: 'H', label: 'High (30%)' },
];

/** Max text length that fits at the lowest error correction (version 40, byte mode). */
export const QR_MAX_BYTES = 2953;

export interface QrMatrix {
  size: number;
  dark: boolean[][];
}

const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;

export function buildQr(text: string, level: QrLevel): QrMatrix {
  if (text === '') throw new ToolError('Enter some text or a link.', 'empty');
  if (utf8Bytes(text) > QR_MAX_BYTES) throw new ToolError('This is too long for a QR code.', 'too_long');
  qrcode.stringToBytes = (t) => Array.from(new TextEncoder().encode(t)); // UTF-8, so non-ASCII text scans correctly
  const qr = qrcode(0, level);
  qr.addData(text, 'Byte');
  try {
    qr.make();
  } catch {
    throw new ToolError('This is too long for a QR code at this error correction level. Try a lower level.', 'too_long');
  }
  const size = qr.getModuleCount();
  const dark = Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) => qr.isDark(r, c)));
  return { size, dark };
}

/** Standalone SVG with a quiet zone of `margin` modules. Crisp at any size. */
export function toSvg(m: QrMatrix, margin = 4, fg = '#000000', bg = '#ffffff'): string {
  const total = m.size + margin * 2;
  let path = '';
  for (let r = 0; r < m.size; r++) {
    for (let c = 0; c < m.size; c++) if (m.dark[r][c]) path += `M${c + margin} ${r + margin}h1v1h-1z`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${total * 8}" height="${total * 8}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${bg}"/><path d="${path}" fill="${fg}"/></svg>`;
}

/** Draws the code on a canvas at an integer pixel size per module. */
export function drawQr(ctx: CanvasRenderingContext2D, m: QrMatrix, px: number, margin = 4, fg = '#000000', bg = '#ffffff'): void {
  const total = (m.size + margin * 2) * px;
  ctx.canvas.width = total;
  ctx.canvas.height = total;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, total, total);
  ctx.fillStyle = fg;
  for (let r = 0; r < m.size; r++) {
    for (let c = 0; c < m.size; c++) if (m.dark[r][c]) ctx.fillRect((c + margin) * px, (r + margin) * px, px, px);
  }
}
