// The last step of Basic Pitch note creation ("melodia trick") without the quadratic cost. Spotify's JS rescans the whole
// matrix for its maximum once per note; here the cells above the threshold are sorted once and visited in that order.
// Same result, because cells are only ever cleared. The first step is still Spotify's own function (melodia = false).
export function outputToNotesFast(post, frames, onsets, onsetThresh = 0.5, frameThresh = 0.3, minLen = 11, tolerance = 11) {
  const first = post.outputToNotesPoly(frames, onsets, onsetThresh, frameThresh, minLen, true, null, null, false);
  const n = frames.length, E = frames.map((r) => r.slice());
  const clear = (i, f) => { E[i][f] = 0; if (f < 87) E[i][f + 1] = 0; if (f > 0) E[i][f - 1] = 0; };
  for (const e of first) for (let i = e.startFrame; i < e.startFrame + e.durationFrames; i++) clear(i, e.pitchMidi - 21);
  const cells = [];
  for (let i = 0; i < n; i++) for (let f = 0; f < 88; f++) if (E[i][f] > frameThresh) cells.push([E[i][f], i, f]);
  cells.sort((a, b) => b[0] - a[0] || a[1] - b[1] || b[2] - a[2]);
  const walk = (i, f, step) => {
    let k = 0;
    while ((step > 0 ? i < n - 1 : i > 0) && k < tolerance) { k = E[i][f] < frameThresh ? k + 1 : 0; clear(i, f); i += step; }
    return i - step - step * k;
  };
  const more = [];
  for (const [, mid, f] of cells) {
    if (!(E[mid][f] > frameThresh)) continue;
    E[mid][f] = 0;
    const end = walk(mid + 1, f, 1), start = walk(mid - 1, f, -1);
    if (end - start <= minLen) continue;
    let sum = 0;
    for (let i = start; i < end; i++) sum += frames[i][f];
    more.push({ startFrame: start, durationFrames: end - start, pitchMidi: f + 21, amplitude: sum / (end - start) });
  }
  return first.concat(more);
}
