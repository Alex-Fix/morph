/** Maths around the model: picture to tensor and tensor to mask. Pure: no DOM, no ONNX. */

/**
 * RGBA pixels (size x size, already scaled) to the planar float tensor the model takes: RGB, channel by channel (v - mean) / std.
 * Like the reference U-2-Net / rembg code, v is the value divided by the picture's largest value (not by 255), so a dark or
 * low-contrast picture is stretched the way the model was trained to see it. An all-black picture divides by 1.
 */
export function rgbaToTensor(rgba: ArrayLike<number>, size: number, mean: readonly number[], std: readonly number[]): Float32Array {
  const n = size * size;
  if (rgba.length < n * 4) throw new RangeError('Not enough pixels for this size');
  const out = new Float32Array(3 * n);
  let max = 0;
  for (let i = 0; i < n; i++) {
    const a = rgba[i * 4 + 3] / 255;
    for (let c = 0; c < 3; c++) {
      // The model has no notion of transparency: a see-through pixel is shown against white, like a picture on paper.
      const v = (rgba[i * 4 + c] * a + 255 * (1 - a)) / 255;
      out[c * n + i] = v;
      if (v > max) max = v;
    }
  }
  const scale = max > 0 ? 1 / max : 1;
  for (let c = 0; c < 3; c++) for (let i = c * n, end = i + n; i < end; i++) out[i] = (out[i] * scale - mean[c]) / std[c];
  return out;
}

/**
 * The model's probability map (any range, usually 0..1) to an 8-bit mask. U-2-Net is meant to be used min-max normalised, so the
 * strongest pixel is fully kept and the weakest fully removed. A flat map (nothing found, or everything) is kept as it is.
 */
export function normalizeMask(prob: ArrayLike<number>, count = prob.length): Uint8Array {
  const out = new Uint8Array(count);
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < count; i++) {
    const v = prob[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const range = max - min;
  if (!(range > 1e-4)) {
    out.fill(max > 0.5 ? 255 : 0);
    return out;
  }
  for (let i = 0; i < count; i++) out[i] = Math.round(((prob[i] - min) / range) * 255);
  return out;
}
