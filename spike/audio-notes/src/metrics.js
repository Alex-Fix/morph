/** Note-level F1 as in mir_eval: same semitone, onset within tol (and, with offsets, end within max(50 ms, 20 %)). Maximum matching. */
export function f1(ref, est, { tol = 0.05, offsets = false } = {}) {
  const ok = (r, e) => r.midi === e.midi && Math.abs(r.start - e.start) <= tol && (!offsets || Math.abs(r.end - e.end) <= Math.max(0.05, 0.2 * (r.end - r.start)));
  const owner = new Array(est.length).fill(-1);
  const tryMatch = (i, seen) => est.some((e, j) => {
    if (seen[j] || !ok(ref[i], e)) return false;
    seen[j] = true;
    if (owner[j] < 0 || tryMatch(owner[j], seen)) { owner[j] = i; return true; }
    return false;
  });
  let hit = 0;
  ref.forEach((_, i) => { if (tryMatch(i, [])) hit++; });
  const p = est.length ? hit / est.length : 0, r = ref.length ? hit / ref.length : 0;
  return { p, r, f: p + r ? (2 * p * r) / (p + r) : 0 };
}
